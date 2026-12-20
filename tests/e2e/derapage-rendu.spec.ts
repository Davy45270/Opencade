import { test, expect } from './fixture';
import type { Page } from '@playwright/test';
import type {} from '../../src/games/derapage/scene';
// The 3D view as a phone shows it: three physical pixels per CSS pixel, the WebGL ground shader.
test.use({ deviceScaleFactor: 3 });
test.setTimeout(90_000);

/** Measures, in CSS pixels, of one screenshot of the 3D view (rows and columns in game units: 640 for the height). */
interface Measures {
    canvas: { width: number; height: number; cssWidth: number; cssHeight: number };
    renderer: string | undefined;
    rows: number;
    /** Largest gap between a road edge and the straight line fitted to its neighbouring rows, in CSS px. */
    edgeStep: number;
    /** Robust standard deviation of the luminance (0–255) inside the middle half of the road, between the horizon and the kart. */
    roadDeviation: number;
    /** Share of the 8 × 8 CSS px blocks of the lower half that are not a flat colour. */
    lowerFilled: number;
}

async function open3d(page: Page): Promise<void> {
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').tap();
    await page.locator('#pause').click();
    await page.locator('#derapage-view').click();
    await page.locator('#pause').click();
    await page.waitForFunction(() => window.__DERAPAGE_TEST__?.view().active === '3d');
}

/** Puts the player alone on a quiet stretch of the meadow circuit, heading along the road, and measures the frame. */
async function measure(page: Page): Promise<Measures> {
    await page.evaluate(() => {
        const hook = window.__DERAPAGE_TEST__;
        if (!hook) throw new Error('crochet');
        hook.loadLevel(0, 28); hook.advance(0);
        const t = hook.read().track, a = t.points[53], b = t.points[54];
        if (!a || !b) throw new Error('piste');
        hook.pose(0, a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x));
    });
    // Materials and the cup's horizon arrive in their own chunks.
    await page.waitForTimeout(1500);
    await page.evaluate(() => { window.__DERAPAGE_TEST__?.advance(0); });
    await page.waitForTimeout(200);
    const canvas = page.locator('#game canvas');
    const box = await canvas.boundingBox(); expect(box).not.toBeNull();
    const shot = await page.screenshot({ clip: { x: box?.x ?? 0, y: box?.y ?? 0, width: box?.width ?? 360, height: box?.height ?? 640 } });
    return page.evaluate(async (png: string): Promise<Measures> => {
        const element = document.querySelector<HTMLCanvasElement>('#game canvas');
        if (!element) throw new Error('canvas');
        const css = element.getBoundingClientRect(), view = window.__DERAPAGE_TEST__?.view() as { renderer?: string } | undefined;
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const work = document.createElement('canvas'); work.width = image.width; work.height = image.height;
        const ctx = work.getContext('2d', { willReadFrequently: true }); if (!ctx) throw new Error('2d');
        ctx.drawImage(image, 0, 0);
        const { data, width, height } = ctx.getImageData(0, 0, work.width, work.height);
        const px = width / css.width, unit = height / 640;
        const lum = (x: number, y: number): number => { const i = (y * width + x) * 4; return .299 * (data[i] ?? 0) + .587 * (data[i + 1] ?? 0) + .114 * (data[i + 2] ?? 0); };
        // Asphalt: a dark grey, whatever its grain; grass, kerbs and the sky are not.
        const road = (x: number, y: number): boolean => {
            const i = (y * width + x) * 4, r = data[i] ?? 0, g = data[i + 1] ?? 0, b = data[i + 2] ?? 0;
            return Math.max(r, g, b) - Math.min(r, g, b) < 40 && .299 * r + .587 * g + .114 * b < 120;
        };
        const window9 = Math.round(3 * px);
        const roadAt = (x: number, y: number): boolean => {
            let n = 0; for (let k = -window9; k <= window9; k++) if (road(Math.min(width - 1, Math.max(0, x + k)), y)) n++;
            return n > window9;
        };
        // Rows between the horizon (212) and the top of the player's kart (about 500 in game units).
        const first = Math.round(250 * unit), last = Math.round(480 * unit), centre = Math.round(width / 2);
        const left: number[] = [], right: number[] = [], ys: number[] = [];
        for (let y = first; y <= last; y++) {
            if (!roadAt(centre, y)) continue;
            let l = centre; while (l > 0 && roadAt(l - 1, y)) l--;
            let r = centre; while (r < width - 1 && roadAt(r + 1, y)) r++;
            ys.push(y); left.push(l); right.push(r);
        }
        let edgeStep = 0;
        const half = Math.round(5 * px);
        for (const edge of [left, right]) for (let i = half; i < ys.length - half; i++) {
            const y0 = ys[i] ?? 0;
            const sample: [number, number][] = [];
            for (let k = i - half; k <= i + half; k++) if (Math.abs((ys[k] ?? 0) - y0) <= half) sample.push([ys[k] ?? 0, edge[k] ?? 0]);
            if (sample.length < half) continue;
            const n = sample.length, my = sample.reduce((s, p) => s + p[0], 0) / n, mx = sample.reduce((s, p) => s + p[1], 0) / n;
            const slope = sample.reduce((s, p) => s + (p[0] - my) * (p[1] - mx), 0) / Math.max(1e-9, sample.reduce((s, p) => s + (p[0] - my) ** 2, 0));
            const edgeX = edge[i] ?? 0, x = edgeX <= 0 || edgeX >= width - 1 ? undefined : edgeX;
            // Distance to the fitted line, measured across it: a smooth edge of any slope stays on it, a staircase does not.
            if (x !== undefined) edgeStep = Math.max(edgeStep, Math.abs(x - (mx + slope * (y0 - my))) / Math.hypot(1, slope) / px);
        }
        const values: number[] = [];
        ys.forEach((y, i) => {
            const l = left[i] ?? 0, r = right[i] ?? 0, quarter = (r - l) / 4;
            for (let x = Math.round(l + quarter); x <= r - quarter; x += 2) values.push(lum(x, y));
        });
        // Robust spread (1.4826 × median absolute deviation): a kart or a sign crossing the road does not count as grain.
        const median = (list: number[]): number => { const sorted = list.slice().sort((x, y) => x - y); return sorted[Math.floor(sorted.length / 2)] ?? 0; };
        const middle = median(values), roadDeviation = 1.4826 * median(values.map(v => Math.abs(v - middle)));
        const block = Math.round(8 * px);
        let blocks = 0, filled = 0;
        for (let y = Math.round(height / 2); y + block <= height; y += block) for (let x = 0; x + block <= width; x += block) {
            let s = 0, s2 = 0, n = 0;
            for (let j = 0; j < block; j++) for (let k = 0; k < block; k++) { const v = lum(x + k, y + j); s += v; s2 += v * v; n++; }
            blocks++; if (Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)) >= 2) filled++;
        }
        return { canvas: { width: element.width, height: element.height, cssWidth: css.width, cssHeight: css.height }, renderer: view?.renderer,
            rows: ys.length, edgeStep, roadDeviation, lowerFilled: filled / Math.max(1, blocks) };
    }, shot.toString('base64'));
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
    const m = await measure(page);
    await info.attach('mesures-rendu-3d', { body: JSON.stringify(m, null, 2), contentType: 'application/json' });
    await page.screenshot({ path: `test-results/screenshots/derapage-rendu-3d-${info.project.name}.png` });
    // Enough rows of road between the horizon and the kart for the measures to mean something.
    expect(m.rows).toBeGreaterThan(300);
    // No step: each edge stays within 2 CSS px of the line through its neighbouring rows (± 5 CSS px).
    expect(m.edgeStep).toBeLessThanOrEqual(2);
    // David's asphalt in perspective. The drawing (bitume.webp) has a robust spread of 29.7 at full size and 10.4 reduced
    // eight times (the far rows, mipmapped); the 27 % road tint of the top view leaves 7.6. A flat fill measures 0.
    // The threshold, half of that farthest value, fails a flat road and passes the texture at every distance measured.
    expect(m.roadDeviation).toBeGreaterThanOrEqual(3.8);
    // The lower half is road or scenery: at least 90 % of its 8 × 8 CSS px blocks are not one flat colour.
    expect(m.lowerFilled).toBeGreaterThanOrEqual(.9);
});

/** The sky band as drawn, in CSS px from the top of the page: HUD text bottom, drawing top, horizon line, drawing size. */
async function skyBand(page: Page, level: number): Promise<{ text: number; top: number; horizon: number; width: number; height: number; key: string }> {
    await page.evaluate(lv => { const hook = window.__DERAPAGE_TEST__; hook?.loadLevel(lv, 28); hook?.advance(0); }, level);
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__?.read().horizon));
    await page.evaluate(() => { window.__DERAPAGE_TEST__?.advance(0); });
    return page.evaluate(() => {
        const sky = window.__DERAPAGE_TEST__?.read().horizon, canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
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
    // Circuits 2 (Paris), 17 (forest) and 27 (volcano), portrait.
    for (const level of [1, 16, 26]) {
        const band = await skyBand(page, level);
        await info.attach(`ciel-${String(level + 1)}`, { body: JSON.stringify(band), contentType: 'application/json' });
        // The drawing starts right under the HUD text (no strip between them) and ends on the horizon line.
        expect(band.top).toBeGreaterThanOrEqual(band.text);
        expect(band.top - band.text).toBeLessThanOrEqual(3);
        expect(band.width / band.height).toBeCloseTo(1024 / 128, 6);
        const box = await page.locator('#game canvas').boundingBox();
        expect(band.horizon).toBeCloseTo((box?.y ?? 0) + 212 * (box?.height ?? 640) / 640, 6);
    }
    // Landscape: the HUD fills the canvas top band (96 of 640 units), the drawing starts right under it.
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(() => { const c = document.querySelector('#game canvas'); return Boolean(c && c.getBoundingClientRect().width > 700); });
    await page.waitForTimeout(300);
    const wide = await skyBand(page, 1);
    const box = await page.locator('#game canvas').boundingBox();
    expect(Math.abs(wide.top - (box?.y ?? 0) - 96 * (box?.height ?? 640) / 640)).toBeLessThanOrEqual(.5);
    expect(wide.top).toBeGreaterThanOrEqual(wide.text - .5);
    expect(wide.width / wide.height).toBeCloseTo(1024 / 128, 6);
});

/**
 * Median luminance (0–255) of the frame the shader draws with the player posed on point `index` of circuit `level`,
 * heading along the road: the road just ahead of the kart, and the ground on both sides of the screen. The screenshot is
 * taken in CSS pixels: the medians do not need the three physical pixels, and the CI decodes it nine times faster.
 */
async function groundTones(page: Page, level: number, index: number): Promise<{ road: number; ground: number; samples: number }> {
    await page.evaluate(({ level, index }) => {
        const hook = window.__DERAPAGE_TEST__;
        if (!hook) throw new Error('crochet');
        hook.loadLevel(level, 28); hook.advance(0);
        const t = hook.read().track, a = t.points[index], b = t.points[(index + 1) % t.points.length];
        if (!a || !b) throw new Error('piste');
        hook.pose(0, a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x));
    }, { level, index });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { window.__DERAPAGE_TEST__?.advance(0); });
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
        // Asphalt, lit or in a tunnel: a dark grey; grass, earth and kerbs are not.
        const road = (x: number, y: number): boolean => {
            const i = (y * width + x) * 4, r = data[i] ?? 0, g = data[i + 1] ?? 0, b = data[i + 2] ?? 0;
            return Math.max(r, g, b) - Math.min(r, g, b) < 40 && .299 * r + .587 * g + .114 * b < 120;
        };
        const median = (list: number[]): number => { const sorted = list.slice().sort((p, q) => p - q); return sorted[Math.floor(sorted.length / 2)] ?? -1; };
        const roads: number[] = [], grounds: number[] = [];
        // The road just ahead of the kart (its top is about 500 game units down), where it is widest.
        for (let y = Math.round(430 * unit); y <= Math.round(480 * unit); y++)
            for (let x = centre - Math.round(8 * unit); x <= centre + Math.round(8 * unit); x++) roads.push(lum(x, y));
        // The ground: the outer sixth of each side, farther ahead, below the roadside trees; road and kerbs left out.
        const side = Math.round(width / 6);
        for (let y = Math.round(300 * unit); y <= Math.round(370 * unit); y++) for (const x0 of [0, width - side]) for (let x = x0; x < x0 + side; x++) {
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
    // Circuit 5: its tunnel starts at the second control point and runs seven segments (tests/derapage-ground3d.test.ts).
    const tunnel = await page.evaluate(() => { window.__DERAPAGE_TEST__?.loadLevel(4, 28); return Math.floor(96 / (window.__DERAPAGE_TEST__?.read().track.circuit.controls.length ?? 1)); });
    const inside = await groundTones(page, 4, tunnel + 1), outside = await groundTones(page, 4, (tunnel + 40) % 96);
    // Circuit 17, in the forest: its highest and its lowest point.
    const [high, low] = await page.evaluate(() => {
        window.__DERAPAGE_TEST__?.loadLevel(16, 28);
        const t = window.__DERAPAGE_TEST__?.read().track; if (!t) throw new Error('piste');
        const h = t.points.map((_, i) => t.heights[i] ?? 0);
        return [h.indexOf(Math.max(...h)), h.indexOf(Math.min(...h))];
    });
    const heights = await groundTones(page, 16, high), hollows = await groundTones(page, 16, low);
    await info.attach('tons-du-sol', { body: JSON.stringify({ inside, outside, heights, hollows }, null, 2), contentType: 'application/json' });
    // The tunnel road is dark asphalt (TUNNEL_ROAD at 85 %), well under the open road of the same circuit.
    expect(inside.road).toBeLessThan(outside.road * .7);
    // Enough ground on screen for a median: grass on both sides of the road, under the trees.
    expect(Math.min(heights.samples, hollows.samples)).toBeGreaterThan(1000);
    // Relief (±18 %): the ground on the heights is lighter than in the hollows, never the other way round.
    expect(heights.ground).toBeGreaterThan(hollows.ground * 1.1);
});
