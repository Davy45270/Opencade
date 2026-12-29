import { preferTop } from './derapage-view';
import { test, expect } from './fixture';

// Dérapage on touch screens: place, lap and lap time in the DOM HUD at ≥ 18 px, three controls
// (Élan, Dérapage, Bonus), no written instruction. The reserved band shows best lap, race time and the cup
// standing, every text at ≥ 14 px (PORTRAIT_FONT), whole, beside the map.
for (const viewport of [{ width: 405, height: 480 }, { width: 412, height: 780 }]) test(`DT01 Dérapage au doigt ${String(viewport.width)}x${String(viewport.height)}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await page.setViewportSize(viewport);
    await preferTop(page);
    await page.goto('/?test=1#/derapage');
    await expect.poll(() => page.evaluate(() => Boolean(window.__DERAPAGE_TEST__))).toBe(true);
    await page.locator('#resume').tap();
    await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(1000));
    const hud = await page.evaluate(() => ({
        values: [...document.querySelectorAll('#hud .hud-value')].map(e => ({ text: e.textContent, size: parseFloat(getComputedStyle(e).fontSize) })),
        canvasLines: [...document.querySelectorAll('[data-derapage-hud] > *')].filter(e => getComputedStyle(e).display !== 'none').map(e => ({ text: e.textContent, size: parseFloat(getComputedStyle(e).fontSize), whole: e.scrollWidth <= e.clientWidth, right: e.getBoundingClientRect().right })),
        mapLeft: (() => { const c = document.querySelector('#game canvas')?.getBoundingClientRect(), h = document.querySelector('[data-derapage-hud]')?.getBoundingClientRect(), b = window.__DERAPAGE_TEST__?.bounds(); if (!c || !h || !b) return 0; const scale = c.height / 640, left = b.hud.x - (h.x - c.x) / scale; return c.x + (b.map.x - left) * scale; })(),
        controls: [...document.querySelectorAll('#touch-controls button, #touch-controls output, #touch-controls label')].filter(e => e.getClientRects().length > 0).map(e => e.id).sort(),
    }));
    expect(hud.values.map(v => v.text)).toEqual([expect.stringMatching(/^\d\/5$/), expect.stringMatching(/\d/), expect.stringMatching(/^\d\/3$/)]);
    for (const value of hud.values) expect(value.size).toBeGreaterThanOrEqual(18);
    const lines = hud.canvasLines.filter(l => l.text);
    expect(lines.map(l => l.text)).toEqual(expect.arrayContaining([expect.stringMatching(/^MEILLEUR /), expect.stringMatching(/^COURSE \d\d:\d\d\.\d\d$/), expect.stringMatching(/^COUPE \d\/4 · \d+ pts/)]));
    expect(lines.map(l => l.text).join(' ')).toMatch(/[1-5](›[1-5]){4}/);
    for (const line of lines) {
        expect(line.size, line.text).toBeGreaterThanOrEqual(14);
        expect(line.whole, line.text).toBe(true);
        expect(line.right, line.text).toBeLessThanOrEqual(hud.mapLeft);
    }
    expect((await page.locator('#game canvas').boundingBox())?.y).toBeLessThanOrEqual(64);
    expect(hud.controls).toEqual(['derapage-bonus', 'derapage-drift', 'derapage-special']);
});
