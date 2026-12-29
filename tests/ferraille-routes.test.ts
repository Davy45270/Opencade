import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DT, Engine, type Input, type Rect, type Shot } from '../src/engines/ferraille/engine';
import { landscapeBodyScale, portraitBodyScale, portraitArena, ARENA_ENTRY, FIELD_HEIGHT, WORLD_SCALE, ferraillePlan, fieldFrame, jungleLook, paintedPlan, previewMs } from '../src/games/ferraille/plan';
import { paintings } from '../src/games/ferraille/lot';
import { BOSS_CHARGE, SHOOTER_CHARGE, DRONE_CHARGE, hostileFrame } from '../src/games/ferraille/guardian';
import { CHARGE_START, hostileLift, shotLift } from '../src/games/ferraille/jungle';
import { witness } from './level-catalogue-ferraille-replay';

interface Route { level: number; seed: number; commands: [number, Input, boolean][]; result: number; special: boolean }
const records = JSON.parse(readFileSync('tests/fixtures/ferraille-levels-103.json', 'utf8')) as Route[];
const formats = [[390, 676, true], [844, 390, true], [412, 747, true], [915, 412, true], [568, 320, true], [667, 375, true], [1024, 768, true], [1280, 696, false]] as const;

const views = formats.flatMap(([width, height, touch]) => [false, true].map(reduced => ({ width, height, touch, reduced })));

describe.each(views)('visibilité en $width × $height, mouvements réduits $reduced', ({ width, height, touch, reduced }) => {
    it.each(paintings)('montre le danger 700 ms avant le choc, index $index', level => {
        const replay = records.find(r => r.level === level.index && r.seed === 28 && !r.special);
        if (!replay) throw new Error('Rejeu absent');
        const inputs = replay.commands.flatMap(([n, input]) => Array<Input>(n).fill(input));
        const p = ferraillePlan(width, height, touch);
        p.reducedMotion = reduced;
        let minimum = Infinity, standing = Infinity, smallest = Infinity;
        const routes = ['record', 'run', 'wait', 'close', 'stop280', 'stop421'];
        if (level.guardian) routes.push('arena');
        for (const route of routes) {
            const engine = new Engine();
            engine.loadLevel(level.index, replay.seed);
            const s = engine.state;
            const since = new Map<Rect, number>();
            const charge = new Map<Rect, number>();
            const launched = new Set<Shot>();
            let look = 0;
            // Preserve the validator's final input even when a larger target falls early.
            for (let frame = 0; frame < inputs.length && (route === 'record' || engine.status === 'playing'); frame++) {
                const input = inputs[frame];
                if (!input) throw new Error('Commande absente');
                engine.input(input);
                if (route === 'run' || route === 'wait') engine.input({ x: route === 'run' ? 1 : 0, y: 0, fire: false, jump: false });
                if (route === 'close') engine.input({ x: frame < 32 ? 1 : 0, y: 0, fire: false, jump: false });
                if (route.startsWith('stop') && frame >= Number(route.slice(4))) engine.input({ ...s.input, fire: false });
                if (route === 'arena' && s.boss && s.boss.x - s.hero.x < 260) engine.input({ x: 0, y: 0, jump: false, fire: false });
                const top = (p.overlay ? paintedPlan(p, touch, 0, s, touch ? 3 : 1) : portraitArena(p, s, 3).top) + (FIELD_HEIGHT - p.decorHeight) / (2 * WORLD_SCALE);
                const { camera } = fieldFrame(p, s.hero, s.columns * 16, look);
                const scale = p.zoom * WORLD_SCALE;
                smallest = Math.min(smallest, p.overlay ? Math.min(landscapeBodyScale(p) * 304 * p.zoom, height * .184, 304 / (touch ? 3 : 1)) : 304 * portraitBodyScale(p) * p.zoom);
                if (!p.overlay && !p.arena) standing = Math.min(standing, 301 * portraitBodyScale(p) * p.zoom);
                const visible = (r: Rect) => {
                    if (r === s.boss && r.x - s.hero.x >= ARENA_ENTRY) return false;
                    const vertical = (p.vertical ?? WORLD_SCALE) * p.zoom;
                    const lift = 'friendly' in r
                        ? shotLift(hostileLift(p, touch ? 3 : 1, s.vehicle ? 'boubou' : undefined), p.vertical ?? WORLD_SCALE, r as Shot, s.hero, 1 / ((touch ? 3 : 1) * p.zoom)) : 0;
                    const x = (r.x - camera) * scale, y = (256 - top) * scale + (r.y - 256) * vertical - lift * p.zoom;
                    if (!p.overlay) return x >= 0 && x + r.w * scale <= p.field.w && y >= 0 && y + r.h * vertical <= p.field.h;
                    return x >= (touch ? 136 : 0) && x + r.w * scale <= width - (touch ? 88 : 0)
                        && y >= (x < 330 ? 80 : 0) && y + r.h * scale <= height;
                };
                const threats: Rect[] = [...s.enemies, ...s.shots.filter(a => !a.friendly)];
                if (s.boss) threats.push(s.boss);
                for (const a of threats) {
                    if (!visible(a)) { since.delete(a); continue; }
                    if (!since.has(a)) since.set(a, frame ? frame * DT : -previewMs(s));
                }
                const previous = engine.hurt;
                for (const e of s.enemies) {
                    const start = e.kind === 'turret' ? CHARGE_START : e.kind === 'shooter' ? SHOOTER_CHARGE : e.kind === 'drone' ? DRONE_CHARGE : Infinity;
                    if (e.clock < start || !visible(e)) charge.delete(e);
                    else if (!charge.has(e)) charge.set(e, frame * DT);
                }
                const boss = s.boss, before = boss?.clock ?? 0;
                if (boss) {
                    const bomb = boss.pattern === 'bombs' || boss.pattern === 'reactor' && boss.phase === 3;
                    const release = bomb ? 70 : boss.pattern === 'crossfire' ? 110 : 0;
                    const local = !p.overlay && release && [-release, 0, release].every(dx =>
                        visible({ x: s.hero.x + dx, y: bomb ? 80 : s.hero.y + 6, w: 4, h: 4 }));
                    if ((boss.pattern === 'sweep' ? before >= 1200 : before < BOSS_CHARGE || before >= 600) || (!local && !visible(boss))) charge.delete(boss);
                    else if (!charge.has(boss)) charge.set(boss, frame * DT);
                }
                engine.step(DT);
                look = jungleLook(look, s, DT, reduced);
                for (const shot of s.shots) {
                    if (shot.friendly || launched.has(shot)) continue;
                    launched.add(shot);
                    const fromBoss = boss && (boss.pattern === 'sweep' || before < 600 && boss.clock >= 600) && hostileFrame(shot, boss) !== 'missile';
                    const source = fromBoss ? boss : s.enemies.find(e => charge.has(e) && e.clock === 0 &&
                        Math.hypot(e.x + (e.kind === 'turret' ? 5 : 0) - shot.x, e.y + (e.kind === 'turret' ? 5 : e.kind === 'drone' ? 14 : 4) - shot.y) < 3);
                    if (source && visible(shot)) since.set(shot, charge.get(source) ?? Infinity);
                }
                const hit = engine.hurt;
                if (!hit || hit === previous || hit.cause === 'fall' || hit.cause === 'trap') continue;
                const danger = threats.find(a => a.x + a.w / 2 === hit.x && a.y + a.h / 2 === hit.y);
                if (!danger) throw new Error('Impact sans source');
                const delay = (frame + 1) * DT - (since.get(danger) ?? Infinity);
                minimum = Math.min(minimum, delay);
            }
            if (route === 'record') expect(witness(engine)).toBe(replay.result);
        }
        expect(minimum, String(level.index + 1)).toBeGreaterThanOrEqual(700);
        expect(Number.isFinite(minimum)).toBe(true);
        if (width === 390) {
            expect(standing).toBeGreaterThanOrEqual(56);
            expect(smallest).toBeGreaterThanOrEqual(55.09);
        }
        if (width === 844) {
            const minimumHeight = { pilon: 51, faucheuse: 51, reacteur: 53, eventreur: 51, scarabombe: 53, tenaille: 50 };
            expect(Math.round(smallest)).toBe(level.guardian ? minimumHeight[level.guardian] : 72);
        }
    });
});
