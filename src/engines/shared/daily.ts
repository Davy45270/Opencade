export function dayKey(date: Date): number {
    return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

export function previousDay(day: number): number {
    // UTC here is only for calendar arithmetic, independent of local clock changes.
    const date = new Date(0);
    date.setUTCFullYear(Math.floor(day / 10000), Math.floor(day / 100) % 100 - 1, day % 100 - 1);
    return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}

export function dailySeed(gameId: string, day: number): number {
    let hash = 2166136261;
    for (const byte of new TextEncoder().encode(`${gameId}:${String(day).padStart(8, '0')}`)) {
        hash = Math.imul(hash ^ byte, 16777619);
    }
    return hash >>> 0;
}
