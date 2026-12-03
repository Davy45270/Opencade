import { expect, test } from 'vitest';
import { Random } from '../src/engines/shared/random';
import { readRecords, writeRecords, recordWin, recordDaily, recordEndless, type Records } from '../src/shell/records';
import { readSave } from '../src/shell/storage';

const key = 'arcade-lab:empilo:records:v1';
const legacy = 'arcade-lab:empilo:v1';
const save = { unlocked: 7, best: 900 };
function memory(raw?: string) {
    const data = new Map<string, string>([[legacy, JSON.stringify(save)]]);
    if (raw !== undefined) data.set(key, raw);
    return { data, getItem: (id: string) => data.get(id) ?? null, setItem: (id: string, value: string) => { data.set(id, value); } };
}
const valid = { stars: 2, best: 42, won: true };
test.each([
    ['invalid JSON', '{', { levels: {} }],
    ['null', 'null', { levels: {} }],
    ['array', '[]', { levels: {} }],
    ['bad levels', '{"levels":[],"preset":"expert"}', { levels: {}, preset: 'expert' }],
    ['bad preset', JSON.stringify({ levels: { 0: valid }, preset: 3 }), { levels: { 0: valid } }],
    ['bad stars', JSON.stringify({ levels: { 0: { ...valid, stars: 4 } } }), { levels: { 0: { best: 42, won: true } } }],
    ['bad daily field', '{"daily":{"day":20261203,"best":"42","streak":2}}', { levels: {}, daily: { day: 20261203, streak: 2 } }],
])('R01 %s', (_name, raw, expected) => {
    expect(readRecords(memory(raw), 'empilo', save, 30)).toStrictEqual(expected);
});
test('R01 storage absent or throwing', () => {
    const fail = (): never => { throw new Error('Storage disabled'); };
    expect(readRecords({ getItem: fail, setItem: fail }, 'empilo', save, 30)).toEqual({ levels: {} });
    expect(readRecords(undefined, 'empilo', save, 30)).toEqual({ levels: {} });
    expect(() => { writeRecords({ getItem: fail, setItem: fail }, 'empilo', { levels: {} }); }).not.toThrow();
});
test('R02/R18 migration once, with the original save intact', () => {
    const storage = memory();
    const records = readRecords(storage, 'empilo', readSave(storage, 'empilo', 30), 30);
    expect(records).toEqual({ migratedFrom: 1, levels: Object.fromEntries(Array.from({ length: 6 }, (_, index) => [index, { stars: 0, best: 0, won: true }])) });
    expect(readRecords(storage, 'empilo', { ...save, unlocked: 10 }, 30)).toEqual(records);
    expect(readRecords(memory(), 'empilo', { ...save, unlocked: 30, cleared: 30 }, 30).levels[29]).toEqual({ stars: 0, best: 0, won: true });
    expect(readRecords(memory(), 'empilo', { ...save, unlocked: 30 }, 30).levels[29]).toBeUndefined();
    recordWin(records, 0, { stars: 3, value: 21, preset: 'expert' }, 'lower');
    writeRecords(storage, 'empilo', records);
    expect(readRecords(storage, 'empilo', save, 30).levels[0]).toEqual({ stars: 3, best: 21, won: true, preset: 'expert' });
    expect(storage.data.get(legacy)).toBe(JSON.stringify(save));
    expect(readSave(storage, 'empilo', 30)).toEqual(save);
});
test('R03 1 000 seeded sequences retain the strict optimum and maximum stars', () => {
    const random = new Random(456);
    for (let i = 0; i < 1000; i++) {
        const better = i % 2 ? 'higher' : 'lower';
        const records: Records = { levels: {} };
        const wins = Array.from({ length: 10 }, (_, j) => ({
            value: Math.floor(random.next() * 5), stars: Math.floor(random.next() * 3) + 1,
            preset: j % 2 ? 'expert' as const : 'normal' as const,
        }));
        for (const win of wins) recordWin(records, 0, win, better);
        const values = wins.map(win => win.value);
        const best = better === 'higher' ? Math.max(...values) : Math.min(...values);
        expect(records.levels[0]).toEqual({ best, stars: Math.max(...wins.map(win => win.stars)), won: true, preset: wins.find(win => win.value === best)?.preset });
    }
});
test('R08 Détente marks a win and preserves a rated win', () => {
    const records: Records = { levels: {} };
    const easy = { stars: 3, value: 100, preset: 'detente' as const };
    recordWin(records, 0, easy, 'higher');
    expect(records.levels[0]).toEqual({ won: true });
    recordWin(records, 0, { stars: 1, value: 5, preset: 'normal' }, 'higher');
    recordWin(records, 0, easy, 'higher');
    expect(records.levels[0]).toEqual({ won: true, stars: 1, best: 5, preset: 'normal' });
});
test('Daily results roll over independently of the consecutive wins', () => {
    const records: Records = { levels: {} };
    const win = { stars: 3, value: 100, won: true };
    recordDaily(records, 20261231, win);
    recordDaily(records, 20270101, { stars: 0, value: 20, won: false });
    expect(records.daily).toEqual({ day: 20270101, best: 20, stars: 0, streak: 1, lastDay: 20261231 });
    recordDaily(records, 20270101, win);
    recordDaily(records, 20270101, { stars: 1, value: 90, won: true });
    expect(records.daily).toEqual({ day: 20270101, best: 100, stars: 3, streak: 2, lastDay: 20270101 });
    recordDaily(records, 20270103, win);
    expect(records.daily?.streak).toBe(1);
});
test('Endless ranks depth before score and keeps the first tie', () => {
    const records: Records = { levels: {} };
    recordEndless(records, { depth: 3, value: 10, preset: 'normal' });
    recordEndless(records, { depth: 2, value: 100, preset: 'expert' });
    recordEndless(records, { depth: 3, value: 10, preset: 'expert' });
    expect(records.endless).toEqual({ depth: 3, best: 10, preset: 'normal' });
    recordEndless(records, { depth: 3, value: 11, preset: 'expert' });
    expect(records.endless).toEqual({ depth: 3, best: 11, preset: 'expert' });
    recordDaily(records, 20261203, { stars: 2, value: 42, won: true });
    const storage = memory();
    writeRecords(storage, 'empilo', records);
    expect(readRecords(storage, 'empilo', save, 30)).toStrictEqual(records);
});
