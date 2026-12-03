import { expect, test } from 'vitest';
import { replayView } from '../src/shell/replay-panel';
import type { ReplayDefinition } from '../src/shell/replay';

const definition: ReplayDefinition = {
    stars: () => 3,
    record: { metric: 'score', better: 'higher', label: 'points' },
    daily: () => ({ level: 0, seed: 0 }),
    endless: { level: depth => ({ level: depth - 1 }) },
};
const levels = Array.from({ length: 30 }, (_, index) => ({ name: `Strate ${String(index + 1)}` }));
test('R04 no replay declaration yields no decoration', () => {
    expect(replayView(undefined, levels, { levels: {} }, 20261203)).toBeUndefined();
});
test('R05 stars, accessible record, wins, Expert mark and marathon lock', () => {
    const records = { levels: { 0: { stars: 2, best: 12400, won: true, preset: 'expert' as const }, 1: { won: true, stars: 0, best: 0 } } };
    const view = replayView(definition, levels, records, 20261203);
    expect(view?.total).toBe('★ 2 / 90');
    expect(view?.levels[0]).toEqual({ text: '★★☆ · 12 400 points · E', ariaLabel: '1 · Strate 1, 2 étoiles sur 3, record 12 400 points, Expert' });
    expect(view?.levels[1]?.text).toBe('✓');
    expect(view?.levels[2]).toBeUndefined();
    expect(view?.endless).toEqual({ text: '∞ Marathon · après le niveau 10', disabled: true });
    expect(replayView(definition, levels, { levels: { 9: { won: true } } }, 20261203)?.endless).toEqual({ text: '∞ Marathon', disabled: false });
});
test('Daily display hides yesterday’s record and keeps the streak', () => {
    const records = { levels: {}, preset: 'expert' as const, daily: { day: 20261202, best: 42, stars: 2, streak: 1, lastDay: 20261202 } };
    expect(replayView(definition, levels, records, 20261202)?.daily).toBe('★ Défi du jour · record 42 points · série\u00a0: 1');
    const view = replayView(definition, levels, records, 20261203);
    expect(view?.daily).toBe('★ Défi du jour · série\u00a0: 1');
    expect(view?.preset).toBe('expert');
    expect(replayView(definition, levels, records, 20261204)?.daily).toBe('★ Défi du jour · série\u00a0: 0');
    expect(records.daily.streak).toBe(1);
});
