import { test, expect } from './fixture';
/** Switching games through the address (catalogue link, back button, another game's card) must leave nothing of the
 *  game left behind listening: once it is destroyed, a change of the shared DOM counters band (#hud) must not reach
 *  its scene. The fixture fails the test on any JS error. */
const PAIRS: readonly (readonly [string, string])[] = [['pepites', 'gourmandises'], ['marmaille', 'devisso'], ['pepites', 'marmaille'], ['marmaille', 'pepites']];
for (const size of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
    test(`DS01 changer de jeu par l’adresse : le jeu quitté n’écoute plus rien (${String(size.width)}×${String(size.height)})`, async ({ page }) => {
        await page.setViewportSize(size);
        for (const [from, to] of PAIRS) {
            await page.goto(`/?test=1#/${from}`);
            await page.locator('#game canvas').first().waitFor();
            await expect.poll(() => page.evaluate(id => Boolean(window.__ARCADE_TEST__?.games[id]), from)).toBe(true);
            await page.goto(`/?test=1#/${to}`);
            await expect.poll(() => page.evaluate(id => Boolean(window.__ARCADE_TEST__?.games[id]), to)).toBe(true);
            await page.waitForTimeout(200);
            // The counters band changes size (a longer counter, a font loading): only the game on screen may react.
            await page.evaluate(() => { const hud = document.querySelector<HTMLElement>('#hud'); if (hud) hud.style.minHeight = `${String(hud.getBoundingClientRect().height + 30)}px`; });
            await page.waitForTimeout(300);
            await page.evaluate(() => { const hud = document.querySelector<HTMLElement>('#hud'); if (hud) hud.style.minHeight = ''; });
            await page.waitForTimeout(300);
            await page.reload();
            await page.locator('#game canvas').first().waitFor();
        }
    });
}
