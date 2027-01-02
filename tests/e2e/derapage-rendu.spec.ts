import { measureGround, type Measures } from '../derapage-pixels';
import { test, expect } from './fixture';
import type { Page } from '@playwright/test';
import type {} from '../../src/games/derapage/scene';
// The 3D view as a phone shows it: three physical pixels per CSS pixel, the WebGL ground shader.
test.use({ deviceScaleFactor: 3 });
test.setTimeout(90_000);


async function open3d(page: Page): Promise<void> {
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').tap();
    await page.waitForFunction(() => window.requireDerapage().view().active === '3d');
}

// Beyond the bridge and the third capsule, the gardens start at 63.
// Le Serpent des joncs retains the shared asphalt; the straight at 71 is clear of its pad at 55.
const gardens = { level: 0, index: 65, sky: 'pres' };
const ordinary = { level: 25, index: 71, sky: 'relief' };
async function measure(page: Page, sample = gardens): Promise<Measures> {
    await page.evaluate(({ level, index }) => {
        const hook = window.requireDerapage();

        hook.loadLevel(level, 28); hook.advance(0);
        const t = hook.read().track, a = t.points[index], b = t.points[index + 1];
        if (!a || !b) throw new Error('piste');
        hook.pose(0, a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x));
    }, sample);
    await page.waitForFunction(()=>!window.requireDerapage().view().loading);
    await page.evaluate(() => { window.requireDerapage().advance(0); });
    await page.waitForFunction(key => window.requireDerapage().read().horizon?.key === key, sample.sky);
    const canvas = page.locator('#game canvas');
    const box = await canvas.boundingBox(); expect(box).not.toBeNull();
    const shot = await page.screenshot({ clip: { x: box?.x ?? 0, y: box?.y ?? 0, width: box?.width ?? 360, height: box?.height ?? 640 } });
    return page.evaluate(measureGround, shot.toString('base64'));
}

test('R01 rendu 3D au DPR 3 : canvas aux pixels physiques, sol par le shader WebGL', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await open3d(page);
    const m = await measure(page);
    await info.attach('mesures-rendu-3d', { body: JSON.stringify(m, null, 2), contentType: 'application/json' });
    // The phone draws the shader ground, never the Graphics fallback.
    expect(m.renderer).toBe('shader');
    expect(Math.abs(m.canvas.width - m.canvas.cssWidth * 3)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.canvas.height - m.canvas.cssHeight * 3)).toBeLessThanOrEqual(1);
});

test('R02 bords de route continus, chaussée texturée, moitié basse occupée', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await open3d(page);
    for (const sample of [gardens, ordinary]) {
        const m = await measure(page, sample);
        await info.attach(`mesures-rendu-3d-${sample.sky}`, { body: JSON.stringify(m, null, 2), contentType: 'application/json' });
        await page.screenshot({ path: `test-results/screenshots/derapage-rendu-3d-${sample.sky}-${info.project.name}.png` });
        expect(m.renderer).toBe('shader');
        // Enough rows of road between the horizon and the kart for the measures to mean something.
        expect(m.rows).toBeGreaterThan(300);
        expect(m.edges).toBeGreaterThan(100);
        // No step: each edge stays within 2 CSS px of the line through its neighbouring rows (± 5 CSS px).
        expect(m.edgeStep).toBeLessThanOrEqual(2);
        // Robust luminance spread inside the painted asphalt.
        expect(m.roadDeviation).toBeGreaterThanOrEqual(3.8);
        // The lower half is road or scenery: at least 90 % of its 8 × 8 CSS px blocks are not one flat colour.
        expect(m.lowerFilled).toBeGreaterThanOrEqual(.9);
    }
});

/** The sky band as drawn, in CSS px from the top of the page: HUD text bottom, drawing top, horizon line, drawing size. */
async function skyBand(page: Page, level: number): Promise<{ text: number; top: number; horizon: number; width: number; height: number; key: string }> {
    await page.evaluate(lv => { const hook = window.requireDerapage(); hook.loadLevel(lv, 28); hook.advance(0); }, level);
    await page.waitForFunction(() => Boolean(window.requireDerapage().read().horizon));
    await page.evaluate(() => { window.requireDerapage().advance(0); });
    return page.evaluate(() => {
        const sky = window.requireDerapage().read().horizon, canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
        if (!sky || !canvas) throw new Error('ciel');
        const box = canvas.getBoundingClientRect(), unit = box.height / 640;
        const lines = [...document.querySelectorAll<HTMLElement>('[data-derapage-hud] span')].filter(span => span.textContent && getComputedStyle(span).display !== 'none');
        const text = Math.max(box.top, ...lines.map(span => span.getBoundingClientRect().bottom));
        return { text, top: box.top + sky.top * unit, horizon: box.top + (sky.top + sky.height) * unit, width: sky.width * unit, height: sky.height * unit, key: sky.key };
    });
}

test('R03 ciel 3D : le dessin d\'horizon occupe la bande sous le HUD, à ses proportions, sans bande étirée', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await open3d(page);
    await page.route('**/derapage/brumes/piste.webp',route=>route.fulfill({status:200,body:'incomplete'}));
    await page.route('**/derapage/clairiere/piste.webp',route=>route.fulfill({status:200,body:'incomplete'}));
    // Circuits 26 (cliffs), 17 (forest) and 19 (autumn), in portrait with the shared sky fallback.
    for (const level of [25, 16, 18]) {
        const band = await skyBand(page, level);
        await info.attach(`ciel-${String(level + 1)}`, { body: JSON.stringify(band), contentType: 'application/json' });
        // The HUD now sits over the panorama. Each copy is capped at native resolution.
        expect(band.top).toBeLessThanOrEqual(band.text);
        expect(band.horizon).toBeGreaterThan(band.text);
        expect(band.width / band.height).toBeCloseTo(2044 / 724, 6);
        const box = await page.locator('#game canvas').boundingBox();
        expect(band.height).toBeCloseTo(Math.min(2*724/3,212*(box?.height ?? 640)/640),5);
        expect(band.horizon).toBeCloseTo((box?.y ?? 0) + 212 * (box?.height ?? 640) / 640, 6);
    }
    // The wide canvas requires more copies, with the same proportions.
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(() => { const c = document.querySelector('#game canvas'); return Boolean(c && c.getBoundingClientRect().width > 700); });
    await page.waitForTimeout(300);
    const wide = await skyBand(page, 25);
    const box = await page.locator('#game canvas').boundingBox();
    expect(Math.abs(wide.top - (box?.y ?? 0))).toBeLessThanOrEqual(.5);
    expect(wide.horizon).toBeGreaterThan(wide.text);
    expect(wide.height).toBeCloseTo(212*(box?.height ?? 640)/640,5);
    expect(wide.width / wide.height).toBeCloseTo(2044 / 724, 6);
});

/**
 * Median luminance (0–255) of the frame the shader draws with the player posed on point `index` of circuit `level`,
 * heading along the road: the road just ahead of the kart, and the ground on both sides of the screen. The screenshot is
 * taken in CSS pixels: the medians do not need the three physical pixels, and the CI decodes it nine times faster.
 */
async function groundTones(page: Page, level: number, index: number): Promise<{ road: number; ground: number; samples: number }> {
    await page.evaluate(({ level, index }) => {
        const hook = window.requireDerapage();

        hook.loadLevel(level, 28); hook.advance(0);
        const t = hook.read().track, a = t.points[index], b = t.points[(index + 1) % t.points.length];
        if (!a || !b) throw new Error('piste');
        hook.pose(0, a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x));
    }, { level, index });
    await page.waitForFunction(()=>!window.requireDerapage().view().loading);
    await page.evaluate(() => { window.requireDerapage().advance(0); });
    await page.waitForTimeout(200);
    const box = await page.locator('#game canvas').boundingBox(); expect(box).not.toBeNull();
    const shot = await page.screenshot({ clip: { x: box?.x ?? 0, y: box?.y ?? 0, width: box?.width ?? 360, height: box?.height ?? 640 }, scale: 'css' });
    return page.evaluate(async (png: string) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const work = document.createElement('canvas'); work.width = image.width; work.height = image.height;
        const ctx = work.getContext('2d', { willReadFrequently: true }); if (!ctx) throw new Error('2d');
        ctx.drawImage(image, 0, 0);
        const { data, width, height } = ctx.getImageData(0, 0, work.width, work.height);
        const unit = height / 640, centre = Math.round(width / 2);
        const lum = (x: number, y: number): number => { const i = (y * width + x) * 4; return .299 * (data[i] ?? 0) + .587 * (data[i + 1] ?? 0) + .114 * (data[i + 2] ?? 0); };
        // Isolate green bamboo ground from ochre asphalt, kerbs and rails.
        const road = (x: number, y: number): boolean => {
            const i = (y * width + x) * 4, r = data[i] ?? 0, g = data[i + 1] ?? 0, b = data[i + 2] ?? 0;
            return g < r + 18 || g < b + 12;
        };
        const median = (list: number[]): number => { const sorted = list.slice().sort((p, q) => p - q); return sorted[Math.floor(sorted.length / 2)] ?? -1; };
        const roads: number[] = [], grounds: number[] = [];
        // The road just ahead of the kart (its top is about 410 game units down), where it is widest.
        for (let y = Math.round(340 * unit); y <= Math.round(390 * unit); y++)
            for (let x = centre - Math.round(8 * unit); x <= centre + Math.round(8 * unit); x++) roads.push(lum(x, y));
        // The ground: the outer sixth of each side, farther ahead, below the roadside trees; road and kerbs left out.
        const side = Math.round(width / 6);
        for (let y = Math.round(270 * unit); y <= Math.round(340 * unit); y++) for (const x0 of [0, width - side]) for (let x = x0; x < x0 + side; x++) {
            const i = (y * width + x) * 4, r = data[i] ?? 0, g = data[i + 1] ?? 0, b = data[i + 2] ?? 0;
            if (road(x, y) || r > g + 60 || Math.min(r, g, b) > 170) continue;
            grounds.push(lum(x, y));
        }
        return { road: median(roads), ground: median(grounds), samples: grounds.length };
    }, shot.toString('base64'));
}

test('R04 sol du shader : chaussée sombre dans un tunnel, sol éclairci sur les hauteurs de la forêt', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    // Four poses, each waiting for its materials, on the CI's software WebGL.
    test.setTimeout(180_000);
    await open3d(page);
    // Sample the straight inside the first gallery and the open quay.
    const inside = await groundTones(page, 4, 12), outside = await groundTones(page, 4, 4);
    await page.route('**/derapage/brumes/piste.webp',route=>route.fulfill({status:200,body:'incomplete'}));
    // Circuit 17, in the forest: its highest and its lowest point.
    const [high, low] = await page.evaluate(() => {
        window.requireDerapage().loadLevel(16, 28);
        const t = window.requireDerapage().read().track;
        const h = t.points.map((_, i) => t.heights[i] ?? 0);
        return [h.indexOf(Math.max(...h)), h.indexOf(Math.min(...h))];
    });
    const heights = await groundTones(page, 16, high), hollows = await groundTones(page, 16, low);
    await info.attach('tons-du-sol', { body: JSON.stringify({ inside, outside, heights, hollows }, null, 2), contentType: 'application/json' });
    // The tunnel road is dark asphalt, well under the open road of the same circuit.
    expect(inside.road).toBeLessThan(outside.road * .7);
    // Enough ground on screen for a median: grass on both sides of the road, under the trees.
    expect(Math.min(heights.samples, hollows.samples)).toBeGreaterThan(1000);
    // Relief (±18 %): the ground on the heights is lighter than in the hollows, never the other way round.
    expect(heights.ground).toBeGreaterThan(hollows.ground * 1.1);
});
