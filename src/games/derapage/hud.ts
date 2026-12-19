/** Floor of every text of the portrait touch HUD, in CSS pixels: the full HUD stays legible on a phone. */
export const PORTRAIT_FONT = 14;
/** Cumulative cup order of the five drivers, 1 = the player. */
export function cupOrder(order: readonly number[]): string {
    return order.map(id => String(id + 1)).join('›');
}
/** Portrait cup line: round, the player's cup points and, on one-column bands, the cumulative order. */
export function portraitCupBadge(round: number, points: number, order?: readonly number[]): string {
    return `COUPE ${String(round)}/4 · ${String(points)} pts${order ? ` · ${cupOrder(order)}` : ''}`;
}
