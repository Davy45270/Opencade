import { expect, it } from 'vitest';
import { DT, Engine, type Rect, type Shot } from '../src/engines/ferraille/engine';
import { FIELD_HEIGHT, JUNGLE_PREVIEW_MS, WORLD_SCALE, ferraillePlan, fieldFrame, jungleLook, junglePlan, jungleTop } from '../src/games/ferraille/plan';
import { CHARGE_START } from '../src/games/ferraille/jungle';
import { records } from './level-catalogue-ferraille-recordings';
import { witness } from './level-catalogue-ferraille-replay';

const replay = records.find(r => r.level === 13);
const formats = [[844, 390, true], [1024, 768, true], [1280, 696, false]] as const;

it.each(formats)('garde le danger annoncé pendant 700 ms avant les impacts au 14 en %i × %i', (width, height, touch) => {
    if (!replay) throw new Error('Rejeu absent');
    const p = ferraillePlan(width, height, touch);
    junglePlan(p, touch, 0);
    const scale = p.zoom * WORLD_SCALE;
    const contacts = new Set<string>();
    let minimum = Infinity, falling = false;
    for (const route of ['record', 'run', 'wait', 'close', 'stop280', 'stop421']) {
        let flight = Infinity;
        const engine = new Engine();
        engine.loadLevel(13, replay.seed);
        const s = engine.state;
        const since = new Map<Rect, number>();
        const charge = new Map<Rect, number>();
        const launched = new Map<Shot, number>();
        let cursor = 0, look = 0;
        for (let frame = 0; frame < replay.frames && engine.status === 'playing'; frame++) {
            const next = replay.inputs[cursor];
            if (next?.[0] === frame) { engine.input(next[1]); cursor++; }
            if (route === 'run' || route === 'wait') engine.input({ x: route === 'run' ? 1 : 0, y: 0, fire: false, jump: false });
            if (route === 'close') engine.input({ x: frame < 32 ? 1 : 0, y: 0, fire: false, jump: false });
            if (route.startsWith('stop') && frame >= Number(route.slice(4))) engine.input({ ...s.input, fire: false });
            const { camera } = fieldFrame(p, s.hero, s.columns * 16, look);
            const top = jungleTop(p, s.hero.y + s.hero.h) + (FIELD_HEIGHT - p.decorHeight) / (2 * WORLD_SCALE);
            const visible = (r: Rect) => {
                const x = (r.x - camera) * scale, y = (r.y - top) * scale;
                return x >= (touch ? 136 : 0) && x + r.w * scale <= width - (touch ? 88 : 0)
                    && y >= (x < 330 ? 80 : 0) && y + r.h * scale <= height;
            };
            const shots = s.shots.filter(a => !a.friendly);
            const threats = [...s.enemies, ...shots];
            for (const a of threats) {
                if (!visible(a)) { since.delete(a); continue; }
                if (!since.has(a)) since.set(a, frame ? frame * DT : -JUNGLE_PREVIEW_MS);
                if (a.kind === 'kamikaze' && a.y > 256) falling = true;
            }
            const previous = engine.hurt;
            for (const e of s.enemies) {
                if (e.kind !== 'turret' || e.clock < CHARGE_START || !visible(e)) charge.delete(e);
                else if (!charge.has(e)) charge.set(e, frame * DT);
            }
            engine.step(DT);
            look = jungleLook(look, s, DT, false);
            for (const shot of s.shots) {
                if (shot.friendly || launched.has(shot)) continue;
                launched.set(shot, (frame + 1) * DT);
                // Only credit the continuously visible charge at the actual firing point.
                const source = s.enemies.find(e => charge.has(e) && Math.hypot(e.x + 7 - shot.x - 2, e.y + 7 - shot.y - 2) < 2);
                if (source && visible(shot)) since.set(shot, charge.get(source) ?? Infinity);
            }
            const hit = engine.hurt;
            if (!hit || hit === previous || hit.cause === 'fall') continue;
            const danger = threats.find(a => a.x + a.w / 2 === hit.x && a.y + a.h / 2 === hit.y);
            if (!danger) throw new Error('Impact sans source');
            contacts.add(hit.cause);
            const impact = (frame + 1) * DT;
            minimum = Math.min(minimum, impact - (since.get(danger) ?? Infinity));
            if ('friendly' in danger) flight = Math.min(flight, impact - (launched.get(danger) ?? Infinity));
        }
        if (route === 'wait') expect(flight).toBeCloseTo(600);
        if (route === 'close') expect(flight).toBeCloseTo(50);
        if (route === 'record') expect(witness(engine)).toBe(replay.result);
    }
    expect(contacts).toEqual(new Set(['turret', 'shot']));
    expect(falling).toBe(true);
    expect(minimum).toBeGreaterThanOrEqual(700);
});
