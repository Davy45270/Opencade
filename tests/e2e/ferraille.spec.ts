import { readyArt } from './ferraille-ready';
import { openGameMenu, test, expect, measureLayout, goHome, mobilePlay } from './fixture';
import type { Page } from '@playwright/test';
import type {} from '../../src/games/ferraille/scene';
async function read(page: Page) { return page.evaluate(() => window.__FERRAILLE_TEST__?.read()); }
async function tap(page: Page, selector: string, mobile: boolean): Promise<void> {
    await openGameMenu(page, selector);
    await expect(page.locator(selector)).toBeVisible();
    if (mobile) { const r = await page.locator(selector).evaluate(element => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }); if (!r.width || !r.height) throw new Error(selector); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); }
    else await page.locator(selector).click();
}
async function walk(page: Page, mobile: boolean, action: () => Promise<void>): Promise<void> {
    if (mobile) {
        const r = await page.locator('.joystick').boundingBox(); if (!r) throw new Error('Joystick absent');
        const client = await page.context().newCDPSession(page);
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + 105, y: r.y + 60 }] });
        try { await action(); } finally { await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await client.detach(); }
    } else { await page.keyboard.down('ArrowRight'); await action(); await page.keyboard.up('ArrowRight'); }
}
async function layout(page: Page): Promise<void> {
    const mobile = await mobilePlay(page);
    const { canvas, controls, scroll, height } = await measureLayout(page, ['#pause', ...(mobile ? ['.joystick', '#ferraille-jump', '#ferraille-fire'] : []), '#levels', '#restart']);
    if (!mobile) await expect(page.locator('#touch-controls')).toBeHidden();
    const view = await page.evaluate(() => window.__FERRAILLE_TEST__?.layout());
    if (!view) throw new Error('Zones du canevas absentes');
    const width = page.viewportSize()?.width ?? 0;
    expect(canvas.x).toBeGreaterThanOrEqual(0); expect(canvas.x + canvas.width).toBeLessThanOrEqual(width);
    for (const c of controls) {
        const overlap = c.x < canvas.x + canvas.width && c.x + c.width > canvas.x && c.y < canvas.y + canvas.height && c.y + c.height > canvas.y;
        // The touch ⏸ is fixed in the HUD corner, over the play area by design.
        if (mobile && width > height) {
            for (const b of [view.hero, view.hud]) expect(meets(c, { ...b, x: canvas.x + b.x, y: canvas.y + b.y })).toBe(false);
        } else if (c.selector !== '#pause' || !mobile) expect(overlap, c.selector).toBe(false);
        const min = c.selector === '.joystick' ? 120 : c.selector === '#ferraille-jump' ? 72 : c.selector.startsWith('#ferraille-') ? 56 : 44;
        expect(c.width).toBeGreaterThanOrEqual(min); expect(c.height).toBeGreaterThanOrEqual(min);
        expect(c.y + c.height).toBeLessThanOrEqual(height); expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x + c.width).toBeLessThanOrEqual(width);
    }
    expect(scroll).toBeLessThanOrEqual(height);
    if (mobile && width <= height) expect(view.hud.y + view.hud.height).toBeLessThanOrEqual(view.world.y);
    else expect(meets(view.hud, view.hero)).toBe(false);
    expect(view.hud.y + view.hud.height).toBeLessThanOrEqual(view.ground.y);
    expect(view.ground.y + view.ground.height).toBeLessThanOrEqual(view.world.y + view.world.height);
    // F08: the full standing robot (22 world pixels) remains visible at the fall threshold.
    expect(view.visibleWorldBottom).toBeGreaterThanOrEqual(340 + 22);
}
async function victory(page: Page, mobile: boolean, mode: 'classic' | 'painted' = 'painted'): Promise<void> {
    await page.evaluate(() => { window.__FERRAILLE_TEST__?.scenario('finish'); });
    await readyArt(page, mode);
    await walk(page, mobile, async () => {
        await page.evaluate(() => { window.__FERRAILLE_TEST__?.advance(10000); });
        await expect.poll(async () => (await read(page))?.status).toBe('won');
        await expect(page.locator('#result-title')).toContainText('réussi');
    });
    await expect(page.locator('#next-level')).toBeVisible(); expect((await read(page))?.cumulativeScore).toBe(500);
}
test('F09 F12 victoire par déplacement, niveau suivant et contrôles', async ({ page }, info) => {
    const mobile = info.project.name === 'mobile-chromium';
    await page.goto('/?test=1#/ferraille'); await expect.poll(() => page.evaluate(() => Boolean(window.__ARCADE_TEST__?.games.ferraille))).toBe(true);
    await readyArt(page);
    await expect(page.locator('#pause-title')).toHaveText('Prêt ?');
    const ready = await read(page); await page.waitForTimeout(150); expect(await read(page)).toEqual(ready);
    await victory(page, mobile);
    await page.screenshot({ path: `test-results/screenshots/ferraille-won-${info.project.name}.png` });
    // A new level restarts the real-time clock: pin it again, or the opening turret can knock the hero
    // back while the layout is measured, before the test even holds the stick.
    await tap(page, '#next-level', mobile); await page.evaluate(() => { window.__FERRAILLE_TEST__?.advance(0); });
    await readyArt(page);
    await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(201));
    expect((await read(page))?.level).toBe(1); await layout(page); expect((await read(page))?.hero.x).toBe(32);
    await walk(page, mobile, async () => { await page.evaluate(() => { window.__FERRAILLE_TEST__?.advance(400); }); await expect.poll(async () => (await read(page))?.hero.x ?? 0).toBeGreaterThan(64); });
    await page.screenshot({ path: `test-results/screenshots/ferraille-play-${info.project.name}.png` });
});
test('F07 F08 chute par entrée réelle, défaite et rejouer', async ({ page }, info) => {
    const mobile = info.project.name === 'mobile-chromium';
    await page.goto('/?test=1#/ferraille'); await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    await page.evaluate(() => { window.__FERRAILLE_TEST__?.scenario('danger'); });
    await readyArt(page);
    await tap(page, '#resume', mobile);
    await layout(page);
    await walk(page, mobile, async () => {
        await page.evaluate(() => { window.__FERRAILLE_TEST__?.advance(10000); });
        await expect.poll(async () => (await read(page))?.status).toBe('lost');
        await expect(page.locator('#result-title')).toContainText('Défaite');
    });
    expect((await read(page))?.lives).toBe(0); expect((await read(page))?.cumulativeScore).toBe(0);
    await page.screenshot({ path: `test-results/screenshots/ferraille-lost-${info.project.name}.png` });
    await tap(page, '#retry-level', mobile); expect((await read(page))?.status).toBe('playing'); expect((await read(page))?.lives).toBe(3);
});
for (const index of [0, 11]) test(`Saut et tir relâchés pendant l’aperçu peint du niveau ${String(index + 1)}`, async ({ page }, info) => {
    await page.goto('/?test=1#/ferraille');
    await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    await page.evaluate(level => {
        const h = window.__FERRAILLE_TEST__;
        h?.loadLevel(level, 28);
        h?.advance(0);
    }, index);
    await readyArt(page);
    const mobile = info.project.name === 'mobile-chromium';
    await tap(page, '#resume', mobile);
    if (mobile) {
        await page.locator('#ferraille-jump').tap();
        await page.locator('#ferraille-fire').tap();
    } else {
        await page.keyboard.press('Space');
        await page.keyboard.press('KeyX');
    }
    await page.evaluate(ms => window.__FERRAILLE_TEST__?.advance(ms), index === 11 ? 449 : 199);
    expect((await read(page))?.ticks).toBe(0);
    await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(40));
    const state = await read(page);
    expect(state?.hero.vy).toBeLessThan(0);
    expect(state?.shots.some(shot => shot.friendly)).toBe(true);
});

test('F01 F03 F11 F14 niveau 30, saut et tir maintenus, pause et nettoyage', async ({ page }, info) => {
    const mobile = info.project.name === 'mobile-chromium';
    await page.goto('/?test=1#/ferraille'); await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    await page.evaluate(() => { window.__FERRAILLE_TEST__?.loadLevel(29, 460); }); await readyArt(page); await tap(page, '#resume', mobile); await tap(page, '#pause', mobile);
    const paused = await read(page); await page.waitForTimeout(200); expect(await read(page)).toEqual(paused); await layout(page);
    await tap(page, '#pause', mobile);
    await page.screenshot({ path: `test-results/screenshots/ferraille-level30-${info.project.name}.png` });
    await page.evaluate(() => { window.__FERRAILLE_TEST__?.advance(0); });
    await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(201));
    const client = mobile ? await page.context().newCDPSession(page) : null;
    if (client) {
        const points = []; for (const id of ['#ferraille-jump', '#ferraille-fire']) { const r = await page.locator(id).boundingBox(); if (!r) throw new Error(id); points.push({ x: r.x + r.width / 2, y: r.y + r.height / 2, id: points.length + 1 }); }
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
    } else { await page.keyboard.down('Space'); await page.keyboard.down('KeyX'); }
    await page.evaluate(() => { window.__FERRAILLE_TEST__?.advance(300); });
    await expect.poll(async () => (await read(page))?.hero.y ?? 300).toBeLessThan(220);
    await expect.poll(async () => (await read(page))?.shots.filter(p => p.friendly).length ?? 0).toBeGreaterThan(1);
    if (client) {
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await client.detach();
    } else { await page.keyboard.up('Space'); await page.keyboard.up('KeyX'); await page.keyboard.press('KeyP'); await expect(page.locator('#pause-title')).toHaveText('En pause'); }
    await goHome(page); await expect(page.locator('#game canvas')).toHaveCount(0); expect(await page.evaluate(() => window.__FERRAILLE_TEST__)).toBeUndefined();
    await page.goto('/#/ferraille'); await expect(page.locator('#game canvas')).toBeVisible(); expect(await page.evaluate(() => window.__FERRAILLE_TEST__)).toBeUndefined();
});

test('F09 F12 sauvegarde et déblocage après victoire réelle', async ({ page }, info) => {
    const mobile = info.project.name === 'mobile-chromium';
    await page.goto('/?test=1#/ferraille');
    await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    await victory(page, mobile);
    await tap(page, '#next-level', mobile);
    await page.reload(); await readyArt(page); await expect(page.locator('#resume')).toBeVisible(); await tap(page, '#resume', mobile); await tap(page, '#levels', mobile);
    await expect(page.locator('#level-list button')).toHaveCount(30); await expect(page.locator('#level-list button').nth(1)).toBeEnabled(); await tap(page, '#close-levels', mobile);
});

for (const level of [5, 12, 18, 30]) test(`F-DIV capture ferraille-level${String(level).padStart(2, '0')}`, async ({ page }, info) => {
    await page.goto('/?test=1#/ferraille');
    await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    await page.evaluate(index => { const h = window.__FERRAILLE_TEST__; h?.loadLevel(index, 28); h?.scenario('showcase'); h?.advance(0); }, level - 1);
    await readyArt(page);
    await tap(page, '#resume', info.project.name === 'mobile-chromium');
    const s = await read(page); expect(s?.level).toBe(level - 1);
    if (level === 5 || level === 30) expect(s?.boss?.hp).toBeGreaterThan(0);
    if (level === 12) expect(s?.vehicle).toBe(true);
    if (level === 18) expect(s?.cages.length).toBeGreaterThanOrEqual(3);
    await page.screenshot({ path: `test-results/screenshots/ferraille-level${String(level).padStart(2, '0')}-${info.project.name}.png` });
});

async function forceClassic(page: Page) {
    // Cover both the level request and the versioned background download.
    await page.route(/\/ferraille\/lot1\/atlas0\.json(?:\?.*)?$/, route => route.fulfill({ json: { frames: {} } }));
    if (page.url() === 'about:blank') return;
    await page.evaluate(async () => {
        for (const key of await caches.keys()) {
            if (key.startsWith('opencade-paintings-ferraille-v')) await caches.delete(key);
        }
    });
}
async function loadArt(page: Page, index: number, mode: 'classic' | 'painted', showcase = false) {
    await page.evaluate(({ index, showcase }) => {
        const h = window.__FERRAILLE_TEST__;
        if (!h) throw new Error('Scène absente');
        h.loadLevel(index, 460);
        if (showcase) h.scenario('showcase');
        h.advance(0);
    }, { index, showcase });
    await readyArt(page, mode);
}

test('F-SCENE-01 peintures des quatre thèmes, parallaxe et munitions', async ({ page }) => {
    await page.goto('/?test=1#/ferraille');
    await readyArt(page);
    for (const [level, back, front, speed] of [[0, 'halle-basse', 'u-avant', .8], [5, 'd3-horizon', 'd3-avant', .8],
        [10, 'ciel', 'cascade', .3], [15, 'n3-horizon', 'n3-avant', .8]] as const) {
        await loadArt(page, level, 'painted');
        const capture = (heroX: number) => page.evaluate(heroX => {
            const h = window.__FERRAILLE_TEST__;
            if (!h) throw new Error('Scène absente');
            h.inspect({ heroX, weapon: 'grenade', ammo: 7, score: 913 });
            return { images: h.images(), camera: h.rendering().camera, text: h.hudText(), zoom: h.projection().zoom };
        }, heroX);
        // Level 16 turns towards the rear shooter at x=400.
        const travel = level === 15 ? 200 : 100;
        const before = await capture(300), after = await capture(300 + travel);
        expect(after.camera - before.camera).toBeCloseTo(travel);
        expect(before.text).toContain('GRENADES · 7');
        expect(before.text).toContain('913 pts');
        expect(before.text).not.toContain('GRENADES · 913');
        for (const [layer, factor] of [[back, .15], [front, speed]] as const) {
            const matches = (image: typeof before.images[number]) => image.name === layer || (layer === 'halle-basse' && image.name === 'u-halle');
            const a = before.images.find(matches), b = after.images.find(matches);
            if (!a || !b) throw new Error(layer);
            const delta = b.x - a.x + travel * 2.6 * factor;
            expect(Math.abs(delta - Math.round(delta / a.width) * a.width) * before.zoom).toBeLessThanOrEqual(1.01);
        }
        expect(await page.evaluate(() => {
            const h = window.__FERRAILLE_TEST__;
            if (!h) return false;
            h.inspect({ heroX: h.read().door - 14 });
            return Boolean(h.projection().door);
        })).toBe(true);
    }
});

const guardianNames = ['eventreur', 'pilon', 'scarabombe', 'faucheuse', 'tenaille', 'reacteur'];
test('F-SCENE-02 plaques, cœurs et phases peints', async ({ page }) => {
    await page.goto('/?test=1#/ferraille');
    await readyArt(page);
    for (const [index, name] of guardianNames.entries()) {
        await loadArt(page, index * 5 + 4, 'painted', true);
        const inspect = (clock: number, phase: number) => page.evaluate(({ clock, phase }) => {
            const h = window.__FERRAILLE_TEST__;
            if (!h) throw new Error('Scène absente');
            const max = h.read().boss?.maxHp ?? 0;
            h.inspect({ bossClock: clock, bossHp: phase === 1 ? max : phase === 2 ? max / 2 : 1 });
            return { frames: h.images().map(image => image.name), text: h.hudText() };
        }, { clock, phase });
        const closed = await inspect(0, 1);
        expect(closed.frames).toContain(name + '-plaque');
        expect(closed.frames).not.toContain('m-coeur');
        expect(closed.text).toContain('P1 BLINDÉ');
        for (const phase of name === 'reacteur' ? [1, 2, 3] : [1]) {
            const open = await inspect(1300, phase);
            expect(open.frames).toContain('m-coeur');
            expect(open.frames).toContain(name + '-arme');
            expect(open.frames).toContain(name + '-arme-d');
            expect(open.text).toContain('P' + String(phase) + ' OUVERT');
            if (name === 'reacteur') expect(open.frames.filter(frame => frame === 'ecrou')).toHaveLength(phase);
        }
    }
});

test('F-SCENE-01 quatre palettes, parallaxe relative et texte réel des munitions', async ({ page }, info) => {
    await forceClassic(page);
    await page.goto('/?test=1#/ferraille');
    await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    await readyArt(page, 'classic');
    await tap(page, '#resume', info.project.name === 'mobile-chromium');
    const palettes = [
        { level: 0, colors: [0x101e30, 0x182e43, 0x5e8d91] },
        { level: 5, colors: [0x392a25, 0x76513b, 0xd4a568] },
        { level: 10, colors: [0x102d28, 0x1d4b38, 0x83ae68] },
        { level: 15, colors: [0x121329, 0x292949, 0x8b8fc1] },
    ];
    for (const { level, colors } of palettes) {
        await loadArt(page, level, 'classic');
        const rendering = await page.evaluate(() => {
            const h = window.__FERRAILLE_TEST__;
            h?.inspect({ heroX: 300, weapon: 'grenade', ammo: 7, score: 913 });
            return { before: h?.rendering(), text: h?.hudText() };
        });
        expect(rendering.before?.palette).toEqual(colors);
        expect(rendering.text).toContain('GRENADES · 7'); expect(rendering.text).toContain('913 pts');
        expect(rendering.text).not.toContain('GRENADES · 913');
        const after = await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.inspect({ heroX: 400 }); return h?.rendering(); });
        const before = rendering.before;
        if (!after || !before) throw new Error('Rendu absent');
        expect(after.camera - before.camera).toBe(100);
        expect(after.layers.map((layer, i) => layer.x - (before.layers[i]?.x ?? NaN))).toEqual([-15, -30, -55]);
        expect(after.layers[1]?.factor).toBeGreaterThan(after.layers[0]?.factor ?? NaN);
        await page.screenshot({ path: `test-results/screenshots/ferraille-palette-${String(level + 1)}-${info.project.name}.png` });
    }
});

for (const level of [5, 10, 15, 20, 25, 30]) test(`F-SCENE-02 gardien ${String(level)} silhouette cœur nom et vie`, async ({ page }, info) => {
    await forceClassic(page);
    await page.goto('/?test=1#/ferraille');
    await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    await loadArt(page, level - 1, 'classic', true);
    await tap(page, '#resume', info.project.name === 'mobile-chromium');
    await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(201));
    const expected = ['ÉVENTREUR', 'PILON', 'SCARABOMBE', 'FAUCHEUSE', 'TENAILLE', 'RÉACTEUR'][level / 5 - 1];
    if (!expected) throw new Error('Nom absent');
    const closed = await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.inspect({ bossClock: 0 }); return { drawing: h?.rendering(), text: h?.hudText() }; });
    expect(closed.drawing?.boss?.name).toBe(expected); expect(closed.text).toContain(expected);
    expect(closed.text).toContain('BLINDÉ'); expect(closed.drawing?.boss?.core.exposed).toBe(false);
    expect(closed.drawing?.boss?.parts.length).toBeGreaterThanOrEqual(3);
    expect(closed.drawing?.boss?.health.hp).toBeGreaterThan(0);
    const shapes: string[] = [];
    for (const phase of level === 30 ? [1, 2, 3] : [1]) {
        const appearance = await page.evaluate(phase => {
            const h = window.__FERRAILLE_TEST__, max = h?.read().boss?.maxHp ?? 1;
            h?.inspect({ bossHp: phase === 1 ? max : phase === 2 ? max / 2 : 1, bossClock: 1300 });
            return { drawing: h?.rendering(), text: h?.hudText() };
        }, phase);
        expect(appearance.drawing?.boss?.core.exposed).toBe(true); expect(appearance.text).toContain(`P${String(phase)} OUVERT`);
        expect(appearance.drawing?.boss?.core.color).not.toBe(closed.drawing?.boss?.core.color);
        expect(appearance.drawing?.boss?.phase).toBe(phase);
        if (!appearance.drawing?.boss) throw new Error('Gardien absent');
        shapes.push(appearance.drawing.boss.shape);
        await page.screenshot({ path: `test-results/screenshots/ferraille-boss-${String(level)}-phase${String(phase)}-${info.project.name}.png` });
    }
    expect(new Set(shapes).size).toBe(level === 30 ? 3 : 1);
    const blinking = await page.evaluate(() => window.__FERRAILLE_TEST__?.rendering().boss?.core.alpha);
    await page.evaluate(() => { window.__FERRAILLE_TEST__?.advance(200); });
    expect(await page.evaluate(() => window.__FERRAILLE_TEST__?.rendering().boss?.core.alpha)).not.toBe(blinking);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const steady = await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.advance(0); return h?.rendering(); });
    await page.evaluate(() => { window.__FERRAILLE_TEST__?.advance(200); });
    const later = await page.evaluate(() => window.__FERRAILLE_TEST__?.rendering());
    expect(steady?.reducedMotion).toBe(true); expect(later?.boss?.core.alpha).toBe(steady?.boss?.core.alpha);
    expect(later?.boss?.core.exposed).toBe(true);
});

test('F-SCENE-03 les six descriptions de rendu sont distinctes deux à deux', async ({ page }) => {
    await page.goto('/?test=1#/ferraille');
    await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    const silhouettes = new Set<string>();
    for (const [i, name] of guardianNames.entries()) {
        await loadArt(page, i * 5 + 4, 'painted', true);
        const frames = await page.evaluate(() => window.__FERRAILLE_TEST__?.images().map(image => image.name) ?? []);
        expect(frames).toContain('tibia');
        for (const part of ['corps', 'arme', 'arme-d', 'plaque']) expect(frames).toContain(name + '-' + part);
        silhouettes.add(frames.filter(frame => frame.startsWith(name + '-')).join());
    }
    expect(silhouettes.size).toBe(6);
    await forceClassic(page);
    const descriptions = [];
    for (const index of [4, 9, 14, 19, 24, 29]) {
        await loadArt(page, index, 'classic', true);
        descriptions.push(await page.evaluate(() => window.__FERRAILLE_TEST__?.rendering().boss));
    }
    for (const key of ['name', 'shape', 'colors', 'parts'] as const) expect(new Set(descriptions.map(d => JSON.stringify(d?.[key]))).size).toBe(6);
});
test('F20 tactile : Saut plus gros que Tir et Super, joystick à gauche du héros, héros jamais sous une commande', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium', 'Commandes tactiles');
    const exposed = async () => page.evaluate(() => {
        const canvas = document.querySelector('#game canvas')?.getBoundingClientRect(), hero = window.__FERRAILLE_TEST__?.layout().hero;
        if (!canvas || !hero) throw new Error('Géométrie absente');
        const k = canvas.width / (window.__FERRAILLE_TEST__?.usefulArea().width ?? 360), box = { x: canvas.x + hero.x * k, y: canvas.y + hero.y * k, width: hero.width * k, height: hero.height * k };
        const controls = [...document.querySelectorAll<HTMLElement>('#touch-controls button, #touch-controls .joystick, #pause')].map(e => ({ id: e.id || e.className, r: e.getBoundingClientRect() })).filter(c => c.r.width > 0);
        const size = (id: string) => document.querySelector(`#${id}`)?.getBoundingClientRect().width ?? 0;
        const joystick = document.querySelector('#touch-controls .joystick')?.getBoundingClientRect();
        const hud = document.querySelector('#ferraille-hud:not([hidden])')?.getBoundingClientRect();
        const protectedAreas = hud ? [box, hud] : [box];
        return {
            under: controls.filter(c => protectedAreas.some(b => c.r.x < b.x + b.width && c.r.x + c.r.width > b.x && c.r.y < b.y + b.height && c.r.y + c.r.height > b.y)).map(c => c.id),
            jump: size('ferraille-jump'), fire: size('ferraille-fire'), special: size('ferraille-special'),
            joystickRight: joystick ? joystick.x + joystick.width : 1e4, heroLeft: box.x, side: document.body.classList.contains('side-controls'),
        };
    });
    for (const [width, height] of [[405, 480], [360, 640], [780, 412]] as const) {
        await page.setViewportSize({ width, height });
        // A distinct query per size: the same URL again would only be a hash change, not a fresh game.
        await page.goto(`/?test=1&taille=${String(width)}#/ferraille`);
        await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
        await readyArt(page);
        await tap(page, '#resume', true);
        await page.evaluate(() => { window.__FERRAILLE_TEST__?.advance(0); });
        const start = await exposed();
        expect(start.jump).toBeGreaterThan(start.fire); expect(start.jump).toBeGreaterThan(start.special);
        // 405×480: the layout keeps the bottom row (chooseLayout, L08: side bands only gain there when the
        // game frees rows under its canvas, which Ferraille does not). In landscape it overlays the scenery.
        if (width === 405) expect(start.side).toBe(false);
        if (width > height) expect(start.joystickRight).toBeLessThanOrEqual(start.heroLeft);
        expect(start.under, `${String(width)}×${String(height)} départ`).toEqual([]);
        // Walk, jump, and look again at each step.
        await walk(page, true, async () => {
            for (let i = 0; i < 6; i++) {
                await page.evaluate(() => { window.__FERRAILLE_TEST__?.advance(250); });
                expect((await exposed()).under, `${String(width)}×${String(height)} pas ${String(i)}`).toEqual([]);
            }
        });
    }
});

// F-FX-05: destroying the entry turret now bursts into scrap with a floating +100,
// in the real scene, with no shake or red edges (those belong to the hero being hit).
test('F-FX-05 la tourelle d’entrée détruite éclate en ferraille, sans retour « héros touché »', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium');
    await page.goto('/?test=1#/ferraille');
    await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.loadLevel(0, 460); h?.advance(0); });
    await readyArt(page);
    await tap(page, '#resume', false);
    await page.keyboard.down('KeyX');
    let kills = 0;
    for (let i = 0; i < 80 && !kills; i++) kills = await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.advance(50); return h?.impacts().counts.kills ?? 0; });
    await page.keyboard.up('KeyX');
    expect(kills).toBeGreaterThanOrEqual(1);
    const fx = await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.advance(120); return h?.impacts(); });
    expect(fx?.bursts).toContain('scrap'); expect(fx?.bursts).toContain('score');
    expect(fx?.counts.hurts).toBe(0); expect(fx?.red).toBe(0);
    await page.screenshot({ path: `test-results/screenshots/ferraille-impact-${info.project.name}.png` });
});
// F-FX-07: in the real scene, C fires a visible beam; a life lost with the fan says what hit
// and that the fan is lost.
test('F-FX-07 super-tir visible, vie perdue qui dit la cause et l’arme perdue', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium');
    await page.goto('/?test=1#/ferraille');
    await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.loadLevel(0, 460); h?.advance(0); });
    await readyArt(page);
    await tap(page, '#resume', false);
    await expect(page.locator('#keyboard-help')).toContainText('C : super-tir');
    await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(201));
    await page.keyboard.press('KeyC');
    const beam = await page.evaluate(() => window.__FERRAILLE_TEST__?.impacts());
    expect(beam?.counts.beams).toBe(1); expect(beam?.bursts).toContain('beam');
    await page.screenshot({ path: `test-results/screenshots/ferraille-super-tir-${info.project.name}.png` });
    // The beam may already have destroyed the entry turret: the hurt comes from the pit of the danger scenario.
    await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.advance(400); h?.scenario('danger'); h?.advance(0); h?.inspect({ weapon: 'fan', ammo: 30 }); });
    await readyArt(page);
    await page.keyboard.down('ArrowRight');
    let message = '';
    for (let i = 0; i < 200 && !message; i++) message = await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.advance(50); return h?.impacts().message ?? ''; });
    await page.keyboard.up('ArrowRight');
    expect(message).toBe('Chute · Arme perdue : Éventail');
    await page.screenshot({ path: `test-results/screenshots/ferraille-cause-${info.project.name}.png` });
});

// Phone window under Chrome's bar (360 × 430) and a short phone (390 × 664): the game takes the width, the HUD and
// the play field do not overlap, and the controls stay under the canvas, inside the window, at least 56 px.
type Box = { x: number; y: number; width: number; height: number };
const meets = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
for (const [width, height] of [[360, 430], [390, 664]] as const) for (const level of [0, 29]) test(`F-FILL ${String(width)}×${String(height)} niveau ${String(level + 1)} : le jeu prend la largeur, bandeau et terrain sans recouvrement`, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium', 'téléphone');
    await page.setViewportSize({ width, height });
    await page.goto('/?test=1#/ferraille');
    await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
    await page.evaluate(level => { const h = window.__FERRAILLE_TEST__; h?.loadLevel(level, 28); h?.advance(0); }, level);
    await readyArt(page);
    await tap(page, '#resume', true);
    await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(100));
    const canvas = await page.locator('#game canvas').boundingBox(); if (!canvas) throw new Error('Canevas absent');
    expect.soft(canvas.width, 'largeur du jeu ≥ 90 % de la fenêtre').toBeGreaterThanOrEqual(0.9 * width);
    // The hook gives game pixels: the canvas size of a full-screen game, the 360 × 640 world of a FIT one.
    const { view, game } = await page.evaluate(() => ({ view: window.__FERRAILLE_TEST__?.layout(), game: window.__FERRAILLE_TEST__?.usefulArea() }));
    if (!view || !game) throw new Error('Zones absentes');
    const k = canvas.width / game.width, toScreen = (b: Box): Box => ({ x: canvas.x + b.x * k, y: canvas.y + b.y * k, width: b.width * k, height: b.height * k });
    const hud = toScreen(view.hud), field = toScreen(view.world), hero = toScreen(view.hero);
    expect.soft(meets(hud, field), 'bandeau × terrain').toBe(false);
    for (const [name, b] of [['bandeau', hud], ['terrain', field]] as const) {
        expect.soft(b.x, `${name} dans la fenêtre`).toBeGreaterThanOrEqual(-0.5); expect.soft(b.x + b.width, `${name} dans la fenêtre`).toBeLessThanOrEqual(width + 0.5);
        expect.soft(b.y + b.height, `${name} dans le canevas`).toBeLessThanOrEqual(canvas.y + canvas.height + 0.5);
    }
    expect.soft(meets(hero, field), 'héros sur le terrain').toBe(true);
    for (const id of ['#ferraille-special', '#ferraille-fire', '#ferraille-jump', '#touch-controls .joystick']) {
        const b = await page.locator(id).boundingBox(); if (!b) throw new Error(id);
        expect.soft(b.width, id).toBeGreaterThanOrEqual(56); expect.soft(b.height, id).toBeGreaterThanOrEqual(56);
        expect.soft(b.x, id).toBeGreaterThanOrEqual(0); expect.soft(b.x + b.width, id).toBeLessThanOrEqual(width + 0.5);
        expect.soft(b.y + b.height, id).toBeLessThanOrEqual(height + 0.5);
        expect.soft(meets(b, canvas), `${id} hors du canevas`).toBe(false);
    }
});

async function checkProjection(page: Page, mobile: boolean) {
    const { p, canvas, hud, controls, font, text } = await page.evaluate(async mobile => {
        // Phaser updates worldView at pre-render, after the scene's update.
        await new Promise<void>(resolve => requestAnimationFrame(() => { requestAnimationFrame(() => { resolve(); }); }));
        const h = window.__FERRAILLE_TEST__, panel = document.querySelector('#ferraille-hud');
        if (!h || !panel) throw new Error('HUD absent');
        const rect = (selector: string) => {
            const b = document.querySelector(selector)?.getBoundingClientRect();
            if (!b) throw new Error(selector);
            return { x: b.x, y: b.y, width: b.width, height: b.height };
        };
        const ids = mobile ? ['.joystick', '#ferraille-jump', '#ferraille-fire', '#ferraille-special', '#pause'] : ['#pause', '#levels', '#restart'];
        return { p: h.projection(), canvas: rect('#game canvas'), hud: rect('#ferraille-hud'), controls: ids.map(rect),
            font: parseFloat(getComputedStyle(panel).fontSize), text: h.hudText() };
    }, mobile);
    const { worldView, viewport, zoom } = p;
    expect(viewport).toEqual({ x: 0, y: 0, width: canvas.width, height: canvas.height });
    expect(worldView.width * zoom).toBeCloseTo(canvas.width);
    expect(worldView.height * zoom).toBeCloseTo(canvas.height);
    const project = (b: Box): Box => ({ x: canvas.x + viewport.x + (b.x - worldView.x) * zoom,
        y: canvas.y + viewport.y + (b.y - worldView.y) * zoom, width: b.width * zoom, height: b.height * zoom });
    const hero = project(p.actor);
    const clear = (b: Box) => {
        expect(b.x).toBeGreaterThanOrEqual(canvas.x);
        expect(b.y).toBeGreaterThanOrEqual(canvas.y);
        expect(b.x + b.width).toBeLessThanOrEqual(canvas.x + canvas.width);
        expect(b.y + b.height).toBeLessThanOrEqual(canvas.y + canvas.height);
        for (const c of [hud, ...controls]) expect(meets(b, c)).toBe(false);
    };
    clear(hero);
    expect(hero.x).toBeGreaterThan(hud.x + hud.width);
    for (const c of controls) expect(meets(hud, c)).toBe(false);
    expect(font).toBeGreaterThanOrEqual(16);
    if (canvas.width === 1920) expect(font).toBeCloseTo(22);
    expect(hud.width).toBeLessThanOrEqual(canvas.width * (canvas.width === 844 ? .4 : .46));
    expect(text).not.toMatch(/\n\s*\n/);
    const stick = controls[0], left = mobile && stick ? stick.x + stick.width : canvas.x;
    const right = mobile ? Math.min(...controls.slice(1).map(c => c.x)) : canvas.x + canvas.width;
    const scale = 2.6 * zoom, origin = hero.x + hero.width / 2 - 6 * scale;
    expect((origin - left) / scale).toBeGreaterThanOrEqual(42);
    expect((right - origin) / scale).toBeGreaterThanOrEqual(360 / 2.6 - 32);
    let edge = canvas.x;
    for (const plate of p.plates.map(project).sort((a, b) => a.x - b.x)) {
        expect(plate.x).toBeLessThanOrEqual(edge + .01);
        expect(plate.y).toBeLessThanOrEqual(canvas.y);
        expect(plate.y + plate.height).toBeGreaterThanOrEqual(canvas.y + canvas.height);
        edge = plate.x + plate.width;
    }
    expect(edge).toBeGreaterThanOrEqual(canvas.x + canvas.width);
    expect(meets(project(p.ground), canvas)).toBe(true);
    if (!p.door) throw new Error('Porte classique absente');
    return { clear, door: project(p.door), shots: p.shots.map(project), origin, text, hud, actor: p.actor };
}

async function encounters(page: Page, mobile: boolean) {
    for (const level of [11, 17, 14, 24]) {
        await loadArt(page, level, 'classic');
        await page.evaluate(level => {
            const h = window.__FERRAILLE_TEST__;
            h?.advance(level === 11 ? 451 : 201);
            if (level === 14 || level === 24) { h?.scenario('showcase'); h?.inspect({ bossClock: 590 }); }
            h?.advance(level === 14 || level === 24 ? 17 : 0);
            h?.inspect({ weapon: 'grenade', ammo: 12, shield: true });
        }, level);
        const v = await checkProjection(page, mobile);
        expect(v.text).toContain('BOUCLIER');
        expect(v.text).toContain('GRENADES · 12');
        if (level === 11) expect(await page.evaluate(() => window.__FERRAILLE_TEST__?.art().visible.some(k => k.includes('vehicles')))).toBe(true);
        if (level === 11) expect(v.actor).toMatchObject({ width: 148, height: 126 });
        if (level === 17) expect(v.text).toContain('OTAGES');
        if (level === 14) {
            expect(v.text).toContain('SCARABOMBE · P1');
            expect(v.shots).toHaveLength(3);
            const bomb = v.shots[1];
            if (!bomb) throw new Error('Bombe absente');
            v.clear(bomb);
            expect(bomb.x).toBeLessThan(v.origin);
            expect(bomb.x + bomb.width).toBeGreaterThan(v.origin);
            await page.evaluate(() => window.__FERRAILLE_TEST__?.inspect({ ammo: 9 }));
            expect((await checkProjection(page, mobile)).hud).toEqual(v.hud);
        }
        if (level === 24) {
            expect(v.shots).toHaveLength(2);
            for (const shot of v.shots) v.clear(shot);
            expect(v.shots[0]?.x).toBeLessThan(v.origin);
            expect(v.shots[1]?.x).toBeGreaterThan(v.origin);
        }
    }
}

async function boxOf(page: Page, selector: string) {
    const b = await page.locator(selector).boundingBox();
    if (!b) throw new Error(selector);
    return b;
}
async function centered(page: Page, selector: string, width: number, height: number): Promise<void> {
    const panel = await boxOf(page, selector);
    expect(Math.abs(panel.x + panel.width / 2 - width / 2)).toBeLessThan(2);
    expect(Math.abs(panel.y + panel.height / 2 - height / 2)).toBeLessThan(10);
    expect(panel.y).toBeGreaterThanOrEqual(0);
    expect(panel.y + panel.height).toBeLessThanOrEqual(height);
    expect(panel.width).toBeLessThanOrEqual(width);
}
for (const [width, height, mobile] of [[844, 390, true], [740, 360, true], [1280, 800, false], [1920, 1080, false]] as const) {
    test(`Ferraille bord à bord ${String(width)}×${String(height)}`, async ({ page }, info) => {
        test.skip(mobile !== (info.project.name === 'mobile-chromium'));
        await page.setViewportSize({ width, height });
        await forceClassic(page);
        await page.goto('/?test=1#/ferraille');
        await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
        await expect(page.locator('#resume')).toBeVisible();
        const box = (selector: string) => boxOf(page, selector);
        const canvas = await box('#game canvas');
        expect(canvas.width).toBeGreaterThanOrEqual(.98 * width);
        expect(canvas.height).toBeGreaterThanOrEqual((mobile ? 1 : .85) * height);
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height);
        await centered(page, '#pause-panel', width, height);
        await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(0));
        await tap(page, '#resume', mobile);
        if (!mobile) await expect(page.locator('#touch-controls')).toBeHidden();
        await expect(page.locator('#ferraille-hud')).toContainText('Super-tir');
        const controls = await Promise.all((mobile ? ['.joystick', '#ferraille-jump', '#ferraille-fire', '#ferraille-special', '#pause'] : ['#pause', '#levels', '#restart']).map(box));
        for (const [i, c] of controls.entries()) {
            expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(mobile ? [120, 72, 56, 56, 44][i] ?? 44 : 44);
            expect(c.x + c.width).toBeLessThanOrEqual(width);
            expect(c.y + c.height).toBeLessThanOrEqual(height);
        }
        await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.loadLevel(0); h?.advance(0); h?.inspect({ heroX: 80 }); });
        await readyArt(page, 'classic');
        await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(201));
        const before = await checkProjection(page, mobile);
        await page.keyboard.down('ArrowLeft');
        await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(100));
        await page.keyboard.up('ArrowLeft');
        expect((await read(page))?.hero.x).toBeLessThan(80);
        expect((await checkProjection(page, mobile)).origin).toBeGreaterThan(before.origin);
        await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.loadLevel(0); h?.advance(0); });
        await readyArt(page, 'classic');
        await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(201));
        const door = (await read(page))?.door ?? 0;
        for (const heroX of [32, door / 2, door - 14]) {
            await page.evaluate(heroX => window.__FERRAILLE_TEST__?.inspect({ heroX }), heroX);
            const v = await checkProjection(page, mobile);
            if (heroX === door - 14) v.clear(v.door);
        }
        await page.evaluate(() => window.__FERRAILLE_TEST__?.inspect({ heroX: 32 }));
        const client = mobile ? await page.context().newCDPSession(page) : null;
        if (client) await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: controls.slice(0, 3).map((b, id) => ({ id, x: b.x + (id ? b.width / 2 : 105), y: b.y + b.height / 2 })) });
        else for (const key of ['ArrowRight', 'Space', 'KeyX']) await page.keyboard.down(key);
        await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(100));
        const active = await read(page);
        expect(active?.hero.x).toBeGreaterThan(32);
        expect(active?.hero.y).toBeLessThan(220);
        expect(active?.shots.some(p => p.friendly)).toBe(true);
        expect(active?.fingerInput.controls).toMatchObject({ x: 1, fire: true, jump: true });
        await checkProjection(page, mobile);
        if (!active) throw new Error('Partie absente');
        for (const heroX of [door / 2, door - 14, active.hero.x]) {
            await page.evaluate(heroX => window.__FERRAILLE_TEST__?.inspect({ heroX }), heroX);
            const v = await checkProjection(page, mobile);
            if (heroX === door - 14) v.clear(v.door);
        }
        const size = mobile ? { width: height, height: width } : { width: 1100, height: 720 };
        await page.setViewportSize(size);
        await expect.poll(() => page.evaluate(() => window.__FERRAILLE_TEST__?.usefulArea().width)).toBe(size.width);
        expect((await read(page))?.hero).toEqual(active.hero);
        expect((await read(page))?.fingerInput.controls).toEqual({ x: 0, y: 0, jump: false, fire: false });
        for (let i = 0; i < 3; i++) {
            if (!client) await page.keyboard.down('ArrowRight');
            await page.evaluate(() => window.__FERRAILLE_TEST__?.advance(80));
            expect((await read(page))?.fingerInput.controls).toEqual({ x: 0, y: 0, jump: false, fire: false });
        }
        if (client) {
            await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await client.detach();
            // The portrait reference is on the scrolling part of the level, past the left camera stop.
            await page.evaluate(() => { const h = window.__FERRAILLE_TEST__; h?.loadLevel(0); h?.advance(0); h?.inspect({ heroX: 300 }); });
            await readyArt(page, 'classic');
            const v = await page.evaluate(() => window.__FERRAILLE_TEST__?.layout());
            if (!v) throw new Error('Plan absent');
            expect((await box('#game canvas')).height).toBe(width - 120);
            expect([v.world, v.hud, v.hero].map(b => Object.values(b).map(Math.round))).toEqual(height === 390
                ? [[0, 103, 390, 572], [9, 7, 312, 90], [118, 514, 34, 62]]
                : [[0, 93, 360, 527], [8, 7, 283, 82], [109, 472, 31, 57]]);
        } else for (const key of ['ArrowRight', 'Space', 'KeyX']) await page.keyboard.up(key);
    });

    // Its own test: software rendering of a large window would otherwise exceed the time limit of a single test.
    test(`Ferraille rencontres et victoire ${String(width)}×${String(height)}`, async ({ page }, info) => {
        test.skip(mobile !== (info.project.name === 'mobile-chromium'));
        await page.setViewportSize({ width, height });
        await forceClassic(page);
        await page.goto('/?test=1#/ferraille');
        await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
        await expect(page.locator('#resume')).toBeVisible();
        await tap(page, '#resume', mobile);
        await encounters(page, mobile);
        // Reuse the page for a tablet, then come back for the victory. Extreme desktop windows have their own tests.
        const [w, h] = !mobile ? [1024, 700] : width === 844 ? [1024, 768] : [1180, 820];
        await page.setViewportSize({ width: w, height: h });
        await expect.poll(() => page.evaluate(() => window.__FERRAILLE_TEST__?.usefulArea().width)).toBe(w);
        if (mobile) await encounters(page, true);
        await page.setViewportSize({ width, height });
        await expect.poll(() => page.evaluate(() => window.__FERRAILLE_TEST__?.usefulArea().width)).toBe(width);
        await victory(page, mobile, 'classic');
        await centered(page, '#result', width, height);
    });
}

for (const [width, height] of [[600, 320], [600, 1200], [1920, 320], [2560, 1440]] as const) {
    test(`Ferraille fenêtre de bureau redimensionnée ${String(width)}×${String(height)}`, async ({ page }, info) => {
        test.skip(info.project.name !== 'desktop-chromium');
        await page.setViewportSize({ width: 1280, height: 800 });
        await forceClassic(page);
        await page.goto('/?test=1#/ferraille');
        await expect.poll(() => page.evaluate(() => Boolean(window.__FERRAILLE_TEST__))).toBe(true);
        await page.locator('#resume').click();
        await page.setViewportSize({ width, height });
        await expect.poll(() => page.evaluate(() => window.__FERRAILLE_TEST__?.usefulArea().width)).toBe(width);
        await page.evaluate(() => {
            document.querySelector('#game')?.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
            window.__FERRAILLE_TEST__?.loadLevel(11);
            window.__FERRAILLE_TEST__?.advance(0);
        });
        await expect(page.locator('#keyboard-help')).toBeVisible();
        await expect(page.locator('#touch-help')).toBeHidden();
        await readyArt(page, 'classic');
        await checkProjection(page, false);
    });
}
