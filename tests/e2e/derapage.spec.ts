import { preferTop } from './derapage-view';
import { racingHeading } from './character-policy-2';
import { test, expect } from './fixture';
import { ANALOG_DEAD_ZONE, FULL_DEFLECTION } from '../../src/engines/derapage/physics';
test('Z08 Z09 podium, défaite, progression, commandes réelles et HUD séparé', async ({ page }, info) => {
    const mobile = info.project.name === 'mobile-chromium';
    const activate = async (selector: string) => { if (mobile) await page.locator(selector).tap(); else await page.locator(selector).click(); };
    const driveGate = async () => {
        if (mobile) {
            const b = await page.locator('#game canvas').boundingBox(); if (!b) throw new Error('Canevas absent');
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + 32, y: b.y + 32 }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x + 92, y: b.y + 32 }] });
            await page.evaluate(() => { window.requireDerapage().advance(1500); });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
        } else {
            await page.keyboard.down('ArrowRight'); await page.evaluate(() => { window.requireDerapage().advance(1500); }); await page.keyboard.up('ArrowRight');
        }
    };
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    await preferTop(page);
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await expect.poll(() => page.evaluate(() => Boolean(window.__ARCADE_TEST__?.games.derapage))).toBe(true);
    await activate('#resume'); await page.evaluate(() => { window.requireDerapage().advance(0); });
    const bounds = await page.evaluate(() => window.requireDerapage().bounds());
    expect(bounds.hud.height).toBeGreaterThan(40);
    if (info.project.name === 'mobile-chromium') {
        expect(bounds.forward.y).toBe(96);
        expect(bounds.hud.y + bounds.hud.height).toBeLessThanOrEqual(bounds.forward.y);
        expect(bounds.hud.x + bounds.hud.width).toBeLessThanOrEqual(bounds.map.x);
        await expect(page.locator('[data-derapage-hud] span').filter({ hasText: 'COUPE 1/4' })).toBeVisible();
    } else expect(bounds.hud.y + bounds.hud.height).toBeLessThanOrEqual(bounds.forward.y);
    const canvas = await page.locator('#game canvas').boundingBox(); if (!canvas) throw new Error('Canevas absent');
    for (const button of await page.locator('#touch-controls button').all()) {
        const b = await button.boundingBox(); if (b) { expect(b.width).toBeGreaterThanOrEqual(56); expect(b.height).toBeGreaterThanOrEqual(56); expect(b.x).toBeGreaterThanOrEqual(canvas.x + canvas.width * .4); expect(b.y + b.height).toBeLessThanOrEqual(canvas.y + canvas.height + .5); }
    }
    await page.screenshot({ path: `test-results/screenshots/derapage-play-${info.project.name}.png` });
    // The scenario is a legal last-gate state, still requiring the kart to drive across it.
    await page.evaluate(() => { window.requireDerapage().scenario('finish'); });
    await driveGate();
    expect(await page.evaluate(() => window.requireDerapage().read().status)).toBe('won'); await expect(page.locator('#next-level')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.requireDerapage().hudText())).toContain('COUPE 1/4');
    await page.screenshot({ path: `test-results/screenshots/derapage-won-${info.project.name}.png` });
    await activate('#next-level'); expect(await page.evaluate(() => window.requireDerapage().read().level)).toBe(1);
    await page.reload(); await expect(page.locator('#resume')).toBeVisible(); await activate('#resume');
    if (mobile) await activate('#pause'); await activate('#levels'); await expect(page.locator('#level-list button').nth(1)).toBeEnabled(); await activate('#close-levels');
    await page.evaluate(() => { window.requireDerapage().scenario('danger'); });
    await driveGate();
    expect(await page.evaluate(() => window.requireDerapage().read().status)).toBe('lost'); await expect(page.locator('#retry-level')).toBeVisible();
    await page.screenshot({ path: `test-results/screenshots/derapage-lost-${info.project.name}.png` });
    await activate('#retry-level'); expect(await page.evaluate(() => window.requireDerapage().read().status)).toBe('playing');
    await page.evaluate(() => { window.requireDerapage().loadLevel(29, 28); window.requireDerapage().advance(0); });
    await page.screenshot({ path: `test-results/screenshots/derapage-level30-${info.project.name}.png` });
});
test('Z02 Z03 maintien tactile ou clavier et absence de crochet en production', async ({ page }, info) => {
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    await preferTop(page);
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    if (info.project.name === 'mobile-chromium') await page.locator('#resume').tap(); else await page.locator('#resume').click();
    // Start the hold at exactly 2 s, independent of the frames between resume and the test clock.
    await page.evaluate(() => {
        const game = window.requireDerapage();
        game.loadLevel(0, 28);
        game.advance(2000);
    });
    expect(await page.evaluate(() => window.requireDerapage().read().frames)).toBe(120);
    const before = await page.evaluate(() => window.requireDerapage().read().karts[0]?.angle);
    if (info.project.name === 'mobile-chromium') {
        const field = await page.locator('#game canvas').boundingBox(); if (!field) throw new Error('Canevas absent');
        const drift = await page.locator('#derapage-drift').boundingBox();
        if (!drift) throw new Error('Dérapage absent');
        const cdp = await page.context().newCDPSession(page);
        const x = field.x + field.width * .3, y = field.y + field.height * .6;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + FULL_DEFLECTION + 4, y, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + FULL_DEFLECTION + 4, y, id: 1 }, { x: drift.x + 44, y: drift.y + 44, id: 2 }] });
        await page.evaluate(() => { window.requireDerapage().advance(700); });
        expect(await page.evaluate(() => window.requireDerapage().read().controls.steer)).toBeGreaterThan(0);
        expect(await page.evaluate(() => window.requireDerapage().read().karts[0]?.driftMs)).toBeGreaterThan(0);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
        expect(await page.evaluate(() => window.requireDerapage().read().controls.steer)).toBe(0);
    } else {
        await page.keyboard.down('ArrowRight'); await page.keyboard.down('Space'); await page.evaluate(() => { window.requireDerapage().advance(700); }); await page.keyboard.up('Space'); await page.keyboard.up('ArrowRight');
    }
    expect(await page.evaluate(() => window.requireDerapage().read().karts[0]?.angle)).not.toBe(before);
    await page.goto('/#/derapage'); await expect(page.locator('#game canvas')).toBeVisible(); expect(await page.evaluate(() => window.__DERAPAGE_TEST__)).toBeUndefined();
});

test('Z25 commandes analogiques mobiles, tailles et captures', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    await preferTop(page);
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').tap();
    await page.evaluate(() => { window.requireDerapage().loadLevel(14, 28); window.requireDerapage().advance(2000); });
    const canvas = await page.locator('#game canvas').boundingBox(); if (!canvas) throw new Error('Canevas absent');
    expect(canvas.y).toBeLessThanOrEqual(64);
    await expect(page.locator('#hud .center .hud-value')).toHaveText('00:02.00');
    await expect(page.locator('[data-derapage-hud] span').filter({ hasText: 'COUPE 1/4' })).toBeVisible();
    // The lap clock is only in the top bar; the band carries the race time (equal at the first lap) and the best lap.
    await expect(page.locator('[data-derapage-hud]')).not.toContainText(/TOUR \d/);
    await expect(page.locator('[data-derapage-hud]')).toContainText('COURSE 00:02.00');
    const drift = await page.locator('#derapage-drift').boundingBox();
    expect(drift).toMatchObject({ width: 88, height: 88 });
    if (!drift) throw new Error('Dérapage absent');
    const special = await page.locator('#derapage-special').boundingBox(), bonus = await page.locator('#derapage-bonus').boundingBox();
    if (!special || !bonus) throw new Error('Commandes absentes');
    for (const box of [special, bonus, drift]) { expect(box.width).toBeGreaterThanOrEqual(56); expect(box.height).toBeGreaterThanOrEqual(56); }
    // The race fills the phone and the buttons float over it, apart from each other.
    const screen = page.viewportSize(); if (!screen) throw new Error('Écran absent');
    expect(canvas.width * canvas.height).toBeGreaterThanOrEqual(.95 * screen.width * screen.height);
    for (const box of [special, bonus, drift]) {
        expect(box.x).toBeGreaterThanOrEqual(canvas.x + canvas.width * .4);
        expect(box.x + box.width).toBeLessThanOrEqual(canvas.x + canvas.width);
        expect(box.y + box.height).toBeLessThanOrEqual(canvas.y + canvas.height);
        for (const other of [special, bonus, drift]) if (other !== box)
            expect(box.x + box.width <= other.x || other.x + other.width <= box.x || box.y + box.height <= other.y || other.y + other.height <= box.y).toBe(true);
    }
    expect(await page.evaluate(() => [...document.querySelectorAll('#touch-controls button, #touch-controls output')].filter(e => e.getClientRects().length > 0).map(e => e.id).sort())).toEqual(['derapage-bonus', 'derapage-drift', 'derapage-special']);
    await expect(page.locator('#derapage-left, #derapage-right')).toHaveCount(0);
    const cdp = await page.context().newCDPSession(page);
    const x = canvas.x + canvas.width * .25, y = canvas.y + canvas.height * .6;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    for (const delta of [ANALOG_DEAD_ZONE - 1, ANALOG_DEAD_ZONE + 1, -33, 33, -FULL_DEFLECTION, FULL_DEFLECTION]) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + delta, y, id: 1 }] });
        await page.evaluate(() => { window.requireDerapage().advance(0); });
        const expected = Math.sign(delta) * Math.min(1, Math.max(0, Math.abs(delta) - ANALOG_DEAD_ZONE) / (FULL_DEFLECTION - ANALOG_DEAD_ZONE));
        expect(await page.evaluate(() => window.requireDerapage().read().controls.steer)).toBeCloseTo(expected, 6);
    }
    await page.screenshot({ path: 'test-results/screenshots/derapage-mobile-controls.png' });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
    expect(await page.evaluate(() => window.requireDerapage().read().controls.steer)).toBe(0);
    await page.evaluate(() => { window.requireDerapage().scenario('trees-boost'); });
    expect(await page.evaluate(() => window.requireDerapage().read().karts[0]?.boostMs)).toBeGreaterThan(0);
    await page.screenshot({ path: 'test-results/screenshots/derapage-trees-boost.png' });
});

test('Z26 Z27 vues entières et arrivée visible', async ({ page }, info) => {
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    await preferTop(page);
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    if (info.project.name === 'mobile-chromium') await page.locator('#resume').tap();
    else await page.locator('#resume').click();
    for (const [level, name] of [
        [0,'circuit-01'],[7,'circuit-08'],[14,'circuit-15'],[21,'circuit-22'],[29,'circuit-30'],
        [4,'le-rocher'],[1,'invalides'],[16,'ardennes'],[28,'slalom'],[29,'bmx'],
    ] as const) {
        await page.evaluate(i => { const hook=window.requireDerapage(); hook.loadLevel(i,28); hook.overview(true); },level);
        const track=await page.evaluate(()=>window.requireDerapage().read().track);
        expect(track.finishLine).toBeDefined();
        const png=await page.screenshot({ path:`test-results/screenshots/derapage-${name}-${info.project.name}.png`,scale:'css' });
        const matches=await page.evaluate(async data=>{
            const flag=window.requireDerapage().checker(),box=document.querySelector('#game canvas')?.getBoundingClientRect();
            if(!flag || !box) return 0;
            const image=new Image(); image.src='data:image/png;base64,'+data; await image.decode();
            const canvas=document.createElement('canvas'); canvas.width=image.width; canvas.height=image.height;
            const ctx=canvas.getContext('2d'); if(!ctx) return 0;
            ctx.drawImage(image,0,0);
            let count=0;
            for(let y=0;y<2;y++) for(let x=0;x<12;x++) {
                const px=box.x+flag.x+(x+.5)*5*box.height/640, py=box.y+flag.y+(y+.5)*5*box.height/640;
                const red=ctx.getImageData(Math.floor(px),Math.floor(py),1,1).data[0] ?? 100;
                if((x+y)%2 ? red>210 : red<45) count++;
            }
            return count;
        },png.toString('base64'));
        expect(matches,name).toBeGreaterThanOrEqual(22);
    }
});

for(const view of ['3d','top']) test(`Z28 Z29 chronos mobiles réservés, franchissement piloté et record persistant en ${view}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    if(view==='top') await preferTop(page);
    await page.goto('/?test=1&repli=0#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').tap();
    await page.evaluate(() => { window.requireDerapage().loadLevel(0, 28); window.requireDerapage().advance(1000); });
    const hud = page.locator('[data-derapage-hud]');
    await expect(hud).toBeVisible();
    expect(await page.evaluate(()=>window.requireDerapage().view().active)).toBe(view);
    if(view==='3d') {
        await expect(page.locator('.meadow-hud span').nth(2)).toHaveText('00:01.00');
    } else {
        // Touch play: the lap clock is in the header only; the reserved band shows race time and best lap (mm:ss.cc).
        await expect(page.locator('#hud .hud-slot.center')).toContainText('00:01.00');
        await expect(hud).not.toContainText(/TOUR \d/);
        await expect(hud).toContainText('COURSE 00:01.00');
        await expect(hud).toContainText('MEILLEUR');
        const bounds = await page.evaluate(() => window.requireDerapage().bounds());

        if (info.project.name === 'mobile-chromium') {
            expect(bounds.forward.y).toBeGreaterThanOrEqual(96);
            expect(bounds.hud.y + bounds.hud.height).toBeLessThanOrEqual(bounds.forward.y);
            expect(bounds.hud.x + bounds.hud.width).toBeLessThanOrEqual(bounds.map.x);
            await expect(page.locator('[data-derapage-hud] span').filter({ hasText: 'COUPE 1/4' })).toBeVisible();
        } else expect(bounds.hud.y + bounds.hud.height).toBeLessThanOrEqual(bounds.forward.y);
    }
    await page.evaluate(() => { window.requireDerapage().scenario('lap'); });
    const canvas = await page.locator('#game canvas').boundingBox(); if (!canvas) throw new Error('Canevas absent');
    const cdp = await page.context().newCDPSession(page);
    const y=canvas.y+canvas.height*(view==='3d' ? .6 : .25);
    const angle=view==='3d' ? 1.45-Math.PI/2 : 0;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: canvas.x + 32, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: canvas.x + 32 + 60*Math.cos(angle), y: y + 60*Math.sin(angle) }] });
    await page.evaluate(() => { window.requireDerapage().advance(1500); });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
    expect(await page.evaluate(() => window.requireDerapage().read().timing.lapTimesMs.length)).toBe(1);
    await expect(page.locator('[data-lap-delta]')).toBeVisible();
    await expect(page.locator('[data-lap-delta]')).toHaveText('Écart —');
    await expect(hud.getByText('Nouveau record !',{exact:true})).toBeVisible();
    const record = await page.evaluate(() => {
        const raw = localStorage.getItem('arcade-lab:derapage:v1');
        return (JSON.parse(raw ?? '{}') as { circuitRecords?: Record<string, number> }).circuitRecords?.['La Flèche des prés'];
    });
    expect(record).toBeGreaterThan(0);
    await page.reload(); await page.locator('#resume').tap();
    expect(await page.evaluate(() => {
        const raw = localStorage.getItem('arcade-lab:derapage:v1');
        return (JSON.parse(raw ?? '{}') as { circuitRecords?: Record<string, number> }).circuitRecords?.['La Flèche des prés'];
    })).toBe(record);
});


test('Z30 Z34 porte et saut en vue de jeu', async ({ page }, info) => {
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    if (info.project.name === 'mobile-chromium') await page.locator('#resume').tap();
    else await page.locator('#resume').click();
    for (const [scenario, name, ms] of [['slalom-gate', 'slalom-porte', 100], ['bmx-jump', 'bmx-saut', 150]] as const) {
        await page.evaluate(name=>{ window.requireDerapage().scenario(name); },scenario);
        await page.waitForFunction(()=>!window.requireDerapage().view().loading);
        await page.evaluate(delta=>{ window.requireDerapage().advance(delta); },ms);
        const state = await page.evaluate(() => window.requireDerapage().read());
        if (scenario === 'bmx-jump') expect(state.karts[0]?.jumpHeight).toBeGreaterThan(0);
        else expect(state.track.slalom.length).toBe(6);
        await page.screenshot({ path: `test-results/screenshots/derapage-${name}-${info.project.name}.png` });
    }
});

test('Z37 mobile : joystick nord en haut, indicateurs et préférence caméra', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await preferTop(page);
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').tap();
    await page.locator('#pause').tap();
    await expect(page.locator('#derapage-assist')).toHaveText('Aide : oui');
    await page.locator('#derapage-assist').tap(); await page.locator('#pause').tap();
    const canvas = await page.locator('#game canvas').boundingBox();
    if (!canvas) throw new Error('Canevas absent');
    const x = canvas.x + canvas.width * .75, y = canvas.y + canvas.height * .55;
    const cdp = await page.context().newCDPSession(page);
    for (const [dx, dy, target] of [[0, -40, -Math.PI / 2], [-40, 0, Math.PI], [40, 0, 0]] as const) {
        await page.evaluate(() => { window.requireDerapage().loadLevel(0, 28); });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy, id: 1 }] });
        await page.evaluate(() => { window.requireDerapage().advance(1200); });
        const state = await page.evaluate(() => window.requireDerapage().read());
        expect(state.controls.mode).toBe('joystick');
        expect(state.controls.heading).toBe(target);
        const angle = state.karts[0]?.angle;
        if (angle === undefined) throw new Error('Kart absent');
        expect(Math.abs(Math.atan2(Math.sin(angle - target), Math.cos(angle - target)))).toBeLessThan(.2);
        await page.screenshot({ path: `test-results/screenshots/derapage-joystick-${String(dx)}-${String(dy)}.png` });
        const before = angle;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.evaluate(() => { window.requireDerapage().advance(100); });
        const after = await page.evaluate(() => { const s = window.requireDerapage().read(); return { angle: s.karts[0]?.angle, status: s.status, time: s.time, controls: s.controls, body: document.body.className, title: document.querySelector('#pause-title')?.textContent }; });
        expect(after.angle, JSON.stringify(after)).toBe(before);
    }
    await cdp.detach();
    await page.locator('#pause').tap();
    await expect(page.locator('#derapage-camera')).toHaveText('Caméra : fixe');
    await page.locator('#derapage-camera').tap();
    await expect(page.locator('#derapage-camera')).toHaveText('Caméra : tournante');
    await page.reload(); await page.locator('#resume').tap(); await page.locator('#pause').tap();
    await expect(page.locator('#derapage-camera')).toHaveText('Caméra : tournante');
});

test('Z37 clavier : directions absolues et diagonales en caméra fixe', async ({ page }) => {
    await preferTop(page);
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').click();
    // Keys pressed while the menu is still closing are dropped by design (paused or selecting clears them):
    // wait for the race to run before the first key.
    await page.waitForFunction(() => { const s = window.requireDerapage().read(); return s.status === 'playing' && !s.fingerInput.paused; });
    for (const [keys, target] of [
        [['ArrowUp'], -Math.PI / 2], [['ArrowLeft'], Math.PI], [['ArrowRight'], 0], [['ArrowDown'], Math.PI / 2], [['ArrowUp', 'ArrowRight'], -Math.PI / 4],
    ] as const) {
        for (const key of keys) await page.keyboard.down(key);
        await page.evaluate(() => { window.requireDerapage().advance(0); });
        const state = await page.evaluate(() => { const s = window.requireDerapage().read(); return { heading: s.controls.heading, paused: s.fingerInput.paused, status: s.status, body: document.body.className }; });
        expect(state.heading, `${keys.join('+')} : ${JSON.stringify(state)}`).toBe(target);
        for (const key of keys) await page.keyboard.up(key);
    }
});

test('Z39 Élan : le mini turbo se fait entendre, une fois par tour', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await page.addInitScript(() => {
        const w = window as unknown as { __freqs: number[] }; w.__freqs = [];
        // Read through the descriptor: the real method is kept unbound and called with the patched receiver.
        const original = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'setValueAtTime')?.value as (this: AudioParam, value: number, time: number) => AudioParam;
        AudioParam.prototype.setValueAtTime = function (value: number, time: number) { w.__freqs.push(Math.round(value)); return original.call(this, value, time); };
    });
    await page.goto('/?test=1#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    const ready=()=>page.waitForFunction(()=>!window.requireDerapage().view().loading,undefined,{timeout:15000});
    await ready();
    await page.locator('#resume').tap();
    await page.evaluate(() => {
        window.requireDerapage().loadLevel(0,28);
        window.requireDerapage().advance(0);
    });
    // Restarting a failed kit can close the grid again. Manual time does
    // not accumulate under the mask, so verify the step before either tap.
    await ready();
    expect(await page.evaluate(()=>{
        const h=window.requireDerapage();
        h.advance(1500);
        return h.read().frames;
    })).toBeGreaterThan(0);
    const heard = async (): Promise<number> => page.evaluate(() => (window as unknown as { __freqs: number[] }).__freqs.filter(f => f === 740).length);
    // The game clock is manual (advance), so nothing else can sound between the reads and the taps.
    const before = await heard();
    await page.locator('#derapage-special').tap();
    expect(await page.evaluate(() => window.requireDerapage().read().karts[0]?.specialMs ?? 0)).toBeGreaterThan(0);
    await expect.poll(heard).toBe(before + 1);
    // Already used on this lap: no impulse, no sound.
    await page.locator('#derapage-special').tap();
    await page.waitForTimeout(300);
    expect(await heard()).toBe(before + 1);
});

for(const view of ['3d','top']) test(`Trois tours depuis la grille, au pouce sans scénario en ${view}`,async({page},info)=>{
    test.skip(info.project.name!=='mobile-chromium');
    test.setTimeout(180000);
    if(view==='top') await preferTop(page);
    await page.goto('/?test=1&repli=0#/derapage');
    await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
    await page.locator('#resume').tap();
    await page.evaluate(()=>{ const h=window.requireDerapage(); h.loadLevel(0,28); h.advance(0); });
    const box=await page.locator('#game canvas').boundingBox();
    if(!box) throw new Error('Piste absente');
    const x=box.x+box.width/2,y=box.y+box.height*.7;
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
    let checkedDelta=false;
    try {
        for(let i=0;i<600;i++) {
            const state=await page.evaluate(()=>window.requireDerapage().read());
            if(state.status!=='playing') break;
            if(!checkedDelta && state.timing.lapTimesMs.length===2 && state.timing.currentLapMs>3000) {
                const delta=state.timing.lastLapDeltaMs;
                if(delta===null) throw new Error('Écart absent');
                const cs=Math.floor(Math.abs(delta)/10);
                const two=(n:number)=>String(n).padStart(2,'0');
                const gap=page.locator('[data-lap-delta]');
                await expect(gap).toBeVisible();
                await expect(gap).toHaveText(`Écart ${delta<0?'−':'+'}${two(Math.floor(cs/6000))}:${two(Math.floor(cs/100)%60)}.${two(cs%100)}`);
                await expect(page.locator('[data-derapage-hud]').getByText('Dernier tour !',{exact:true})).toBeVisible();
                checkedDelta=true;
            }
            const heading=await page.evaluate(()=>window.requireDerapage().view().heading);

            const a=racingHeading(state)-(view==='3d' ? heading+Math.PI/2 : 0);
            await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+60*Math.cos(a),y:y+60*Math.sin(a),id:1}]});
            await page.evaluate(()=>{ window.requireDerapage().advance(250); });
        }
    } finally { await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await cdp.detach(); }
    expect(checkedDelta).toBe(true);
    expect(await page.evaluate(()=>window.requireDerapage().read().timing.lapTimesMs.length)).toBe(3);
    await expect(page.locator('#result .pistouille-ranking')).toBeVisible();
});

for (const [width,height] of [[390,844],[360,740],[844,390],[1280,800]] as const) {
    test(`Piste et HUD plein écran ${String(width)}×${String(height)}`,async({page})=>{
        await page.setViewportSize({width,height});
        await page.goto('/?test=1#/derapage');
        await page.waitForFunction(() => Boolean(window.__DERAPAGE_TEST__));
        await page.locator('#resume').click();
        await page.evaluate(()=>{ window.requireDerapage().advance(0); });
        await expect.poll(()=>page.evaluate(()=>{
            const rect=(selector:string)=>document.querySelector(selector)?.getBoundingClientRect();
            const canvas=rect('#game canvas'), bar=rect('#topbar'), row=rect('#touch-controls'), hud=rect('#hud'), menu=rect('#game-menu');
            if(!canvas || !bar || !row || !hud || !menu) return false;
            const apart=(a:DOMRect,b:DOMRect)=>a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top;
            const texts=[...document.querySelectorAll('.meadow-hud span')].filter(e=>e.getBoundingClientRect().height);
            const pause=rect('#pause');
            if(!pause || texts.length!==3 || !texts.every(e=>{
                const r=e.getBoundingClientRect();
                return r.top>=canvas.top-.5 && r.bottom<=canvas.top+canvas.height*96/640+.5
                    && r.left>=canvas.left && r.right<=canvas.right+.5 && e.scrollWidth<=e.clientWidth
                    && parseFloat(getComputedStyle(e).fontSize)>=14 && apart(r,pause);
            })) return false;
            const buttons=[...document.querySelectorAll('#touch-controls button')].map(e=>e.getBoundingClientRect()).filter(b=>b.height);
            if(matchMedia('(pointer: coarse), (width < 600px)').matches) {
                // Both orientations keep the road under the right thumb and the stick on the left.
                return canvas.width*canvas.height>=.95*innerWidth*innerHeight && canvas.top<1 && Math.abs(innerHeight-canvas.bottom)<1
                    && pause.width===44 && pause.height===44 && buttons.length===3
                    && buttons.every((b,i)=>b.width>=56 && b.height>=56 && b.left>=canvas.left+canvas.width/2
                        && b.right<=canvas.right && b.top>=canvas.top && b.bottom<=canvas.bottom && apart(b,pause)
                        && buttons.every((c,j)=>i===j || apart(b,c)));
            }
            return !buttons.length && canvas.height>=.85*innerHeight && Math.abs(canvas.top-bar.height)<1
                && Math.abs(innerHeight-canvas.bottom-menu.height)<1
                && canvas.width*(canvas.height+bar.height+menu.height)>=.95*innerWidth*innerHeight;
        })).toBe(true);
    });
}
