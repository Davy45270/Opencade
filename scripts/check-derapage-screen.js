/* global process, console, document, window, Event */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitArea } from '../src/shell/layout.ts';
process.argv.push('--harness-only');
const { mount } = await import('./derapage-mobile-scene.js');
process.argv.pop();
const source = path => readFileSync(path,'utf8');
const registry = source('src/games/registry.ts').split('\n').find(line=>line.includes("id: 'derapage'"));
const css = source('src/style.css');
const visible=scene=>scene.hud.children.filter(e=>e.style.display!=='none').map(e=>e.textContent).join(' ');
const failures=[];
async function check(name, run) {
    const h=await mount('derapage','dragon',false);
    try { h.session.send('start'); h.frame(); await run(h); }
    catch(error) { failures.push(name); console.error(name,error.message); }
    finally { h.cleanup(); }
}
for(const [w,h] of [[390,844],[360,740],[844,390],[1280,800]]) {
    await check(`${w}×${h}`,({scene,frame,calls})=>{
        const landscape=w>h;
        // The race fills the phone, in both orientations; the bar and the buttons float over it.
        assert.match(css,/body\.playing\.derapage:not\(\.meadow\) #play-area \{ margin-right: 0; \}/);
        assert.match(css,/body\.playing\.derapage:not\(\.meadow\) #play-area #game \{ inset: 0; height: auto; \}/);
        const width=w, height=h, band=landscape ? 96 : Math.max(96,(52+6+4*1.05*14)*640/h);
        scene.touchPlay=true;
        scene.game.canvas.width=width; scene.game.canvas.height=height;
        frame();
        const area=window.__DERAPAGE_TEST__.bounds().forward;
        const useful=window.__DERAPAGE_TEST__.usefulArea();
        assert.equal(useful.x,0); assert.equal(useful.width,width);
        assert.equal(useful.y+useful.height,height);
        const zoom=height/640;
        const canvas=registry.includes('fill: true') ? width*height : fitArea(width,height);
        const occupied=canvas/(w*h);
        console.log(w,h,occupied,area);
        assert(occupied>=.95,'the canvas alone fills the screen');
        if(landscape) {
            assert(useful.height>=260, 'landscape road height '+useful.height);
            // HUD in the canvas top band, right of the race map (106 px) and of the bonus icon (4 + 44 px).
            assert.equal(scene.hud.style.position,'absolute');
            assert.equal(parseFloat(scene.hud.style.top),0);
            const hudLeft=parseFloat(scene.hud.style.left), hudWidth=parseFloat(scene.hud.style.width), band=parseFloat(scene.hud.style.height);
            assert(hudLeft>=154 && hudLeft+hudWidth<=width && Math.abs(band-96*zoom)<=1);
            const lines=scene.hud.children.filter(e=>e.style.display!=='none');
            assert(lines.some(e=>e.textContent.startsWith('PLACE')));
            for(const line of lines) assert(parseFloat(line.style.fontSize)>=14);
            // style.css: three columns (children 1-3, 5-7, then 4 and 8), 12 px apart, 4 px of padding on each side.
            assert.match(css,/\.wide\.touch \{\s+grid-template-columns: auto auto auto; grid-template-rows: repeat\(3, auto\);\s+gap: 0 12px;[^}]*padding-inline: 4px;/);
            const columns=[[0,1,2],[4,5,6],[3,7]].map(c=>c.map(i=>scene.hud.children[i]).filter(e=>e && e.style.display!=='none'));
            const columnWidth=columns.reduce((sum,c)=>sum+Math.max(0,...c.map(e=>e.getBoundingClientRect().width)),2*12+2*4);
            assert(columnWidth<=hudWidth,`HUD columns ${columnWidth} > ${hudWidth}`);
            for(const c of columns) assert(c.reduce((sum,e)=>sum+(e.textContent ? parseFloat(e.style.fontSize)*1.05 : 0),0)<=band);
            const xs=scene.map.points.map(p=>p.x*zoom);
            const mapWidth=Math.max(...xs)-Math.min(...xs);
            assert(mapWidth>=60);
            console.log({height,hudLeft,hudWidth,columnWidth,mapWidth,fonts:lines.map(e=>e.style.fontSize)});
        }
        assert.equal(scene.cameras.main.zoom,zoom);
        assert.equal(scene.cameras.main.x+width/2,180);
        assert.equal(scene.cameras.main.y+height/2,320);
        assert(Math.abs(area.width*zoom-width)<.01 && Math.abs(area.y-band)<1e-9,'reserved HUD band');
        assert(Math.abs(useful.y-band*zoom)<.01);
        assert(calls.some(([op,x,y,width])=>op==='fillRect' && x===area.x && y===area.y && width===area.width));
        if(!landscape) {
            assert.match(visible(scene),/COUPE/);
            assert.match(visible(scene),/MEILLEUR .*COURSE|COURSE .*MEILLEUR/);
            assert.doesNotMatch(visible(scene),/TOUR /);
        }
        scene.view3d=true; frame();
        assert(scene.renderCost.samples<=3210,'adaptive projection budget');
        assert(calls.some(([op,x,y,width])=>op==='fillRect' && x===area.x && y===212 && width===area.width));
    });
}

await check('desktop 1280×800',({scene,frame,calls,engine})=>{
    const header=Number(css.match(/#topbar \{[^}]*height: (\d+)px/)?.[1]);
    const menu=Number(css.match(/body.playing.derapage #game-menu \{[^}]*flex: 0 0 (\d+)px/)?.[1]);
    const height=800-header-menu;
    scene.touchPlay=false;
    scene.game.canvas.width=1280; scene.game.canvas.height=height;
    engine.karts[0].item='bulle';
    frame();
    const useful=window.__DERAPAGE_TEST__.usefulArea();
    const fonts=scene.hud.children.map(e=>parseFloat(e.style.fontSize));
    const textHeight=Math.max(...fonts.slice(0,4))*1.05+Math.max(...fonts.slice(4))*1.05+1;
    const empty=Math.max(0,useful.y-textHeight);
    const occupied=1-empty/800;
    console.log({height,header,menu,band:useful.y,fonts,empty,occupied});
    assert(useful.y<=64 && occupied>=.95);
    assert(fonts.every(font=>font>=14));
    assert(textHeight<=parseFloat(scene.hud.style.height));
    const {map,bonus}=window.__DERAPAGE_TEST__.bounds();
    for(const box of [map,bonus]) assert((box.y+box.height)*height/640<=useful.y+.01);
    assert(calls.some(([op,,y,,h])=>op==='fillRect' && y===0 && Math.abs(h*height/640-useful.y)<.01));
});
await check('penalty',({scene,engine,frame})=>{
    scene.touchPlay=true;
    for(const noticeMs of [1900,1,0]) {
        engine.karts[0].noticeMs=noticeMs; frame();
        assert.equal(visible(scene).includes('Porte manquée +2,0 s'),noticeMs>0);
    }
    assert.match(visible(scene),/COUPE/);
    engine.karts[0].lap=2; frame(); assert.match(visible(scene),/Dernier tour/);
});
await check('help',()=>assert.match(registry,/second doigt.*manette/i));
await check('stable result',({scene,frame})=>{
    window.__DERAPAGE_TEST__.scenario('finish');
    scene.held.add('right'); scene.cameraFixed=false; window.__DERAPAGE_TEST__.advance(1500);
    assert.equal(scene.engine.status,'won');
    let count=0; const panels=scene.panels.bind(scene);
    scene.panels=()=>{ count++; panels(); };
    for(let i=0;i<120;i++) frame(17);
    assert.equal(count,0);
});
await check('stable pause',({session,frame,calls,engine,scene})=>{
    scene.view3d=true; session.send('toggle');
    let copies=0; const snapshot=engine.snapshot.bind(engine);
    engine.snapshot=(...args)=>{ copies++; return snapshot(...args); };
    for(let i=0;i<300;i++) frame(17);
    assert.equal(copies+calls.length,0);
    scene.game.canvas.width=844; frame(); assert(calls.length>0);
});
await check('layout reads',({scene,frame})=>{
    let reads=0;
    for(const node of [scene.game.canvas,...scene.hud.children]) {
        const get=node.getBoundingClientRect.bind(node);
        node.getBoundingClientRect=()=>{ reads++; return get(); };
    }
    for(let i=0;i<60;i++) frame(17);
    assert.equal(reads,0);
});
await check('keyboard',({scene})=>{
    const event=Object.assign(new Event('keydown',{cancelable:true}),{code:'Space'});
    Object.defineProperty(event,'target',{value:Object.assign(document.createElement('button'),{closest:()=>true})});
    document.dispatchEvent(event);
    assert(!event.defaultPrevented && !scene.held.has('drift'));
});
await check('announcements',({engine,frame,scene})=>{
    const live=scene.live;
    assert.equal(live?.attrs['aria-live'],'polite');
    engine.karts[0].item='turbo'; frame(); assert.match(live.textContent,/turbo/);
    const writes=live.textWrites;
    for(let i=0;i<10;i++) frame(17);
    assert.equal(live.textWrites,writes);
});
for(const rear of [false,true]) await check(rear ? 'rear pad' : 'top pad',({engine,frame,session,scene})=>{
    scene.view3d=rear;
    const pad={axes:[0,0],buttons:Array.from({length:16},()=>({pressed:false})),connected:true,mapping:'standard'};
    Object.defineProperty(window,'navigator',{value:{getGamepads:()=>[pad]}});
    for(let i=0;i<8;i++) {
        const a=i*Math.PI/4; pad.axes=[Math.cos(a),Math.sin(a)]; frame();
        const expected=rear ? engine.karts[0].angle+a+Math.PI/2 : a;
        assert(Math.cos(engine.controls.heading-expected)>.999);
    }
    pad.buttons[0].pressed=true; pad.buttons[1].pressed=true; pad.buttons[2].pressed=true; frame();
    assert(engine.controls.drift && engine.controls.bonus && engine.karts[0].specialMs>0);
    pad.buttons[9].pressed=true; frame(); assert(session.paused);
    pad.connected=false; session.send('start'); frame();
    assert(!engine.controls.drift && engine.controls.heading===undefined);
});
await check('panel portrait',({scene,session})=>{
    session.send('toggle');
    assert.equal(scene.pausePortrait?.dataset.expression,'dodo');
    session.send('start');
    for(const [scenario,expression] of [['finish','joie'],['danger','triste']]) {
        window.__DERAPAGE_TEST__.scenario(scenario);
        scene.held.add('right'); scene.cameraFixed=false; window.__DERAPAGE_TEST__.advance(1500);
        assert.equal(scene.resultPortrait?.dataset.expression,expression);
    }
});
await check('manual frame',({engine,frame,calls})=>{
    window.__DERAPAGE_TEST__.advance(0);
    frame(16);
    assert.equal(calls.length,0);
    assert.equal(engine.frames,0);
});
await check('loaded pose while paused',h=>{
    h.session.send('toggle');
    const before=h.scene.hero.expression;
    h.session.send('start'); h.frame(16);
    assert.notEqual(h.scene.hero.expression,before);
    h.session.send('toggle'); h.frame();
    assert.equal(h.scene.hero.expression,'dodo');
});
await check('camera direction',({scene,frame,engine})=>{
    scene.view3d=true;
    engine.karts[0].vx=20;
    frame(16);
    assert.equal(engine.frames,0);
    assert.equal(window.__DERAPAGE_TEST__.view().heading,engine.karts[0].angle);
    frame(1);
    assert.equal(engine.frames,1);
    assert(Number.isFinite(scene.chase));
    assert.equal(window.__DERAPAGE_TEST__.view().heading,scene.chase);
});
const { KART_SPRITES,kartTexture }=await import('../src/games/derapage/kart-sprites.ts');
const load=h=>{for(const key of Object.keys(KART_SPRITES)) h.textures.add(kartTexture(key));};
await check('expressions',h=>{
    load(h);
    for(const view of [false,true]) for(const actor of [h.hero,...h.scene.rivals]) {
        h.scene.view3d=view;
        const k=h.engine.karts[[h.hero,...h.scene.rivals].indexOf(actor)];
        Object.assign(k,{x:h.engine.karts[0].x,y:h.engine.karts[0].y});
        for(const expression of ['joie','triste','surprise','dodo']) {
            actor.expression=expression; h.scene.draw();
            assert(h.scene.paint.keys().some(key=>key.endsWith('portrait-'+actor.id+'-'+expression)));
        }
    }
});
await check('390×844 kart length',h=>{
    h.scene.view3d=false;
    load(h);
    h.scene.touchPlay=true;
    const controls=Number(css.match(/body.playing.derapage #touch-controls \{ height: (\d+)px/)?.[1]);
    const height=844-controls-52;
    Object.assign(h.scene.game.canvas,{width:390,height});
    h.frame();
    const length=h.scene.kartImages[0].placements.setDisplaySize[1]*height/640;
    assert(length>=42*700/640,'portrait top kart length '+length);
});
await check('contact',h=>{
    h.scene.view3d=false;
    load(h);
    const player=h.engine.karts[0];
    for(const [i,k] of h.engine.karts.entries()) Object.assign(k,{x:player.x,y:player.y+[0,-2.4,18,30,-25][i],angle:0});
    h.frame(); assert.equal(h.scene.kartImageCount,5);
    const [front,back,isolated]=h.scene.kartImages.map(image=>image.placements);
    assert.equal(isolated.setDisplaySize[1],42);
    for(const kart of [front,back]) assert.equal(kart.setDisplaySize[1],isolated.setDisplaySize[1]);
    assert(front.setPosition[1]>back.setPosition[1] && front.setDepth[0]>back.setDepth[0]);
});
for(const [width,height] of [[390,700],[844,246]]) await check(`rear contact ${width}×${height}`,h=>{
    load(h);
    h.scene.view3d=true;
    Object.assign(h.scene.game.canvas,{width,height});
    const player=h.engine.karts[0];
    // Keep every rival ahead of the near plane, including one touching the player.
    const offsets=[0,2.4,12,18,24];
    for(const [i,k] of h.engine.karts.entries()) Object.assign(k,{x:player.x+offsets[i],y:player.y,angle:0});
    h.frame();
    assert.equal(h.scene.kartImageCount,5);
    const karts=h.scene.kartImages.slice(0,5).map(image=>image.placements);
    for(const [i,kart] of karts.entries()) {
        const [x,y]=kart.setPosition;
        assert.equal(x,180);
        const depth=6+offsets.at(-1-i);
        assert(Math.abs(y-(212+7*220/depth))<1e-6,'ground contact follows perspective');
        assert.equal(kart.setDisplaySize[1],Math.min(90,4*220/depth)*.92);
        if(i) assert(kart.setDepth[0]>karts[i-1].setDepth[0],'nearest kart in front');
    }
    assert(karts[4].setDisplaySize[1]*h.scene.cameras.main.zoom>=16);
});
await check('effects',h=>{
    load(h); window.matchMedia=()=>({matches:true});
    for(const view of [false,true]) {
        h.scene.view3d=view;
        for(const [driftMs,marks] of [[100,1],[600,2],[1400,3]]) {
            Object.assign(h.engine.karts[0],{driftMs,shield:true,boostMs:200}); h.frame();
            assert.equal(h.calls.filter(c=>c[0]==='fillRoundedRect' && c[3]===5).length,marks);
            assert(h.calls.some(c=>c[0]==='strokeCircle'));
            assert(h.calls.some(c=>c[0]==='fillStyle' && c[1]===0xffdb70));
        }
    }
});
const {roadside}=await import('../src/games/derapage/scenery.ts');
await check('straw',({engine})=>{engine.loadLevel(29,28); assert(roadside(engine.track).some(s=>s.kind==='hay'));});
await check('dirt',({scene,engine,frame,calls})=>{
    engine.loadLevel(29,28); scene.view3d=true; frame(); assert(calls.some(c=>c[1]===0x9b744d));
});
await check('thumbnail',()=>assert.match(source('src/games/derapage/thumbnail.ts'),/kartSprite\(/));
// The race spec must stay reachable by the CI: listed for Dérapage in the impact map used to pick specs, and run
// by at least one Playwright project (a project without testMatch runs every spec of the test directory).
await check('e2e-reach',()=>{
    assert.match(source('scripts/e2e-impact.js'),/'derapage': \[(?:'[\w-]+', )*'derapage'(?:, '[\w-]+')*\]/);
    const projects=source('playwright.config.ts').split(/name: '/).slice(1);
    assert(projects.some(block=>!/testMatch/.test(block) || /['"]derapage\.spec\.ts['"]/.test(block)));
});
await check('offline',()=>assert.match(source('tests/e2e/offline.spec.ts'),/__DERAPAGE_TEST__/));
const track=await import('../src/engines/derapage/track.ts');
const view=await import('../src/games/derapage/view3d.ts');
await check('60 fps',()=>{assert.equal(view.smoothRace(Array(180).fill(1000/35)),false);assert(view.smoothRace(Array(180).fill(1000/60)));});
await check('camera',({engine})=>{
    const p=engine.karts[0], t=engine.track;
    for(const d of [5,15,29]) {
        const {nearest}=track;
        const n=nearest(t,t.points[0]), offset=t.widths[0]/2+d;
        Object.assign(p,{x:n.x+n.nx*offset,y:n.y+n.ny*offset,angle:Math.atan2(n.ny,n.nx)});
        let angle=p.angle;
        for(let i=0;i<120;i++) {
            const next=view.chaseAngle(t,p,angle,16);
            assert(Math.cos(next-angle)>.99); angle=next;
        }
        // It leans towards the road but stays behind the kart, which would
        // otherwise seem to drive backwards.
        const lean=Math.abs(track.wrap(angle-p.angle));
        assert(lean>.3 && lean<=.35+1e-9);
    }
});
await check('overview checker',({engine,calls})=>{
    for(const level of [0,7,14,21,29,4,1,16,28]) {
        engine.loadLevel(level,28); calls.length=0;
        window.__DERAPAGE_TEST__.overview(true);
        const cells=calls.filter(c=>c[0]==='fillRect' && c[3]===5 && c[4]===5);
        assert.equal(cells.length,24);
        assert.equal(new Set(cells.map(c=>c[1])).size,12);
        assert.equal(new Set(cells.map(c=>c[2])).size,2);
    }
});
await check('landscape map',({scene,engine,frame})=>{
    scene.touchPlay=true;
    scene.game.canvas.width=844; scene.game.canvas.height=298;
    for(let i=0;i<30;i++) {
        engine.loadLevel(i,28); frame();
        const xs=scene.map.points.map(p=>p.x*scene.cameras.main.zoom);
        assert(Math.max(...xs)-Math.min(...xs)>=60);
    }
});
await check('landscape pack',h=>{
    h.scene.view3d=false;
    load(h);
    const place=(node,x,y,width,height)=>{ node.getBoundingClientRect=()=>({x,y,left:x,top:y,width,height}); };
    place(h.scene.game.canvas,0,0,844,390);
    // The race fills the 844 by 390 screen, with the buttons of style.css: far from the kart, the road keeps its size.
    for(const [id,x,y,size] of [['special',722,234,56],['bonus',782,234,56],['drift',750,296,88]]) {
        const button=document.querySelector(`#derapage-${id}`); if(button) place(button,x,y,size,size);
    }
    h.scene.game.canvas.width=844; h.scene.game.canvas.height=390; h.frame();
    const zoom=h.scene.cameras.main.zoom;
    assert(h.scene.kartImages[0].placements.setDisplaySize[1]*zoom>=16);
    assert(h.scene.road.image.placements.setScale[0]*zoom>=.99);
});
await check('denied gamepad',({engine,frame})=>{
    Object.defineProperty(window,'navigator',{value:{getGamepads(){ throw new Error('Permission denied'); }}});
    frame(20); assert(engine.frames>0);
});
await check('top HUD depth',h=>{
    h.scene.view3d=false;
    load(h); h.frame();
    assert(h.graphicsObjects.some(g=>g.depth===1000),'map above the scenery');
});
await check('off-road dust',h=>{
    h.scene.view3d=true;
    const t=h.engine.track, p=h.engine.karts[0], n=track.nearest(t,t.points[0]), d=t.widths[0]/2+3;
    Object.assign(p,{x:n.x+d*n.nx,y:n.y+d*n.ny,vx:12,vy:1});
    h.frame(); assert(h.calls.some(c=>c[0]==='fillStyle' && c[1]===0xc2b477));
});
await check('race intervals',()=>{
    const report=view.frameReport([...Array(175).fill(1000/60),...Array(5).fill(80)]);
    assert.equal(report.interruptions,5);
    assert(report.p99===80 && !report.smooth);
});
await check('held item',({scene,engine,frame,calls})=>{
    for(const mode of [false,true]) for(const item of ['turbo','flaque','ressort','bulle']) {
        scene.view3d=mode; engine.karts[0].item=item; frame();
        assert(calls.some(([op,,y,w])=>op==='fillRoundedRect' && w===44 && y+44<=96));
    }
});
await check('index oracle',({engine})=>{
    for(let i=0;i<30;i++) {
        engine.loadLevel(i,28);
        const t=engine.track;
        for(const p of t.points) for(const offset of [0,5,-11,18]) {
            const q={x:p.x+offset,y:p.y-offset/2}, n=track.nearest(t,q);
            const sample=view.surfaceIndex(t).query(q.x,q.y);
            if(n.distance<=Math.max(...t.widths)/2+3) {
                assert.equal(sample.index,n.index);
                assert(Math.abs(sample.distance-n.distance)<1e-8);
            }
        }
    }
});
await check('Le Rocher: port and tunnel mouths',({engine,frame,calls,baked,scene})=>{
    scene.view3d=false;
    engine.loadLevel(4,28);
    frame();
    const disks=calls.filter(([op,,,r])=>op==='fillCircle' && r>35);
    assert.deepEqual(disks,[],'no oversized port or round tunnel caps');
    assert(baked.some(([op,c])=>op==='fillStyle' && c===0x246b94),'harbour water');
    assert(baked.some(([op,c])=>op==='fillStyle' && c===0x19212d),'tunnel shade');
});
await check('Le Rocher: rear harbour and tunnel',async({engine,frame,calls,scene})=>{
    const {harbours}=await import('../src/games/derapage/landscape.ts');
    scene.view3d=true;
    engine.loadLevel(4,28);
    const t=engine.track;
    const aim=p=>{
        Object.assign(engine.karts[0],{x:p.x-20,y:p.y,angle:0});
        frame();
    };
    aim(harbours(t)[0]);
    // The harbour is an overlay of the painted kit. No Image loader runs in Node.
    calls.length=0;
    view.draw3d(scene.graphics,engine.snapshot(false),()=>{},undefined,undefined,undefined,undefined,true,
        undefined,360,0,0,true,true);
    assert(calls.some(([op,c])=>op==='fillStyle' && c===0x218abb),'projected harbour water');
    aim(t.points[Math.floor(t.circuit.tunnel[0]*96/t.circuit.controls.length)+3]);
    assert(calls.some(([op,c])=>op==='fillStyle' && c===0x19212d),'projected tunnel shade');
});
await check('elevation and tunnel',({engine})=>{
    for(let i=0;i<30;i++) {
        engine.loadLevel(i,28);
        const t=engine.track;
        const colors=t.points.map((_,j)=>view.roadColor(t,j));
        if(t.circuit.name.includes('Ardennes')) assert(new Set(colors).size>1);
        if(t.circuit.tunnel.length) assert(colors.includes(0x19212d));
        if(t.circuit.snow.length) assert(colors.includes(0xc9dfe9));
    }
});
await check('phone probe',({frame,scene})=>{
    const hook=window.__DERAPAGE_TEST__;
    hook.startMeasure();
    for(let i=0;i<130;i++) frame(1000/60);
    assert.equal(hook.stopMeasure().smooth,true);
    hook.startMeasure();
    const event=Object.assign(new Event('pointerdown'),{pointerType:'touch'});
    Object.defineProperty(event,'target',{value:scene.game.canvas});
    document.querySelector('#game').dispatchEvent(event);
    for(let i=0;i<130;i++) frame(1000/35);
    const report=hook.stopMeasure();
    assert.equal(report.smooth,false);
    assert.equal(report.touches,1);
    assert(report.p95>28 && report.p95<29);
});

// Transitions between races, sound cadence and touch feedback: the scene as the player gets it.
const { sound: services } = await import('../src/shell/services.ts');
const effects=[];
const playEffect=services.playEffect.bind(services);
services.playEffect=(name,...rest)=>{ effects.push(name); return playEffect(name,...rest); };
const { nearest: closest } = await import('../src/engines/derapage/track.ts');
const { horizonOf: themeOf, horizonTexture: skyTexture, SKY: skyBand } = await import('../src/games/derapage/horizon-sprites.ts');
const finishRace=(scene,engine)=>{
    window.__DERAPAGE_TEST__.scenario('finish');
    scene.held.add('right'); scene.cameraFixed=false; window.__DERAPAGE_TEST__.advance(1500);
    assert.equal(engine.status,'won');
    scene.held.clear();
};
await check('next race starts at step zero after a second on the result',({scene,frame,engine})=>{
    finishRace(scene,engine);
    for(let i=0;i<60;i++) frame(17);
    scene.start(engine.level+1,28);
    frame(17);
    assert(engine.frames<=1,'first frame of the next race ran '+String(engine.frames)+' steps');
    assert(engine.snapshot().timing.raceMs<=1000/60+1e-9);
});
await check('replay starts at step zero and restarts the driving sounds',({scene,frame,engine})=>{
    finishRace(scene,engine);
    for(let i=0;i<60;i++) frame(17);
    scene.chase=engine.karts[0].angle+2.9;
    scene.traces=[{x:0,y:0,angle:0}];
    document.querySelector('#retry-level').dispatchEvent(new Event('click'));
    assert.equal(scene.chase,undefined,'a new attempt starts behind the kart, not with the camera of the previous one');
    assert.equal(scene.traces.length,0,'the tyre marks of the previous attempt are gone');
    frame(17);
    assert(engine.frames<=1,'first frame of the replay ran '+String(engine.frames)+' steps');
    effects.length=0;
    for(let i=0;i<40;i++) frame(17);
    assert(effects.some(name=>['engine','drift','grass'].includes(name)),'periodic driving sound after the replay: '+effects.join(','));
});
for(const rear of [true,false]) await check(`pause without the painted art, ${rear ? 'rear' : 'top'} view: the clocks stay readable`,({scene,frame})=>{
    scene.view3d=rear; frame();
    scene.session.pause?.(); scene.draw();
    const texts=scene.summaries.map(e=>e.textContent);
    assert(texts.length && texts.every(t=>/Meilleur tour .*Course \d\d:\d\d/.test(t)),'clocks in the pause: '+texts.join('|'));
    assert.match(css,/body\.derapage\.menu-open #game-menu \.meadow-summary/);
    assert.match(css,/body\.derapage #result \.meadow-summary/,'the cup standings stay on the result without the painted art');
});
await check('a click on a setting gives the keys back to the kart, a keyboard activation keeps the focus',()=>{
    for(const [detail,expected] of [[1,true],[0,false]]) {
        let blurred=false;
        const event=new Event('click'), button={blur(){ blurred=true; }};
        Object.defineProperty(event,'detail',{value:detail});
        Object.defineProperty(event,'target',{value:{closest:()=>button}});
        document.querySelector('#game-menu').dispatchEvent(event);
        assert.equal(blurred,expected);
    }
});
await check('the finger keeps steering when the address bar moves or the cadence falls back, not when the phone turns',({scene})=>{
    Object.defineProperty(scene,'painted',{value:true,configurable:true});
    const size=(w,h)=>{ window.innerWidth=w; window.innerHeight=h; window.dispatchEvent(new Event('resize')); };
    size(390,844);
    const finger={id:1,x:100,y:700,dx:30,dy:0};
    scene.thumb=finger; scene.held.add('steering');
    size(390,760);
    assert.equal(scene.thumb,finger,'address bar');
    const cadence=scene.cadence; scene.cadence={fallback:true,add(){}};
    scene.measureCadence([50]); scene.cadence=cadence;
    assert.equal(scene.thumb,finger,'cadence fallback');
    size(844,390);
    assert.equal(scene.thumb,null,'phone turned');
});
await check('no grass sound nor dirt in town',({scene,frame,engine})=>{
    let urban=-1;
    for(let i=0;i<30 && urban<0;i++) { scene.start(i,28,true); if(engine.track.circuit.theme.urban) urban=i; }
    assert(urban>=0,'an urban circuit');
    frame();
    const t=engine.track, k=engine.karts[0], n=closest(t,k), half=t.widths[n.index]/2;
    Object.assign(k,{x:n.x+n.nx*(half+.2),y:n.y+n.ny*(half+.2),vx:0,vy:0,driftMs:0});
    scene.traces=[]; scene.soundFrame=-100; effects.length=0;
    frame(17);
    const after=closest(t,k);
    assert(after.distance>t.widths[after.index]/2,'kart still beyond the road edge, inside the rail');
    assert(effects.length>0 && !effects.includes('grass'),'effects in town: '+effects.join(','));
    assert.equal(scene.traces.length,0);
});
for(const view3d of [false,true]) await check(`joystick ring on the contact, ${view3d ? '3D' : 'fixed camera'}`,({scene,frame,calls})=>{
    scene.touchPlay=true; scene.view3d=view3d; scene.cameraFixed=true;
    scene.game.canvas.width=360; scene.game.canvas.height=640; frame();
    for(const y of [120,200,350]) {
        scene.canvasRect={x:0,y:0,left:0,top:0,width:360,height:640};
        scene.thumb={id:1,x:100,y,dx:0,dy:0};
        calls.length=0; scene.draw();
        const ring=calls.find(([op,,,r])=>op==='strokeCircle' && r===40);
        assert(ring,'ring drawn');
        assert.equal(ring[1],scene.left+100); assert.equal(ring[2],y);
        const dot=calls.find(([op,,,r])=>op==='fillCircle' && r===7);
        assert(dot && dot[2]===y,'thumb dot at the contact');
    }
});
for(const [w,h] of [[390,844],[360,740],[360,640]]) await check(`portrait HUD ${w}×${h}: three clocks, cup order and score in the reserved band`,({scene,frame,engine})=>{
    // The race fills the phone, under the 52 px bar and the buttons.
    const height=h, zoom=height/640, bar=52/zoom, band=Math.max(96,bar+(6+4*1.05*14)/zoom);
    scene.touchPlay=true; scene.game.canvas.width=w; scene.game.canvas.height=height;
    engine.cup.scores[0]=18;
    frame();
    const useful=window.__DERAPAGE_TEST__.usefulArea(), b=window.__DERAPAGE_TEST__.bounds();
    assert(Math.abs(useful.y-band*zoom)<.01,'reserved band above the play area');
    assert(Math.abs(b.forward.y-band)<1e-9);
    for(const box of [b.map,b.bonus].filter(Boolean)) assert(box.y>=bar-1e-9 && box.y+box.height<=band+1e-9,'map and bonus inside the band, below the bar');
    const drawn=[], draw=scene.drawnBonus;
    scene.drawnBonus=(key,x,y,size)=>{ drawn.push({x,y,size}); return true; };
    engine.karts[0].item='turbo'; frame();
    scene.drawnBonus=draw; engine.karts[0].item=null;
    const badge=drawn.at(-1), slot=window.__DERAPAGE_TEST__.bounds().bonus;
    assert(badge && Math.abs(badge.y-(slot.y+slot.height/2))<1e-6 && Math.abs(badge.x-(slot.x+slot.width/2))<1e-6,'the held bonus is drawn in the middle of its frame');
    frame();
    const text=visible(scene);
    assert.match(text,/MEILLEUR (—|\d\d:\d\d\.\d\d)/); assert.match(text,/COURSE \d\d:\d\d\.\d\d/);
    assert.match(text,/COUPE 1\/4 · 18 pts/);
    assert.match(text,new RegExp(engine.snapshot().cup.order.map(id=>String(id+1)).join('›')));
    for(const line of scene.hud.children.filter(e=>e.style.display!=='none' && e.textContent)) assert(parseFloat(line.style.fontSize)>=(h>=740 ? 12 : 11),'legible portrait line '+line.style.fontSize);
    assert.match(document.querySelector('#hud')?.textContent ?? scene.hudContent,/\d\d:\d\d\.\d\d/,'current lap clock in the top bar');
    const lines=scene.hud.children.filter(e=>e.style.display!=='none' && e.textContent);
    const grid=scene.hud.children[5]?.style.display==='block';
    const hudWidth=parseFloat(scene.hud.style.width), hudHeight=parseFloat(scene.hud.style.height);
    assert.equal(parseFloat(scene.hud.style.top),52,'HUD below the bar');
    assert(hudHeight<=(band-bar)*zoom+.01,'HUD inside the band');
    if(!grid) for(const line of lines) assert(line.getBoundingClientRect().width<=hudWidth-12,'line not cut: '+line.textContent);
    const rows=grid ? 3 : lines.length;
    const total=rows*Math.max(...lines.map(line=>parseFloat(line.style.fontSize)))*1.05+4;
    assert(total<=hudHeight,'lines fit the band height '+String(total)+' > '+String(hudHeight));
});
for(const [w,h] of [[390,844],[844,390]]) await check(`3D sky keeps the 1024×128 proportions, ${w}×${h}`,({scene,frame,engine,textures,images})=>{
    const landscape=w>h;
    scene.touchPlay=true; scene.view3d=true;
    // The race fills the phone, the buttons float over it.
    scene.game.canvas.width=w; scene.game.canvas.height=h;
    textures.add(skyTexture(themeOf(engine.track)));
    frame();
    const sky=images.filter(i=>i.texture.key===skyTexture(themeOf(engine.track)) && i.placements.setVisible?.at(-1) && i.placements.setDisplaySize);
    assert(sky.length>=2,'two copies of the horizon');
    // The drawing fills the band from under the HUD text (portrait) or under the HUD band (landscape) to the horizon line.
    const unit=scene.zoom/scene.dpr, top=landscape ? 96 : (52+4+3*1.05*14+2)/unit;
    for(const image of sky) {
        const [dw,dh]=image.placements.setDisplaySize, [x,y]=image.placements.setPosition;
        assert(Math.abs(y-top)<1e-9,'drawing top under the HUD '+String(y)+' vs '+String(top));
        assert(Math.abs(y+dh-212)<1e-9,'drawing bottom on the horizon line '+String(y+dh));
        assert(Math.abs(dw/dh-1024/128)<1e-9,'ratio '+String(dw/dh));
        // Landscape keeps the desktop HUD band, so its drawing is exactly the desktop band; portrait is taller.
        assert(landscape ? Math.abs(dh-skyBand.height)<1e-9 : dh>skyBand.height,'band height '+String(dh));
        assert(Number.isFinite(x));
    }
    // No stretched strip left: no other image above the horizon line, and the copies cover the view from edge to edge.
    const xs=sky.map(i=>i.placements.setPosition[0]).sort((a,b)=>a-b), dw=sky[0].placements.setDisplaySize[0];
    for(let i=1;i<xs.length;i++) assert(Math.abs(xs[i]-xs[i-1]-dw)<1e-6,'copies abut');
    assert(xs[0]<=scene.left+1e-9 && xs.at(-1)+dw>=360-scene.left-1e-9,'sky covered from edge to edge');
    assert(!images.some(i=>i.texture.key.startsWith('derapage-horizon-cap')),'no stretched top row');
});
assert.deepEqual(failures,[]);
