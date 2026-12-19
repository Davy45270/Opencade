import type { Track } from '../../engines/derapage/track';
import { sceneryTheme } from './scenery';
// David's horizons (06/11), one per cup: 1024×128 WebP, seamless left-right (the join is hidden behind a tree,
// a crystal or a plume of smoke). In the 3D view they fill the sky band, from under the HUD down to the horizon line,
// at their own proportions (116 px high on the desktop band, so one copy is 928 px wide there).
export const HORIZONS = ['urbaine', 'rapide', 'technique', 'ovales', 'nature', 'quais', 'falaises', 'slalom', 'bambou', 'feuilles', 'volcan'] as const;
export type Horizon = typeof HORIZONS[number];
export const HORIZON_FILE = { w: 1024, h: 128 } as const;
/** Sky band of the 3D view (from the top of the useful area to the horizon line). */
export const SKY = { top: 96, height: 116 } as const;
export const HORIZON_WIDTH = HORIZON_FILE.w * SKY.height / HORIZON_FILE.h;
/** Width of one copy of the drawing when it fills a sky band `height` high, at the drawing's own proportions. */
export const horizonWidth = (height: number): number => HORIZON_FILE.w * height / HORIZON_FILE.h;
/** One camera turn scrolls two copies: a heading always shows the same sky. */
export const HORIZON_TURN = 2 * HORIZON_WIDTH;
export const horizonTexture = (key: Horizon): string => `derapage-horizon-${key}`;
/** Horizon of a circuit: by the palette of its cup, the three kart circuits have their own. */
export function horizonOf(t: Track): Horizon {
    const kart = t.circuit.theme.kart;
    if (kart) return kart === 'bamboo' ? 'bambou' : kart === 'autumn' ? 'feuilles' : 'volcan';
    return HORIZONS[sceneryTheme(t)] ?? 'rapide';
}
/** Ground of a circuit: its horizon's, except the BMX track, packed dirt under a mountain sky. */
export type Ground = Horizon | 'bmx';
export function groundOf(t: Track): Ground {
    return t.circuit.family === 'bmx' ? 'bmx' : horizonOf(t);
}
/**
 * Screen x of the left copy, in [-width, 0): turning right (angle up) moves the sky left, like the world.
 * One turn always scrolls two copies, whatever their width.
 */
export function horizonLeft(angle: number, width: number = HORIZON_WIDTH): number {
    const x = (angle * 2 * width / (2 * Math.PI)) % width;
    return -(x < 0 ? x + width : x);
}
