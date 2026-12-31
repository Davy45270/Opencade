import { preferTop } from './derapage-view';
import { test, expect, goHome } from './fixture';

test('PWA : accueil, victoire et sauvegarde sans connexion', async ({ page, context }, info) => {
    const mobile = info.project.name === 'mobile-chromium';
    await page.goto('/?test=1&pwa=1#/');
    await expect(page.locator('h1')).toHaveText('Opencade');
    await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready;
        if (!registration.active) throw new Error('Service worker non actif');
    });
    // A first visit may not yet have a controller. Reload while still online.
    await page.reload();
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    await context.setOffline(true);
    try {
        await page.reload();
        await expect(page).toHaveTitle('Opencade');
        await expect(page.locator('h1')).toHaveText('Opencade');
        const card = page.getByRole('button', { name: /^Dédale/ });
        if (mobile) await card.tap(); else await card.click();
        await expect.poll(() => page.evaluate(() => Boolean(window.__DEDALE_TEST__))).toBe(true);
        // Same near-finished state as the ordinary Dédale E2E: the last seed
        // still requires a real movement and the normal engine win condition.
        await page.evaluate(() => { window.__DEDALE_TEST__?.scenario('finish'); });
        await page.keyboard.press('ArrowUp');
        await page.evaluate(() => { window.__DEDALE_TEST__?.advance(10000); });
        await expect.poll(() => page.evaluate(() => window.__DEDALE_TEST__?.read().status)).toBe('won');
        await expect(page.locator('#result')).toBeVisible();
        await expect(page.locator('#result-title')).toContainText('réussi');
        await page.reload();
        await expect(page.locator('#game canvas')).toBeVisible();
        await goHome(page);
        await expect(page.locator('h1')).toHaveText('Opencade');
        await expect(page.getByRole('button', { name: /^Dédale/ })).toContainText('Niveaux débloqués : 2/30');
    } finally {
        await context.setOffline(false);
    }
});

test('Pistouille hors ligne dès la première course, deux vues et record local', async ({page,context}) => {
    await preferTop(page);
    await page.addInitScript(()=>{ localStorage.setItem('arcade-lab:derapage:controls:v1',JSON.stringify({camera:'rotating',assist:true})); });
    await page.goto('/?test=1&pwa=1#/');
    await page.evaluate(async()=>{ await navigator.serviceWorker.ready; });
    await page.reload();
    await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    // Compare the built script inventory with the installed precache before going offline.
    const missing=await page.evaluate(async()=>{
        const sw=await navigator.serviceWorker.getRegistration();
        if(!sw?.active) throw new Error('Précache absent');
        const manifest=await (await fetch(sw.active.scriptURL)).text();
        const scripts=[...manifest.matchAll(/assets\/[\w.-]+\.js/g)].map(m=>m[0]);
        if(!scripts.length) throw new Error('Aucun script dans le précache');
        const urls=(await Promise.all((await caches.keys()).map(async key=>(await (await caches.open(key)).keys()).map(r=>new URL(r.url).pathname)))).flat();
        return scripts.filter(script=>!urls.some(url=>url.endsWith(script)));
    });
    expect(missing).toEqual([]);
    await context.setOffline(true);
    try {
        await page.reload();
        await page.getByRole('button',{name:/^Pistouille/}).click();
        await page.waitForFunction(()=>Boolean(window.__DERAPAGE_TEST__));
        await page.locator('#resume').click();
        await page.evaluate(()=>{ window.requireDerapage().advance(0); });
        await page.waitForFunction(()=>window.requireDerapage().read().kartViews.some(key=>key.endsWith('_top')));
        const toggle=async ():Promise<void>=>{
            const mobile=await page.evaluate(()=>matchMedia('(pointer: coarse), (width < 600px)').matches);
            if(mobile) await page.locator('#pause').click();
            await page.locator('#derapage-view').click();
            if(mobile) await page.locator('#pause').click();
        };
        await toggle();
        await page.waitForFunction(()=>Boolean(window.requireDerapage().read().horizon));
        await toggle();
        await page.evaluate(()=>{window.requireDerapage().scenario('lap'); document.querySelector<HTMLElement>('#game canvas')?.focus();});
        await page.keyboard.down('ArrowRight');
        await page.evaluate(()=>{ window.requireDerapage().advance(1500); });
        await page.keyboard.up('ArrowRight');
        await page.reload();
        expect(await page.evaluate(()=>Object.keys((JSON.parse(localStorage.getItem('arcade-lab:derapage:v1') ?? '{}') as {circuitRecords?:Record<string,number>}).circuitRecords ?? {}).length)).toBeGreaterThan(0);
    } finally { await context.setOffline(false); }
});
