import { COLS, ROWS } from '../../engines/marmaille/engine';
import type { Shown } from '../zones';

/** Board geometry shared by the scene and the catalogue thumbnail. */
export const CELL = 18, FIELD_Y = 40;
export const FIELD = { x: 0, y: FIELD_Y, w: COLS * CELL, h: ROWS * CELL };
export const FIELD_BOTTOM = FIELD.y + FIELD.h;

/** Centred field at full width, with the whole area below the DOM HUD in the camera. */
export function portraitBoard(width: number, height: number, top: number): Shown | null {
    const zoom = width / FIELD.w, available = height - top;
    if (width <= 0 || width >= height || available < FIELD.h * zoom) return null;
    const h = available / zoom;
    return { view: { x: 0, y: top, w: width, h: available }, zone: { x: 0, y: FIELD.y - (h - FIELD.h) / 2, w: FIELD.w, h }, zoom };
}
