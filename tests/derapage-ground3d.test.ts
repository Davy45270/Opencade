import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engines/derapage/engine';
import { nearest } from '../src/engines/derapage/track';
import { clipNear, decodeDistance, encodeDistance, groundField, SDF_RANGE } from '../src/games/derapage/ground3d';
import { BEHIND, groundPolygon, projectPoint, setCameraHeight, CAMERA_HEIGHT } from '../src/games/derapage/view3d';

describe('sol 3D par champ de distance', () => {
    it('code la distance sur 16 bits, linéairement, à moins d’un millième d’unité près', () => {
        for (const d of [-SDF_RANGE, -7.3, -.01, 0, .004, 1.4, 12.5, SDF_RANGE]) {
            const [hi, lo] = encodeDistance(d);
            expect(Math.abs(decodeDistance(hi, lo) - d)).toBeLessThan(.001);
        }
        // Linear decoding: the mean of two codes decodes to the mean of the distances (bilinear filtering stays exact).
        const a = encodeDistance(-.37), b = encodeDistance(.81);
        expect(decodeDistance((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)).toBeCloseTo(.22, 3);
    });
    it('le champ donne la distance au bord de la route, celle des capsules jointes de la vue de dessus', () => {
        for (const level of [0, 1, 17, 26]) {
            const t = new Engine(level, 28).track, field = groundField(t, 256), texel = field.extent / field.size;
            for (let k = 0; k < 400; k++) {
                const i = (k * 7919) % (field.size * field.size), x = i % field.size, y = Math.floor(i / field.size);
                const world = { x: field.x + (x + .5) * texel, y: field.y + (y + .5) * texel };
                // Exhaustive oracle: the union of the capsules drawn by the top view, each segment at its own width.
                let exact = Infinity;
                t.points.forEach((a, j) => {
                    const b = t.points[(j + 1) % t.points.length] ?? a, dx = b.x - a.x, dy = b.y - a.y;
                    const u = Math.max(0, Math.min(1, ((world.x - a.x) * dx + (world.y - a.y) * dy) / (dx * dx + dy * dy)));
                    exact = Math.min(exact, Math.hypot(world.x - a.x - dx * u, world.y - a.y - dy * u) - (t.widths[j] ?? 16) / 2);
                });
                const expected = Math.max(-SDF_RANGE, Math.min(SDF_RANGE, exact));
                const stored = decodeDistance(field.data[i * 4] ?? 0, field.data[i * 4 + 1] ?? 0);
                expect(Math.abs(stored - expected)).toBeLessThan(.002);
                // Never farther from the road than the nearest centre-line segment says.
                const n = nearest(t, world);
                expect(stored).toBeLessThanOrEqual(Math.min(SDF_RANGE, n.distance - (t.widths[n.index] ?? 16) / 2) + .002);
            }
        }
    });
    it('un polygone au sol est coupé au plan proche au lieu de disparaître', () => {
        const camera = { x: 0, y: 0, angle: 0 };
        const square = [{ x: -10, y: -2 }, { x: 10, y: -2 }, { x: 10, y: 2 }, { x: -10, y: 2 }];
        expect(square.map(p => projectPoint(p, camera)).some(p => p === null)).toBe(true);
        const clipped = clipNear(square, p => p.x + BEHIND, 2);
        expect(clipped.length).toBe(4);
        expect(Math.min(...clipped.map(p => p.x))).toBeCloseTo(2 - BEHIND, 9);
        setCameraHeight(CAMERA_HEIGHT.shader);
        try {
            const screen = groundPolygon(square, camera);
            expect(screen).not.toBeNull();
            // Its near edge reaches the bottom of the view, below the player's kart (y ≈ 597).
            expect(Math.max(...(screen ?? []).map(p => p.y))).toBeGreaterThan(640);
        } finally { setCameraHeight(CAMERA_HEIGHT.graphics); }
    });
});
