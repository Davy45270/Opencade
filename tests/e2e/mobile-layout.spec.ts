import { readyArt } from './ferraille-ready';
import { test, expect, goHome } from './fixture';

const ids = ['petits-pompiers', 'bombercade', 'marmaille', 'gourmandises', 'pepites', 'collier', 'derapage', 'traverse', 'caisses', 'alunir', 'ferraille', 'dedale', 'essaim', 'orbite', 'empilo', 'briqueterie', 'bubble', 'serpentin', 'devisso', 'demineur', 'busfolie'];
const windows = [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 390, height: 600 }];
for (const viewport of windows) for (const id of ids) {
    test(`M01 M02 M02b M03 M04 ${id} ${String(viewport.width)}x${String(viewport.height)}`, async ({ page }, testInfo) => {
        await page.setViewportSize(viewport);
        await page.goto(`/?test=1#/${id}`);
        await expect.poll(() => page.evaluate(id => Boolean(window.__ARCADE_TEST__?.games[id]), id)).toBe(true);
        if (id === 'ferraille') await readyArt(page);
        if (id === 'petits-pompiers') { await page.locator('#level-list button').first().tap(); await page.locator('#pompiers-detente').tap(); }
        if (id !== 'bubble' && id !== 'caisses' && id !== 'devisso' && id !== 'demineur' && id !== 'busfolie') await page.locator('#resume').tap();
        if (id === 'derapage') {
            await expect(page.locator('.meadow-hud')).toBeVisible();
            await expect(page.locator('.meadow-hud')).toHaveText(/^[1-5](er|e)Tour [1-3]\/3\d\d:\d\d\.\d\d$/);
        } else await expect.poll(() => page.evaluate(id => window.__ARCADE_TEST__?.games[id]?.hudText(), id)).toMatch(/SCORE|pts/);
        const measure = () => page.evaluate(id => {
            const box = (element: Element) => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
            const required = (selector: string) => { const e = document.querySelector(selector); if (!e) throw new Error(selector); return e; };
            const canvas = box(required('canvas'));
            const world = required('canvas') as HTMLCanvasElement;
            const body = getComputedStyle(document.body);
            const useful = window.__ARCADE_TEST__?.games[id]?.usefulArea();
            if (!useful) throw new Error('Zone utile absente');
            return {
                id, viewport: { width: innerWidth, height: innerHeight }, canvas,
                availableWidth: innerWidth - parseFloat(body.paddingLeft) - parseFloat(body.paddingRight),
                availableHeight: innerHeight - box(required('#topbar')).height - box(required('#touch-controls')).height,
                game: box(required('#game')), bar: box(required('#topbar')), row: box(required('#touch-controls')),
                // usefulArea is in game pixels: the 360×640 world of a FIT game, the canvas size of a full-screen (RESIZE) game.
                useful: { x: canvas.x + useful.x * canvas.width / world.width, y: canvas.y + useful.y * canvas.height / world.height, width: useful.width * canvas.width / world.width, height: useful.height * canvas.height / world.height },
                controls: Array.from(document.querySelectorAll('#touch-controls button, #touch-controls label, .joystick')).filter(e => e.getBoundingClientRect().width > 0).map(e => { const r = box(e); return { id: e.id || e.className, ...r, receivesPointer: e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }; }),
                targets: Array.from(document.querySelectorAll('#topbar button')).filter(e => e.getBoundingClientRect().width > 0).map(box),
                buttons: Array.from(document.querySelectorAll('#touch-controls button')).filter(e => e.getBoundingClientRect().width > 0).map(e => ({
                    id: e.id, scrollWidth: e.scrollWidth, clientWidth: e.clientWidth,
                    scrollHeight: e.scrollHeight, clientHeight: e.clientHeight, fontSize: getComputedStyle(e).fontSize,
                })),
                scroll: document.scrollingElement?.scrollHeight ?? 0,
            };
        }, id);
        const before = await measure();
        // M04: two HUD items (or a HUD item and a bar button) side by side keep at least 6 px between them.
        const hud = await page.evaluate(() => Array.from(document.querySelectorAll('#hud .hud-item, .meadow-hud span, #topbar button')).filter(e => e.getBoundingClientRect().width > 0).map(e => {
            const r = e.getBoundingClientRect();
            return { text: e.textContent, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        }));
        const overlaps = hud.flatMap((a, i) => hud.slice(i + 1).filter(b => a.left < b.right + 6 && b.left < a.right + 6 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5).map(b => `${a.text} × ${b.text}`));
        expect(overlaps, `${id} HUD`).toEqual([]);
        await page.touchscreen.tap(before.canvas.x + before.canvas.width / 2, before.canvas.y + 80);
        await page.waitForTimeout(1000);
        await expect(page.locator('body')).toHaveClass(/touch/);
        const after = await measure();
        await testInfo.attach('M01-mesures', { body: JSON.stringify({ before, after }, null, 2), contentType: 'application/json' });
        for (const dimension of ['x', 'y', 'width', 'height'] as const) {
            for (const element of ['canvas', 'game', 'bar', 'row'] as const) {
                expect(Math.abs(after[element][dimension] - before[element][dimension]), `M01 ${element} stable : ${dimension}`).toBeLessThanOrEqual(1);
            }
        }
        for (const m of [before, after]) {
            expect(m.canvas.width >= .92 * m.availableWidth || m.canvas.height >= .85 * m.availableHeight).toBe(true);
            expect(m.bar.height).toBeLessThanOrEqual(44);
            // Documented exceptions: Ferraille's joystick (120 px) and Dérapage's large Drift button with Bonus above it (88 + 56 px).
            expect(m.row.height).toBeLessThanOrEqual(id === 'bombercade' || id === 'petits-pompiers' ? 120 : id === 'ferraille' ? 120 : id === 'derapage' ? 156 : 64);
            // Collier has no touch button at all (aim, release, touch the shooter to swap).
            if (id === 'collier') expect(m.buttons.length, 'M02b aucune commande').toBe(0);
            // Marmaille: a board without any role has an empty bar; its one command (⏩) sits beside the ⏸.
            else if (id === 'marmaille') await expect(page.locator('#topbar #marmaille-fast'), 'M02b ⏩ près de la pause').toBeVisible();
            else expect(m.buttons.length, 'M02b boutons visibles').toBeGreaterThan(0);
            for (const button of m.buttons) {
                expect(button.scrollWidth, `M02b ${button.id} largeur`).toBeLessThanOrEqual(button.clientWidth);
                expect(button.scrollHeight, `M02b ${button.id} hauteur`).toBeLessThanOrEqual(button.clientHeight);
            }
            if (m.buttons.length) expect([...new Set(m.buttons.map(button => button.fontSize))], 'M02b police commune').toEqual([id === 'derapage' ? '14px' : '16px']);
            for (const target of m.targets) { expect(target.width).toBeGreaterThanOrEqual(44); expect(target.height).toBeGreaterThanOrEqual(44); }
            for (const c of m.controls) {
                expect(c.receivesPointer, c.id).toBe(true);
                expect(c.width, c.id).toBeGreaterThanOrEqual(c.id === 'joystick' ? 120 : 56);
                expect(c.height, c.id).toBeGreaterThanOrEqual(c.id === 'joystick' ? 120 : 56);
                if (id === 'derapage') {
                    const size = c.id === 'derapage-drift' ? 88 : 56;
                    expect([c.width, c.height]).toEqual([size, size]);
                    expect(c.x).toBeGreaterThanOrEqual(m.canvas.x + m.canvas.width / 2);
                    expect(c.x + c.width).toBeLessThanOrEqual(viewport.width - 6);
                    expect(c.y).toBeGreaterThanOrEqual(m.canvas.y + m.canvas.height - 156);
                    expect(c.y + c.height).toBeLessThanOrEqual(viewport.height - 6);
                } else {
                    expect(c.x).toBeGreaterThanOrEqual(16); expect(c.x + c.width).toBeLessThanOrEqual(viewport.width - 16 + 1);
                    expect(c.y >= m.useful.y + m.useful.height || c.y + c.height <= m.useful.y || c.x >= m.useful.x + m.useful.width || c.x + c.width <= m.useful.x, c.id).toBe(true);
                }
            }
            expect(m.scroll).toBeLessThanOrEqual(viewport.height + 1);
        }
        const m = after;
        await page.touchscreen.tap(m.canvas.x + m.canvas.width / 2, m.canvas.y + 80);
        await page.touchscreen.tap(m.canvas.x + m.canvas.width / 2, m.canvas.y + 80);
        expect(await page.evaluate(() => visualViewport?.scale)).toBe(1);
        if (viewport.height === 600) {
            await page.screenshot({ path: `test-results/screenshots/mobile-${id}-390x600.png` });
        }
    });
    test(`M04 ${id} ${String(viewport.width)}x${String(viewport.height)}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto(`/?test=1#/${id}`);
        await expect.poll(() => page.evaluate(id => Boolean(window.__ARCADE_TEST__?.games[id]), id)).toBe(true);
        if (id === 'ferraille') await readyArt(page);
        if (id === 'petits-pompiers') { await page.locator('#level-list button').first().tap(); await page.locator('#pompiers-detente').tap(); }
        if (id !== 'bubble' && id !== 'caisses' && id !== 'devisso' && id !== 'demineur' && id !== 'busfolie') await page.locator('#resume').tap();
        await page.locator('#pause').tap();
        const gameState = (id: string) => page.evaluate(id => window.__ARCADE_TEST__?.games[id]?.read(), id);
        const before = await gameState(id);
        await expect(page.locator('#levels')).toBeVisible();
        await expect(page.locator('#restart')).toBeVisible();
        await expect(page.locator('#game-help')).toBeVisible();
        await expect(page.locator('#status')).toBeVisible();
        if (id === 'derapage') {
            await expect(page.locator('#status')).toContainText(/Score \d+/);
            await expect(page.locator('#game-menu .meadow-summary')).toBeVisible();
        }
        if (id === 'bubble') {
            const canvas = await page.locator('#game canvas').boundingBox();
            if (!canvas) throw new Error('Canevas absent');
            await page.touchscreen.tap(canvas.x + canvas.width / 2, canvas.y + canvas.height / 4);
            await page.locator('#levels').blur();
            await page.keyboard.press('Space');
            await page.locator('#bubble-special').dispatchEvent('click', { detail: 0 });
        }
        await page.waitForTimeout(300);
        expect(await gameState(id)).toEqual(before);
        await page.keyboard.press('Tab');
        expect(await page.evaluate(() => document.activeElement?.closest('#game-menu') !== null || document.activeElement.id === 'pause')).toBe(true);
        await page.keyboard.press('Escape');
        await expect(page.locator('#pause')).toBeFocused();
        await expect(page.locator('#pause')).toHaveAttribute('aria-expanded', 'false');
        // A real menu action opens the selector, then a real restart restores level 1.
        await page.locator('#pause').tap();
        await expect(page.locator('#levels')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('#level-select')).toBeVisible();
        await page.locator('#close-levels').tap();
        await page.locator('#pause').tap();
        await page.locator('#restart').tap();
        await expect(page.locator('#pause')).toHaveAttribute('aria-expanded', 'false');
    });

}

test('M01 conteneur redimensionné sans resize puis sortie et retour au jeu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?test=1#/serpentin');
    await expect(page.locator('#game canvas')).toBeVisible();
    const initial = await page.locator('#game canvas').boundingBox();
    if (!initial) throw new Error('Canevas absent');
    await page.locator('#game').evaluate(element => { (element as HTMLElement).style.height = '320px'; });
    await expect.poll(async () => (await page.locator('#game canvas').boundingBox())?.height).toBeCloseTo(320, 0);
    await page.locator('#game').evaluate(element => { (element as HTMLElement).style.removeProperty('height'); });
    await expect.poll(async () => (await page.locator('#game canvas').boundingBox())?.height).toBeCloseTo(initial.height, 0);
    await goHome(page);
    await expect(page.locator('#game canvas')).toHaveCount(0);
    await page.getByRole('button', { name: /Serpentin/ }).tap();
    await expect.poll(async () => (await page.locator('#game canvas').boundingBox())?.height).toBeCloseTo(initial.height, 0);
});

for (const id of ['bubble'] as const) test(`M02 commandes regroupées ${id} à 360 px`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto(`/?test=1#/${id}`);
    const selector = '#touch-mode';
    const control = page.locator(selector);
    await expect(page.locator(`#game-menu ${selector}`)).toHaveCount(1);
    await expect(control).toBeHidden();
    await page.locator('#pause').tap();
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    if (!box) throw new Error('Commande regroupée absente');
    expect(box.width).toBeGreaterThanOrEqual(56); expect(box.height).toBeGreaterThanOrEqual(56);
    await control.tap();
    // A setting stays in the pause page and shows its state.
    await expect(control).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#pause')).toHaveAttribute('aria-expanded', 'true');
    await page.locator('#resume').tap();
    await expect(page.locator('#pause')).toHaveAttribute('aria-expanded', 'false');
    await expect(control).toHaveAttribute('aria-pressed', 'true');
    // A setting lives in the pause page at every size.
    await page.setViewportSize({ width: 390, height: 600 });
    await expect(page.locator(`#game-menu ${selector}`)).toHaveCount(1);
    await page.setViewportSize({ width: 360, height: 640 });
    await expect(page.locator(`#game-menu ${selector}`)).toHaveCount(1);
    await goHome(page);
    await expect(control).toHaveCount(0);
});
test('M02 Caisses : Annuler reste dans la barre à 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/?test=1#/caisses');
    const undo = page.locator('#touch-controls #caisses-undo');
    await expect(undo).toBeVisible(); await expect(page.locator('#game-menu #caisses-undo')).toHaveCount(0);
    const box = await undo.boundingBox(); if (!box) throw new Error('Annuler absent');
    expect(box.width).toBeGreaterThanOrEqual(56); expect(box.height).toBeGreaterThanOrEqual(56);
});
