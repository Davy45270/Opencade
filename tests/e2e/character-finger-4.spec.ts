import { readyArt, finishPreview } from './ferraille-ready';
import { test, expect } from './fixture';
import type { Page, TestInfo } from '@playwright/test';
import { Finger } from './finger-stepped';
import { FingerClock } from './finger-clock';
import { Engine as Runner } from '../../src/engines/ferraille/engine';
import { pilot as run } from '../../src/engines/ferraille/pilot';
import { Engine as Fleet } from '../../src/engines/essaim/engine';
import { pilot as fly } from '../../src/engines/essaim/pilot';
import { Engine as Bricks } from '../../src/engines/briqueterie/engine';
import { controller } from '../../scripts/briqueterie-pilot.js';
type Game = 'ferraille' | 'briqueterie' | 'essaim';
async function read(page: Page, game: Game) {
    return page.evaluate(game => {
        const hook = game === 'ferraille' ? window.__FERRAILLE_TEST__ : game === 'essaim' ? window.__ESSAIM_TEST__ : window.__BRIQUETERIE_TEST__;
        if (!hook) throw new Error('Missing hook'); return hook.read();
    }, game);
}
async function capture(page: Page, info: TestInfo, name: string) {
    const path = info.outputPath(`${name}.png`); await page.screenshot({ path }); await info.attach(name, { path, contentType: 'image/png' });
}
async function layout(page: Page) {
    const boxes = await page.evaluate(() => {
        const box = (element: Element) => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
        const canvas = document.querySelector('#game canvas'); if (!canvas) throw new Error('Missing field');
        const field = box(canvas), s = window.__ESSAIM_TEST__?.read(); if (!s || !('cannon' in s)) throw new Error('Missing ship');
        const ship = { x: field.x + (s.cannon - 29) / 360 * field.w, y: field.y + 521 / 640 * field.h, w: 58 / 360 * field.w, h: 58 / 640 * field.h };
        // Layout size (offsetWidth): a just-released button may still be scaling back from its pressed state.
        return { field, ship, controls: [...document.querySelectorAll<HTMLElement>('#touch-controls button')].map(e => ({ ...box(e), w: e.offsetWidth, h: e.offsetHeight })) };
    });
    const overlap = (a: typeof boxes.field, b: typeof boxes.field) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    for (const [i, button] of boxes.controls.entries()) {
        expect(button.w).toBeGreaterThanOrEqual(56); expect(button.h).toBeGreaterThanOrEqual(56);
        expect(overlap(button, boxes.field)).toBe(false); expect(overlap(button, boxes.ship)).toBe(false);
        for (const other of boxes.controls.slice(i + 1)) expect(overlap(button, other)).toBe(false);
    }
    return boxes;
}
// The shell lays the controls out on an animation frame and the canvas follows the resize on later frames: with the
// clock frozen, present frames until the controls stop moving and each one receives a touch at its own centre.
async function settle(page: Page, selectors: string[]): Promise<void> {
    // Rendering and ResizeObserver run in real time while animation frames follow the frozen clock: each frame
    // also leaves 50 ms of real time, and the layout counts as settled after three identical frames.
    let last = '', same = 0;
    for (let frame = 0; frame < 60; frame++) {
        await page.clock.runFor(17); await page.waitForTimeout(50);
        const now = await page.evaluate(selectors => selectors.map(selector => {
            const element = document.querySelector(selector); if (!element) return 'absent';
            const r = element.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return `${String(Math.round(r.x))},${String(Math.round(r.y))},${String(Math.round(r.width))},${String(Math.round(r.height))},${String(Boolean(hit && element.contains(hit)))}`;
        }).join('|'), selectors);
        same = now === last ? same + 1 : 0; last = now;
        if (same >= 2 && !now.includes('false') && !now.includes('absent')) return;
    }
    throw new Error(`Mise en page instable : ${last}`);
}
for (const game of ['ferraille', 'briqueterie', 'essaim'] as const) test(`P-${game} doigt bruité / deux pouces, niveaux 1 et 10`, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium'); test.setTimeout(1800000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:character:v1', 'dragon'); });
    await Finger.prepare(page);
    await page.goto(`/?test=1#/${game}`);
    await expect.poll(() => page.evaluate(game => Boolean(game === 'ferraille' ? window.__FERRAILLE_TEST__ : game === 'essaim' ? window.__ESSAIM_TEST__ : window.__BRIQUETERIE_TEST__), game), { timeout: 30000 }).toBe(true);
    if (game === 'ferraille') await readyArt(page);
    const cdp = await page.context().newCDPSession(page), finger = await Finger.create(page, cdp), results: unknown[] = [], entries: unknown[] = [];
    try {
        await finger.press(['#resume']);
        for (const level of [0, 9]) {
            await page.evaluate(({ game, level }) => {
                if (game === 'ferraille') { window.__FERRAILLE_TEST__?.loadLevel(level, 28); window.__FERRAILLE_TEST__?.advance(0); }
                else if (game === 'essaim') { window.__ESSAIM_TEST__?.loadLevel(level, 28); window.__ESSAIM_TEST__?.advance(0); }
                else { window.__BRIQUETERIE_TEST__?.loadLevel(level, 28); window.__BRIQUETERIE_TEST__?.advance(0); }
            }, { game, level });
            if (game === 'ferraille') await finishPreview(page);
            const clock = new FingerClock(); clock.observe(await read(page, game)); let uses = 0, touchErrors = 0;
            // Briqueterie drags relatively: one finger stays down and moves; its landing point and the paddle there are kept.
            const brick = { down: false, key: '', landing: 0, origin: 180 };
            if (game === 'essaim') {
                await layout(page); await capture(page, info, 'essaim-controles-portrait');
                // Level 10 exercises the same two thumbs in landscape; the browser presents one frame (frozen clock)
                // so the side layout, applied on the next animation frame, is in place before it is measured.
                if (level === 9) { await page.setViewportSize({ width: 844, height: 390 }); await settle(page, ['#essaim-special', '#essaim-fire']); await layout(page); await capture(page, info, 'essaim-controles-paysage'); }
            }
            await capture(page, info, `perso-${game}-jeu`);
            while (clock.elapsed < 150000) {
                const state = await read(page, game); clock.observe(state); if (state.status !== 'playing') break;
                expect(state.character.id).toBe('dragon');
                const edge = { reland: false };
                const selectors: string[] = []; let stick: { x: number; y: number } | undefined, paddle: number | undefined, thumb: number | undefined, cannon = 180;
                if (game === 'ferraille' && 'hero' in state) {
                    const model = new Runner(); model.loadLevel(level, state.seed); model.loadState(state); model.step(clock.horizon); run(model);
                    const input = model.state.input;
                    if (input.x || input.y) stick = { x: input.x, y: input.y };
                    if (input.jump) selectors.push('#ferraille-jump'); if (input.fire) selectors.push('#ferraille-fire');
                    if (!uses && (state.ticks >= 120 || state.enemies.some(e => Math.abs(e.x - state.hero.x) < 65))) selectors.push('#ferraille-special');
                } else if (game === 'essaim' && 'cannon' in state) {
                    const model = new Fleet(level, state.seed); model.loadState(state); model.step(clock.horizon); fly(model, model.state.ticks);
                    const target = model.state.target ?? state.cannon, dx = target - model.state.cannon;
                    thumb = dx; cannon = state.cannon;
                    // A simultaneous left and right thumb packet, including at least one shield.
                    if (!state.specialUsed) selectors.push('#essaim-special');
                    if (model.has('charge') && state.ticks % 100 < 90) selectors.push('#essaim-fire');
                } else if (game === 'briqueterie' && 'bricks' in state) {
                    const model = new Bricks(level, state.seed); model.loadState(state); model.step(clock.horizon);
                    paddle = controller(model, state.ticks, 0);
                    // Launch: lifting the finger off the canvas (a tap launches).
                    if (state.ready && brick.down) { await finger.release(); brick.down = false; continue; }
                    if (!uses) selectors.push('#briqueterie-special');
                }
                if (game === 'briqueterie' && 'paddle' in state && !brick.down) brick.origin = state.paddle;
                const targets = await page.evaluate(({ selectors, stick, paddle, thumb, cannon, brick }) => {
                    const targets = selectors.map(selector => { const el = document.querySelector(selector); if (!el) throw new Error(selector); const r = el.getBoundingClientRect(); return { selector, x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
                    if (stick) { const r = document.querySelector('.joystick')?.getBoundingClientRect(); if (!r) throw new Error('Missing stick'); targets.push({ selector: '.joystick', x: r.x + r.width / 2 + stick.x * 43 / Math.hypot(stick.x, stick.y), y: r.y + r.height / 2 + stick.y * 43 / Math.hypot(stick.x, stick.y) }); }
                    // Essaim steers relatively from the left zone; a decision packet uses the canvas low zone instead (finger under the ship).
                    // The finger stays 13 px inside the canvas (noise ±12 px): in landscape the field is about 190 px wide, so 18 world units are only 9.5 px.
                    if (thumb !== undefined) { const r = document.querySelector('#game canvas')?.getBoundingClientRect(); if (!r) throw new Error('Missing canvas'); targets.push({ selector: '#game canvas', x: r.x + Math.max(13, Math.min(r.width - 13, Math.max(18, Math.min(342, cannon + thumb)) / 360 * r.width)), y: r.y + r.height * 610 / 640 }); }
                    if (paddle !== undefined) { const r = document.querySelector('#game canvas')?.getBoundingClientRect(); if (!r) throw new Error('Missing canvas'); targets.push({ selector: '#game canvas', x: brick.down ? Math.max(r.x + 16, Math.min(r.x + r.width - 16, brick.landing + (paddle - brick.origin) * r.width / 360)) : r.x + Math.max(20, Math.min(340, brick.origin)) / 360 * r.width, y: r.y + r.height * .94 }); }
                    // Relative drag: a finger out of room at the screen edge lifts and lands again over the paddle, as a player does.
                    let reland = false;
                    if (paddle !== undefined && brick.down) { const r = document.querySelector('#game canvas')?.getBoundingClientRect(); const x = brick.landing + (paddle - brick.origin) * (r?.width ?? 360) / 360; reland = !r || x < r.x + 16 || x > r.x + r.width - 16; }
                    return { targets, reland };
                }, { selectors, stick, paddle, thumb, cannon, brick }).then(({ targets, reland }) => { edge.reland = reland; return targets; });
                if (edge.reland) { await finger.advance(); await finger.release(); brick.down = false; continue; }
                const points = targets.map((t, id) => ({ id, x: t.x, y: t.y }));
                const missed = await page.evaluate(({ targets, points }) => points.some((p, i) => !document.elementFromPoint(p.x, p.y)?.closest(targets[i]?.selector ?? 'missing')), { targets, points });
                touchErrors += Number(missed);
                const key = targets.map(t => t.selector).join(',');
                if (game === 'briqueterie' && brick.down && key === brick.key) await finger.touch('touchMove', points, targets.map(t => t.selector));
                else if (points.length) {
                    await finger.touch('touchStart', points, targets.map(t => t.selector));
                    const canvas = targets.findIndex(t => t.selector === '#game canvas');
                    if (game === 'briqueterie' && canvas >= 0) { brick.down = true; brick.key = key; brick.landing = finger.entries.at(-1)?.points[canvas]?.x ?? targets[canvas]?.x ?? 0; brick.origin = (await read(page, game) as { paddle?: number }).paddle ?? brick.origin; }
                }
                else { await finger.advance(); await finger.release(); brick.down = false; }
                const accepted = await read(page, game);
                const activated = 'hero' in state && 'hero' in accepted
                    ? (accepted.specialCooldown ?? 0) > (state.specialCooldown ?? 0)
                    : 'specialUsed' in accepted && !('specialUsed' in state && state.specialUsed) && accepted.specialUsed === true;
                if (activated) uses++;
                entries.push({ timeMs: clock.elapsed, level: level + 1, points, selectors, missed });
            }
            await finger.release(); const final = await read(page, game);
            await finger.attach(info, `stepped-${game}-${String(level + 1)}.json`);
            await capture(page, info, `perso-${game}-${String(level + 1)}-after`);
            results.push({ level: level + 1, timeMs: clock.elapsed, uses, touchErrors, victory: final.status === 'won', score: final.score });
            expect(uses).toBeGreaterThan(0); expect(touchErrors).toBe(0); expect(final.status).toBe('won');
            // Separate presentation after driving: capture the actual active effect.
            await page.evaluate(({ game, level }) => {
                if (game === 'ferraille') { window.__FERRAILLE_TEST__?.loadLevel(level, 28); window.__FERRAILLE_TEST__?.advance(0); }
                else if (game === 'essaim') { window.__ESSAIM_TEST__?.loadLevel(level, 28); window.__ESSAIM_TEST__?.advance(0); }
                else { window.__BRIQUETERIE_TEST__?.loadLevel(level, 28); window.__BRIQUETERIE_TEST__?.advance(0); }
            }, { game, level });
            if (game === 'ferraille') await finishPreview(page);
            await finger.press([`#${game}-special`]);
            await capture(page, info, `perso-${game}-special`);
        }
    } finally {
        await finger.release(); await finger.attach(info); await cdp.detach();
        await info.attach(`perso-${game}-doigt-bruite.json`, { body: JSON.stringify({ latencyMs: 150, noisePx: 12, clock: 'stepped', results, entries }), contentType: 'application/json' });
    }
});
test('P-essaim le bouclier change la défaite en victoire en temps piloté', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium'); test.setTimeout(1800000);
    await Finger.prepare(page);
    await page.goto('/?test=1#/essaim'); await expect.poll(() => page.evaluate(() => !!window.__ESSAIM_TEST__), { timeout: 30000 }).toBe(true);
    const cdp = await page.context().newCDPSession(page), finger = await Finger.create(page, cdp), results = [];
    try {
        await finger.press(['#resume']);
        for (const special of [false, true]) {
            await page.evaluate(() => { window.__ESSAIM_TEST__?.scenario('special'); window.__ESSAIM_TEST__?.advance(0); });
            if (special) await finger.press(['#essaim-special']);
            await finger.until(async () => (await read(page, 'essaim')).status === (special ? 'won' : 'lost'));
            results.push({ special, final: await read(page, 'essaim') });
        }
        await capture(page, info, 'perso-essaim-special-decisif');
    } finally { await finger.release(); await finger.attach(info); await cdp.detach(); await info.attach('essaim-special-issue.json', { body: JSON.stringify({ results, entries: finger.entries }), contentType: 'application/json' }); }
});
