import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { dailySeed, previousDay } from '../src/engines/shared/daily';

test('R09 local midnight in a fixed timezone and calendar arithmetic', () => {
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', `
        import { dayKey } from './src/engines/shared/daily.ts';
        console.log(dayKey(new Date('2027-01-01T04:59:00Z')), dayKey(new Date('2027-01-01T05:00:00Z')));
    `], { env: { ...process.env, TZ: 'America/New_York' }, encoding: 'utf8' });
    expect(output.trim()).toBe('20261231 20270101');
    expect(previousDay(20270101)).toBe(20261231);
    expect(previousDay(20280301)).toBe(20280229);
});
test('R10 FNV-1a is stable and salted by game', () => {
    expect(dailySeed('empilo', 20261203)).toBe(254224365);
    expect(dailySeed('empilo', 20261203)).not.toBe(dailySeed('sudoku', 20261203));
});
test('R12 daily code is offline', () => {
    expect(readFileSync('src/engines/shared/daily.ts', 'utf8')).not.toMatch(/fetch|XMLHttpRequest|navigator/);
});
