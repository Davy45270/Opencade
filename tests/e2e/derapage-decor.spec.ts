import { preferTop } from './derapage-view';
import { test, expect, mobilePlay } from './fixture';
import type { Page } from '@playwright/test';
import type {} from '../../src/games/derapage/scene';
test.setTimeout(90_000);
/** Screenshot of a rectangle around the camera centre, in game pixels. */
async function shot(page: Page, name: string, x: number, y: number, width: number, height: number): Promise<void> {
    const box = await page.locator('#game canvas').boundingBox(); expect(box).not.toBeNull();
    const s = (box?.height ?? 640) / 640;
    await page.screenshot({ path: `test-results/screenshots/derapage-decor-${name}.png`, clip: { x: (box?.x ?? 0) + (box?.width ?? 360)/2 + (x-180) * s, y: (box?.y ?? 0) + y * s, width: width * s, height: height * s } });
}
/** Loads a circuit and puts the player 16 units before the middle prop of `prefix`, down the road; returns the drawn prop keys. */
async function nearProp(page: Page, level: number, prefix: string): Promise<string[]> {
    await page.evaluate(lv=>{window.requireDerapage().loadLevel(lv,28);window.requireDerapage().advance(0);},level);
    await page.waitForFunction(()=>!window.requireDerapage().view().loading);
    return page.evaluate(prefix => {
        const hook = window.requireDerapage();
        // Find a drawn prop of that kind from above: pose on each point until one is in the frame.
        const points = hook.read().track.points;
        for (let i = 0; i < points.length; i++) {
            const p = points[i], q = points[(i + 1) % points.length];
            if (!p || !q) continue;
            hook.pose(0, p.x, p.y, Math.atan2(q.y - p.y, q.x - p.x));
            const keys = hook.read().decorViews;
            if (keys.some(k => k.startsWith(prefix))) return keys;
        }
        return [];
    }, prefix);
}
/** Loads the first circuit with boost strips and puts the player 14 units before the first one; returns the ramp keys. */
async function nearRamp(page: Page): Promise<string[]> {
    return page.evaluate(() => {
        const hook = window.requireDerapage();
        for (let level = 0; level < 30; level++) {
            hook.loadLevel(level, 28); hook.advance(0);
            const track = hook.read().track, b = track.boosts[0];
            if (!b) continue;
            const p = track.points[b.index], q = track.points[(b.index + 1) % track.points.length];
            if (!p || !q) continue;
            const a = Math.atan2(q.y - p.y, q.x - p.x);
            hook.pose(0, p.x - Math.cos(a) * 14, p.y - Math.sin(a) * 14, a);
            return hook.read().rampViews;
        }
        return [];
    });
}
// Circuit index -> the prop drawn by David: the city (barrier), the quays (barrier and crate), the technical cup (sign),
// the tight bends (tyre walls, Z48).
const cases: [number, string, string][] = [[4, 'ville', 'barriere'], [21, 'quais', 'caisse'], [9, 'technique', 'panneau'], [4, 'pneus', 'pneus']];
test('Z47-Z48 décors dessinés par David : barrière, caisse, panneaux, murs de pneus et rampes d\'accélération, dans les deux vues', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium');
    await preferTop(page);
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').click();
    for (const [level, name, prefix] of cases) {
        const keys = await nearProp(page, level, prefix);
        if (prefix === 'barriere') expect(keys).toContain('barriere_dessus');
        expect(keys.some(k => k.startsWith(prefix))).toBe(true);
        expect(keys.every(k => /_dessus(_g)?$/.test(k))).toBe(true);
        await shot(page, `${name}-dessus`, 40, 250, 280, 280);
    }
    // David's ramps in place of the green boost strips (Z48): one top view per tile.
    const top = await nearRamp(page);
    expect(top.length).toBeGreaterThan(0);
    expect(top.every(k => k === 'rampe')).toBe(true);
    await shot(page, 'rampe-dessus', 40, 250, 280, 280);
    const menu = page.locator('#pause'), mobile = await mobilePlay(page);
    if (mobile) await menu.click();
    await page.locator('#derapage-view').click();
    if (mobile) await menu.click();
    await page.waitForFunction(() => window.requireDerapage().view().active === '3d');
    // The painted circuits have individual landmarks and themed spectators.
    for (const [level, name, prefix, kit] of [
        [1,'musee','borneOr',['gauche','droite']],
        [8,'lavandes','gauche',['droite','soucheFleurie']],
        [27,'alpin','gauche',['droite','soucheAlpine']],
        [5,'jardin','droite',['bacBuis']],
        [12,'regate','droite',['tonneauPort']],
        [13,'spis','droite',['tonneauSpi']],
        [16,'brumes','gauche',['droite','bacFleurs']],
        [15,'tesselles','droite',['bacFleurs']],
        [11,'bocage','gauche',['droite','soucheBocage']],
        [10,'chevres','gauche',['droite','cuivre','auge','hotte']],
        [9,'vendanges','gauche',['droite','tonneauVigne','panier','pommes','foin']],
        [4,'rocher','bornePort',['gauche','droite']],
    ] as const) {
        const keys = await nearProp(page, level, prefix);
        expect(keys).toContain(prefix);
        const allowed=new Set<string>([prefix,...kit]);
        expect(keys.every(k=>allowed.has(k))).toBe(true);
        await shot(page, `${name}-3d`, 0, 140, 360, 360);
    }
    // The rainy city has its own painted boxwood tubs; nothing remains of the former quays.
    await page.evaluate(()=>{window.requireDerapage().loadLevel(21,28);window.requireDerapage().advance(0);});
    await page.waitForFunction(()=>!window.requireDerapage().view().loading);
    const rainy=await nearProp(page,21,'buisObstacle');
    expect(rainy).toContain('buisObstacle');
    expect(rainy.filter(k=>['observatoire','villa','glacier','spirale','croissant','chauves-souris'].some(old=>k.startsWith(old)))).toEqual([]);
    await shot(page,'quais-3d',0,140,360,360);
    // The shader paints the complete disk with a single oriented atlas frame.
    await page.evaluate(()=>{window.requireDerapage().loadLevel(2,28);window.requireDerapage().advance(0);});
    await page.waitForFunction(()=>!window.requireDerapage().view().loading);
    await page.evaluate(()=>{
        const h=window.requireDerapage(),t=h.read().track,b=t.boosts[0];
        if(!b) throw new Error('bande');
        const q=t.points[(b.index+1)%t.points.length];
        if(!q) throw new Error('point');
        const angle=Math.atan2(q.y-b.y,q.x-b.x);
        h.pose(0,b.x-14*Math.cos(angle),b.y-14*Math.sin(angle),angle);
    });
    // The first pad is several places away from the starting grid.
    await page.waitForFunction(()=>!window.requireDerapage().view().loading);
    const ramps=await page.evaluate(()=>{
        const h=window.requireDerapage();

        h.advance(0);
        const {rampViews,rampCenter,horizon}=h.read();
        if(horizon?.key!=='port') throw new Error('Port absent');
        if(!rampCenter) throw new Error('Projection absente');
        return {rampViews,...rampCenter};
    });
    expect([...new Set(ramps.rampViews)]).toEqual(['acceleration']);
    const box=await page.locator('#game canvas').boundingBox();
    if(!box) throw new Error('canvas');
    const unit=box.height/640;
    const pixels=await page.screenshot({clip:{x:box.x+box.width/2+(ramps.x-180-16)*unit,y:box.y+(ramps.y-5)*unit,width:32*unit,height:10*unit}});
    const coverage=await page.evaluate(async png=>{
        const image=await createImageBitmap(await (await fetch('data:image/png;base64,'+png)).blob());
        const canvas=document.createElement('canvas');
        canvas.width=image.width;
        canvas.height=image.height;
        const ctx=canvas.getContext('2d');
        if(!ctx) throw new Error('pixels');
        ctx.drawImage(image,0,0);
        const {data}=ctx.getImageData(0,0,image.width,image.height);
        let orange=0;
        for(let i=0;i<data.length;i+=4)
            if((data[i] ?? 0)>185 && (data[i+1] ?? 0)>65 && (data[i+2] ?? 0)<115) orange++;
        return orange*4/data.length;
    },pixels.toString('base64'));
    expect(coverage).toBeGreaterThan(.35);
    await shot(page, 'rampe-3d', 0, 140, 360, 360);
});
