import { test, expect } from './fixture';
import type { Page } from '@playwright/test';
import type {} from '../../src/games/derapage/scene';
test.setTimeout(90_000);
type Sky = { key: string; x: number; top: number; width: number; height: number };
/** Screenshot of the sky band, in game pixels. */
async function shot(page: Page, name: string, band: Sky | null): Promise<Buffer> {
    const box = await page.locator('#game canvas').boundingBox(); expect(box).not.toBeNull();
    const s = (box?.height ?? 640) / 640;
    return page.screenshot({ path: `test-results/screenshots/derapage-horizon-${name}.png`, clip: { x: box?.x ?? 0, y: (box?.y ?? 0) + (band?.top ?? 96) * s, width: box?.width ?? 360, height: (band?.height ?? 116) * s } });
}
/** Loads a circuit, turns the camera to `angle` and returns the horizon drawn in the sky. */
async function sky(page: Page, level: number, angle: number): Promise<Sky | null> {
    // A track whose painting is missing shows the shared sky once that painting has failed.
    await page.evaluate(level => { const hook = window.requireDerapage(); hook.loadLevel(level, 28); hook.advance(0); }, level);
    await page.waitForFunction(() => Boolean(window.requireDerapage().read().horizon));
    return page.evaluate(angle => {
        const hook = window.requireDerapage();
        hook.advance(0);
        const p = hook.read().karts[0];
        if (p) hook.pose(0, p.x, p.y, angle);
        return hook.read().horizon ?? null;
    }, angle);
}
// Circuit index -> horizon of its cup: cliffs, Ardennes forest, autumn wood.
const cases: [number, string][] = [[25, 'relief'], [16, 'bambou'], [18, 'automne']];
test('Z45 horizon dessiné par David dans le ciel 3D : celui de la coupe, raccordé, qui défile avec le cap', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium');
    // Exercise the shared skies when the bamboo and vineyard paintings fail to load.
    await page.route('**/derapage/brumes/piste.webp',route=>route.fulfill({status:200,body:'incomplete'}));
    await page.route('**/derapage/clairiere/piste.webp',route=>route.fulfill({status:200,body:'incomplete'}));
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').click();
    await page.waitForFunction(() => window.requireDerapage().view().active === '3d');
    for (const [level, key] of cases) {
        // The horizon of the cup arrives in its own chunk: until then the flat sky stays.
        await sky(page, level, 0);
        await page.waitForFunction(k => window.requireDerapage().read().horizon?.key === k, key);
        const a = await sky(page, level, 0), b = await sky(page, level, .5);
        expect(a?.key).toBe(key);
        // The drawing fills the sky band at its own proportions, from the view top down to the horizon line (y = 212).
        const w = a?.width ?? 0, h = a?.height ?? 0;
        expect(w / h).toBeCloseTo(2044 / 724, 9);
        expect((a?.top ?? 0) + h).toBeCloseTo(212, 9);
        expect(h).toBeGreaterThanOrEqual(116);
        // 0.5 rad to the right moves the sky left by 0.5 × 2w / 2π px (mod w): one turn scrolls two copies.
        expect((((a?.x ?? 0) - (b?.x ?? 0)) % w + w) % w).toBeCloseTo(.5 * 2 * w / (2 * Math.PI), 3);
        // The join on screen: the left copy ends at x = 180 (the middle of the screen).
        // The opening phase is relative to the centre of the portrait crop.
        const origin=180-320*390/844-(.28+level*.381966)*w;
        const copies=((a?.x ?? 0)-origin)/w;
        expect(copies).toBeCloseTo(Math.round(copies),6);
        const join = ((a?.x ?? 0)+w-180)*Math.PI/w;
        const c = await sky(page, level, join);
        expect((c?.x ?? 0) + w).toBeCloseTo(180, 3);
        await shot(page, `${key}-joint`, c);
        const before = await shot(page, `${key}-cap-0`, a);
        expect(before.length).toBeGreaterThan(0);
    }
});
