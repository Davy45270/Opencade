import { deepStrictEqual } from 'node:assert/strict';
import { test, expect, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scene: class { key = 'mock'; } } }));
import { games } from '../src/games/all';
import { startThumbnail, type ThumbnailPorts } from '../src/shell/thumbnails';
import type { Thumbnail } from '../src/games/thumbnail';
import { useSurfaces } from '../src/games/thumbnail-art';
import { testSurfaces } from './raster-context';

// Shared prototype method: two recordings of the same drawing compare equal (no per-call closures).
class RecordedGradient {
    declare private readonly calls: unknown[];
    constructor(calls: unknown[]) { Object.defineProperty(this, 'calls', { value: calls, enumerable: false }); }
    addColorStop(...stop: unknown[]): void { this.calls.push(['addColorStop', ...stop]); }
}
function recording() {
    const calls: unknown[] = [];
    const context = new Proxy({}, {
        get: (_target, key) => (...args: unknown[]) => {
            calls.push([key, ...args]);
            // Gradient factories return a recordable gradient, like a real 2D context.
            if (typeof key === 'string' && key.startsWith('create') && key.endsWith('Gradient')) return new RecordedGradient(calls);
            return undefined;
        },
        set: (_target, key, value: unknown) => { calls.push([key, value]); return true; },
    }) as CanvasRenderingContext2D;
    return { calls, context };
}
test('V01 rendus déterministes de chaque jeu enregistré sur contexte 2D', () => {
    // The expected count comes from the registry: adding a game never means editing a number here.
    expect(games.length).toBeGreaterThan(0);
    expect(new Set(games.map(game => game.id)).size).toBe(games.length);
    for (const game of games) { expect(typeof game.thumbnail, game.id).toBe('function'); expect(typeof game.demo, game.id).toBe('function'); }
    // Baked layers go to test surfaces, as they go to canvases on the page: same code path.
    useSurfaces(testSurfaces());
    for (const game of games) {
        expect(game.demo(28)).toBeDefined();
        const a = game.thumbnail(28), b = game.thumbnail(28);
        const x = recording(), y = recording();
        for (let i = 0; i < 40; i++) { a.step(); b.step(); a.draw(x.context); b.draw(y.context); }
        expect(x.calls.length, game.id).toBeGreaterThan(100);
        deepStrictEqual(x.calls, y.calls, game.id);
    }
    useSurfaces(null);
});
for (const game of games) test(`V02 ${game.id} 2000 pas, évolution et redémarrages ordinaires`, () => {
    for (const status of ['won', 'lost']) {
        const demo = game.demo(28);
        demo.engine.status = status;
        demo.step();
        expect(demo.restarts, game.id).toBe(1);
        expect(demo.engine.status, game.id).toBe('playing');
    }
    const thumbnail = game.thumbnail(28), initial = thumbnail.read();
    thumbnail.step();
    expect(thumbnail.read(), game.id).not.toEqual(initial);
    for (let i = 1; i < 2000; i++) thumbnail.step();
    expect(thumbnail.restarts, game.id).toBeGreaterThan(0);
});
test('V03 horloge, intersection, arrière-plan, reduce et nettoyage', () => {
    const callbacks = new Map<number, (time: number) => void>();
    let next = 0, hidden = false, reduced = false;
    let intersection: (visible: boolean) => void = () => {};
    let visibility: () => void = () => {};
    let motion: () => void = () => {};
    const disposed = vi.fn();
    const request = vi.fn((cb: (time: number) => void) => { callbacks.set(++next, cb); return next; });
    const cancel = vi.fn((id: number) => { callbacks.delete(id); });
    const ports: ThumbnailPorts = {
        request, cancel,
        observe: (_canvas, cb) => { intersection = cb; return disposed; },
        visibility: cb => { visibility = cb; return disposed; },
        motion: cb => { motion = cb; return disposed; },
        hidden: () => hidden, reduced: () => reduced, ratio: 3,
    };
    const context = recording().context;
    const canvas = { getContext: () => context, width: 0, height: 0 } as unknown as HTMLCanvasElement;
    const draw = vi.fn(), step = vi.fn(), painted = vi.fn();
    const demo: Thumbnail = { draw, step, read: () => null, restarts: 0 };
    const controller = startThumbnail(canvas, demo, ports, painted);
    const tick = (time: number): void => { const batch = [...callbacks.values()]; callbacks.clear(); for (const cb of batch) cb(time); };
    expect(callbacks.size).toBe(0); expect(draw).not.toHaveBeenCalled();
    expect(canvas.width).toBe(320);
    intersection(true); tick(0); tick(30); tick(67);
    expect(draw).toHaveBeenCalledTimes(2);
    intersection(false); tick(100); expect(callbacks.size).toBe(0);
    intersection(true); hidden = true; visibility(); tick(200);
    expect(draw).toHaveBeenCalledTimes(2); expect(callbacks.size).toBe(0);
    hidden = false; visibility(); tick(300); expect(draw).toHaveBeenCalledTimes(3);
    // A queued frame can observe reduce before the media change notification.
    reduced = true;
    request.mockClear(); tick(400);
    expect(request).not.toHaveBeenCalled(); expect(callbacks.size).toBe(0);
    reduced = false; motion(); expect(callbacks.size).toBe(1);
    reduced = true; request.mockClear(); motion();
    expect(request).not.toHaveBeenCalled(); expect(callbacks.size).toBe(0);
    tick(500); expect(callbacks.size).toBe(0);
    controller.stop(); expect(disposed).toHaveBeenCalledTimes(3);
    intersection(true); visibility(); tick(600); expect(draw).toHaveBeenCalledTimes(3);
    const fixed = startThumbnail(canvas, demo, ports, painted);
    request.mockClear();
    intersection(true);
    expect(request).not.toHaveBeenCalled(); expect(callbacks.size).toBe(0);
    tick(800); visibility();
    expect(request).not.toHaveBeenCalled();
    expect(draw).toHaveBeenCalledTimes(4); expect(callbacks.size).toBe(0);
    reduced = false; motion();
    expect(callbacks.size).toBe(1);
    const pendingId = next;
    cancel.mockClear(); fixed.stop();
    expect(cancel).toHaveBeenCalledExactlyOnceWith(pendingId);
    expect(callbacks.size).toBe(0);
});

test('Ferraille garde la vignette classique hors ligne puis peint la même vignette au retour du réseau', async () => {
    const { readFileSync } = await import('node:fs');
    const network = { onLine: false };
    const request = vi.fn(() => new Response(readFileSync('public/ferraille/vignette.webp')));
    class Sheet {
        src = '';
        get complete() { return this.src.startsWith('data:image/webp;base64,'); }
        naturalWidth = 384;
    }
    vi.stubGlobal('navigator', network);
    vi.stubGlobal('Image', Sheet);
    vi.stubGlobal('fetch', request);
    useSurfaces(testSurfaces());
    try {
        const thumbnail = games.find(game => game.id === 'ferraille')?.thumbnail(28);
        if (!thumbnail) throw new Error('Vignette absente');
        const draw = () => {
            const { calls, context } = recording();
            thumbnail.draw(context);
            return calls;
        };
        const painted = (calls: unknown[]) => calls.some(call => Array.isArray(call) && call[0] === 'drawImage' && call[1] instanceof Sheet);
        const first = draw();
        expect(first.length).toBeGreaterThan(100);
        expect(painted(first)).toBe(false);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(painted(draw())).toBe(false);
        expect(request).not.toHaveBeenCalled();
        network.onLine = true;
        await expect.poll(() => painted(draw())).toBe(true);
        expect(request).toHaveBeenCalledTimes(1);
    } finally { useSurfaces(null); vi.unstubAllGlobals(); }
});
