import type Phaser from 'phaser';
import type { Shot } from '../../engines/ferraille/engine';
import { FIELD_HEIGHT, WORLD_SCALE, type FerraillePlan } from './plan';
import { VIEW } from './world-art';

export interface Controls { left: number; leftTop: number; right: number; rightTop: number }

/** Project in CSS pixels, then undo the camera transform for the foreground graphics. */
export function bombMarks(g: Phaser.GameObjects.Graphics, shots: readonly Shot[], p: FerraillePlan,
    camera: number, top: number, shake: { x: number; y: number }, controls?: Controls): void {
    const z = p.zoom;
    const origin = VIEW.worldTop + FIELD_HEIGHT / 2 - p.field.h / (2 * z) + shake.y;
    const floor = (VIEW.worldTop + (256 - top) * WORLD_SCALE - origin) * z;
    let left = 0, right = 0;
    for (const shot of shots) {
        if (shot.friendly || shot.kind !== 'bomb') continue;
        const projected = ((shot.x + shot.w / 2 - camera) * WORLD_SCALE - shake.x) * z;
        const side = projected < 0 ? -1 : projected > p.field.w ? 1 : 0;
        const x = side < 0 ? 13 : side > 0 ? p.field.w - 13 : projected;
        let bottom = Math.min(floor, p.field.h - 3);
        if (controls) {
            if (x - 13 <= controls.left) bottom = Math.min(bottom, controls.leftTop - 5);
            if (x + 13 >= controls.right) bottom = Math.min(bottom, controls.rightTop - 5);
        }
        // Separate simultaneous offscreen drops. Only a visible landing gets a downward point.
        if (side) bottom -= 24 * (side < 0 ? left++ : right++);
        const ceiling = p.overlay ? p.hud.y + 98 : 0;
        const cx = x / z + shake.x, cy = origin + (Math.max(ceiling + 23, bottom) - 11) / z;
        const unit = 1 / z;
        for (let pass = 0; pass < 2; pass++) {
            const r = (pass ? 7 : 11) * unit;
            g.fillStyle(pass ? 0xffec80 : 0x251427);
            if (side) {
                g.fillTriangle(cx + side * r, cy, cx - side * r, cy - r, cx - side * r, cy + r);
            } else {
                g.fillTriangle(cx, cy + r, cx - r, cy - r, cx + r, cy - r);
            }
        }
        if (!side) {
            g.fillStyle(0x251427);
            g.fillRect(cx - 1.5 * unit, cy - 6 * unit, 3 * unit, 5 * unit);
            g.fillCircle(cx, cy + 2 * unit, 1.5 * unit);
        }
    }
}
