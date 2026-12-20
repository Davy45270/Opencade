import { expect, test, vi } from 'vitest';
import { Engine, STRATA, stratum, type Stratum } from '../src/engines/empilo/engine';
import { daily, marathon, PARS, stars, tune } from '../src/engines/empilo/replay';
import { Random } from '../src/engines/shared/random';
import { dailySeed, dayKey } from '../src/engines/shared/daily';
import { empiloPlacement } from './e2e/character-policy-3';
import { EmpiloScene } from '../src/games/empilo/scene';
import { readRecords } from '../src/shell/records';

vi.mock('phaser', () => ({ default: { Scene: class { key = 'mock'; } } }));
vi.mock('../src/shell/panels', () => ({ renderPanels: vi.fn() }));

// Calibrated branches of the campaign policy. Each case replays one fixed policy
// at seed 456 so the test measures the result without searching for a winning run.
const variations: Readonly<Record<number, number>> = { 7: 2, 9: 13, 13: 28, 17: 2, 22: 3, 28: 2 };
// The stratum families declare their cardinal literally, so that every instance can be counted;
// the guard below ties that count to STRATA.
const strata = Array.from({ length: 30 }, (_, level) => ({ number: level + 1, level, rules: stratum(level) }));

function play(level: number, rules: Stratum, variation: number, seed = 456): Engine {
    const engine = new Engine();
    engine.loadLevel(level, seed, rules);
    const random = new Random(variation);
    const delay = [500, 250, 750][Math.floor(variation / 2) % 3] ?? 500;
    if (variation % 2 === 1) engine.special();
    for (let piece = 0; piece < 100 && engine.status === 'playing'; piece++) {
        engine.step(delay);
        const position = empiloPlacement(engine.state, rules.conveyors, {
            gemWeight: rules.objective === 'gems' && variation >= 2 ? 8 : 2,
            placementBias: () => variation >= 2 ? (random.next() - .5) * 70 : 0,
        });
        if (!position) break;
        for (let i = 0; i < position.rotations; i++) engine.input('clockwise');
        while (engine.state.active.x !== position.x) {
            if (!engine.input(engine.state.active.x < position.x ? 'right' : 'left')) break;
        }
        engine.input('drop');
    }
    return engine;
}

test('the stratum families cover exactly the strata of the campaign', () => {
    expect(STRATA).toHaveLength(strata.length);
});

test('R06 Normal preserves all 30 strata and their initial snapshots', () => {
    STRATA.forEach((rules, level) => {
        expect(tune(rules, 'normal')).toStrictEqual(rules);
        const engine = new Engine();
        engine.loadLevel(level, 456, tune(rules, 'normal'));
        expect(engine.snapshot()).toStrictEqual(new Engine(level, 456).snapshot());
    });
});

test.each(strata)('R07 difficulty and Expert win on stratum $number', ({ number, level, rules: normal }) => {
    const easy = tune(normal, 'detente');
    const expert = tune(normal, 'expert');
    expect(easy.gravity).toBeCloseTo(normal.gravity * .7);
    expect(expert.gravity).toBeGreaterThan(normal.gravity);
    expect(easy.preview).toBe(Math.max(3, normal.preview));
    expect(expert.preview).toBeLessThanOrEqual(normal.preview);
    expect(expert.preview).toBeGreaterThanOrEqual(1);
    expect(easy.timeMs).toBeCloseTo(normal.timeMs * 1.3);
    if (normal.timeMs) expect(expert.timeMs).toBeLessThan(normal.timeMs);
    else expect(expert.timeMs).toBe(0);
    expect({ ...expert, gravity: normal.gravity, preview: normal.preview, timeMs: normal.timeMs }).toEqual(normal);
    expect(play(level, expert, variations[number] ?? 0).status).toBe('won');
});

test('R10 a year of deterministic daily challenges', () => {
    const snapshot = (day: number) => {
        const spec = daily(dailySeed('empilo', day));
        const engine = new Engine();
        engine.loadLevel(spec.level, spec.seed, spec.stratum);
        return engine.snapshot();
    };
    expect(snapshot(20261203)).toStrictEqual(snapshot(20261203));
    expect(snapshot(20261203)).not.toStrictEqual(snapshot(20261204));
    const pairs = new Set<string>();
    for (let offset = 0; offset < 365; offset++) {
        const seed = dailySeed('empilo', dayKey(new Date(2026, 0, offset + 1, 12)));
        const spec = daily(seed);
        expect(spec).toStrictEqual({ seed, level: seed % 30, stratum: stratum(seed % 30) });
        pairs.add(`${String(spec.level)}:${String(spec.seed)}`);
    }
    expect(pairs.size).toBeGreaterThanOrEqual(300);
});

test('R13 Marathon rotates the strata and caps the increasing gravity', () => {
    let previous = 0;
    for (let depth = 1; depth <= 200; depth++) {
        const spec = marathon(depth);
        const level = (depth - 1) % 30;
        expect(spec.level).toBe(level);
        expect(spec.stratum).toStrictEqual({ ...stratum(level), gravity: Math.min(8, 1 + .1 * depth), timeMs: 0 });
        expect(spec.stratum.gravity).toBeGreaterThanOrEqual(previous);
        expect(spec.stratum.gravity).toBeLessThanOrEqual(8);
        previous = spec.stratum.gravity;
    }
});

test.each(Array.from({ length: 10 }, (_, index) => index + 1))('R14 the campaign policy wins Marathon depth %i', depth => {
    const spec = marathon(depth);
    expect(play(spec.level, spec.stratum, depth === 9 ? 13 : 0, spec.seed).status).toBe('won');
});

test('Marathon persists each finished stratum before loading the next', () => {
    const scene = new EmpiloScene();
    const data = new Map<string, string>();
    const storage = {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
    };
    scene['storage'] = storage;
    const engine = scene['engine'];
    const loadLevel = vi.spyOn(engine, 'loadLevel');
    const saved = () => readRecords(storage, 'empilo', { unlocked: 1, best: 0 }, STRATA.length).endless;
    scene['startMarathon']();

    engine.state.score = 120;
    scene['finish']('won');
    expect(saved()).toEqual({ depth: 1, best: 120, preset: 'normal' });
    expect(storage.setItem.mock.invocationCallOrder[0]).toBeLessThan(loadLevel.mock.invocationCallOrder[1] ?? 0);

    engine.state.score = 80;
    scene['finish']('won');
    expect(saved()).toEqual({ depth: 2, best: 200, preset: 'normal' });
    expect(storage.setItem.mock.invocationCallOrder[1]).toBeLessThan(loadLevel.mock.invocationCallOrder[2] ?? 0);

    engine.state.score = 30;
    scene['finish']('lost');
    expect(saved()).toEqual({ depth: 3, best: 230, preset: 'normal' });
    expect(loadLevel).toHaveBeenCalledTimes(3);
});

test('one par per stratum', () => {
    expect(PARS).toHaveLength(STRATA.length);
});

test.each(strata)('Normal par and star thresholds for stratum $number', ({ number, level, rules }) => {
    const measured = play(level, tune(rules, 'normal'), variations[number] ?? 0);
    expect(measured.status).toBe('won');
    const par = Math.ceil((measured.state.locked ?? 0) * 11 / 10);
    expect(PARS[level]).toBe(par);
    const at = (moves: number) => stars({ level, moves, score: 0, ms: 0 });
    const second = Math.floor(par * 1.5);
    expect([at(par), at(par + 1), at(second), at(second + 1)]).toEqual([3, 2, 2, 1]);
});
