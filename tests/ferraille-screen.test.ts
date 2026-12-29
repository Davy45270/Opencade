import { createHash } from 'node:crypto';
import { resolveObjectURL } from 'node:buffer';
import { hashes } from './ferraille-manifest';
import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { JungleHud } from '../src/games/ferraille/jungle-hud';
import { ferraillePlan } from '../src/games/ferraille/plan';
import { FerrailleScene } from '../src/games/ferraille/scene';
import { DECOR_PARTS, decorFactor, decorTiles, decorWidth } from '../src/games/ferraille/world-art';

vi.mock('phaser', () => ({ default: { Scene: EventTarget, GameObjects: { Image: EventTarget } } }));
vi.mock('../src/shell/services', () => ({ device: { setFinished() {} }, sound: { playEffect() {}, stop() {} } }));
afterEach(() => { vi.unstubAllGlobals(); });

// Exercise the scene's draw calls and DOM listeners without a browser.
function screen(width = 740, height = 360, touch = true, dpr = 1, landscape = width > height) {
    const calls: [string, ...number[]][] = [], textures = new Set<string>();
    const events = new EventEmitter();
    const makePort = () => {
        const ignored = new Set<object>();
        const state = { ignored, visible: true, viewportHeight: 0, zoom: 1, text: '', draws: [] as typeof calls };
        const target = new Proxy(state, { get: (_, method: string) => {
            if (method in state) return Reflect.get(state, method) as unknown;
            if (method === 'ignore') return (entries: object | object[]) => {
                for (const item of [entries].flat()) ignored.add(item);
            };
            return (...args: number[]) => {
                calls.push([method, ...args]);
                if (method === 'generateTexture') textures.add(String(args[0]));
                if (method === 'setVisible') state.visible = Boolean(args[0]);
                if (method === 'setViewport') state.viewportHeight = Number(args[3]);
                if (method === 'setZoom') state.zoom = Number(args[0]);
                if (method === 'setText') state.text = String(args[0]);
                if (method === 'clear') state.draws.length = 0;
                if (method.startsWith('fill') || method === 'strokeRoundedRect') state.draws.push([method, ...args]);
                return target;
            };
        } });
        return target;
    };
    const port = makePort(), main = makePort(), band = makePort();
    const objects: (typeof port)[] = [];
    const add = () => {
        const object = makePort();
        objects.push(object);
        events.emit('addedtoscene', object);
        return object;
    };
    const overlay = { style: { setProperty() {} }, classList: { toggle() {} }, textContent: '' };
    const restart = new EventTarget(), levels = new EventTarget();
    const doc = Object.assign(new EventTarget(), {
        querySelector: (selector: string) => selector === '#restart' ? restart : selector === '#levels' ? levels : null, body: { classList: { add() {}, remove() {} } },
        createElement: () => Object.assign(new EventTarget(), { dataset: {}, append() {}, before() {}, remove() {}, setAttribute() {}, getContext: () => null }, overlay, { style: { setProperty() {} } }),
    });
    const media = (q: string) => ({ matches: q.includes('landscape') ? landscape : touch && q.includes('coarse') });
    vi.stubGlobal('window', Object.assign(new EventTarget(), { matchMedia: media, devicePixelRatio: dpr }));
    vi.stubGlobal('matchMedia', media);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('location', { search: '?test=1' });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '', fontSize: '16px' }));
    const scene = new FerrailleScene();
    let resize = () => {};
    const scale = { width, height, refresh() {}, off: vi.fn(), on: (_: string, callback: () => void) => { resize = callback; } };
    Object.assign(scene, { scale, cameras: { main, add: () => band }, events,
        game: { canvas: port, renderer: Object.assign(new EventEmitter(), { type: 2 }) }, textures: { exists: (key: string) => textures.has(key), remove: (key: string) => textures.delete(key) },
        add: { graphics: add, text: add, image: add }, make: { graphics: () => port } });
    scene.create();
    const hook = window.__FERRAILLE_TEST__;
    if (!hook) throw new Error('hook');
    calls.length = 0;
    hook.advance(0);
    return { scene, hook, calls, main, band, objects, restart, levels, textures, off: scale.off, resize: () => { scale.width++; resize(); } };
}

it.each([[390, 844], [844, 390], [1180, 820]])('isole le bandeau classique et cale le flash sur le terrain en %i × %i', (width, height) => {
    const { scene, hook, main, band, objects } = screen(width, height);
    const overlay = Reflect.get(scene, 'overlay') as HTMLElement;
    const portrait = width < height;
    for (const level of [5, 10, 15, 20, 25, 30, 1] as const) {
        if (level === 1) hook.loadLevel(0);
        else hook.duel(level);
        Reflect.set(scene, 'flash', 1);
        hook.advance(0);
        const hud = objects.filter(o => main.ignored.has(o));
        expect(hud).toHaveLength(3);
        expect(objects.every(o => main.ignored.has(o) !== band.ignored.has(o))).toBe(true);
        expect(band.visible).toBe(portrait);
        expect(overlay.hidden).toBe(portrait);
        if (portrait) {
            expect(hud.every(o => o.visible)).toBe(true);
            expect(hud.filter(o => o.text)).toHaveLength(2);
            const shapes = hud.flatMap(o => o.draws);
            expect(shapes.filter(([op]) => op === 'fillRoundedRect')).toHaveLength(1);
            expect(shapes.filter(([op]) => op === 'fillRect')).toHaveLength(level === 1 ? 2 : 4);
        } else {
            expect(overlay.textContent).toContain('Super-tir');
            expect(hud.flatMap(o => o.draws)).toHaveLength(0);
        }
        const frame = objects.flatMap(o => o.draws).find(([op, x]) => op === 'strokeRoundedRect' && x === 3);
        expect((Number(frame?.[3]) + 6) * main.zoom).toBeCloseTo(width);
        expect((Number(frame?.[4]) + 6) * main.zoom).toBeCloseTo(main.viewportHeight);
    }
});

it('découpe les six gardiens dans les cellules 4 à 9 à densité 4', () => {
    const { levels } = screen(390, 844, true, 4);
    const icons: string[] = [];
    const buttons = Array.from({ length: 30 }, () => ({ prepend(icon: HTMLElement) { icons.push(icon.style.cssText); } }));
    Object.assign(document, { querySelectorAll: () => buttons });
    levels.dispatchEvent(new Event('click'));
    expect(icons).toHaveLength(30);
    for (let i = 0; i < 6; i++) {
        const css = icons[i * 5 + 4];
        expect(css).toContain('width:32px;height:24px;background-size:320px 24px');
        expect(css).toContain('background-position:' + String(-32 * (4 + i)) + 'px 0');
    }
});

it('only row 16 has a surface beyond the left edge', () => {
    const { hook, calls } = screen();
    const colors: number[] = [];
    let color = 0;
    for (const [op, x, , w] of calls) {
        if (op === 'fillStyle') color = Number(x);
        if (op === 'fillRoundedRect' && x !== undefined && x < 0 && w === 40.6) colors.push(color);
    }
    const [, base, cap] = hook.rendering().palette;
    expect(colors.slice(0, 4)).toEqual([cap, base, base, base]);
});

it('short portrait retains the original flame and six pairs of sparks', () => {
    const { calls } = screen(405, 360, true, 1, false);
    expect(calls.filter(([op]) => op === 'fillTriangle' ).length).toBeGreaterThan(0);
    expect(calls.filter(([op, , y]) => op === 'fillTriangle' && y === 370)).toHaveLength(2);
    expect(calls.filter(([op, , y]) => op === 'fillTriangle' && y === 546)).toHaveLength(12);
});

it('desktop help overrides the last touch on a hybrid', () => {
    const css = readFileSync('src/style.css', 'utf8');
    expect(css).toMatch(/body\.ferraille\.playing #keyboard-help\s*\{ display: inline/);
    expect(css).toMatch(/body\.ferraille\.playing #touch-help\s*\{ display: none/);
});

it('repeats after resize wait for a fresh press', () => {
    const { hook, resize } = screen(1280, 700, false);
    const press = (repeat: boolean) => document.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowRight', repeat }));
    press(false);
    expect(hook.read().fingerInput.controls.x).toBe(1);
    resize();
    for (let i = 0; i < 4; i++) press(true);
    expect(hook.read().fingerInput.controls.x).toBe(0);
    document.dispatchEvent(Object.assign(new Event('keyup'), { code: 'ArrowRight' }));
    press(false);
    expect(hook.read().fingerInput.controls.x).toBe(1);
});

it('laisse au plus 104 px aux deux barres du bureau', () => {
    const css = readFileSync('src/style.css', 'utf8');
    const top = /body\.ferraille\.playing #topbar \{ flex: 0 0 (\d+)px/.exec(css), menu = /body\.ferraille\.playing #game-menu \{[^}]*flex: 0 0 (\d+)px/.exec(css);
    expect(Number(top?.[1]) + Number(menu?.[1])).toBeLessThanOrEqual(104);
});

it('distingue le décor de secours en portrait et en plein écran à même densité', () => {
    const wide = screen(1024, 768, true, 1), first = [...wide.textures].filter(k => k.startsWith('ferraille-118'));
    const decor = Reflect.get(wide.scene, 'decor') as { prepare: (theme: string, wide: boolean, zoom: number, dpr: number) => string[] };
    const portrait = decor.prepare('factory', false, .5, 1), full = decor.prepare('factory', true, .5, 1);
    expect(first).toHaveLength(6);
    expect(full).not.toEqual(portrait);
});

it('donne au moteur le même nombre de pas quel que soit le découpage du départ', async () => {
    const run = async (parts: number) => {
        const { hook } = paintedScreen();
        hook.loadLevel(0);
        key('KeyX');
        await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); });
        for (let i = 0; i < parts; i++) hook.advance(1000 / parts);
        return hook.read().ticks;
    };
    const ticks = [await run(1), await run(4), await run(100)];
    expect(Math.max(...ticks) - Math.min(...ticks)).toBe(0);
    expect(ticks[0]).toBeGreaterThan(20);
});

it('one theme at a time, scaled to the display', () => {
    const { hook, textures } = screen(1024, 768, true, 2);
    expect(hook.bake().textures).toBe(6);
    hook.loadLevel(13);
    hook.advance(0);
    expect(hook.bake().textures).toBe(12);
    expect([...textures].filter(k => k.startsWith('ferraille-118'))).toHaveLength(6);
});

it('garde le décor de secours tant que les dessins peints manquent, puis le libère', async () => {
    const { hook, remove, addAtlas, textures } = paintedScreen();
    const baked = () => [...textures].filter(k => k.startsWith('ferraille-118'));
    const read = fetch;
    vi.stubGlobal('fetch', () => new Response(null, { status: 404 }));
    const keys = baked();
    expect(keys).toHaveLength(6);
    for (let i = 0; i < 2; i++) {
        hook.loadLevel(0, 28);
        await new Promise(resolve => { setTimeout(resolve, 20); });
        hook.advance(0);
        expect(baked()).toEqual(keys);
    }
    expect(remove.mock.calls.some(([key]) => key.startsWith('ferraille-118'))).toBe(false);
    vi.stubGlobal('fetch', read);
    hook.loadLevel(0, 28);
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalled(); });
    await vi.waitFor(() => { expect(baked()).toHaveLength(0); });
});

it('ne dépasse jamais deux fois la taille du coureur, au chargement comme au catalogue', () => {
    const css = readFileSync('src/style.css', 'utf8');
    expect(css).toMatch(/painted-runner \{\s*width: 64px; height: 64px; background-size: 400% 800%/);
    expect(css).toMatch(/min-resolution: 3\.01dppx\) \{ body\.ferraille \.painted-runner \{ width: 48px; height: 48px; \}/);
});

it.each([[740, 360, 1, 1], [740, 360, 3, 2], [1180, 820, 1, 2], [390, 724, 3, 1]])('density %i × %i at DPR %i', (w, h, dpr, expected) => {
    const { textures } = screen(w, h, true, dpr);
    expect([...textures].some(key => key.endsWith(`@${String(expected)}x`))).toBe(true);
});

it('compact HUD shows a single discovery, with no empty lines', () => {
    const { hook } = screen();
    const text = hook.hudText();
    expect(text.split('Le quai roulant')).toHaveLength(2);
    expect(text).not.toMatch(/\n\s*\n/);
    expect(hook.layout().hud.width).toBeLessThanOrEqual(340);
});

it('camera projection is available independently of layout', () => {
    const { scene, hook } = screen();
    const worldView = { x: 10, y: 30, width: 370, height: 180 };
    const actor = { x: 80, y: 100, width: 148, height: 126 };
    const image = Object.assign(new EventTarget(), { visible: true, texture: { key: 'test-vehicles-left' }, getBounds: () => actor });
    Object.assign(scene, { children: { list: [image] }, cameras: { main: { ...worldView, zoom: 2, worldView } } });
    expect(hook.projection()).toMatchObject({ worldView, viewport: worldView, zoom: 2, actor });
});

it.each([14, 24])('guardian %i actually fires in the showcase', level => {
    const { hook } = screen();
    document.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowLeft', repeat: false }));
    hook.loadLevel(level, 460);
    hook.scenario('showcase');
    hook.inspect({ bossClock: 590, shield: true });
    hook.advance(17);
    expect(hook.hudText()).toContain('BOUCLIER');
    expect(hook.read().shots.filter(p => !p.friendly)).toHaveLength(level === 14 ? 3 : 2);
});

function paintedScreen(dpr = 1, width = 844, height = 390, touch = true) {
    const { scene, hook, calls, off, resize, textures, restart, main, band, objects } = screen(width, height, touch, dpr);
    const overlay = Reflect.get(scene, 'overlay') as HTMLElement;
    Object.assign(overlay, { replaceChildren() {}, classList: { add() {}, remove() {}, toggle() {} } });
    vi.stubGlobal('Image', class {
        naturalWidth = 2048;
        naturalHeight = 2048;
        removeAttribute() {}
        decode() { return Promise.resolve(); }
    });
    vi.stubGlobal('fetch', (file: string) => new Response(readFileSync('public/' + file)));
    const addAtlas = vi.fn().mockReturnValue({}), remove = vi.fn((key: string) => textures.delete(key));
    Object.assign(scene.textures, { addAtlas, remove });
    return { scene, hook, calls, main, band, objects, addAtlas, remove, off, resize, textures, restart };
}

it.each([[390, 844, 304], [844, 390, 800]])('éclair peint en %i × %i à x = %i', async (width, height, heroX) => {
    const { hook, main, objects, addAtlas } = paintedScreen(3, width, height);
    hook.loadLevel(0, 28);
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalled(); });
    key('ArrowRight');
    hook.advance(500);
    hook.inspect({ heroX });
    hook.advance(17);
    expect(hook.read().score).toBe(heroX === 304 ? 25 : 50);
    const frame = () => objects.filter(o => o.visible && !main.ignored.has(o)).flatMap(o => o.draws)
        .find(([op, x]) => op === 'strokeRoundedRect' && x === 3);
    const border = frame();
    expect((Number(border?.[3]) + 6) * main.zoom).toBeCloseTo(width);
    expect((Number(border?.[4]) + 6) * main.zoom).toBeCloseTo(main.viewportHeight);
    expect(Number(border?.[2]) - 3).toBeCloseTo(112 + (528 - main.viewportHeight / main.zoom) / 2);
    const media = window.matchMedia;
    window.matchMedia = q => q.includes('reduced-motion') ? { matches: true } as MediaQueryList : media(q);
    hook.advance(0);
    expect(frame()).toBeUndefined();
    window.matchMedia = media;
    hook.advance(300);
    expect(frame()).toBeUndefined();
});

it.each([5, 10, 15, 20, 25, 30] as const)('capture le combat vivant du niveau %i après une avance manuelle', async level => {
    const { scene, hook, calls, addAtlas } = paintedScreen();
    hook.duel(level);
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalledTimes(7); });
    const actions = new Set<string>();
    for (let frame = 0; frame < 600 && hook.duelFrame().elapsed < 965; frame++) {
        calls.length = 0;
        scene.update(frame * 17, 17);
        actions.add(hook.duelFrame().action ?? '');
    }
    expect(hook.read().status).toBe('won');
    expect(hook.duelFrame().elapsed).toBeGreaterThanOrEqual(965);
    expect(actions).toEqual(new Set(['idle', 'warning', 'attack', 'hit', 'plates', 'destruction']));
});

it('attend les pages du 14, remplace le rendu classique puis libère les images au 16', async () => {
    const { hook, calls, addAtlas, remove } = paintedScreen();
    hook.loadLevel(13);
    hook.advance(100);
    expect(hook.read().ticks).toBe(0);
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalledTimes(6); });
    calls.length = 0;
    hook.advance(0);
    expect(calls.some(([op, , frame]) => op === 'setTexture' && String(frame) === 'tourelle-repos')).toBe(true);
    expect(calls.some(([op]) => op === 'fillRoundedRect')).toBe(false);
    document.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowRight', repeat: false }));
    hook.advance(200);
    expect(hook.read().ticks).toBe(0);
    hook.advance(50);
    expect(hook.read().ticks).toBeGreaterThan(0);
    hook.loadLevel(15);
    for (let i = 0; i < 3; i++) expect(remove).toHaveBeenCalledWith('ferraille-lot1/atlas' + String(i));
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalledTimes(12); });
    expect(calls.some(([op, , frame]) => op === 'setTexture' && String(frame) === 'n3-horizon')).toBe(true);
});

it('repeats the backdrop without gaps at one scale for both axes', () => {
    for (const scale of [1, 1.225, 2.4]) for (const camera of [-90, 0, 733.5]) for (let part = 0; part < DECOR_PARTS; part++) {
        const edges = decorTiles(part, camera, 900, 40, scale), width = decorWidth(part) * scale;
        const first = edges[0] ?? NaN, last = edges.at(-1) ?? NaN;
        expect(first).toBeLessThanOrEqual(-40 + 1e-6);
        expect(last + width).toBeGreaterThanOrEqual(940 - 1e-6);
        edges.forEach((edge, i) => { expect(edge).toBeCloseTo(first + i * width); });
        // A plate and the animation drawn in it share the same parallax offset.
        const offset = (first / scale + camera * decorFactor(part)) / decorWidth(part);
        expect(offset).toBeCloseTo(Math.round(offset));
    }
});

it.each([15, 30])('dessine trois avertissements au premier pas du largage au niveau %i', async level => {
    const { hook, calls, addAtlas } = paintedScreen();
    document.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowRight', repeat: false }));
    hook.loadLevel(level - 1, 28);
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalledTimes(7); });
    hook.scenario('showcase');
    hook.inspect({ bossClock: 590, bossHp: 1, shield: true });
    hook.advance(200);
    for (let i = 0; i < 2 && !hook.read().ticks; i++) {
        calls.length = 0;
        hook.advance(17);
    }
    expect(hook.read().ticks).toBe(1);
    expect(hook.read().shots.filter(p => p.kind === 'bomb')).toHaveLength(3);
    const signs = calls.filter(([op, color]) => op === 'fillStyle' && color === 0xffec80);
    expect(signs).toHaveLength(3);
});

it('réserve le décor classique au repli et le libère avant le retour aux peintures', async () => {
    const { hook, calls, addAtlas, remove } = paintedScreen();
    const read = fetch;
    calls.length = 0;
    vi.stubGlobal('fetch', (file: string) => file.endsWith('/nuit.json') ? new Response(null, { status: 404 }) : read(file));
    hook.loadLevel(29);
    await vi.waitFor(() => { expect(calls.some(([op]) => op === 'fillRoundedRect')).toBe(true); });
    expect(addAtlas).not.toHaveBeenCalled();
    vi.stubGlobal('fetch', read);
    remove.mockClear();
    hook.loadLevel(29);
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalledTimes(7); });
    expect(hook.mode()).toBe('painted');
    expect(remove.mock.invocationCallOrder.every(i => i < (addAtlas.mock.invocationCallOrder[0] ?? 0))).toBe(true);
    expect(hook.bake().textures).toBe(0);
    expect(remove.mock.calls.filter(([key]) => key.startsWith('arcade-vector-'))).toHaveLength(44 + 1 + Object.keys((await import('../src/characters/arcade-art')).emblems).length);
});

it('anime le compagnon du catalogue sans charger un atlas de niveau', async () => {
    const sources: string[] = [];
    vi.stubGlobal('fetch', vi.fn((file: string) => new Response(readFileSync('public/' + file))));
    vi.stubGlobal('Image', class {
        complete = true;
        naturalWidth = 384;
        set src(file: string) { sources.push(file); }
    });
    const { createThumbnail } = await import('../src/games/ferraille/thumbnail');
    const demo = createThumbnail();
    const drawImage = vi.fn(), canvas = { drawImage, fillRect: vi.fn() };
    for (let i = 0; i < 10; i++) {
        demo.step();
        demo.draw(canvas as unknown as CanvasRenderingContext2D);
    }
    await vi.waitFor(() => { expect(sources).toHaveLength(1); });
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual(['./ferraille/vignette.webp']);
    expect(sources[0]).toBe('data:image/webp;base64,' + readFileSync('public/ferraille/vignette.webp', 'base64'));
    expect(drawImage.mock.calls.some(([, , y]) => y === 480)).toBe(true);
    expect(drawImage.mock.calls.some(([, , y]) => typeof y === 'number' && y < 480)).toBe(true);
    const soles: number[] = [];
    for (const dpr of [1, 3, 4]) {
        vi.stubGlobal('devicePixelRatio', dpr);
        drawImage.mockClear();
        demo.draw(canvas as unknown as CanvasRenderingContext2D);
        const runner = drawImage.mock.calls.find(([, , y]) => typeof y === 'number' && y < 480);
        expect(Number(runner?.[7])).toBeGreaterThanOrEqual(48);
        expect(Number(runner?.[7]) * dpr).toBeLessThanOrEqual(2 * 96);
        soles.push(Number(runner?.[6]) + Number(runner?.[8]) * 86 / 96);
    }
    expect(soles[2]).toBeCloseTo(soles[0] ?? NaN);
});

it.each([[390, 844], [844, 390]])('masque tout le terrain dès le chargement à %i × %i', async (width, height) => {
    const { hook, scene, main, band, objects, restart, resize } = paintedScreen(1, width, height);
    const visible = () => objects.filter(object => object.visible &&
        [main, band].some(camera => camera.visible && !camera.ignored.has(object)));
    expect(visible().length).toBeGreaterThan(0);
    hook.loadLevel(24);
    expect(visible()).toHaveLength(0);
    restart.dispatchEvent(new Event('click'));
    resize();
    expect(visible()).toHaveLength(0);
    await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); });
    hook.loadLevel(29);
    scene.events.emit('render');
    expect(visible()).toHaveLength(0);
    const cover = Reflect.get(scene, 'loadingCover') as HTMLElement;
    expect(cover.dataset.theme).toBe('night');
    expect(cover.hidden).toBe(false);
    await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); });
    expect(cover.hidden).toBe(false);
    scene.events.emit('render');
    expect(cover.hidden).toBe(true);
    expect(visible().length).toBeGreaterThan(0);
});

it('diffère la course de 300 ms, suit les pages décodées et annule une attente remplacée', async () => {
    vi.useFakeTimers();
    try {
        const { hook, scene, addAtlas } = paintedScreen();
        // Keep hashing on the fake clock too.
        vi.stubGlobal('crypto', { subtle: { digest: (_: string, bytes: ArrayBuffer) =>
            Promise.resolve(createHash('sha256').update(new Uint8Array(bytes)).digest()) } });
        const hud = Reflect.get(scene, 'overlay') as HTMLElement;
        const replace = vi.spyOn(hud, 'replaceChildren');
        const read = fetch;
        const gate = Promise.withResolvers<Response>();
        vi.stubGlobal('fetch', (file: string) => file.endsWith('/reacteur.json') ? gate.promise : read(file));
        hook.loadLevel(29);
        await vi.advanceTimersByTimeAsync(299);
        expect(hud.hidden).toBe(true);
        expect(replace).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(hud.hidden).toBe(false);
        const children = replace.mock.calls.at(-1);
        expect(children?.[0]).toMatchObject({ className: 'painted-runner' });
        expect((children?.[0] as HTMLElement | undefined)?.style.transform || 'none').toBe('none');
        expect(children?.[1]).toMatchObject({ value: 6 / 7 });
        expect(children?.[3]).toBe('Chargement…');
        hook.loadLevel(29);
        await vi.advanceTimersByTimeAsync(100);
        hook.loadLevel(4);
        await vi.advanceTimersByTimeAsync(400);
        expect(addAtlas).toHaveBeenCalledTimes(7);
        expect(replace.mock.calls.filter(args => args[3] === 'Chargement…')).toHaveLength(1);
        gate.resolve(new Response(null, { status: 404 }));
        await vi.advanceTimersByTimeAsync(0);
        expect(replace.mock.calls.at(-1)?.[0]).toMatchObject({ className: 'painted-strip' });
    } finally { vi.useRealTimers(); }
});

const formats = [[390, 676], [412, 747], [915, 412], [568, 320], [667, 375], [844, 390]] as const;
it.each([1, 1.5, 2, 2.5, 3, 3.5, 4])('rend le bandeau du Réacteur à densité %i', async dpr => {
    const { scene, hook } = paintedScreen(dpr);
    const hud = Reflect.get(scene, 'overlay') as HTMLElement;
    const replace = vi.spyOn(hud, 'replaceChildren');
    const slots: HTMLElement[] = [];
    Object.assign(document, { createElement: () => ({
        style: {}, dataset: {}, setAttribute() {}, append(child: HTMLElement) { slots.push(child); },
    }) });
    hook.loadLevel(29);
    await vi.waitFor(() => { expect(slots.length).toBeGreaterThan(10); }, { timeout: 3000 });
    const panel = replace.mock.calls.at(-1)?.[0] as HTMLElement;
    const painted = Reflect.get(scene, 'paintedHud') as JungleHud;
    expect(slots.slice(-8).map(slot => slot.dataset.frame).join('')).toBe('30000000');
    for (const [w, h] of formats) {
        painted.layout(ferraillePlan(w, h, true));
        const width = parseFloat(panel.style.width);
        if (w === 844) expect(width).toBe(Math.min(315, 900 / dpr));
        if (w < h) {
            const line = replace.mock.calls.at(-1)?.[1] as HTMLElement;
            const text = 3 * parseFloat(line.style.lineHeight) + 2 * parseFloat(line.style.paddingBlock);
            expect(width * 156 / 900 + text + 10).toBeLessThanOrEqual((w - 60) * 112 / 360 + .001);
        }
        expect(parseFloat(hud.style.fontSize)).toBeGreaterThanOrEqual(16);
        for (const ammo of [176, 180, 99, 44, 144, 100]) {
            const points = ammo === 144 ? 444444 : 0;
            hook.inspect({ weapon: 'flame', ammo, score: points });
            const digits = slots.filter(slot => !slot.hidden).slice(-6 - String(ammo).length, -6);
            expect(digits.map(slot => slot.dataset.frame).join('')).toBe(String(ammo));
            const score = slots.filter(slot => !slot.hidden).slice(-6);
            expect(score.map(slot => slot.dataset.frame).join('')).toBe(String(points).padStart(6, '0'));
            let right = 420;
            for (const digit of [...digits, ...score]) {
                const center = parseFloat(digit.style.left) * 9, half = parseFloat(digit.style.width) * 4.5;
                expect(center - half).toBeGreaterThan(right);
                right = center + half;
                expect(right).toBeLessThan(score.includes(digit) ? 900 : 570);
                expect(2 * half * width / 900).toBeGreaterThan(8);
                expect(parseFloat(digit.style.height) * width * 156 / 90000 * 94 / 96).toBeGreaterThanOrEqual(16);
            }
        }
    }
    const width = parseFloat(panel.style.width);
    for (const slot of slots) {
        const name = slot.dataset.frame;
        if (!name) throw new Error('Icône absente');
        const blob = resolveObjectURL(slot.style.backgroundImage.slice(5, -2));
        if (!blob) throw new Error('URL libérée');
        const hash = createHash('sha256').update(await blob.bytes()).digest('hex');
        const page = [1, 2].find(i => hashes['ferraille/lot1/atlas' + String(i) + '.webp'] === hash);
        if (!page) throw new Error('Atlas incorrect');
        const atlas = JSON.parse(readFileSync('public/ferraille/lot1/atlas' + String(page) + '.json', 'utf8')) as
            { frames: Record<string, { frame: { w: number; h: number } }> };
        const frame = atlas.frames[name]?.frame;
        if (!frame) throw new Error(name);
        expect(parseFloat(slot.style.width) * width * dpr / 100).toBeLessThanOrEqual(frame.w);
        expect(parseFloat(slot.style.height) * width * 156 / 900 * dpr / 100).toBeLessThanOrEqual(frame.h);
    }
});

it.each(['shutdown', 'destroy'])('libère la scène peinte une seule fois à la réception de %s', async event => {
    const { scene, hook, addAtlas, remove, off } = paintedScreen();
    hook.loadLevel(29);
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalledTimes(7); });
    remove.mockClear();
    scene.events.emit(event);
    expect(scene.events.listenerCount('shutdown')).toBe(0);
    expect(scene.events.listenerCount('destroy')).toBe(0);
    expect(off).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(remove.mock.calls).toEqual(addAtlas.mock.calls.map(([key]) => [String(key)]));
    expect(window.__FERRAILLE_TEST__).toBeUndefined();
});

function key(code: string) {
    for (const type of ['keydown', 'keyup']) document.dispatchEvent(Object.assign(new Event(type), { code, repeat: false }));
}

it.each(['chargement', 'aperçu'])('restitue les pressions brèves au premier pas après %s', async when => {
    const { hook, addAtlas } = paintedScreen();
    hook.loadLevel(11);
    if (when === 'aperçu') await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalled(); });
    key('Space'); key('KeyX'); key('KeyC');
    hook.advance(0);
    expect(hook.read().specialCooldown ?? 0).toBe(0);
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalled(); });
    hook.advance(449);
    expect(hook.read().ticks).toBe(0);
    hook.advance(40);
    expect(hook.read().hero.vy).toBeLessThan(0);
    expect(hook.read().shots.some(a => a.friendly)).toBe(true);
    expect(hook.read().specialCooldown).toBeGreaterThan(0);
});

it('ne compose pas deux directions pressées l’une après l’autre pendant le chargement', async () => {
    const { hook, addAtlas } = paintedScreen();
    hook.loadLevel(0);
    key('ArrowUp');
    for (const code of ['ArrowRight', 'KeyX']) document.dispatchEvent(Object.assign(new Event('keydown'), { code, repeat: false }));
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalled(); });
    for (let i = 0; i < 40 && !hook.read().shots.some(a => a.friendly); i++) hook.advance(40);
    const shot = hook.read().shots.find(a => a.friendly);
    expect(shot?.vx).toBeGreaterThan(0);
    expect(shot?.vy).toBe(0);
    for (const code of ['ArrowRight', 'KeyX']) document.dispatchEvent(Object.assign(new Event('keyup'), { code }));
});

it('suspend le jeu dès la perte du contexte jusqu’à reprise explicite', () => {
    const { scene, hook } = screen();
    key('KeyX');
    hook.advance(20);
    const ticks = hook.read().ticks;
    scene.game.renderer.emit('losewebgl');
    hook.advance(200);
    expect(hook.read().ticks).toBe(ticks);
    expect(hook.read().fingerInput.paused).toBe(true);
    scene.game.renderer.emit('restorewebgl');
    hook.advance(200);
    expect(hook.read().ticks).toBe(ticks);
    scene.events.emit('shutdown');
    expect(scene.game.renderer.listenerCount('losewebgl')).toBe(0);
});

it('actualise le texte peint même si seule la vulnérabilité change', async () => {
    const { scene, hook, addAtlas } = paintedScreen();
    const hud = Reflect.get(scene, 'overlay') as HTMLElement;
    const replace = vi.spyOn(hud, 'replaceChildren');
    hook.loadLevel(29);
    await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalled(); });
    const children = replace.mock.calls.at(-1) as HTMLElement[];
    const text = () => children.map(child => child.textContent).join(' ');
    hook.inspect({ weapon: 'grenade', ammo: 7, score: 913, bossClock: 0 });
    expect(text()).toContain('GRENADES · 7');
    expect(text()).toContain('913 pts');
    expect(text()).toContain('RÉACTEUR');
    expect(text()).toContain('P1 BLINDÉ');
    hook.inspect({ bossClock: 1300 });
    expect(text()).toContain('P1 OUVERT');
    expect(text()).toContain('♥ →');
    hook.scenario('showcase');
    expect(text()).not.toContain('♥ →');
    expect(readFileSync('src/style.css', 'utf8')).not.toMatch(/#ferraille-hud\.painted\s*\{[^}]*13px/);
});

it('expose la disponibilité et les six silhouettes peintes après décodage', async () => {
    const { hook, addAtlas, calls } = paintedScreen();
    const shapes = new Set<string>();
    for (const level of [5, 10, 15, 20, 25, 30]) {
        hook.loadLevel(level - 1);
        hook.scenario('showcase');
        hook.advance(0);
        expect(hook.rendering().boss).toBeNull();
        expect(hook.mode()).toBe('loading');
        calls.length = 0;
        await vi.waitFor(() => { expect(addAtlas).toHaveBeenCalledTimes(level / 5 * 7); });
        expect(hook.mode()).toBe('painted');
        shapes.add(calls.filter(([op, , frame]) => op === 'setTexture' && String(frame).endsWith('-arme-d')).map(([, , frame]) => frame).join());
    }
    expect(shapes.has('')).toBe(false);
    expect(shapes.size).toBe(6);
});

it.each([14, 24])('garde le héros classique à droite du bandeau en duel, index %i', index => {
    const { hook } = screen(844, 390);
    hook.loadLevel(index, 460);
    hook.scenario('showcase');
    const { hero, hud } = hook.layout();
    expect(hero.x + hero.width / 2 - 64 * hero.width / (12 * 2.6)).toBeGreaterThan(hud.x + hud.width);
});

it.each([80, 60, 1])('répète les plaques classiques sans épuisement à 1280 × %i', height => {
    const { hook, resize } = screen(1280, height, false);
    resize();
    expect(hook.bake().textures).toBe(6);
});

it.each(['blur', 'resize', 'losewebgl'])('annule les pressions en attente après %s', async event => {
    const { hook, scene, resize } = paintedScreen();
    hook.loadLevel(11);
    key('Space'); key('KeyX'); key('KeyC');
    if (event === 'blur') window.dispatchEvent(new Event('blur'));
    else if (event === 'resize') resize();
    else scene.game.renderer.emit(event);
    await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); });
    if (event === 'losewebgl') {
        scene.game.renderer.emit('restorewebgl');
        (Reflect.get(scene, 'session') as { send(event: 'start'): void }).send('start');
    }
    hook.advance(500);
    expect(hook.read().ticks).toBeGreaterThan(0);
    expect(hook.read().specialCooldown ?? 0).toBe(0);
    expect(hook.read().hero.vy).toBe(0);
    expect(hook.read().shots.some(a => a.friendly)).toBe(false);
});

it('ne repeint pas une vignette fixe à la livraison tardive du WebP', async () => {
    const { createThumbnail } = await import('../src/games/ferraille/thumbnail');
    let loaded: (() => void) | undefined;
    vi.stubGlobal('Image', class { set onload(callback: () => void) { loaded = callback; } });
    const draw = vi.fn();
    const context = new Proxy({ canvas: { isConnected: true } }, { get: (target, key) => key === 'canvas' ? target.canvas : draw });
    createThumbnail().draw(context as unknown as CanvasRenderingContext2D);
    expect(draw).toHaveBeenCalled();
    draw.mockClear();
    loaded?.();
    expect(draw).not.toHaveBeenCalled();
});

it('compare deux horloges réellement avancées après chargement', async () => {
    const { hook } = paintedScreen();
    key('ArrowRight');
    const play = async (count: number) => {
        hook.loadLevel(0, 461);
        hook.advance(0);
        await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); });
        for (let i = 0; i < count; i++) hook.advance(1000 / count);
        expect(hook.read().ticks).toBeGreaterThan(0);
        return hook.read();
    };
    expect(await play(1)).toEqual(await play(4));
});

it('attend une scène peinte avant la capture de niveau', async () => {
    const { hook, calls } = paintedScreen();
    const read = fetch;
    vi.stubGlobal('fetch', async (file: string) => {
        await new Promise(resolve => setTimeout(resolve, 1500));
        return read(file);
    });
    hook.loadLevel(11, 28);
    hook.scenario('showcase');
    hook.advance(0);
    await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); }, { timeout: 3000 });
    expect(calls.some(([op, , frame]) => op === 'setTexture' && String(frame) === 'tibia')).toBe(true);
});

it.each([320, 360, 375, 390])('garde le texte peint à 16 px en portrait de %i', async width => {
    const { scene, hook } = paintedScreen(3, width, 676);
    const overlay = Reflect.get(scene, 'overlay') as HTMLElement;
    const replace = vi.spyOn(overlay, 'replaceChildren');
    hook.loadLevel(24);
    await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); });
    const panel = replace.mock.calls.at(-1)?.[0] as HTMLElement;
    expect(parseFloat(panel.style.width) * 156 / 900).toBeGreaterThanOrEqual(28);
    expect(parseFloat(overlay.style.fontSize)).toBeGreaterThanOrEqual(16);
});

it.each(['secours', 'peint'])('la perte d’une vie borde l’écran de rouge, sauf en mouvement réduit, rendu %s', async kind => {
    const { scene, hook, calls } = kind === 'peint' ? paintedScreen(3, 390, 724) : screen(390, 844);
    if (kind === 'peint') {
        hook.loadLevel(0);
        await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); });
    }
    const impacts = Reflect.get(scene, 'impacts') as { red: number };
    const red = (reduced: boolean) => {
        const media = window.matchMedia;
        if (reduced) window.matchMedia = q => q.includes('reduced-motion') ? { matches: true } as MediaQueryList : media(q);
        impacts.red = 400;
        calls.length = 0;
        hook.advance(0);
        window.matchMedia = media;
        return calls.some(([op, , color]) => op === 'lineStyle' && color === 0xff2f4e);
    };
    expect(red(false)).toBe(true);
    expect(red(true)).toBe(false);
});

it('montre au premier plan la perte d’arme et le Super en duel', async () => {
    const { scene, hook } = paintedScreen();
    const overlay = Reflect.get(scene, 'overlay') as HTMLElement;
    const replace = vi.spyOn(overlay, 'replaceChildren');
    hook.loadLevel(24);
    await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); });
    const line = replace.mock.calls.at(-1)?.[1] as HTMLElement;
    const message = 'Touché par un tir ennemi · Arme perdue : Éventail';
    const hud = Reflect.get(scene, 'paintedHud') as import('../src/games/ferraille/jungle-hud').JungleHud;
    hud.draw({ ...hook.read(), ticks: 120, specialCooldown: 540 }, message, false);
    expect(line.textContent.startsWith(message)).toBe(true);
    expect(line.textContent).toContain('Super-tir 9 s');
    hud.draw(hook.read(), '', false);
    expect(line.textContent).toContain('TENAILLE');
    expect(line.textContent).toContain('Super-tir prêt');
});

it.each([4, 9, 14, 19, 24, 29])('garde le héros de secours à 56 px face au gardien en portrait, index %i', async index => {
    const { scene, hook } = paintedScreen(3, 390, 724);
    vi.spyOn(Image.prototype, 'decode').mockRejectedValue(new Error('WebP absent'));
    hook.loadLevel(index);
    await vi.waitFor(() => { expect(hook.mode()).toBe('classic'); });
    const fighter = vi.spyOn(Reflect.get(scene, 'art') as { fighter: (view: string, x: number, y: number, size: number) => void }, 'fighter');
    hook.advance(0);
    const size = fighter.mock.calls.at(-1)?.[3] ?? 0;
    // The shortest of the five drawings fills 120.9 of its 192 rows.
    expect(size * 120.9 / 192 * (Reflect.get(scene, 'plan') as { zoom: number }).zoom).toBeGreaterThanOrEqual(56);
});

it('retente les peintures au redémarrage après un échec du décodage', async () => {
    const { hook, restart } = paintedScreen();
    const decode = vi.spyOn(Image.prototype, 'decode').mockRejectedValueOnce(new Error('WebP incomplet'));
    hook.loadLevel(29);
    await vi.waitFor(() => { expect(hook.mode()).toBe('classic'); });
    decode.mockRestore();
    restart.dispatchEvent(new Event('click'));
    await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); });
});

it('mesure la portée de la caméra peinte sans déplacer le héros sur ordinateur', async () => {
    const { hook } = paintedScreen(1, 1280, 696, false);
    hook.loadLevel(1);
    await vi.waitFor(() => { expect(hook.mode()).toBe('painted'); });
    const before = hook.read().hero;
    expect(hook.layout().visibleWorldBottom).toBeGreaterThanOrEqual(362);
    expect(hook.read().hero).toEqual(before);
});
