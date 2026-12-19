import { TOP_LENGTH, TOP_FALLBACK } from '../src/games/derapage/kart-sprites';
import { expect, test } from 'vitest';
import { Engine, FIXED_MS } from '../src/engines/derapage/engine';
import { distance, nearest } from '../src/engines/derapage/track';
import { required } from '../src/engines/derapage/access';

test.each(Array.from({ length: 30 }, (_, i) => i))('grille en quinconce du circuit %i', level => {
    const { track, karts } = new Engine(level);
    // Rectangle enveloppant le plus large des cinq dessins (66 × 84).
    const length = 42 / 5, width = length * 66 / 84;
    let behind = 0;
    const ordered=[...karts].sort((a,b)=>nearest(track,b).along-nearest(track,a).along);
    if(Math.min(...track.widths)>=16) expect(ordered[2]?.id).toBe(0);
    for (const [slot,k] of ordered.entries()) {
        const c = Math.cos(k.angle), s = Math.sin(k.angle), n = nearest(track, k);
        expect(track.length - n.along - behind).toBeGreaterThanOrEqual(width);
        behind = track.length - n.along;
        const lateral = (k.x - n.x) * n.nx + (k.y - n.y) * n.ny;
        expect(lateral * (slot % 2 ? 1 : -1)).toBeGreaterThanOrEqual(width / 2);
        for (const x of [-length / 2, length / 2]) for (const y of [-width / 2, width / 2]) {
            const edge = nearest(track, { x: k.x + c*x - s*y, y: k.y + s*x + c*y });
            expect(edge.distance).toBeLessThan(required(track.widths[edge.index]) / 2);
            expect(edge.along).toBeGreaterThan(track.length / 2);
        }
        for (const other of karts.slice(0, k.id))
            expect(distance(k, other)).toBeGreaterThan(Math.hypot(length, width));
    }
});

test('longueur minimale en portrait 390 × 844, commandes de 144 px', () => {
    const zoom = (844 - 144) / 640;
    expect(TOP_LENGTH * zoom).toBeGreaterThanOrEqual(42 * zoom);
    expect(TOP_FALLBACK * zoom).toBeGreaterThanOrEqual(46 * zoom);
});

// Projection des deux demi-rectangles sur les quatre normales des côtés.
test.each(Array.from({ length: 30 }, (_, i) => i + 1))('silhouettes au départ du circuit %i', number => {
    const engine = new Engine(number - 1);
    const { karts } = engine;
    expect(karts).toHaveLength(5);
    // Le contrôle de chaussée ci-dessus porte sur les quatre coins à l’arrêt.
    // Pendant le départ, certains concurrents atteignent déjà un accélérateur.
    for (let frame = 0; frame <= 72; frame++) {
        if (frame) engine.advance(FIXED_MS);
        for (const a of karts) {
            for (const b of karts.slice(0, a.id)) {
                const axes = [a.angle, b.angle].flatMap(angle => [angle, angle + Math.PI / 2]);
                const clear = axes.some(axis => {
                    const radius = (angle: number) => 4.2 * Math.abs(Math.cos(angle-axis)) + 3.3 * Math.abs(Math.sin(angle-axis));
                    const gap = Math.abs((a.x-b.x)*Math.cos(axis) + (a.y-b.y)*Math.sin(axis));
                    return gap >= radius(a.angle) + radius(b.angle);
                });
                expect(clear, `karts ${String(a.id)} et ${String(b.id)} au pas ${String(frame)}`).toBe(true);
            }
        }
    }
});
