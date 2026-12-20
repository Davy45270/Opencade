import { test, expect, vi, beforeEach } from 'vitest';

// The Caisses scene, drawn on the platform objects it really drives: a camera that keeps the transform Phaser's
// `centerOn` and `setZoom` set, a HUD text that keeps the style `setFontSize` writes, and a scenery layer whose
// baked textures are recorded. The test hook's frame() is computed by the scene; these checks read what was applied.
vi.mock('phaser', () => ({ default: { Scene: class { key = 'mock'; } } }));
vi.mock('../src/shell/services', async importOriginal => ({
    ...await importOriginal<object>(),
    sound: { playEffect: () => undefined, stop: () => undefined },
}));

/** Phaser's camera transform: centerOn sets the scroll so (x, y) lies under the viewport's middle; zoom is about it. */
class Camera {
    zoom = 1; scrollX = 0; scrollY = 0;
    constructor(public width: number, public height: number) {}
    setZoom(zoom: number): this { this.zoom = zoom; return this; }
    centerOn(x: number, y: number): this { this.scrollX = x - this.width / 2; this.scrollY = y - this.height / 2; return this; }
    /** The world point shown at canvas pixel (px, py). */
    toWorld(px: number, py: number): { x: number; y: number } {
        return { x: this.scrollX + this.width / 2 + (px - this.width / 2) / this.zoom, y: this.scrollY + this.height / 2 + (py - this.height / 2) / this.zoom };
    }
}
/** Phaser's Text keeps its size in style.fontSize, a CSS length: setFontSize(18) stores '18px'. */
class Text {
    text = ''; x = 12; y = 20; style = { fontSize: '14px', wordWrapWidth: null as number | null };
    setFontSize(size: number | string): this { this.style.fontSize = typeof size === 'number' ? `${String(size)}px` : size; return this; }
    setPosition(x: number, y: number): this { this.x = x; this.y = y; return this; }
    setWordWrapWidth(width: number | null): this { this.style.wordWrapWidth = width; return this; }
    setText(text: string): this { this.text = text; return this; }
    setDepth(): this { return this; }
}
type Box = { x: number; y: number; width: number; height: number };
interface Drawn { framed: { zoom: number; world: Box; hud: Box; hudFontPx: number }; draw(): void }

let size = { width: 390, height: 844 };
const camera = new Camera(390, 844);
const baked: [number, number][] = [];

beforeEach(() => {
    baked.length = 0;
    const node = { classList: { contains: () => false } };
    vi.stubGlobal('document', { body: node, querySelector: () => null });
    vi.stubGlobal('window', {});
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
});

async function mount(): Promise<{ scene: Drawn; hud: Text }> {
    const { CaissesScene } = await import('../src/games/caisses/scene');
    const { WorkshopLayer } = await import('../src/games/caisses/art');
    const brush: unknown = new Proxy({}, { get: (_target, method) => (...args: unknown[]) => {
        if (method === 'generateTexture') baked.push([args[1] as number, args[2] as number]);
        return brush;
    } });
    const image: unknown = new Proxy({}, { get: () => () => image });
    const scene = new CaissesScene() as unknown as Record<string, unknown> & Drawn;
    const hud = new Text();
    Object.assign(scene, {
        add: { image: () => image }, make: { graphics: () => brush }, events: { once: () => undefined },
        textures: { exists: () => false, remove: () => undefined }, time: { now: 0 },
        scale: { get width() { return size.width; }, get height() { return size.height; }, refresh: () => undefined },
        cameras: { main: camera },
    });
    Object.assign(scene, { graphics: brush, top: brush, hud, scenery: new WorkshopLayer(scene as never) });
    return { scene, hud };
}
function resize(width: number, height: number): void {
    size = { width, height }; camera.width = width; camera.height = height;
}

test('Caisses portrait: the camera shows the 360×640 world exactly where frame() says, centred', async () => {
    for (const [width, height] of [[390, 844], [360, 740]] as const) {
        resize(width, height);
        const { scene } = await mount();
        scene.draw();
        const { world, zoom } = scene.framed;
        expect(camera.zoom).toBeCloseTo(zoom, 6);
        // The canvas corners of the world box show the world's corners: no shift, no crop.
        const topLeft = camera.toWorld(world.x, world.y), bottomRight = camera.toWorld(world.x + world.width, world.y + world.height);
        expect(topLeft.x).toBeCloseTo(0, 3); expect(topLeft.y).toBeCloseTo(0, 3);
        expect(bottomRight.x).toBeCloseTo(360, 3); expect(bottomRight.y).toBeCloseTo(640, 3);
        // The world's middle under the canvas middle.
        expect(camera.toWorld(width / 2, height / 2)).toEqual({ x: 180, y: 320 });
    }
});

test('Caisses HUD: the text object carries the size frame() reports, in landscape and back in portrait', async () => {
    resize(844, 390);
    const { scene, hud } = await mount();
    scene.draw();
    expect(scene.framed.zoom).toBe(1);
    expect(scene.framed.hudFontPx).toBeGreaterThanOrEqual(16);
    expect(hud.style.fontSize).toBe(`${String(scene.framed.hudFontPx)}px`);
    resize(1280, 800); scene.draw();
    expect(hud.style.fontSize).toBe(`${String(scene.framed.hudFontPx)}px`);
    // Portrait: 14 world px, scaled by the camera to the canvas size frame() reports.
    resize(390, 844); scene.draw();
    expect(hud.style.fontSize).toBe('14px');
    expect(Number.parseFloat(hud.style.fontSize) * camera.zoom).toBeCloseTo(scene.framed.hudFontPx, 6);
});

test('Caisses scenery: baked again at the new size when the canvas turns or resizes, not on an ordinary frame', async () => {
    resize(390, 844);
    const { scene } = await mount();
    scene.draw();
    expect(baked).toEqual([[360, 640]]);
    scene.draw();
    expect(baked, 'same board, same size: the scenery is kept').toHaveLength(1);
    resize(844, 390); scene.draw();
    expect(baked.at(-1), 'portrait to landscape').toEqual([844, 390]);
    resize(1280, 800); scene.draw();
    expect(baked.at(-1), 'landscape resized').toEqual([1280, 800]);
    resize(360, 740); scene.draw();
    expect(baked.at(-1), 'back to portrait').toEqual([360, 640]);
    expect(baked).toHaveLength(4);
});
