import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { chaseYaw } from '../src/games/derapage/kart-sprites';
import { controller } from '../src/engines/derapage/ai';
import { Engine } from '../src/engines/derapage/engine';
import { required } from '../src/engines/derapage/access';
import { MEADOW_HEIGHT, Meadow, playerScale, turnStage } from '../src/games/derapage/meadow';
import { kits, driverPage, meadowKey, pages, type Anchor } from '../src/games/derapage/meadow-atlas';
import { CAMERA_HEIGHT, projectPoint, setCameraHeight } from '../src/games/derapage/view3d';
import { nearest } from '../src/engines/derapage/track';
import { roadClearance, bends, meadowScenery } from '../src/games/derapage/scenery';
import { readSave, writeSave } from '../src/shell/storage';

const dir='public/derapage/lot1/';
const anchors=(JSON.parse(readFileSync(dir+'ancres.json','utf8')) as {pilotes:Record<string,Record<string,Anchor>>}).pilotes;
afterEach(()=>{
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setCameraHeight(CAMERA_HEIGHT.graphics);
});

test.each(['top','3d'] as const)('saved %s survives another visit',view=>{
    let data='';
    const storage={getItem:()=>data,setItem:(_key:string,value:string)=>{data=value;}};
    writeSave(storage,{unlocked:3,best:42,view},'derapage');
    expect(readSave(storage,'derapage',30).view).toBe(view);
});

test.each([1,-1])('three yaw thresholds hold for three degrees, direction %i',side=>{
    let stage=0;
    for(const [degrees,expected] of [[5,0],[6,1],[4,1],[2,0],[16,2],[13,2],[12,1],[28,3],[25,3],[24,2],[-8,-1]] as const) {
        stage=turnStage(side*degrees*Math.PI/180,stage);
        expect(stage).toBeCloseTo(side*expected);
    }
});
test('only the selected driver gets a full sheet',()=>{
    expect(pages('singe').sort()).toEqual(['tutu','boubou-rival','pestouille-rival','caliroux-rival','lumi-rival','effets','arbres','piste','decor','horizon','interface'].sort());
    expect(driverPage('licorne','singe')).toBe('lumi-rival');
});
test('the first track has actual bend signs and collision trees',()=>{
    const t=new Engine().track,items=meadowScenery(t);
    const signs=items.filter(o=>o.kind==='sign');
    for(const bend of bends(t)) {
        const ahead=signs.filter(o=>o.mirror===!bend.right && Math.abs(bend.along-nearest(t,o).along-14)<=12.01);
        expect(ahead).toHaveLength(3);
    }
    const stands=items.filter(o=>o.kind==='stand');
    expect(stands.length).toBeGreaterThan(0);
    for(const stand of stands) {
        const edge=nearest(t,stand);
        expect(edge.distance-required(t.widths[edge.index])/2-stand.radius).toBeCloseTo(2);
        for(const sign of signs) expect(Math.hypot(stand.x-sign.x,stand.y-sign.y)).toBeGreaterThan(stand.radius+sign.radius);
    }
    expect(items.filter(o=>o.kind==='tree').map(({x,y})=>[x,y])).toEqual(t.trees.map(({x,y})=>[x,y]));
});

function drawing(hero:Meadow['hero']='panda',level=0) {
    const art=new Meadow({add:archObjects().add} as never,hero,level);
    art.anchors=anchors;
    const sprite=vi.spyOn(art,'sprite').mockImplementation(()=>{
        const image={setCrop:()=>image,setTint:()=>image,setRotation:()=>image,setFlipX:()=>image,setAlpha:()=>image,setDisplaySize:()=>image};
        return image as never;
    });
    setCameraHeight(MEADOW_HEIGHT);
    const engine=new Engine();
    const k=required(engine.karts[0]);
    return {art,k,engine,calls:sprite.mock.calls};
}
function chargedTurn() {
    const drawingState=drawing();
    const {engine}=drawingState;
    engine.step(1000);
    engine.input({steer:.2,drift:true,bonus:false});
    engine.step(1500);
    return drawingState;
}
test.each([[390,844,3,293],[844,390,3,390*3*.27*440/466],[1200,600,4,440]])('rear wheels and silhouette on %i × %i at scale %i',(w,h,dpr,target)=>{
    const {art,k,calls}=drawing();
    const zoom=h*dpr/640;
    art.begin(zoom,0,false);
    art.kart(k,'panda',0,k,playerScale(w*dpr,h*dpr,dpr),176,false,false);
    const [,name,x,y,width,,,oy]=required(calls.find(([page])=>page==='boubou'));
    expect(name).toBe('droit');
    expect(width*zoom*440/488).toBeCloseTo(target);
    expect(x).toBe(180);
    expect(y*zoom).toBeCloseTo(.78*h*dpr);
    expect(oy).toBeCloseTo(504/512);
});
test('turbo flames follow both exhausts through a turn',()=>{
    const {art,k,calls,engine}=chargedTurn();
    engine.input({steer:.2,drift:false,bonus:false});
    engine.step(1000/60);
    art.begin(2,50,false);
    art.kart(k,'panda',chaseYaw(k,engine.snapshot(false).controls),k,.8,176,false,false);
    const {pivot,pots}=required(anchors.boubou?.droite2);
    const base=projectPoint(k,k);
    if(!base) throw new Error('Missing kart');
    expect(calls.filter(c=>c[1]==='flamme').map(c=>[c[2],c[3]])).toEqual(pots.map(([x,y])=>[base.x+(x-pivot[0])*.4,base.y+(y-pivot[1])*.4]));
});
test('reduced motion freezes the panorama and keeps charge fixed without smoke or petals',()=>{
    const {art,k,calls,engine}=chargedTurn();
    for(const n of [0,70]) {
        art.begin(2,n,true);
        art.sky(360,n);
        art.kart(k,'panda',chaseYaw(k,engine.snapshot(false).controls),k,.8,176,false,false);
    }
    const sky=calls.filter(c=>c[1]==='panorama');
    expect(sky).toHaveLength(4);
    expect(sky[0]?.[2]).toBe(sky[2]?.[2]);
    expect(calls.map(c=>c[1])).toEqual(Array(2).fill(['panorama','panorama','ombre','glisseD','orange','orange','orange']).flat());
});

function loader(fail='',level=0) {
    const keys=new Set<string>(),sizes=new Map<string,{w:number;h:number}>();
    vi.stubGlobal('document',{body:{style:{setProperty:vi.fn(),removeProperty:vi.fn()}},createElement:()=>({
        getContext:()=>({drawImage:vi.fn(),getImageData:()=>({data:new Uint8Array(256).fill(180)})}),
    })});
    vi.stubGlobal('fetch',vi.fn((url:string)=>{
        const file=required(url.split('/').pop());
        if(file===fail) return Promise.resolve(new Response(null,{status:404}));
        return Promise.resolve(new Response(readFileSync(url.replace('./','public/'))));
    }));
    for(const name of pages('panda')) {
        const root=['piste','decor','horizon'].includes(name) ? 'public/derapage/'+required(kits[level])+'/' : dir;
        const {meta}=JSON.parse(readFileSync(root+name+'.json','utf8')) as {meta:{size:{w:number;h:number}}};
        sizes.set(String(readFileSync(root+name+'.webp').length),meta.size);
    }
    vi.spyOn(URL,'createObjectURL').mockImplementation(blob=>String((blob as Blob).size));
    vi.stubGlobal('Image',class {
        src='';
        get naturalWidth(){return sizes.get(this.src)?.w;}
        get naturalHeight(){return sizes.get(this.src)?.h;}
        decode(){return Promise.resolve();}
    });
    const textures={
        addAtlas:(key:string,_img:unknown,data:{frames:Record<string,unknown>})=>{
            keys.add(key);
            return {has:(id:string)=>id in data.frames,setFilter:vi.fn()};
        },
        exists:(key:string)=>keys.has(key),remove:(key:string)=>keys.delete(key),
    };
    return {keys,textures,art:new Meadow({textures} as never,'panda',level)};
}
test('the delivered sheets load together and release every texture',async()=>{
    const {keys,art}=loader();
    await art.load();
    expect(art.ready).toBe(true);
    expect(keys.size).toBe(11);
    expect(keys.has(meadowKey('piste'))).toBe(true);
    art.destroy();
    expect(keys.size).toBe(0);
});
test('missing sheet leaves the original renderer active',async()=>{
    const {keys,art}=loader('arbres.webp');
    await expect(art.load()).rejects.toThrow('arbres.webp');
    art.destroy();
    expect(art.ready).toBe(false);
    expect(keys.size).toBe(0);
});
test('switching course during decoding prevents stale textures',async()=>{
    const {keys,art}=loader();
    const pending=art.load();
    art.destroy();
    await expect(pending).rejects.toMatchObject({name:'AbortError'});
    expect(keys.size).toBe(0);
});

vi.mock('phaser',()=>({default:{Scene:class {key='mock';}}}));
vi.mock('../src/shell/services',()=>({sound:{playEffect:vi.fn()}}));
test('new profiles start in chase view and explicit choices survive',async()=>{
    const {rearView}=await import('../src/games/derapage/scene');
    expect(rearView(readSave(undefined,'derapage',30).view)).toBe(true);
    expect(rearView('top')).toBe(false);
    expect(rearView('3d')).toBe(true);
});
async function loadingScene() {
    const {DerapageScene}=await import('../src/games/derapage/scene');
    const {PlaySession}=await import('../src/shell/pause');
    const session=new PlaySession(true);
    const scene=new DerapageScene(session) as unknown as {
        engine:Engine;view3d:boolean;pendingBonus:boolean;held:Set<string>;tick(ms:number):void;update(time:number):void;
        updatePaused():void;draw():void;updateArt():void;hero:{id:string};padConnected:boolean;
    };
    let submit:(()=>void)|undefined;
    const buttons=Array.from({length:10},()=>({pressed:false}));
    vi.stubGlobal('window',{navigator:{getGamepads:()=>[{connected:true,mapping:'standard',axes:[0,0],buttons}]}});
    vi.stubGlobal('document',{body:{classList:{add:vi.fn(),toggle:vi.fn(),contains:()=>true,remove:vi.fn()}}});
    Object.assign(scene,{hud:{},sys:{isActive:()=>true},padConnected:true,
        game:{canvas:{width:360,height:640},loop:{now:5000},events:{once:(_:string,callback:()=>void)=>{submit=callback;}}}});
    vi.spyOn(scene,'draw').mockImplementation(()=>{scene.updateArt();});
    vi.stubGlobal('Image',vi.fn());
    const gate=Promise.withResolvers<undefined>();
    const loading=vi.spyOn(Meadow.prototype,'load').mockReturnValue(gate.promise);
    return {scene,session,buttons,gate,loading,submit:()=>{required(submit)();}};
}

test.each(['start','toggle'] as const)('hidden grid ignores session %s through the first render',async event=>{
    const {scene,session,gate,submit}=await loadingScene();
    scene.view3d=true;
    scene.draw();
    session.send(event);
    expect(session.state).toBe('ready');
    gate.resolve(undefined);
    await gate.promise;
    session.send(event);
    expect(session.state).toBe('ready');
    submit();
    session.send(event);
    expect(session.state).toBe('playing');
});

test('holding Start across loading does not start the race on reveal',async()=>{
    const {scene,session,buttons,gate,submit}=await loadingScene();
    scene.view3d=true;
    scene.draw();
    required(buttons[9]).pressed=true;
    scene.updatePaused();
    gate.resolve(undefined);
    await gate.promise;
    submit();
    scene.updatePaused();
    expect(session.state).toBe('ready');
    required(buttons[9]).pressed=false;
    scene.updatePaused();
    required(buttons[9]).pressed=true;
    scene.updatePaused();
    expect(session.state).toBe('playing');
});

test.each(['view','driver'])('changing %s preserves the partial step and skips only hidden time',async change=>{
    const {scene,session,buttons,gate,submit}=await loadingScene();
    session.send('start');
    const reference=new Engine();
    for(const e of [reference,scene.engine]) {
        required(e.karts[0]).item='flaque';
        e.step(10);
    }
    scene.view3d=true;
    if(change==='driver') {
        scene.draw();
        scene.hero.id='singe';
    }
    scene.held.add('right');
    scene.pendingBonus=true;
    required(buttons[1]).pressed=required(buttons[2]).pressed=true;
    scene.update(1000);
    scene.tick(105);
    expect(scene.engine.snapshot()).toEqual(reference.snapshot());
    gate.resolve(undefined);
    await gate.promise;
    scene.update(4900);
    expect(scene.engine.snapshot()).toEqual(reference.snapshot());
    submit();
    scene.update(5010);
    const input={steer:0,drift:false,mode:'joystick' as const,heading:undefined,assist:true,bonus:false};
    reference.input(input);
    reference.step(10);
    expect(scene.engine.snapshot()).toEqual(reference.snapshot());
    scene.pendingBonus=true;
    scene.update(5110);
    reference.input({...input,bonus:true});
    reference.step(100);
    expect(scene.engine.snapshot()).toEqual(reference.snapshot());
    expect(scene.engine.puddles).toHaveLength(1);
    expect(scene.engine.frames).toBe(7);
});

test('two fingers can release drift while the stick stays down',async()=>{
    const {fingerProof}=await import('../src/games/derapage/finger');
    const thumb={x:76,y:600,dx:25,dy:-40};
    const both={fingerInput:{drift:true,thumb}};
    const stick={fingerInput:{drift:false,thumb}};
    const buttons=['canvas','#derapage-drift'];
    expect(fingerProof.fingerReceived('canvas',{},both,{...thumb,screenX:101,screenY:560})).toBe(true);
    expect(fingerProof.fingerReceived('#derapage-drift',stick,both)).toBe(true);
    expect(fingerProof.fingerReleased(['#derapage-drift'],both,stick)).toBe(true);
    expect(fingerProof.fingerReleased(buttons,both,stick)).toBe(false);
    expect(fingerProof.fingerReleased(buttons,both,{fingerInput:{thumb:null,drift:true}})).toBe(false);
    expect(fingerProof.fingerReleased(buttons,both,{fingerInput:{thumb:null,drift:false}})).toBe(true);
});
test('movement alone never proves that an action was received',async()=>{
    const {fingerProof}=await import('../src/games/derapage/finger');
    const before={karts:[{x:0}],fingerInput:{special:1,bonus:0}};
    const after={...before,karts:[{x:1}]};
    expect(fingerProof.fingerReceived('#derapage-special',before,after)).toBe(false);
    expect(fingerProof.fingerReceived('#derapage-bonus',before,{fingerInput:{bonus:1}})).toBe(true);
});
test('a second visit can load all selected sheets without a connection',async()=>{
    const {art}=loader();
    const cache=new Map<string,Response>();
    vi.stubGlobal('caches',{open:()=>Promise.resolve({
        match:(key:string)=>Promise.resolve(cache.get(key)?.clone()),
        put:(key:string,response:Response)=>{cache.set(key,response); return Promise.resolve();},
    })});
    await art.load();
    art.destroy();
    expect(cache.size).toBe(23);
    const {art:again}=loader();
    vi.stubGlobal('navigator',{onLine:false});
    const network=vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch',network);
    await again.load();
    expect(network).not.toHaveBeenCalled();
    expect(again.ready).toBe(true);
    again.destroy();
});

const courses='lot1 ville-jour ville-jour ville-jour ville-jour lot1 lot1 lot1 campagne campagne campagne campagne anneaux anneaux anneaux anneaux bambou bambou automne automne ville-nuit ville-nuit ville-nuit ville-nuit relief relief volcan relief neige terre'.split(' ');

test('all courses and drivers release the last kit before loading the next',async()=>{
    const {DerapageScene}=await import('../src/games/derapage/scene');
    const scene=new DerapageScene() as unknown as {engine:Engine;view3d:boolean;hero:{id:'singe'|'panda'};updateArt():Meadow|undefined;sys:object};
    scene.sys={isActive:()=>false};
    vi.stubGlobal('Image',vi.fn());
    const load=vi.spyOn(Meadow.prototype,'load').mockImplementation(function(this:Meadow){this.ready=true; return Promise.resolve();});
    const release=vi.spyOn(Meadow.prototype,'destroy');
    expect(scene.updateArt()).toBeUndefined();
    expect(load).not.toHaveBeenCalled();
    scene.view3d=true;
    for(const [i,kit] of courses.entries()) {
        scene.engine.loadLevel(i);
        expect(scene.updateArt()?.kit).toBe(kit);
        await Promise.resolve();
        expect(release).toHaveBeenCalledTimes(i);
        if(i) expect(release.mock.invocationCallOrder[i-1]).toBeLessThan(required(load.mock.invocationCallOrder[i]));
    }
    scene.hero={id:'singe'};
    expect(scene.updateArt()?.hero).toBe('singe');
    expect(release).toHaveBeenCalledTimes(30);
    expect(release.mock.invocationCallOrder[29]).toBeLessThan(required(load.mock.invocationCallOrder[30]));
    scene.view3d=false;
    expect(scene.updateArt()).toBeUndefined();
    expect(release).toHaveBeenCalledTimes(31);
});

test.each(courses.map((kit,i)=>[i,kit] as const))('course %i loads %s and keeps all props clear',async(level,kit)=>{
    const {keys,art,textures}=loader('',level);
    const add=vi.spyOn(textures,'addAtlas');
    await art.load();
    expect(art.kit).toBe(kit);
    expect(art.ready).toBe(true);
    expect(keys.size).toBe(kit==='volcan' ? 10 : 11);
    for(const name of pages('panda')) {
        if(kit==='volcan' && name==='arbres') {
            expect(fetch).not.toHaveBeenCalledWith('./derapage/lot1/arbres.webp',expect.anything());
            continue;
        }
        const path=['piste','decor','horizon'].includes(name) ? kit : 'lot1';
        expect(fetch).toHaveBeenCalledWith('./derapage/'+path+'/'+name+'.webp',expect.anything());
    }
    const t=new Engine(level).track,items=meadowScenery(t);
    const expected=required(('cerisier+feuillu feuillu feuillu feuillu feuillu cerisier+feuillu cerisier+feuillu cerisier+feuillu '+
        'feuillu+pommier feuillu+pommier feuillu+pommier feuillu+pommier feuillu feuillu feuillu feuillu bambou+cerisier bambou+cerisier erable erable '+
        'feuillu feuillu feuillu feuillu sapin sapin rocher sapin sapin palmier').split(' ')[level]).split('+');
    const frames=add.mock.calls.find(([key])=>key===meadowKey('arbres'))?.[2].frames;
    expect(Object.keys(frames ?? {}).sort()).toEqual(expected.filter(name=>name!=='rocher'));
    const {art:draw,calls}=drawing('panda',level);
    const screen={x:120,y:330,scale:6,depth:36};
    const names=t.trees.map(tree=>draw.obstacle(tree,screen,150));
    if(kit==='bambou') expect(names.filter(n=>n==='bambou').length).toBeGreaterThan(names.length*.8);
    expect([...new Set(names)].sort()).toEqual(expected);
    const sheet=(path:string)=>(JSON.parse(readFileSync(path+'.json','utf8')) as {frames:Record<string,{frame:{w:number;h:number}}>}).frames;
    const treeFrames=sheet(dir+'arbres'),decorFrames=sheet('public/derapage/'+kit+'/decor');
    for(const [i,tree] of t.trees.entries()) {
        const [page,name,x,y,width]=required(calls[i]);
        expect([x,y]).toEqual([120,330]);
        const frames=page==='decor' ? decorFrames : treeFrames;
        const f=required(frames[name]).frame;
        expect(page==='decor' ? width : width*f.h/f.w).toBeCloseTo(tree.radius*6*(page==='decor' ? 2 : 6));
    }
    expect(items.filter(o=>o.kind==='rock')).toHaveLength(1);
    expect(items.filter(o=>o.kind==='sign').length).toBeGreaterThan(0);
    expect(items.filter(o=>o.kind==='tree')).toHaveLength(t.trees.length);
    expect(items.filter(o=>roadClearance(t,o)<o.radius+1.5)).toEqual([]);
    art.destroy();
    expect(keys.size).toBe(0);
});

test('the capsule stays centred through the four frames at eight frames per second',()=>{
    const {art,calls}=drawing();
    for(const frame of [0,7,8,15,23,30]) {
        art.begin(3,frame,false);
        art.pickup('crate',12,50,20,5);
    }
    expect(calls.map(c=>c[1])).toEqual(['capsule0','capsule0','capsule1','capsule2','capsule3','capsule0']);
    for(const c of calls) expect(c.slice(2,4)).toEqual([12,40]);
});

test('a rival is capped at native resolution even closer than the player',()=>{
    const {art,calls,engine}=drawing();
    const k=required(engine.karts[1]);
    art.begin(4,14,false);
    art.kart(k,'singe',.1,{x:k.x+3*Math.cos(k.angle),y:k.y+3*Math.sin(k.angle),angle:k.angle},1,179,false,false);
    expect(calls.find(c=>c[0]==='tutu-rival')?.[4]).toBe(192/4);
});

async function paintedScene() {
    const {DerapageScene}=await import('../src/games/derapage/scene');
    const {PlaySession}=await import('../src/shell/pause');
    const session=new PlaySession(true);
    const scene=new DerapageScene(session) as unknown as {engine:Engine;draw():void;tick(ms:number):void;held:Set<string>;
        reaction():void;drawnKart():void;drawnRamp():void;drawnBonus():void;drawSky():void;drawnProp():void;drawnTree():void;drawnParis():void;
        area:{height:number}};
    const {art,calls}=drawing();
    art.ready=true;
    const border=vi.fn();
    const brush:unknown=new Proxy({},{get:(_,key)=>key==='strokeRect' ? border : ()=>brush});
    const blocks=vi.fn();
    const layer:unknown=new Proxy({},{get:(_,key)=>key==='fillRoundedRect' ? blocks : ()=>layer});
    const summary={textContent:''};
    const children:{textContent:string}[]=[];
    const hud={classList:{contains:()=>children.length>0},removeAttribute:vi.fn(),style:{},children,
        replaceChildren:(...spans:typeof children)=>children.splice(0,children.length,...spans)};
    vi.stubGlobal('window',{innerWidth:390,innerHeight:844,matchMedia:()=>({matches:false})});
    vi.stubGlobal('document',{querySelector:()=>null,createElement:()=>({style:{},dataset:{}}),
        body:{classList:{toggle:vi.fn(),contains:()=>false}}});
    Object.assign(scene,{
        meadow:art,view3d:true,touchPlay:true,graphics:brush,background:brush,hud,summaries:[summary],
        game:{canvas:{width:1170,height:2532,setAttribute:vi.fn()}},cameras:{main:brush},scale:{zoom:1/3},
        hud3d:brush,add:{graphics:()=>layer},textures:{exists:()=>false},
    });
    return {scene,session,calls,children,summary,blocks,border};
}

test.each([1,-1])('painted steering, charge and release from actual inputs, side %i',async side=>{
    const {scene,calls}=await paintedScene();
    const e=scene.engine;
    e.loadLevel(0,28);
    e.step(1000);
    const frame=(steer:number,drift=false)=>{
        e.input({steer:side*steer,drift,bonus:false});
        e.step(1000/60);
        calls.length=0;
        scene.draw();
        return calls.filter(c=>c[0]==='boubou').map(c=>c[1]);
    };
    expect(frame(0)).toEqual(['droit']);
    for(const [i,steer] of [.2,.4,.8].entries())
        expect(frame(steer)).toEqual([(side<0?'gauche':'droite')+String(i+1)]);
    const k=required(e.karts[0]);
    for(let i=0;i<86;i++) {
        expect(frame(.2,true)).toEqual([side<0?'glisseG':'glisseD']);
        expect(k.driftMs).toBeCloseTo((i+1)*1000/60);
        const sparks=calls.filter(c=>c[1]==='orange' || c[1]==='bleu');
        const colour=k.driftMs>=1400?'orange':'bleu';
        expect(sparks.map(c=>c[1])).toEqual([colour,colour]);
        expect(sparks.map(c=>c[6])).toEqual([1,0]);
    }
    frame(0);
    expect(k.driftMs).toBe(0);
    expect(calls.filter(c=>c[1]==='flamme')).toHaveLength(2);
    expect(calls.some(c=>c[1]==='orange')).toBe(false);
});

test('the first race reaches a spring jump and the finish under engine control',async()=>{
    const {scene,calls}=await paintedScene();
    const e=scene.engine;
    e.loadLevel(0,28);
    const k=required(e.karts[0]);
    let jumped=false;
    for(let i=0;i<5000 && k.finishMs===null;i++) {
        e.input(controller(k,e.track));
        e.step(1000/60);
        if(!jumped && (k.jumpHeight ?? 0)>1) {
            jumped=true;
            scene.draw();
            const shadow=required(calls.find(c=>c[1]==='ombre' && c[2]===180));
            expect(shadow[3]).toBeCloseTo(499.2);
            expect(required(calls.find(c=>c[0]==='boubou' && c[1]==='saut'))[3]).toBeCloseTo(499.2-(k.jumpHeight ?? 0)*220/6);
        }
    }
    expect(jumped).toBe(true);
    expect(k.finishMs).not.toBeNull();
    calls.length=0;
    scene.draw();
    expect(calls.find(c=>c[0]==='boubou')?.[1]).toBe('joie');
});

test.each(courses.map((kit,i)=>[i,kit] as const))('painted grid %i draws only %s',async(level,kit)=>{
    const {scene,calls}=await paintedScene();
    const legacy=(['reaction','drawnKart','drawnRamp','drawnBonus','drawSky','drawnProp','drawnTree','drawnParis'] as const).map(key=>vi.spyOn(scene,key));
    scene.engine.loadLevel(level,28);
    const art=(scene as unknown as {meadow:Meadow}).meadow;
    Object.assign(art,{level,kit});
    scene.draw();
    expect(calls.some(c=>c[1]==='panorama')).toBe(true);
    expect(calls.some(c=>c[0]==='boubou')).toBe(true);
    expect(calls.some(c=>c[1]==='petale')).toBe(kit==='lot1');
    for(const spy of legacy) expect(spy).not.toHaveBeenCalled();
});

test('ready grid, collision and sustained right drift never use legacy drawings',async()=>{
    const {scene,session,calls,blocks}=await paintedScene();
    const legacy=(['reaction','drawnKart','drawnRamp','drawnBonus','drawSky','drawnProp','drawnTree','drawnParis'] as const).map(key=>vi.spyOn(scene,key));
    scene.engine.loadLevel(0,28);
    scene.tick(0);
    expect(calls.some(c=>c[0].endsWith('-rival'))).toBe(true);
    expect(calls.find(c=>c[0]==='boubou')?.[1]).toBe('droit');
    session.send('start');
    scene.tick(7000);
    scene.held.add('right');
    scene.held.add('drift');
    let maxYaw=0;
    const poses=new Set<string>();
    for(let i=0;i<54;i++) {
        calls.length=0;
        scene.tick(1000/60);
        const {karts,controls}=scene.engine.snapshot(false);
        maxYaw=Math.max(maxYaw,Math.abs(chaseYaw(required(karts[0]),controls)));
        poses.add(required(calls.find(c=>c[0]==='boubou'))[1]);
    }
    expect(maxYaw).toBeGreaterThan(3*Math.PI/8);
    expect(poses).toContain('choc');
    expect(scene.engine.karts[0]?.driftMs).toBeCloseTo(900);
    expect(calls.find(c=>c[0]==='boubou')?.[1]).toBe('glisseD');
    expect(calls.filter(c=>c[1]==='bleu')).toHaveLength(2);
    const {pivot,roues}=required(anchors.boubou?.glisseD);
    const kart=required(calls.find(c=>c[0]==='boubou'));
    const marks=calls.filter(c=>c[1]==='traces').slice(-2);
    expect(marks).toHaveLength(2);
    for(const [i,[rx,ry]] of roues.entries()) {
        const mark=required(marks[i]);
        expect(mark[2]).toBeCloseTo(kart[2]+(rx-pivot[0])*kart[4]/488);
        expect(mark[3]).toBeCloseTo(kart[3]+(ry-pivot[1])*kart[4]/488);
    }
    expect(blocks).not.toHaveBeenCalled();
    for(const spy of legacy) expect(spy).not.toHaveBeenCalled();
});

test('one grouped turn holds a single world heading and ends in turbo',async()=>{
    const {scene,session,calls}=await paintedScene();
    session.send('start');
    scene.engine.loadLevel(0,28);
    scene.tick(7000);
    scene.held.add('right');
    scene.held.add('drift');
    calls.length=0;
    scene.tick(900);
    expect(scene.engine.karts[0]?.driftMs).toBe(0);
    expect(scene.engine.karts[0]?.boostMs).toBeGreaterThan(0);
    expect(calls.filter(c=>c[1]==='flamme')).toHaveLength(2);
    expect(calls.some(c=>c[1]==='bleu')).toBe(false);
});

test('at 2.5 seconds the race has three readouts, an idle stick and no countdown',async()=>{
    const {scene,session,calls,children,summary}=await paintedScene();
    session.send('start');
    scene.engine.step(2500);
    scene.draw();
    expect(children.map(child=>child.textContent).filter(Boolean)).toEqual([expect.stringMatching(/^\d(er|e)$/),'Tour 1/3','00:02.50']);
    expect(calls.filter(c=>c[0]==='interface').map(c=>c[1])).toEqual(['joystick']);
    session.send('toggle');
    scene.draw();
    expect(summary.textContent).toMatch(/Meilleur tour .*Course .*\nCOUPE 1\/4 .*pts.*\nScore .*Élan/);
});

test('the scene draws the first kart at its physical contact without advancing the engine',async()=>{
    const {scene,calls}=await paintedScene();
    const before=scene.engine.snapshot();
    scene.draw();
    expect(scene.engine.snapshot()).toEqual(before);
    const kart=required(calls.find(c=>c[0]==='boubou'));
    expect(kart[3]*2532/640).toBeCloseTo(1974.96);
    expect(scene.area.height).toBe(640);
});

function archObjects() {
    const image={frame:{width:1126},setOrigin:vi.fn().mockReturnThis(),setRotation:vi.fn().mockReturnThis()};
    const gate={setPosition:vi.fn().mockReturnThis(),setDepth:vi.fn().mockReturnThis(),setScale:vi.fn().mockReturnThis(),
        setRotation:vi.fn().mockReturnThis(),setAlpha:vi.fn().mockReturnThis(),setVisible:vi.fn().mockReturnThis()};
    const add={image:vi.fn(()=>image),container:vi.fn(()=>gate)};
    return {image,gate,add};
}

test.each([[28,80,1044],[19,41,1082]])('upright arch posts meet both ends on level %i',(level,x0,x1)=>{
    setCameraHeight(MEADOW_HEIGHT);
    const {image,gate,add}=archObjects();
    const art=new Meadow({add} as never,'panda',level);
    const engine=new Engine(level);
    engine.step(1500);
    const k=required(engine.karts[0]),line=engine.track.finishLine;
    art.begin(390*2/640,0,false);
    art.arch(line,k);
    const a=projectPoint(line.a,k), b=projectPoint(line.b,k);
    if(!a || !b) throw new Error('Missing line');
    expect(Math.abs(a.y-b.y)).toBeGreaterThan(1);
    expect(add.container).toHaveBeenCalledWith(0,0,[image]);
    const [cx,cy]=required(gate.setPosition.mock.calls[0]) as [number,number];
    const [sx,sy]=required(gate.setScale.mock.calls[0]) as [number,number];
    const [angle]=required(gate.setRotation.mock.calls[0]) as [number];
    const [turn]=required(image.setRotation.mock.calls[0]) as [number];
    const [ox,oy]=required(image.setOrigin.mock.calls[0]) as [number,number];
    expect(oy).toBe(1);
    function project(u:number,v:number) {
        const x=u-ox*1126;
        const dx=sx*(x*Math.cos(turn)-v*Math.sin(turn)),dy=sy*(x*Math.sin(turn)+v*Math.cos(turn));
        return {x:cx+dx*Math.cos(angle)-dy*Math.sin(angle),y:cy+dx*Math.sin(angle)+dy*Math.cos(angle)};
    }
    for(const [i,end] of [a,b].sort((l,r)=>l.x-r.x).entries()) {
        const x=i ? x1 : x0;
        expect(project(x,0).x).toBeCloseTo(end.x);
        expect(project(x,0).y).toBeCloseTo(end.y);
        expect(project(x,-300).x).toBeCloseTo(end.x);
        expect(project(x,-300).y).toBeLessThan(end.y);
    }
    art.begin(1,1,false);
    expect(gate.setVisible).toHaveBeenLastCalledWith(false);
});

test('speed streaks appear at cruising speed and respect reduced motion',()=>{
    const {art,calls,k,engine}=drawing();
    art.begin(2,150,false);
    art.speed(360,k);
    expect(calls).toHaveLength(0);
    engine.step(5000);
    expect(Math.hypot(k.vx,k.vy)).toBeCloseTo(24);
    art.speed(360,k);
    expect(calls.map(c=>c[1])).toEqual(['vitesse','vitesse']);
    art.begin(2,180,true);
    engine.special();
    art.speed(360,k);
    expect(calls).toHaveLength(2);
});

test.each([true,false])('loading mask lasts until the first submitted frame, successful load = %s',async success=>{
    const {DerapageScene}=await import('../src/games/derapage/scene');
    const scene=new DerapageScene() as unknown as {updateArt():Meadow|undefined;draw():void;meadow?:Meadow};
    const classes=new Set<string>();
    const classList={
        add:(name:string)=>classes.add(name), remove:(name:string)=>classes.delete(name),
        toggle:(name:string,on:boolean)=>on ? classes.add(name) : classes.delete(name),
        contains:(name:string)=>classes.has(name),
    };
    vi.stubGlobal('document',{body:{classList}});
    vi.stubGlobal('Image',vi.fn());
    let submitted: (()=>void)|undefined;
    Object.assign(scene,{view3d:true,hud:{},sys:{isActive:()=>true},
        game:{loop:{now:0},events:{once:(event:string,callback:()=>void)=>{if(event==='postrender') submitted=callback;}}}});
    vi.spyOn(scene,'draw').mockImplementation(()=>{scene.updateArt();});
    vi.spyOn(Meadow.prototype,'load').mockImplementation(function(this:Meadow){
        if(!success) return Promise.reject(new Error('offline'));
        this.ready=true;
        return Promise.resolve();
    });
    scene.updateArt();
    expect(classes.has('meadow-loading')).toBe(true);
    await Promise.resolve();
    expect(classes.has('meadow-loading')).toBe(true);
    expect(classes.has('meadow')).toBe(success);
    required(submitted)();
    expect(classes.has('meadow-loading')).toBe(false);
});

test.each(['record','gap'])('both crossings keep the %s visible during the final lap',async field=>{
    const {scene,session,children}=await paintedScene();
    session.send('start');
    const e=scene.engine;
    e.loadLevel(0,28);
    const k=required(e.karts[0]);
    for(const lap of [1,2]) {
        while(e.frames<4000 && e.lapTimesMs.length<lap) {
            e.input(controller(k,e.track));
            e.step(1000/60);
        }
        expect(e.lapTimesMs).toHaveLength(lap);
        scene.tick(0);
        if(field==='record') {
            expect(children.map(c=>c.textContent)).toContain('Nouveau record !');
            continue;
        }
        Object.assign(scene,{sceneTime:lap*10000});
        scene.draw();
        const text=children.map(c=>c.textContent);
        expect(text).toContain(lap===1 ? 'Écart —' : 'Écart −00:03.01');
        if(lap===2) expect(text).toContain('Dernier tour !');
    }
});

test.each([[599,1,'bleu'],[600,2,'bleu'],[1399,2,'bleu'],[1400,3,'orange']] as const)('fixed charge at %i ms', (ms,count,colour)=>{
    const {art,k,calls}=drawing();
    k.driftMs=ms;
    const draw=(frame:number)=>{
        calls.length=0;
        art.begin(3,frame,true);
        art.kart(k,'panda',0,k,.8,176,false,false);
        return calls.filter(c=>c[1]==='bleu' || c[1]==='orange');
    };
    const markers=draw(0);
    expect(markers.map(c=>c[1])).toEqual(Array<string>(count).fill(colour));
    expect(draw(41)).toEqual(markers);
});

test('reduced motion keeps the impact border and landing cue',async()=>{
    const {scene,calls,border}=await paintedScene();
    vi.stubGlobal('window',{innerWidth:390,innerHeight:844,matchMedia:()=>({matches:true})});
    const k=required(scene.engine.karts[0]);
    k.railHitMs=120;
    scene.draw();
    expect(border).toHaveBeenCalledWith(expect.any(Number),3,expect.any(Number),634);
    k.railHitMs=0;
    k.landingMs=120;
    calls.length=0;
    scene.draw();
    expect(calls.filter(c=>c[1]==='fumee')).toHaveLength(2);
});

test.each([true,false])('Élan has shorter flames than Turbo, reduced = %s',reduced=>{
    const {art,k,calls}=drawing();
    const flames=(special:boolean)=>{
        calls.length=0;
        k.specialMs=special ? 500 : 0;
        k.boostMs=special ? 0 : 500;
        art.begin(3,0,reduced);
        art.kart(k,'panda',0,k,.8,176,false,false);
        return calls.filter(c=>c[1]==='flamme').map(c=>c[4]);
    };
    const special=flames(true), turbo=flames(false);
    expect(special).toHaveLength(2);
    for(const [i,width] of special.entries()) expect(width).toBeLessThan(required(turbo[i]));
});

// Exercise the actual shell and scene listeners with Node event targets.
async function inputGrid(width:number,height:number) {
    const {DerapageScene}=await import('../src/games/derapage/scene');
    const {PlaySession,setupPause}=await import('../src/shell/pause');
    const {Inputs}=await import('../src/shell/input');
    const session=new PlaySession(true);
    const classes=new Set<string>();
    const element=()=>Object.assign(new EventTarget(),{
        style:{},dataset:{},append:vi.fn(),setAttribute:vi.fn(),getContext:()=>null,
        classList:{toggle:vi.fn(),add:(s:string)=>classes.add(s),contains:(s:string)=>classes.has(s),remove:(s:string)=>classes.delete(s)},
    });
    const canvas=Object.assign(element(),{setPointerCapture:vi.fn(),getBoundingClientRect:()=>({width,height,left:0,top:0})});
    const doc=Object.assign(element(),{body:element(),createElement:element,
        querySelector:(s:string)=>s==='#game' || s==='#play-area' ? canvas : null});
    vi.stubGlobal('document',doc);
    vi.stubGlobal('window',element());
    vi.stubGlobal('location',{search:''});
    vi.stubGlobal('matchMedia',element);
    vi.stubGlobal('HTMLElement',vi.fn());
    vi.stubGlobal('Image',vi.fn());
    setupPause(new Inputs(),session);
    const scene=new DerapageScene(session) as unknown as {
        create():void;draw():void;panels():void;updateArt():void;thumb:{x:number;y:number}|null;held:Set<string>;
    };
    const gate=Promise.withResolvers<undefined>();
    vi.spyOn(Meadow.prototype,'load').mockImplementation(async function(this:Meadow){
        await gate.promise;
        this.ready=true;
    });
    let submitted:(()=>void)|undefined;
    Object.assign(scene,{events:{once:vi.fn()},sys:{isActive:()=>true},textures:{exists:()=>true},
        add:{image:()=>({setVisible:vi.fn()}),graphics:()=>({setDepth:vi.fn()})},
        game:{canvas,loop:{now:5000},events:{once:(_:string,callback:()=>void)=>{submitted=callback;}}}});
    vi.spyOn(scene,'panels').mockImplementation(()=>{});
    vi.spyOn(scene,'draw').mockImplementation(()=>{scene.updateArt();});
    scene.create();
    const touch=()=>canvas.dispatchEvent(Object.assign(new Event('pointerdown'),{
        pointerType:'touch',pointerId:1,clientX:.75*width,clientY:.65*height,
    }));
    const key=(code:string)=>doc.dispatchEvent(Object.assign(new Event('keydown'),{code,repeat:false}));
    const reveal=async()=>{
        gate.resolve(undefined);
        await gate.promise;
        await Promise.resolve();
        required(submitted)();
    };
    return {scene,session,touch,key,reveal};
}

test.each([[390,844],[844,390]])('right thumb steers on the painted track at %i × %i',async(width,height)=>{
    const {scene,reveal,touch}=await inputGrid(width,height);
    await reveal();
    touch();
    expect(scene.thumb).toMatchObject({x:.75*width,y:.65*height});
});

test.each(['Enter','Space','touch'])('hidden grid rejects %s at the shell and the scene',async input=>{
    const {scene,session,reveal,touch,key}=await inputGrid(390,844);
    const press=()=>input==='touch' ? touch() : key(input);
    press();
    expect(session.state).toBe('ready');
    expect(scene.thumb).toBeNull();
    expect(scene.held.size).toBe(0);
    await reveal();
    press();
    expect(session.state).toBe('playing');
});

test.each(['missing','corrupt','offline','timeout','background'] as const)('the grid always opens after %s',async failure=>{
    vi.useFakeTimers();
    const {scene,session,submit,loading}=await loadingScene();
    loading.mockRestore();
    const {textures,keys}=loader(failure==='missing' ? 'piste.webp' : '');
    const network=vi.mocked(fetch);
    if(failure==='offline') vi.stubGlobal('navigator',{onLine:false});
    if(failure==='corrupt') {
        const get=required(network.getMockImplementation());
        network.mockImplementation((url,options)=>typeof url==='string' && url.endsWith('piste.webp') ?
            Promise.resolve(new Response('broken')) : get(url,options));
    }
    if(failure==='timeout') network.mockImplementation(()=>new Promise(()=>{}));
    const active=vi.fn(()=>true);
    Object.assign(scene,{textures,sys:{isActive:active}});
    const load=vi.spyOn(Meadow.prototype,'load');
    const classes={add:vi.fn(),toggle:vi.fn(),remove:vi.fn()};
    Object.assign(document.body,{classList:classes});
    scene.view3d=true;
    session.send('start');
    scene.draw();
    expect(session.startBlocked).toBe(true);
    if(failure==='background') {
        session.send('hide');
        active.mockReturnValue(false);
    }
    if(failure==='timeout' || failure==='background') {
        if(failure==='background') await load.mock.results[0]?.value;
        await vi.advanceTimersByTimeAsync(4999);
        expect(session.startBlocked).toBe(true);
        await vi.advanceTimersByTimeAsync(1);
        active.mockReturnValue(true);
    } else {
        await expect(load.mock.results[0]?.value).rejects.toThrow();
        submit();
    }
    expect(session.startBlocked).toBe(false);
    expect(classes.remove).toHaveBeenCalledWith('meadow-loading');
    if(failure==='offline') expect(network).not.toHaveBeenCalled();
    if(failure==='background') expect(session.state).toBe('paused');
    else expect(keys.size).toBe(0);
    session.send('start');
    const before=scene.engine.frames;
    scene.tick(100);
    expect(scene.engine.frames).toBeGreaterThan(before);
    scene.view3d=false;
    scene.draw();
    expect(keys.size).toBe(0);
});

test('a late completion cannot release the next grid or advance its clock',async()=>{
    const {scene,session,gate,submit,loading}=await loadingScene();
    const next=Promise.withResolvers<undefined>();
    session.send('start');
    scene.view3d=true;
    scene.draw();
    loading.mockReturnValueOnce(next.promise);
    scene.engine.loadLevel(26);
    scene.tick(500);
    gate.resolve(undefined);
    await gate.promise;
    scene.tick(500);
    expect(session.startBlocked).toBe(true);
    expect(scene.engine.frames).toBe(0);
    next.resolve(undefined);
    await next.promise;
    submit();
    expect(session.startBlocked).toBe(false);
    scene.tick(100);
    expect(scene.engine.frames).toBe(6);
});

test('other realtime and turn-based sessions stay independent while the race is blocked',async()=>{
    const {PlaySession,transition}=await import('../src/shell/pause');
    const {scene,session,gate,submit}=await loadingScene();
    scene.view3d=true;
    scene.draw();
    for(const realtime of [true,false]) for(const state of ['playing','ready','paused'] as const)
        for(const event of ['start','toggle','hide'] as const) {
            const other=new PlaySession(realtime);
            other.state=state;
            other.onChange=vi.fn();
            other.send(event);
            expect(other.startBlocked).toBe(false);
            expect(other.state).toBe(realtime ? transition(state,event) : state);
            expect(other.onChange).toHaveBeenCalledTimes(realtime ? 1 : 0);
        }
    expect(session.startBlocked).toBe(true);
    gate.resolve(undefined);
    await gate.promise;
    submit();
    expect(session.startBlocked).toBe(false);
});

test('no nearer accessory covers a live capsule across a bend',async()=>{
    const {draw3d}=await import('../src/games/derapage/view3d');
    const e=new Engine(0),snap=e.snapshot();
    const rock=required(meadowScenery(snap.track).find(p=>p.kind==='rock'));
    const k=required(snap.karts[0]),crate=required(snap.crates[0]);
    Object.assign(k,{x:rock.x-24,y:rock.y,angle:0});
    Object.assign(crate,{x:rock.x+6,y:rock.y,cooldown:0});
    const props:string[]=[];
    const g=new Proxy({},{get:()=>()=>{}});
    const render=()=>{draw3d(g as never,snap,()=>{},undefined,item=>{props.push(item.kind);},()=>true,()=>true,true,undefined,360,0,0,true,true);};
    render();
    expect(props).not.toContain('rock');
    for(const pickup of snap.crates) pickup.cooldown=1;
    render();
    expect(props).toContain('rock');
});

test('native panorama copies cover a wide frame at high resolution',()=>{
    const {art,calls}=drawing();
    art.begin(5,0,false);
    const band=art.sky(1400,.7);
    expect(band.height*5).toBeCloseTo(724);
    const tiles=calls.filter(c=>c[1]==='panorama');
    expect(required(tiles[0])[2]).toBeLessThanOrEqual(180-700);
    for(const [i,tile] of tiles.entries()) {
        expect(tile[4]*5).toBeLessThanOrEqual(2044.00001);
        expect(tile[2]).toBeCloseTo(band.x+i*band.width);
    }
    expect(required(tiles.at(-1))[2]+band.width).toBeGreaterThanOrEqual(180+700);
});

test('forest steering uses the settled pose on every submitted frame',async()=>{
    const {scene,session,calls}=await paintedScene();
    session.send('start');
    scene.engine.loadLevel(16,28);
    Object.assign((scene as unknown as {meadow:Meadow}).meadow,{level:16,kit:'bambou'});
    function drive(key:string,count:number) {
        const views=[];
        scene.held.add(key);
        for(let i=0;i<count;i++) {
            calls.length=0;
            scene.tick(1000/60);
            views.push(calls.find(c=>c[0]==='boubou')?.[1]);
        }
        scene.held.delete(key);
        return views;
    }
    drive('up',150);
    for(const [key,expected] of [['right','droite3'],['up','droit'],['left','gauche3'],['up','droit']] as const)
        expect(drive(key,30).slice(12)).toEqual(Array(18).fill(expected));
});

test('one texture manager runs through every course, releases URLs and returns to the top view',async()=>{
    const {DerapageScene}=await import('../src/games/derapage/scene');
    const scene=new DerapageScene() as unknown as {engine:Engine;view3d:boolean;updateArt():Meadow|undefined;session:{startBlocked:boolean}};
    const {textures,keys}=loader();
    const revoke=vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});
    const loads=vi.spyOn(Meadow.prototype,'load');
    Object.assign(scene,{view3d:true,textures,sys:{isActive:()=>false}});
    for(const [i,kit] of courses.entries()) {
        if(i) loader('',i);
        scene.engine.loadLevel(i,28);
        expect(scene.updateArt()).toBeUndefined();
        expect(keys.size).toBe(0);
        expect(scene.session.startBlocked).toBe(true);
        await loads.mock.results[i]?.value;
        const art=required(scene.updateArt());
        expect(art.kit).toBe(kit);
        expect(keys.size).toBe(kit==='volcan' ? 10 : 11);
        expect(scene.session.startBlocked).toBe(false);
        expect(revoke).toHaveBeenCalledTimes(i*11-(i>26 ? 1 : 0));
    }
    scene.view3d=false;
    scene.updateArt();
    expect(keys.size).toBe(0);
    expect(revoke).toHaveBeenCalledTimes(329);
},20000);

test('obstacle index six stays visible through the collision on the banked oval',async()=>{
    const {draw3d,chaseAngle}=await import('../src/games/derapage/view3d');
    setCameraHeight(MEADOW_HEIGHT);
    const engine=new Engine(13,28),k=required(engine.karts[0]),tree=required(engine.track.trees[6]);
    let angle=k.angle;
    const g=new Proxy({},{get:()=>()=>{}});
    engine.input({mode:'joystick',assist:true,steer:0,drift:false,bonus:false});
    for(let i=1;i<=581;i++) {
        engine.step(1000/60);
        angle=chaseAngle(engine.track,k,angle,1000/60);
        if(i<574) continue;
        const seen:number[]=[];
        draw3d(g as never,engine.snapshot(),()=>{},undefined,()=>{},()=>true,(item,_kind,a)=>{
            if(item.x===tree.x && item.y===tree.y) seen.push(a.x);
            return true;
        },true,undefined,390*640/844,angle,0,true,true);
        expect(seen).toHaveLength(1);
        if(i===581) expect(seen[0]).toBeCloseTo(74.64,1);
    }
    expect(k.treeHits).toBe(1);
});

test.each([[390,844],[430,932]])('portrait sky extends native pixels to the top at %i × %i',async(w,h)=>{
    const {art}=loader();
    await art.load();
    vi.spyOn(art,'sprite').mockReturnValue({setRotation:vi.fn()} as never);
    const fillRect=vi.fn(),fillGradientStyle=vi.fn(()=>({fillRect}));
    const zoom=h*3/640,width=w*3/zoom;
    art.begin(zoom,0,true);
    const band=art.sky(width,0,{fillGradientStyle} as never);
    expect(band.height*zoom).toBeCloseTo(724);
    expect(band.width*zoom).toBeCloseTo(2044);
    expect(fillGradientStyle).toHaveBeenCalledWith(0x878787,0x878787,0xb4b4b4,0xb4b4b4,1);
    let next=180-width/2;
    for(const [x,y,span,height] of fillRect.mock.calls as number[][]) {
        expect(required(x)).toBeLessThanOrEqual(next+1e-6);
        expect(y).toBe(0);
        expect(height).toBeGreaterThanOrEqual(band.top);
        next=required(x)+required(span);
    }
    expect(next).toBeGreaterThanOrEqual(180+width/2);
    art.destroy();
});

test.each(['panda','pandaroux','licorne','dragon','singe'] as const)('landscape %s keeps the silhouette and effects together',id=>{
    const {art,k,calls}=drawing(id);
    const page=driverPage(id,id);
    const zoom=390/640;
    art.begin(zoom,0,false);
    k.boostMs=300;
    const scale=playerScale(844,390,1,art.driverHeight);
    art.kart(k,id,0,k,scale,176,false,false);
    const [,pose,x,y,w]=required(calls.find(c=>c[0]===page));
    const {utile,pots,pivot,roues}=required(anchors[page]?.[pose]);
    expect(w/488*utile[1]/640).toBeCloseTo(.27);
    const ground=required(projectPoint(k,k) ?? undefined);
    expect(y).toBeCloseTo(ground.y);
    expect(art.wheelContacts).toHaveLength(2);
    for(const [i,[u,v]] of roues.entries()) {
        const wheel=required(projectPoint(required(art.wheelContacts[i]),k) ?? undefined);
        expect(wheel.x).toBeCloseTo(ground.x+(u-pivot[0])*scale/zoom);
        expect(wheel.y).toBeCloseTo(ground.y+(v-pivot[1])*scale/zoom);
    }
    expect(calls.find(c=>c[1]==='ombre')?.slice(2,5)).toEqual([x,y,w]);
    expect(calls.filter(c=>c[1]==='flamme').map(c=>c.slice(2,4))).toEqual(
        pots.map(([u,v])=>[x+(u-pivot[0])*(scale/zoom),y+(v-pivot[1])*(scale/zoom)]));
});

test('the painted horizon follows simulation steps across grouped and empty advances',async()=>{
    async function run(times:number[]) {
        const {scene,session,calls}=await paintedScene();
        scene.engine.loadLevel(0,461);
        session.send('start');
        for(const ms of times) scene.tick(ms);
        const sky=()=>required(calls.findLast(c=>c[1]==='panorama'))[2];
        const x=sky(),state=scene.engine.snapshot();
        scene.tick(0);
        expect(sky()).toBe(x);
        session.send('toggle');
        scene.tick(1000);
        expect(sky()).toBe(x);
        expect(scene.engine.snapshot()).toEqual(state);
        return {x,state};
    }
    const whole=await run([1000]);
    expect(whole.state.frames).toBe(60);
    expect(await run([250,250,250,250])).toEqual(whole);
    expect(await run(Array<number>(60).fill(1000/60))).toEqual(whole);
});

test('the clipped rail face stays on screen on every approach frame',async()=>{
    const {draw3d,chaseAngle}=await import('../src/games/derapage/view3d');
    const {railSections}=await import('../src/games/derapage/track-art');
    setCameraHeight(MEADOW_HEIGHT);
    const engine=new Engine(1,28),k=required(engine.karts[0]);
    const rail=required(railSections(engine.track)[180]);
    let angle=k.angle,ink=0;
    const faces:{x:number;y:number}[][]=[];
    const g=new Proxy({},{get:(_,key)=>(...args:unknown[])=>{
        if(key==='fillStyle') ink=Number(args[0]);
        if(key==='fillPoints' && ink===0x352338) faces.push(args[0] as {x:number;y:number}[]);
    }});
    engine.input({mode:'joystick',assist:true,steer:0,drift:false,bonus:false});
    for(let i=1;i<=49;i++) {
        engine.step(1000/60);
        angle=chaseAngle(engine.track,k,angle,1000/60);
        if(i<43) continue;
        faces.length=0;
        draw3d(g as never,engine.snapshot(),()=>{},undefined,()=>{},()=>true,()=>true,true,undefined,844*640/390,angle,0,true,true);
        const feet=[...rail.inside,...rail.outside].map(p=>projectPoint(p,{...k,angle})).filter(p=>p!==null);
        expect(feet).toHaveLength(2);
        expect(faces.some(face=>face.some(p=>feet.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<1e-6)) &&
            face.some(p=>Math.abs(p.y-(212+MEADOW_HEIGHT*220/2))<1e-6)),String(i)).toBe(true);
    }
});

test('rotating petals stay above the road for the entire loop',()=>{
    const {art,calls}=drawing();
    for(let frame=0;frame<240;frame++) {
        calls.length=0;
        art.begin(2532/640,frame,false);
        art.sky(390*640/844,0);
        const petals=calls.filter(c=>c[1]==='petale');
        expect(petals).toHaveLength(7);
        for(const [,,,y,width] of petals) expect(y+width/Math.SQRT2).toBeLessThan(212);
    }
});
