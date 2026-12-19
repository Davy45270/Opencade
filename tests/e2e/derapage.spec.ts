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
            await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(1500));
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
        } else {
            await page.keyboard.down('ArrowRight'); await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(1500)); await page.keyboard.up('ArrowRight');
        }
    };
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    await page.goto('/?test=1#/derapage');
    await expect.poll(() => page.evaluate(() => Boolean(window.__ARCADE_TEST__?.games.derapage))).toBe(true);
    await activate('#resume'); await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(0));
    const bounds = await page.evaluate(() => window.__DERAPAGE_TEST__?.bounds()); if (!bounds) throw new Error('Boîtes absentes');
    expect(bounds.hud.height).toBeGreaterThan(40);
    if (info.project.name === 'mobile-chromium') {
        expect(bounds.forward.y).toBe(96);
        expect(bounds.hud.y + bounds.hud.height).toBeLessThanOrEqual(bounds.forward.y);
        expect(bounds.hud.x + bounds.hud.width).toBeLessThanOrEqual(bounds.map.x);
        await expect(page.locator('[data-derapage-hud] span').filter({ hasText: 'COUPE 1/4' })).toBeVisible();
    } else expect(bounds.hud.y + bounds.hud.height).toBeLessThanOrEqual(bounds.forward.y);
    const canvas = await page.locator('#game canvas').boundingBox(); if (!canvas) throw new Error('Canevas absent');
    for (const button of await page.locator('#touch-controls button').all()) {
        const b = await button.boundingBox(); if (b) { expect(b.width).toBeGreaterThanOrEqual(56); expect(b.height).toBeGreaterThanOrEqual(56); expect(b.y >= canvas.y + canvas.height || b.y + b.height <= canvas.y).toBe(true); }
    }
    await page.screenshot({ path: `test-results/screenshots/derapage-play-${info.project.name}.png` });
    // The scenario is a legal last-gate state, still requiring the kart to drive across it.
    await page.evaluate(() => window.__DERAPAGE_TEST__?.scenario('finish'));
    await driveGate();
    expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().status)).toBe('won'); await expect(page.locator('#next-level')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__DERAPAGE_TEST__?.hudText())).toContain('COUPE 1/4');
    await page.screenshot({ path: `test-results/screenshots/derapage-won-${info.project.name}.png` });
    await activate('#next-level'); expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().level)).toBe(1);
    await page.reload(); await expect(page.locator('#resume')).toBeVisible(); await activate('#resume');
    if (mobile) await activate('#pause'); await activate('#levels'); await expect(page.locator('#level-list button').nth(1)).toBeEnabled(); await activate('#close-levels');
    await page.evaluate(() => window.__DERAPAGE_TEST__?.scenario('danger'));
    await driveGate();
    expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().status)).toBe('lost'); await expect(page.locator('#retry-level')).toBeVisible();
    await page.screenshot({ path: `test-results/screenshots/derapage-lost-${info.project.name}.png` });
    await activate('#retry-level'); expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().status)).toBe('playing');
    await page.evaluate(() => { window.__DERAPAGE_TEST__?.loadLevel(29, 28); window.__DERAPAGE_TEST__?.advance(0); });
    await page.screenshot({ path: `test-results/screenshots/derapage-level30-${info.project.name}.png` });
});
test('Z02 Z03 maintien tactile ou clavier et absence de crochet en production', async ({ page }, info) => {
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    await page.goto('/?test=1#/derapage');
    if (info.project.name === 'mobile-chromium') await page.locator('#resume').tap(); else await page.locator('#resume').click();
    // Start the hold at exactly 2 s, independent of the frames between resume and the test clock.
    await page.evaluate(() => {
        const game = window.__DERAPAGE_TEST__;
        game?.loadLevel(0, 28);
        game?.advance(2000);
    });
    expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().frames)).toBe(120);
    const before = await page.evaluate(() => window.__DERAPAGE_TEST__?.read().karts[0]?.angle);
    if (info.project.name === 'mobile-chromium') {
        const field = await page.locator('#game canvas').boundingBox(); if (!field) throw new Error('Canevas absent');
        const drift = await page.locator('#derapage-drift').boundingBox();
        if (!drift) throw new Error('Dérapage absent');
        const cdp = await page.context().newCDPSession(page);
        const x = field.x + field.width * .3, y = field.y + field.height * .6;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + FULL_DEFLECTION + 4, y, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + FULL_DEFLECTION + 4, y, id: 1 }, { x: drift.x + 44, y: drift.y + 44, id: 2 }] });
        await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(700));
        expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().controls.steer)).toBeGreaterThan(0);
        expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().karts[0]?.driftMs)).toBeGreaterThan(0);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
        expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().controls.steer)).toBe(0);
    } else {
        await page.keyboard.down('ArrowRight'); await page.keyboard.down('Space'); await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(700)); await page.keyboard.up('Space'); await page.keyboard.up('ArrowRight');
    }
    expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().karts[0]?.angle)).not.toBe(before);
    await page.goto('/#/derapage'); await expect(page.locator('#game canvas')).toBeVisible(); expect(await page.evaluate(() => window.__DERAPAGE_TEST__)).toBeUndefined();
});

test('Z25 commandes analogiques mobiles, tailles et captures', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    await page.goto('/?test=1#/derapage'); await page.locator('#resume').tap();
    await page.evaluate(() => { window.__DERAPAGE_TEST__?.loadLevel(14, 28); window.__DERAPAGE_TEST__?.advance(2000); });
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
    for (const box of [special, bonus, drift]) expect(box.x + box.width <= canvas.x || box.x >= canvas.x + canvas.width || box.y >= canvas.y + canvas.height).toBe(true);
    expect(await page.evaluate(() => [...document.querySelectorAll('#touch-controls button, #touch-controls output')].filter(e => e.getClientRects().length > 0).map(e => e.id).sort())).toEqual(['derapage-bonus', 'derapage-drift', 'derapage-special']);
    await expect(page.locator('#derapage-left, #derapage-right')).toHaveCount(0);
    const cdp = await page.context().newCDPSession(page);
    const x = canvas.x + canvas.width * .25, y = canvas.y + canvas.height * .6;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    for (const delta of [ANALOG_DEAD_ZONE - 1, ANALOG_DEAD_ZONE + 1, -33, 33, -FULL_DEFLECTION, FULL_DEFLECTION]) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + delta, y, id: 1 }] });
        await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(0));
        const expected = Math.sign(delta) * Math.min(1, Math.max(0, Math.abs(delta) - ANALOG_DEAD_ZONE) / (FULL_DEFLECTION - ANALOG_DEAD_ZONE));
        expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().controls.steer)).toBeCloseTo(expected, 6);
    }
    await page.screenshot({ path: 'test-results/screenshots/derapage-mobile-controls.png' });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
    expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().controls.steer)).toBe(0);
    await page.evaluate(() => window.__DERAPAGE_TEST__?.scenario('trees-boost'));
    expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().karts[0]?.boostMs)).toBeGreaterThan(0);
    await page.screenshot({ path: 'test-results/screenshots/derapage-trees-boost.png' });
});

test('Z26 Z27 vues entières et arrivée visible', async ({ page }, info) => {
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    await page.goto('/?test=1#/derapage');
    if (info.project.name === 'mobile-chromium') await page.locator('#resume').tap();
    else await page.locator('#resume').click();
    for (const [level, name] of [
        [0,'circuit-01'],[7,'circuit-08'],[14,'circuit-15'],[21,'circuit-22'],[29,'circuit-30'],
        [4,'le-rocher'],[1,'invalides'],[16,'ardennes'],[28,'slalom'],[29,'bmx'],
    ] as const) {
        await page.evaluate(i => { const hook=window.__DERAPAGE_TEST__; hook?.loadLevel(i,28); hook?.overview(true); },level);
        const track=await page.evaluate(()=>window.__DERAPAGE_TEST__?.read().track);
        expect(track?.finishLine).toBeDefined();
        const png=await page.screenshot({ path:`test-results/screenshots/derapage-${name}-${info.project.name}.png`,scale:'css' });
        const matches=await page.evaluate(async data=>{
            const flag=window.__DERAPAGE_TEST__?.checker(),box=document.querySelector('#game canvas')?.getBoundingClientRect();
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

test('Z28 Z29 chronos mobiles réservés, franchissement piloté et record persistant', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await page.addInitScript(() => { localStorage.setItem('arcade-lab:derapage:controls:v1', JSON.stringify({ camera: 'rotating', assist: true })); });
    await page.goto('/?test=1#/derapage'); await page.locator('#resume').tap();
    await page.evaluate(() => { window.__DERAPAGE_TEST__?.loadLevel(0, 28); window.__DERAPAGE_TEST__?.advance(1000); });
    const hud = page.locator('[data-derapage-hud]');
    await expect(hud).toBeVisible();
    // Touch play: the lap clock is in the header only; the reserved band shows race time and best lap (mm:ss.cc).
    await expect(page.locator('#hud .hud-slot.center')).toContainText('00:01.00');
    await expect(hud).not.toContainText(/TOUR \d/);
    await expect(hud).toContainText('COURSE 00:01.00');
    await expect(hud).toContainText('MEILLEUR');
    const bounds = await page.evaluate(() => window.__DERAPAGE_TEST__?.bounds());
    if (!bounds) throw new Error('Boîtes absentes');
    if (info.project.name === 'mobile-chromium') {
        expect(bounds.forward.y).toBe(96);
        expect(bounds.hud.y + bounds.hud.height).toBeLessThanOrEqual(bounds.forward.y);
        expect(bounds.hud.x + bounds.hud.width).toBeLessThanOrEqual(bounds.map.x);
        await expect(page.locator('[data-derapage-hud] span').filter({ hasText: 'COUPE 1/4' })).toBeVisible();
    } else expect(bounds.hud.y + bounds.hud.height).toBeLessThanOrEqual(bounds.forward.y);
    await page.evaluate(() => window.__DERAPAGE_TEST__?.scenario('lap'));
    const canvas = await page.locator('#game canvas').boundingBox(); if (!canvas) throw new Error('Canevas absent');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: canvas.x + 32, y: canvas.y + 32 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: canvas.x + 92, y: canvas.y + 32 }] });
    await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(1500));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
    expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().timing.lapTimesMs.length)).toBe(1);
    await expect(page.locator('[data-lap-delta]')).toBeVisible();
    await expect(hud).toContainText('Nouveau record !');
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
    if (info.project.name === 'mobile-chromium') await page.locator('#resume').tap();
    else await page.locator('#resume').click();
    for (const [scenario, name, ms] of [['slalom-gate', 'slalom-porte', 100], ['bmx-jump', 'bmx-saut', 150]] as const) {
        await page.evaluate(({ scenario, ms }) => {
            const hook = window.__DERAPAGE_TEST__;
            hook?.scenario(scenario); hook?.advance(ms);
        }, { scenario, ms });
        const state = await page.evaluate(() => window.__DERAPAGE_TEST__?.read());
        if (scenario === 'bmx-jump') expect(state?.karts[0]?.jumpHeight).toBeGreaterThan(0);
        else expect(state?.track.slalom.length).toBe(6);
        await page.screenshot({ path: `test-results/screenshots/derapage-${name}-${info.project.name}.png` });
    }
});

test('Z37 mobile : joystick nord en haut, indicateurs et préférence caméra', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium');
    await page.goto('/?test=1#/derapage'); await page.locator('#resume').tap();
    await page.locator('#pause').tap();
    await expect(page.locator('#derapage-assist')).toHaveText('Aide : oui');
    await page.locator('#derapage-assist').tap(); await page.locator('#pause').tap();
    const canvas = await page.locator('#game canvas').boundingBox();
    if (!canvas) throw new Error('Canevas absent');
    const x = canvas.x + canvas.width * .75, y = canvas.y + canvas.height * .55;
    const cdp = await page.context().newCDPSession(page);
    for (const [dx, dy, target] of [[0, -40, -Math.PI / 2], [-40, 0, Math.PI], [40, 0, 0]] as const) {
        await page.evaluate(() => { window.__DERAPAGE_TEST__?.loadLevel(0, 28); });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy, id: 1 }] });
        await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(1200));
        const state = await page.evaluate(() => window.__DERAPAGE_TEST__?.read());
        expect(state?.controls.mode).toBe('joystick');
        expect(state?.controls.heading).toBe(target);
        const angle = state?.karts[0]?.angle;
        if (angle === undefined) throw new Error('Kart absent');
        expect(Math.abs(Math.atan2(Math.sin(angle - target), Math.cos(angle - target)))).toBeLessThan(.2);
        await page.screenshot({ path: `test-results/screenshots/derapage-joystick-${String(dx)}-${String(dy)}.png` });
        const before = angle;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(100));
        const after = await page.evaluate(() => { const s = window.__DERAPAGE_TEST__?.read(); return { angle: s?.karts[0]?.angle, status: s?.status, time: s?.time, controls: s?.controls, body: document.body.className, title: document.querySelector('#pause-title')?.textContent }; });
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
    await page.goto('/?test=1#/derapage'); await page.locator('#resume').click();
    // Keys pressed while the menu is still closing are dropped by design (paused or selecting clears them):
    // wait for the race to run before the first key.
    await page.waitForFunction(() => { const s = window.__DERAPAGE_TEST__?.read(); return s?.status === 'playing' && !s.fingerInput.paused; });
    for (const [keys, target] of [
        [['ArrowUp'], -Math.PI / 2], [['ArrowLeft'], Math.PI], [['ArrowRight'], 0], [['ArrowDown'], Math.PI / 2], [['ArrowUp', 'ArrowRight'], -Math.PI / 4],
    ] as const) {
        for (const key of keys) await page.keyboard.down(key);
        await page.evaluate(() => window.__DERAPAGE_TEST__?.advance(0));
        const state = await page.evaluate(() => { const s = window.__DERAPAGE_TEST__?.read(); return { heading: s?.controls.heading, paused: s?.fingerInput.paused, status: s?.status, body: document.body.className }; });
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
    await page.goto('/?test=1#/derapage'); await page.locator('#resume').tap();
    await page.evaluate(() => { window.__DERAPAGE_TEST__?.loadLevel(0, 28); window.__DERAPAGE_TEST__?.advance(1500); });
    const heard = async (): Promise<number> => page.evaluate(() => (window as unknown as { __freqs: number[] }).__freqs.filter(f => f === 740).length);
    // The game clock is manual (advance), so nothing else can sound between the reads and the taps.
    const before = await heard();
    await page.locator('#derapage-special').tap();
    expect(await page.evaluate(() => window.__DERAPAGE_TEST__?.read().karts[0]?.specialMs ?? 0)).toBeGreaterThan(0);
    await expect.poll(heard).toBe(before + 1);
    // Already used on this lap: no impulse, no sound.
    await page.locator('#derapage-special').tap();
    await page.waitForTimeout(300);
    expect(await heard()).toBe(before + 1);
});

test('Trois tours depuis la grille, au pouce sans scénario',async({page},info)=>{
    test.skip(info.project.name!=='mobile-chromium');
    test.setTimeout(180000);
    await page.goto('/?test=1#/derapage');
    await page.locator('#resume').tap();
    await page.evaluate(()=>{ const h=window.__DERAPAGE_TEST__; h?.loadLevel(0,28); h?.advance(0); });
    const box=await page.locator('#game canvas').boundingBox();
    if(!box) throw new Error('Piste absente');
    const x=box.x+box.width/2,y=box.y+box.height*.7;
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
    try {
        for(let i=0;i<600;i++) {
            const state=await page.evaluate(()=>window.__DERAPAGE_TEST__?.read());
            if(!state || state.status!=='playing') break;
            const a=racingHeading(state);
            await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+60*Math.cos(a),y:y+60*Math.sin(a),id:1}]});
            await page.evaluate(()=>window.__DERAPAGE_TEST__?.advance(250));
        }
    } finally { await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await cdp.detach(); }
    expect(await page.evaluate(()=>window.__DERAPAGE_TEST__?.read().timing.lapTimesMs.length)).toBe(3);
    await expect(page.locator('#result .pistouille-ranking')).toBeVisible();
});

for (const [width,height] of [[390,844],[360,740],[844,390],[1280,800]] as const) {
    test(`Piste et HUD plein écran ${String(width)}×${String(height)}`,async({page})=>{
        await page.setViewportSize({width,height});
        await page.goto('/?test=1#/derapage');
        await page.locator('#resume').click();
        await page.evaluate(()=>window.__DERAPAGE_TEST__?.advance(0));
        await expect.poll(()=>page.evaluate(()=>{
            const rect=(selector:string)=>document.querySelector(selector)?.getBoundingClientRect();
            const canvas=rect('#game canvas'), bar=rect('#topbar'), row=rect('#touch-controls'), hud=rect('#hud'), menu=rect('#game-menu');
            if(!canvas || !bar || !row || !hud || !menu) return false;
            // Landscape touch screen: the controls are a column on the right, the canvas takes the whole height (≥ 85 %),
            // every control is whole, outside the canvas, apart from the others and at least 44 px; the HUD texts
            // stay in the canvas top band (96/640 of its height), at 14 px at least, right of the race map.
            if (innerWidth>innerHeight && row.height) {
                const buttons=[...document.querySelectorAll('#touch-controls button'),document.querySelector('#pause')]
                    .flatMap(e=>e?.getClientRects().length ? [e.getBoundingClientRect()] : []);
                const apart=(a:DOMRect,b:DOMRect)=>a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top;
                const controls=buttons.length===4 && buttons.every((b,i)=>b.width>=44 && b.height>=44
                    && b.left>=canvas.right-.5 && b.right<=innerWidth+.5 && b.top>=-.5 && b.bottom<=innerHeight+.5
                    && buttons.every((c,j)=>i===j || apart(b,c)));
                const end=canvas.top+canvas.height*96/640;
                const texts=[...document.querySelectorAll('[data-derapage-hud] span')].filter(e=>e.getBoundingClientRect().height);
                const band=texts.length>0 && texts.every(e=>{
                    const r=e.getBoundingClientRect(), right=r.left+Math.max(r.width,e.scrollWidth);
                    return r.top>=canvas.top-.5 && r.bottom<=end+.5 && r.left>=canvas.left+154 && right<=canvas.right+.5
                        && parseFloat(getComputedStyle(e).fontSize)>=14;
                });
                const occupied=(canvas.width*canvas.height+row.width*row.height)/(innerWidth*innerHeight);
                return controls && band && canvas.height>=.85*innerHeight && canvas.top<1 && Math.abs(innerHeight-canvas.bottom)<1
                    && row.left>=canvas.right-.5 && Math.abs(row.right-innerWidth)<1 && occupied>=.95;
            }
            const header=row.height ? hud.height : bar.height, footer=row.height || menu.height;
            const occupied=canvas.width*(canvas.height+header+footer)/(innerWidth*innerHeight);
            if (row.height && innerWidth===390 && canvas.top>64) return false;
            const end=canvas.top+canvas.height*96/640;
            const clear=[...document.querySelectorAll('[data-derapage-hud] span')].every(e=>{
                const r=e.getBoundingClientRect();
                return !r.height || (r.bottom<=end+.5 && r.top>=canvas.top-.5) || r.top>=canvas.bottom;
            });
            return occupied>=.95 && clear && Math.abs(canvas.top-header)<1 && Math.abs(innerHeight-canvas.bottom-footer)<1;
        })).toBe(true);
    });
}
