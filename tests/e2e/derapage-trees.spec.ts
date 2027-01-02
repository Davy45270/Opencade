import { preferTop } from './derapage-view';
import { test, expect, mobilePlay } from './fixture';
import type { Page } from '@playwright/test';
import type {} from '../../src/games/derapage/scene';
test.setTimeout(90_000);
/** Screenshot of a rectangle around the camera centre, in game pixels. */
async function shot(page: Page, name: string, x: number, y: number, width: number, height: number): Promise<void> {
    const box = await page.locator('#game canvas').boundingBox(); expect(box).not.toBeNull();
    const s = (box?.height ?? 640) / 640;
    await page.screenshot({ path: `test-results/screenshots/derapage-trees-${name}.png`, clip: { x: (box?.x ?? 0) + (box?.width ?? 360)/2 + (x-180) * s, y: (box?.y ?? 0) + y * s, width: width * s, height: height * s } });
}
/** Loads a circuit and puts the player 14 units before its selected tree, facing it; returns the drawn tree keys. */
async function nearTree(page: Page, level: number, treeIndex?: number): Promise<string[]> {
    await page.evaluate(lv=>{window.requireDerapage().loadLevel(lv,28);window.requireDerapage().advance(0);},level);
    await page.waitForFunction(()=>!window.requireDerapage().view().loading);
    return page.evaluate(index => {
        const hook = window.requireDerapage();
        const trees = hook.read().track.trees, tree = trees[index ?? Math.floor(trees.length / 2)];
        if (tree) hook.pose(0, tree.x - 14, tree.y, 0);
        return hook.read().treeViews;
    },treeIndex);
}
const essence = (key: string): string => key.replace(/_(side|side_far|top)$/, '');
type TreeCase = [number, string, string[]];
const topCases: TreeCase[] = [
    [8, 'desert', ['palmier']], [15, 'tesselles', []], [5, 'pres', ['feuillu', 'cerisier']],
    [16, 'ardennes', ['sapin', 'feuillu']], [27, 'alpin', ['sapin']],
];
const rearCases: TreeCase[] = [
    [11, 'bocage', ['soucheBocage']], [10, 'chevres', ['soucheMontagne']], [4, 'rocher', []], [6, 'rubans', ['soucheCol']], [7, 'roseaux', ['soucheMarais']], [8, 'lavandes', ['soucheFleurie']], [12, 'regate', ['tonneauPort']], [13, 'spis', ['tonneauSpi']], [15, 'tesselles', ['bacFleurs']], [5, 'jardin', ['bacBuis']], [25, 'relief', ['sapin', 'epicea', 'meleze']],
    [18, 'automne', ['bacFleurs']], [16, 'brumes', ['bacFleurs']], [27, 'alpin', ['soucheAlpine']],
];
test('Z44 arbres dessinés par David : essences selon l’ambiance, vue de dessus d’en haut, vue de côté en 3D', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium');
    await preferTop(page);
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').click();
    expect((await nearTree(page, 5)).length).toBeGreaterThan(0);
    for (const [level, name, expected] of topCases) {
        const keys = await nearTree(page, level);
        if (!expected.length) { expect(keys).toEqual([]); continue; }
        expect(keys.length).toBeGreaterThan(0);
        expect(keys.every(k => k.endsWith('_top'))).toBe(true);
        expect(keys.map(essence).every(e => expected.includes(e))).toBe(true);
        await shot(page, `${name}-dessus`, 60, 250, 240, 240);
    }
    const menu = page.locator('#pause'), mobile = await mobilePlay(page);
    if (mobile) await menu.click();
    await page.locator('#derapage-view').click();
    if (mobile) await menu.click();
    await page.waitForFunction(() => window.requireDerapage().view().active === '3d');
    for (const [level, name, expected] of rearCases) {
        const keys = await nearTree(page, level, name==='chevres' ? 1 : undefined);
        if (name==='rocher') {
            expect(keys).toEqual([]);
            expect(await page.evaluate(()=>window.requireDerapage().read().decorViews)).toContain('bornePort');
            continue;
        }
        expect(keys.length).toBeGreaterThan(0);
        expect(keys.every(k => expected.includes(k))).toBe(true);
        await shot(page, `${name}-3d`, 0, 140, 360, 360);
    }
});

// All four ovals have their own paintings. The unpainted kit is still
// needed when a page cannot be verified on the starting grid.
test('Les topiaires de secours apparaissent sans la peinture du port', async ({page},info)=>{
    test.skip(info.project.name !== 'desktop-chromium');
    test.setTimeout(60_000);
    await page.route('**/derapage/tesselles/piste.webp',route=>route.fulfill({status:200,body:'incomplete'}));
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(()=>Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').click();
    await page.waitForFunction(()=>window.requireDerapage().view().active==='3d');
    const keys=await nearTree(page,15);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every(key=>key==='topiaire')).toBe(true);
});

test('La forêt de secours garde ses bambous sans la peinture du col', async ({page},info)=>{
    test.skip(info.project.name !== 'desktop-chromium');
    test.setTimeout(60_000);
    await page.route('**/derapage/brumes/piste.webp',route=>route.fulfill({status:200,body:'incomplete'}));
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(()=>Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').click();
    await page.waitForFunction(()=>window.requireDerapage().view().active==='3d');
    const keys=await nearTree(page,16);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every(key=>['bambou','cerisier','bambous','pin'].includes(key))).toBe(true);
});
