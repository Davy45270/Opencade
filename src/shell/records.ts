import { previousDay } from '../engines/shared/daily';
import type { Better, Preset } from './replay';
import { writeValue, type Save, type StoragePort } from './storage';

interface LevelRecord { stars?: number; best?: number; won?: boolean; preset?: Preset }
interface DailyRecord { day?: number; best?: number; stars?: number; streak?: number; lastDay?: number }
interface EndlessRecord { depth?: number; best?: number; preset?: Preset }

export interface Records {
    levels: Record<string, LevelRecord>;
    daily?: DailyRecord;
    endless?: EndlessRecord;
    preset?: Preset;
    migratedFrom?: 1;
}

const key = (id: string): string => `arcade-lab:${id}:records:v1`;
const object = (value: unknown): Record<string, unknown> | undefined =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const integer = (value: unknown): value is number => number(value) && Number.isSafeInteger(value);
const stars = (value: unknown): value is number => integer(value) && value <= 3;
const preset = (value: unknown): value is Preset => value === 'detente' || value === 'normal' || value === 'expert';
function day(value: unknown): value is number {
    if (!integer(value) || value < 10000101 || value > 99991231) return false;
    const date = new Date(Date.UTC(Math.floor(value / 10000), Math.floor(value / 100) % 100 - 1, value % 100));
    return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate() === value;
}

export function writeRecords(storage: StoragePort | undefined, id: string, records: Records): void {
    writeValue(storage, key(id), JSON.stringify(records));
}

export function readRecords(storage: StoragePort | undefined, id: string, save: Save, count: number): Records {
    const records: Records = { levels: {} };
    if (!storage) return records;
    try {
        const raw = storage.getItem(key(id));
        if (raw === null) {
            for (let level = 0; level < count; level++) {
                if (level < save.unlocked - 1 || (level === count - 1 && save.cleared === count)) {
                    records.levels[level] = { stars: 0, best: 0, won: true };
                }
            }
            records.migratedFrom = 1;
            writeRecords(storage, id, records);
            return records;
        }
        const data = object(JSON.parse(raw));
        if (!data) return records;
        for (const [index, rawLevel] of Object.entries(object(data.levels) ?? {})) {
            const level = object(rawLevel);
            if (!level || !/^(0|[1-9][0-9]*)$/.test(index) || Number(index) >= count) continue;
            const entry: LevelRecord = {};
            if (stars(level.stars)) entry.stars = level.stars;
            if (number(level.best)) entry.best = level.best;
            if (typeof level.won === 'boolean') entry.won = level.won;
            if (preset(level.preset)) entry.preset = level.preset;
            if (Object.keys(entry).length) records.levels[index] = entry;
        }
        const daily = object(data.daily);
        if (daily) {
            const entry: DailyRecord = {};
            if (day(daily.day)) entry.day = daily.day;
            if (number(daily.best)) entry.best = daily.best;
            if (stars(daily.stars)) entry.stars = daily.stars;
            if (integer(daily.streak)) entry.streak = daily.streak;
            if (day(daily.lastDay)) entry.lastDay = daily.lastDay;
            if (Object.keys(entry).length) records.daily = entry;
        }
        const endless = object(data.endless);
        if (endless) {
            const entry: EndlessRecord = {};
            if (integer(endless.depth) && endless.depth >= 1) entry.depth = endless.depth;
            if (number(endless.best)) entry.best = endless.best;
            if (preset(endless.preset)) entry.preset = endless.preset;
            if (Object.keys(entry).length) records.endless = entry;
        }
        if (preset(data.preset)) records.preset = data.preset;
        if (data.migratedFrom === 1) records.migratedFrom = 1;
    } catch { /* Storage or JSON is unavailable. */ }
    return records;
}

export function recordWin(records: Records, level: number, win: { stars: number; value: number; preset: Preset }, better: Better): void {
    const entry = records.levels[level] ?? {};
    records.levels[level] = entry;
    entry.won = true;
    if (win.preset === 'detente') return;
    if (entry.best === undefined || (entry.stars === 0 && entry.best === 0 && !entry.preset) ||
        (better === 'higher' ? win.value > entry.best : win.value < entry.best)) {
        entry.best = win.value;
        entry.preset = win.preset;
    }
    entry.stars = Math.max(entry.stars ?? 0, win.stars);
}

export function recordDaily(records: Records, date: number, result: { stars: number; value: number; won: boolean }): void {
    const previous = records.daily;
    const entry: DailyRecord = previous?.day === date ? previous : { day: date, streak: previous?.streak ?? 0 };
    if (previous?.lastDay !== undefined) entry.lastDay = previous.lastDay;
    entry.best = Math.max(entry.best ?? 0, result.value);
    entry.stars = Math.max(entry.stars ?? 0, result.stars);
    if (result.won && entry.lastDay !== date) {
        entry.streak = entry.lastDay === previousDay(date) ? (entry.streak ?? 0) + 1 : 1;
        entry.lastDay = date;
    }
    records.daily = entry;
}

export function recordEndless(records: Records, run: { depth: number; value: number; preset: Preset }): void {
    const depth = records.endless?.depth ?? 0;
    if (run.depth > depth || (run.depth === depth && run.value > (records.endless?.best ?? -Infinity))) {
        records.endless = { depth: run.depth, best: run.value, preset: run.preset };
    }
}
