import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { DT, Engine, type Input, type State } from '../src/engines/ferraille/engine';
import { BLEED, FIELD_HEIGHT, fieldFrame, jungleLook, landscapeBodyScale, portraitBodyScale, ferraillePlan, paintedPlan, portraitArena, rangedDuel, WORLD_SCALE } from '../src/games/ferraille/plan';
import { hostileLift, shotLift } from '../src/games/ferraille/jungle';
import { witness } from './level-catalogue-ferraille-replay';

interface Tape { level: number; seed: number; special: boolean; commands: [number, Input][]; result: number }
const tapes = JSON.parse(readFileSync('tests/fixtures/ferraille-levels-103.json', 'utf8')) as Tape[];
const wins = tapes.filter(t => t.seed === 28 && !t.special);

// Count complete excursions between alternating local extrema. Do not join
// the two sides of a duel, or the end of one level to the next.
class Excursions {
    low = Infinity;
    high = 0;
    direction = 0;
    legs = 0;
    sample(z: number) {
        this.high = Math.max(this.high, z);
        this.low = Math.min(this.low, z);
        if (this.direction !== 1 && z > this.low * 1.1) {
            this.direction = 1;
            this.high = z;
            this.legs++;
        } else if (this.direction !== -1 && this.high > z * 1.1) {
            this.direction = -1;
            this.low = z;
            this.legs++;
        }
    }
}

const formats = [[390, 844], [412, 915], [844, 390], [915, 412], [568, 320], [667, 375]] as const;

function viewport(width: number, height: number, reduced: boolean) {
    const p = ferraillePlan(width, width > height ? height : height - 168, true);
    p.reducedMotion = reduced;
    return p;
}

function project(p: ReturnType<typeof viewport>, s: State, look: number) {
    const h = s.hero, b = s.boss;
    const top = p.overlay ? paintedPlan(p, true, 0, s, 3) : portraitArena(p, s, 3).top;
    const { camera } = fieldFrame(p, h, s.columns * 16, look);
    const scale = p.zoom * WORLD_SCALE, vertical = (p.vertical ?? WORLD_SCALE) * p.zoom;
    const row = (y: number) => p.field.h / 2 + ((256 - top) * WORLD_SCALE - FIELD_HEIGHT / 2) * p.zoom + (y - 256) * vertical;
    const body = Math.min(1 / 3, (p.overlay ? landscapeBodyScale(p) : portraitBodyScale(p)) * p.zoom);
    const head = row(h.y + h.h) - (s.vehicle ? 106 * p.zoom : 350 * body) - BLEED * p.zoom;
    const distance = b ? b.x - h.x : Infinity;
    let clip = -head;
    if (b && (distance <= (p.overlay ? 350 : 700) || rangedDuel(s))) {
        const centre = (b.x + b.w / 2 - camera) * scale;
        clip = Math.max(clip, centre + 72 * vertical - (p.overlay ? p.width - 88 : p.field.w),
            (p.overlay ? 136 : 0) - centre + 72 * vertical, -row(b.y), row(b.y + b.h) - p.field.h);
    }
    for (const actors of [s.enemies, s.shots]) for (const a of actors) {
        if (('friendly' in a && a.friendly) || Math.abs(a.x - h.x) > 60 || Math.abs(a.y - h.y) > 60) continue;
        if ('friendly' in a) {
            const lift = hostileLift(p, 3, s.vehicle ? 'boubou' : undefined);
            clip = Math.max(clip, shotLift(lift, p.vertical ?? WORLD_SCALE, a, h, 1 / (3 * p.zoom)) * p.zoom - row(a.y));
        }
        clip = Math.max(clip, (camera - a.x) * scale, (a.x + a.w - camera) * scale - p.field.w,
            -row(a.y), row(a.y + a.h) - p.field.h);
    }
    if (clip > 1e-6) throw new Error(JSON.stringify({ tick: s.ticks, clip, head, distance, width: p.width }));
    return { top, camera, x: (h.x - camera) * scale, height: body * 304, zoom: p.zoom };
}

it.each(formats)(
    'stabilise la caméra à 60 Hz sur les trente victoires en %i × %i', (width, height) => {
        expect(new Set(wins.map(t => t.level)).size).toBe(30);
        const landscape = width > height;

        for (const reduced of [false, true]) {
            let peak = 0, pan = 0, rise = 0, vertical = 0, shift = 0, lives = 0, standing = Infinity, smallest = Infinity;
            let frames = 0, trips = 0, drift = 0;
            for (const tape of wins) {
                const engine = new Engine();
                engine.loadLevel(tape.level, tape.seed);
                const s = engine.state, p = viewport(width, height, reduced);
                let look = 0, view = project(p, s, look), run = new Excursions();
                const initial = p.zoom;
                for (const [count, input] of tape.commands) {
                    engine.input(input);
                    for (let i = 0; i < count; i++) {
                        const z = p.zoom, x = p.anchor, v = p.vertical ?? WORLD_SCALE;
                        const before = s.lives;
                        engine.step(DT);
                        look = jungleLook(look, s, DT, reduced || before !== s.lives);
                        const next = project(p, s, look);
                        if (before !== s.lives) {
                            lives++;
                            expect(next).toEqual(project(viewport(width, height, reduced), s, look));
                        } else {
                            peak = Math.max(peak, Math.abs(p.zoom / z - 1));
                            pan = Math.max(pan, Math.abs(p.anchor - x));
                            shift = Math.max(shift, Math.abs(next.x - view.x));
                            rise = Math.max(rise, Math.abs(next.top - view.top));
                            vertical = Math.max(vertical, Math.abs((p.vertical ?? WORLD_SCALE) / v - 1));
                        }
                        view = next;
                        const distance = s.boss ? s.boss.x - s.hero.x : Infinity;
                        if (!s.vehicle && !s.crouched && s.grounded) smallest = Math.min(smallest, next.height);
                        if (!landscape && !p.arena) standing = Math.min(standing, next.height * 301 / 304);
                        // Retain the old boundaries, including the new lead-in.
                        if (distance >= (landscape ? 460 : 830)) {
                            frames++;
                            run.sample(p.zoom);
                            if (reduced || distance >= 1100) drift = Math.max(drift, Math.abs(p.zoom - initial));
                        } else if (run.high) {
                            trips += Math.floor(run.legs / 2);
                            run = new Excursions();
                        }
                    }
                }
                trips += Math.floor(run.legs / 2);
                expect(engine.status).toBe('won');
                expect(witness(engine)).toBe(tape.result);
            }
            expect(peak).toBeLessThanOrEqual(.01);
            expect(60_000 * trips / (frames * DT)).toBeLessThanOrEqual(2);
            expect(drift).toBe(0);
            expect(lives).toBeGreaterThan(0);
            if (!landscape) expect(standing).toBeGreaterThanOrEqual(56);
            expect(smallest).toBeGreaterThanOrEqual(landscape ? 46 : 55.09);
            expect(shift).toBeLessThanOrEqual(reduced ? 6 : 24);
            expect(vertical).toBeLessThanOrEqual(.01);
            expect(pan).toBeLessThanOrEqual(6.000001);
            expect(rise).toBeLessThanOrEqual(6.000001);
        }
    });

it.each(formats)('tourne en marche et en duel vers %i × %i, y compris avant le retour au contrôle', (width, height) => {
    let duels = 0, returns = 0, exceptions = 0;
    for (const tape of wins) {
        const engine = new Engine();
        engine.loadLevel(tape.level, tape.seed);
        const s = engine.state;
        let look = 0, p = viewport(height, width, false);
        let view = project(p, s, look);
        for (const [count, input] of tape.commands) {
            engine.input(input);
            for (let i = 0; i < count; i++) {
                const before = s.lives;
                engine.step(DT);
                const rotate = [375, 480, 721, 810, 879, 997, 1030].includes(s.ticks);
                look = jungleLook(look, s, DT, rotate || before !== s.lives);
                if (rotate) {
                    if (s.boss && (s.boss.x - s.hero.x < 350 || rangedDuel(s))) duels++;
                    p = p.width === width ? viewport(height, width, false) : viewport(width, height, false);
                }
                const next = project(p, s, look);
                if (before !== s.lives) {
                    returns++;
                    expect(next).toEqual(project({ ...p }, s, look));
                } else if (!rotate && Math.abs(next.zoom / view.zoom - 1) > .01) exceptions++;
                if (rotate) expect(project(p, s, look)).toEqual(next);
                view = next;
            }
        }
        expect(witness(engine)).toBe(tape.result);
    }
    expect(duels).toBeGreaterThan(0);
    expect(returns).toBeGreaterThan(0);
    expect(exceptions).toBe(0);
});

it.each(formats)('ouvre immédiatement le cadre si le cœur devient accessible à distance en %i × %i', (width, height) => {
    const engine = new Engine();
    engine.loadLevel(19, 28);
    const s = engine.state, b = s.boss;
    if (!b) throw new Error('Gardien absent');
    const p = viewport(width, height, false);
    s.hero.x = b.x - 699;
    b.exposed = false;
    const initial = project(p, s, 1);
    b.exposed = true;
    s.ticks++;
    const open = project(p, s, 1);
    expect(open.zoom).toBeLessThanOrEqual(initial.zoom);
    expect(open.zoom).toBe(project(viewport(width, height, false), s, 1).zoom);
    s.ticks++;
    expect(project(p, s, 1).zoom).toBe(open.zoom);
});
