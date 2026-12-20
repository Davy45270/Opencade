import { expect, test } from 'vitest';
import { createTrack } from '../src/engines/derapage/track';
import { layerPadding, roadBounds, type PlayView } from '../src/games/derapage/road';

// Play areas of the top view (scene units, camera on the player at x 180), measured on the screens of the grid:
// desktop 1280×800 at DPR 3 (canvas 3840×1896, zoom 2.9625, HUD band 60.76, scale 5.06), phone landscape 844×390 and
// phone portrait 390×844. The static road layer carries the textured ground: outside it only a flat fill is drawn.
const VIEWS: readonly (PlayView & { name: string })[] = [
    { name: 'desktop 1280×800', left: 180 - 1296 / 2, top: 60.76, scale: 5 * (3 / 2.9625) },
    { name: 'phone landscape 844×390', left: 180 - 1234 / 2, top: 96, scale: 5 * 1.64 },
    { name: 'phone portrait 390×844', left: 0, top: 96, scale: 15 },
];

test.each(VIEWS.flatMap(view => [false, true].map(rotating => ({ view, rotating }))))(
    'the textured ground covers the whole play area: $view.name, rotating $rotating', ({ view, rotating }) => {
        const uncovered = new Set<number>();
        for (let level = 0; level < 30; level++) {
            const t = createTrack(level);
            const box = roadBounds(t, layerPadding(view, true));
            const right = box.left + box.width / 5, bottom = box.top + box.height / 5;
            for (const centerY of rotating ? [466] : [368]) {
                const corners = [[view.left, view.top], [360 - view.left, view.top], [view.left, 640], [360 - view.left, 640]]
                    .map(([x, y]) => [((x ?? 0) - 180) / view.scale, ((y ?? 0) - centerY) / view.scale] as const);
                for (const p of t.points) for (let k = 0; k < (rotating ? 16 : 1); k++) {
                    const a = k * Math.PI / 8;
                    for (const [u, v] of corners) {
                        // inverse of the scene's camera rotation: screen offset back to the world
                        const x = p.x + u * Math.cos(a) + v * Math.sin(a), y = p.y - u * Math.sin(a) + v * Math.cos(a);
                        if (!(x >= box.left && x <= right && y >= box.top && y <= bottom)) uncovered.add(level + 1);
                    }
                }
            }
            // the baked canvas stays within what browsers allocate (resolution 5/3 at most)
            expect(Math.max(box.width, box.height) * 5 / 3).toBeLessThanOrEqual(16384);
        }
        expect([...uncovered], 'circuits whose ground leaves a flat band').toEqual([]);
    });

test('phones in portrait keep the layer they had: 80 world units of textured padding', () => {
    expect(layerPadding(VIEWS[2] as PlayView, true)).toBe(80);
});
