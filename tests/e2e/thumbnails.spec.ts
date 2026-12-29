import { test, expect } from './fixture';
import type { Page } from '@playwright/test';
async function pixels(page: Page, id: string) {
    return page.locator(`canvas[data-game="${id}"]`).evaluate((canvas: HTMLCanvasElement) => {
        const c = canvas.getContext('2d');
        if (!c) throw new Error('Contexte absent');
        return Array.from(c.getImageData(0, 0, canvas.width, canvas.height).data);
    });
}
test('V04–V05 une vignette non vide et animée par jeu enregistré', async ({ page }) => {
    await page.goto('/?test=1#/');
    // One card per registered game; each card must carry exactly one thumbnail (no hand-kept game count).
    const cards = page.locator('#game-cards .game-card');
    await expect(cards.first()).toBeVisible();
    const cardCount = await cards.count();
    expect(cardCount).toBeGreaterThan(0);
    const canvases = page.locator('.game-thumbnail');
    await expect(canvases).toHaveCount(cardCount);
    await expect(page.locator('#game-cards .game-card:not(:has(.game-thumbnail))')).toHaveCount(0);
    for (const canvas of await canvases.all()) {
        await canvas.scrollIntoViewIfNeeded();
        await canvas.evaluate(element => new Promise<void>(resolve => {
            const observer = new IntersectionObserver(entries => {
                if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio === 1)) {
                    observer.disconnect();
                    resolve();
                }
            }, { threshold: 1 });
            observer.observe(element);
        }));
        const id = await canvas.getAttribute('data-game');
        if (!id) throw new Error('Identifiant absent');
        await expect.poll(() => page.evaluate(id => window.__ARCADE_TEST__?.thumbnails()[id] ?? 0, id)).toBeGreaterThan(0);
        const before = await pixels(page, id);
        const frames = await page.evaluate(id => window.__ARCADE_TEST__?.thumbnails()[id] ?? 0, id);
        expect(new Set(before.filter((_, i) => i % 4 !== 3)).size).toBeGreaterThan(4);
        // Wait for real thumbnail frames rather than wall time: on a slow host fewer frames fit in 600 ms.
        await expect.poll(() => page.evaluate(id => window.__ARCADE_TEST__?.thumbnails()[id] ?? 0, id)).toBeGreaterThanOrEqual(frames + 4);
        expect(await pixels(page, id), id).not.toEqual(before);
    }
});
test('V06 reduce : une seule image fixe', async ({ page }) => {
    await page.route('**/ferraille/vignette.webp', async route => {
        await page.waitForTimeout(300);
        await route.continue();
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?test=1#/');
    await page.locator('canvas[data-game="ferraille"]').scrollIntoViewIfNeeded();
    await expect.poll(() => page.evaluate(() => window.__ARCADE_TEST__?.thumbnails().ferraille ?? 0)).toBe(1);
    const before = await pixels(page, 'ferraille');
    await page.waitForTimeout(600);
    expect(await pixels(page, 'ferraille')).toEqual(before);
    expect(await page.evaluate(() => window.__ARCADE_TEST__?.thumbnails().ferraille)).toBe(1);
});
test('V07 sortie et retour arrêtent puis relancent les compteurs', async ({ page }) => {
    await page.goto('/?test=1#/');
    const thumbnail = page.locator('canvas[data-game="ferraille"]');
    await thumbnail.scrollIntoViewIfNeeded();
    await expect.poll(() => page.evaluate(() => window.__ARCADE_TEST__?.thumbnails().ferraille ?? 0)).toBeGreaterThan(1);
    // A game played inside the catalogue (the first card, Petits Pompiers, now opens its own site).
    await page.locator('.game-card:has(canvas[data-game="collier"])').click();
    await expect(page.locator('#home')).toBeHidden();
    const before = await page.evaluate(() => window.__ARCADE_TEST__?.thumbnails());
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => window.__ARCADE_TEST__?.thumbnails())).toEqual(before);
    await page.evaluate(() => { location.hash = '/'; });
    await thumbnail.scrollIntoViewIfNeeded();
    await expect.poll(() => page.evaluate(() => window.__ARCADE_TEST__?.thumbnails().ferraille ?? 0)).toBeGreaterThan(before?.ferraille ?? 0);
});
test('V08 deux colonnes à 390 pixels sans débordement', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?test=1#/');
    const boxes = await page.locator('.game-thumbnail').evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width }; }));
    expect(boxes[0]?.y).toBe(boxes[1]?.y);
    expect(boxes[0]?.x).not.toBe(boxes[1]?.x);
    for (const b of boxes) expect(b.width).toBeGreaterThanOrEqual(140);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
