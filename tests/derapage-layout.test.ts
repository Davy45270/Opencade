import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { createTrack } from '../src/engines/derapage/track';
import { layerPadding, roadBounds, RoadLayer, type PlayView } from '../src/games/derapage/road';

// The scene and its road layer, driven on the platform objects they really use: what is checked is the texture the
// layer bakes and the layout the scene picks, not the helpers they are built from.
vi.mock('phaser', () => ({ default: { Scene: class { key = 'mock'; } } }));
vi.mock('../src/shell/services', async importOriginal => ({
    ...await importOriginal<object>(),
    sound: { playEffect: () => undefined, stop: () => undefined },
}));
afterEach(() => { vi.unstubAllGlobals(); });

// Play areas of the top view (scene units), as in derapage-road-cover.test.ts: the desktop one reaches farther than
// the layer's own padding, the portrait phone one does not.
const VIEWS: readonly (PlayView & { name: string })[] = [
    { name: 'desktop 1280×800', left: 180 - 1296 / 2, top: 60.76, scale: 5 * (3 / 2.9625) },
    { name: 'phone landscape 844×390', left: 180 - 1234 / 2, top: 96, scale: 5 * 1.64 },
    { name: 'phone portrait 390×844', left: 0, top: 96, scale: 15 },
];

test.each(VIEWS)('the road layer bakes the whole ground the play area needs: $name', view => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const baked: [string, number, number][] = [], placed: number[][] = [];
    const brush: unknown = new Proxy({}, { get: (_target, method) => (...args: unknown[]) => {
        if (method === 'generateTexture') baked.push([args[0] as string, args[1] as number, args[2] as number]);
        return brush;
    } });
    const image = {
        setOrigin: () => image, setRotation: () => image, setVisible: () => image,
        setPosition: (x: number, y: number) => { placed.push([x, y]); return image; }, setScale: () => image, destroy: () => undefined,
    };
    const scene = { make: { graphics: () => brush }, add: { image: () => image }, textures: { exists: () => false, remove: () => undefined } };
    const layer = new RoadLayer(scene as never, () => undefined);
    for (const level of [0, 17, 26]) {
        const t = createTrack(level), project = (x: number, y: number) => ({ x: x * 2, y: y * 3 });
        baked.length = 0; placed.length = 0;
        layer.draw(t, project, 5, 0, false, false, false, view);
        const box = roadBounds(t, layerPadding(view, false));
        expect(baked, `circuit ${String(level + 1)}`).toEqual([['derapage-road', box.width, box.height]]);
        expect(placed.at(-1)).toEqual([box.left * 2, box.top * 3]);
    }
});

test('Dérapage switches to its landscape layout at the width where the stylesheet does', async () => {
    const css = readFileSync('src/style.css', 'utf8');
    const query = /@media \(pointer: coarse\) and \(orientation: landscape\) and \(width >= (\d+)px\)/.exec(css);
    if (!query?.[1]) throw new Error('requête paysage absente de style.css');
    const threshold = Number(query[1]);
    const { DerapageScene } = await import('../src/games/derapage/scene');
    for (const width of [threshold - 1, threshold, threshold + 40, 844]) {
        const height = 360;
        vi.stubGlobal('window', { innerWidth: width, innerHeight: height });
        const scene = Object.create(DerapageScene.prototype) as Record<string, unknown>;
        const camera = { setZoom: () => camera, setScroll: () => camera };
        Object.assign(scene, { game: { canvas: { width, height } }, scale: { zoom: 1 }, cameras: { main: camera } });
        (scene as unknown as { resizeView(): void }).resizeView();
        expect(scene.wideLandscape, `${String(width)}×${String(height)}`).toBe(width >= threshold);
    }
});
