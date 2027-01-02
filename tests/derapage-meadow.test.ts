import { ids } from '../src/characters/model';
import { liveries } from '../src/characters/arcade-art';
import { StreetPass } from '../src/games/derapage/street-gl';
import { pendingTextures } from '../src/games/derapage/retire-texture';
import { createRequire } from 'node:module';
import { TourView, tourBatches } from '../src/games/derapage/tour-view';
import { readFileSync } from 'node:fs';
import { describe, afterEach, expect, test, vi } from 'vitest';
import { chaseYaw } from '../src/games/derapage/kart-sprites';
import { controller } from '../src/engines/derapage/ai';
import { Engine } from '../src/engines/derapage/engine';
import { required } from '../src/engines/derapage/access';
import { MEADOW_HEIGHT, Meadow, playerScale, turnStage, pose } from '../src/games/derapage/meadow';
import { alphaMask } from './derapage-alpha';
import { obstaclePlace, placePair, tours } from '../src/games/derapage/places';
import { kits, driverPage, meadowKey, pages, type Anchor, type Atlas } from '../src/games/derapage/meadow-atlas';
import { CAMERA_HEIGHT, draw3d, projectPoint, setCameraHeight } from '../src/games/derapage/view3d';
import { at, createTrack as buildTrack, nearest } from '../src/engines/derapage/track';
import { circuits } from '../src/engines/derapage/circuits';
import { HORIZONS, horizonOf, horizonTexture } from '../src/games/derapage/horizon-sprites';
import { bases, treeBases } from '../src/games/derapage/feet';
import { drawnDecor, KART_HEIGHT } from '../src/games/derapage/decor-sprites';
import { roadClearance, bends, foreground, groundCover, treeline, meadowScenery, propId as drawingId } from '../src/games/derapage/scenery';
import { readSave, writeSave } from '../src/shell/storage';

vi.setConfig({testTimeout:20000});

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
    expect(pages('singe').sort()).toEqual(['variete','tutu','boubou-rival','pestouille-rival','caliroux-rival','lumi-rival','emblemes','effets','arbres','piste','decor','horizon','interface'].sort());
    expect(driverPage('licorne','singe')).toBe('lumi-rival');
});
test('the first track has actual bend signs and collision trees',()=>{
    const t=new Engine().track,items=meadowScenery(t);
    const signs=items.filter(o=>o.kind==='sign');
    for(const bend of bends(t)) {
        const ahead=signs.filter(o=>o.mirror===!bend.right && Math.abs(bend.along-nearest(t,o).along-14)<=12.01);
        expect(ahead).toHaveLength(1);
    }
    const stands=items.filter(o=>o.kind==='stand');
    expect(stands.length).toBeGreaterThan(0);
    for(const stand of stands) {
        const edge=nearest(t,stand);
        expect(edge.distance-required(t.widths[edge.index])/2-stand.radius).toBeGreaterThanOrEqual(1.5);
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
    const engine=new Engine(level);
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
test.each([true,false])('a jumping kart is raised and bigger, its shadow keeps its size on the road (player %s)',player=>{
    const {art,engine,calls}=drawing(player ? 'panda' : 'dragon');
    const kart=required(engine.karts[player ? 0 : 1]);
    const draw=(jumpHeight:number)=>{
        calls.length=0;
        Object.assign(kart,{jumpHeight});
        art.begin(1.2,0,false);
        art.kart(kart,'panda',0,kart,.6,176,false,false);
        const shadow=required(calls.find(([,name])=>name==='ombre')), body=required(calls.find(([page])=>page!=='effets' && page!=='emblemes'));
        return {shadow:shadow[4],shadowY:shadow[3],width:body[4],y:body[3]};
    };
    const ground=draw(0), top=draw(3), middle=draw(1.5);
    expect(top.width/ground.width).toBeCloseTo(1.35);
    expect(middle.width/ground.width).toBeCloseTo(1.175);
    expect(top.y).toBeLessThan(ground.y);
    expect(top.shadow).toBe(ground.shadow);
    expect(top.shadowY).toBe(ground.shadowY);
});
describe.each(ids)('painted emblems for %s',id=>{
    test.each([
        ['boostMs','boost','flamme'],['specialMs','boost','flamme'],
        ['jumpMs','motif','ressort'],['shield','shield','bulle'],
    ] as const)('%s keeps its effect and adds the driver’s emblem',(state,kind,effect)=>{
        for(const player of [true,false]) {
            const {art,engine,calls}=drawing(player ? id : id==='panda' ? 'dragon' : 'panda');
            const kart=required(engine.karts[player ? 0 : 1]);
            Object.assign(kart,{[state]:state==='shield' ? true : 300});
            const draw=(frame:number,reduced:boolean)=>{
                calls.length=0;
                art.begin(2,frame,reduced);
                art.kart(kart,id,0,kart,.8,176,false,false);
                expect(calls.some(([page,name])=>page==='effets' && name===effect)).toBe(true);
                const marks=calls.filter(([page])=>page==='emblemes');
                expect(marks.map(c=>c[1])).toEqual([liveries[id][kind]]);
                return required(marks[0]);
            };
            expect(draw(0,true)).toEqual(draw(15,true));
            expect(draw(0,false)[3]).not.toBe(draw(15,false)[3]);
        }
    });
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
test('reduced motion still turns the panorama with the kart, and keeps charge fixed without smoke or petals',()=>{
    const {art,k,calls,engine}=chargedTurn();
    for(const n of [0,70]) {
        art.begin(2,n,true);
        art.sky(360,n/1400);
        art.kart(k,'panda',chaseYaw(k,engine.snapshot(false).controls),k,.8,176,false,false);
    }
    const sky=calls.filter(c=>c[1]==='panorama');
    expect(sky).toHaveLength(2);
    expect(sky[0]?.[2]).not.toBe(sky[1]?.[2]);
    expect(calls.map(c=>c[1])).toEqual(Array(2).fill(['panorama','ombre','glisseD','orange','orange','orange']).flat());
});

function loader(fail='',level=0) {
    const keys=new Set<string>(),sizes=new Map<string,{w:number;h:number}>();
    vi.stubGlobal('document',{body:{style:{setProperty:vi.fn(),removeProperty:vi.fn()}},createElement:()=>({
        getContext:()=>({drawImage:vi.fn(),getImageData:()=>({data:new Uint8Array(256).fill(180)})}),
    })});
    vi.stubGlobal('fetch',vi.fn((url:string)=>{
        const file=required(url.split('/').pop());
        if(file===fail || fail.includes('/') && url.endsWith(fail)) return Promise.resolve(new Response(null,{status:404}));
        return Promise.resolve(new Response(readFileSync(url.replace('./','public/'))));
    }));
    for(const name of pages('panda')) {
        const root=['variete','piste','decor','horizon'].includes(name) ? 'public/derapage/'+required(kits[level])+'/' : dir;
        const {meta}=JSON.parse(readFileSync(root+name+'.json','utf8')) as {meta:{size:{w:number;h:number}}};
        sizes.set(String(readFileSync(root+name+'.webp').length),meta.size);
    }
    const tour=tours[level];
    if(tour?.coast && !tour.resident) sizes.set(String(readFileSync('public/derapage/commun/obstacles.webp').length),{w:689,h:235});
    if(tour) sizes.set(String(readFileSync('public/derapage/commun/disque.webp').length),{w:380,h:380});
    if(tour) for(const name of [...(tour.resident || tour.painted ? ['obstacles'] : []),'piste','decor','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6']) {
        const path='public/derapage/'+(name==='decor' ? tour.decor ?? tour.folder : tour.folder)+'/'+name;
        const {meta}=JSON.parse(readFileSync(path+'.json','utf8')) as {meta:{size:{w:number;h:number}}};
        sizes.set(String(readFileSync(path+'.webp').length),meta.size);
    }
    vi.stubGlobal('createImageBitmap',(_blob:Blob,options:ImageBitmapOptions)=>Promise.resolve({
        width:options.resizeWidth,height:options.resizeHeight,close:vi.fn(),
    }));
    vi.spyOn(URL,'createObjectURL').mockImplementation(blob=>String((blob as Blob).size));
    vi.stubGlobal('Image',class {
        src='';
        get naturalWidth(){return sizes.get(this.src)?.w;}
        get naturalHeight(){return sizes.get(this.src)?.h;}
        decode(){return Promise.resolve();}
    });
    const textures={
        game:{events:{once:(_event:string,submit:()=>void)=>{submit();}}},
        renameTexture:(from:string,to:string)=>{keys.delete(from);keys.add(to);},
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
    expect(keys.size).toBe(13);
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

vi.mock('phaser',()=>({default:{Scene:class {key='mock';},Loader:{File:class {load=vi.fn();}}}}));
vi.mock('../src/shell/services',()=>({sound:{playEffect:vi.fn()},device:{setFinished:vi.fn()}}));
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

test.each([[0,[]],[42,['left','drift']]] as const)('loading a painted view at race time %i keeps the held commands %j',async(time,kept)=>{
    vi.useFakeTimers();
    const {scene}=await loadingScene();
    const thumb={id:7}, state=scene as unknown as {thumb:unknown};
    scene.engine.time=time;
    scene.held.add('left').add('drift');
    state.thumb=thumb;
    scene.view3d=true;
    scene.draw();
    expect([...scene.held]).toEqual(kept);
    expect(state.thumb).toBe(time ? thumb : null);
});

test('a driver cheers at the finish for a place on the podium only',()=>{
    const k=required(new Engine(0,28).snapshot(false).karts[0]);
    Object.assign(k,{finishMs:1000,jumpMs:0,railHitMs:0,driftMs:0,slipMs:0});
    expect(pose(k,0,false,true)).toBe('joie');
    expect(pose(k,0,false,false)).toBe('droit');
    expect(pose(k,-2,false,false)).toBe('gauche2');
});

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
    expect(cache.size).toBe(27);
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

test('a missing sunset sheet restores the bamboo panorama and relief',async()=>{
    const {art}=loader('brumes/piste.webp',16);
    await art.load(0);
    expect(art.tour).toBeUndefined();
    expect(art.ready).toBe(true);
    vi.spyOn(art,'sprite').mockImplementation(()=>({}) as never);
    art.begin(3,0,false);
    const sky=art.sky(1400,0);
    expect(sky.key).toBe('bambou');
    expect(sky.width/sky.height).toBeCloseTo(2044/724,9);
    expect(sky.top+sky.height).toBe(212);
    const {heights}=new Engine(16,28).track;
    expect([Math.min(...heights),Math.max(...heights)]).toEqual([0,7]);
    art.destroy();
});

test('all courses and drivers release the last kit before loading the next',async()=>{
    const {DerapageScene}=await import('../src/games/derapage/scene');
    const scene=new DerapageScene() as unknown as {engine:Engine;view3d:boolean;hero:{id:'singe'|'panda'};updateArt():Meadow|undefined;sys:object};
    scene.sys={isActive:()=>false};
    vi.stubGlobal('Image',vi.fn());
    const load=vi.spyOn(Meadow.prototype,'load').mockImplementation(function(this:Meadow){this.state='ready'; return Promise.resolve();});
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
    expect(keys.size).toBe(kit==='volcan' ? 12 : 13);
    for(const name of pages('panda')) {
        if(kit==='volcan' && name==='arbres') {
            expect(fetch).not.toHaveBeenCalledWith('./derapage/lot1/arbres.webp',expect.anything());
            continue;
        }
        const path=['variete','piste','decor','horizon'].includes(name) ? kit : 'lot1';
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
    calls.length=0;
    for(const tree of items.filter(o=>o.obstacle)) {
        draw.obstacle(tree,screen,150);
        const [page,name,x,y,width,,pivot]=required(calls.pop());
        const style=required(tree.obstacle);
        const [left,right,w]=page==='arbres' && style.frame!=='rocher' && style.frame!=='buisson' && style.frame!=='foin' ?
            treeBases[style.frame] : required(bases[draw.kit][name]);
        const centre=(left+right)/(2*w);
        expect([x,y]).toEqual([screen.x,screen.y]);
        expect(pivot).toBeCloseTo(style.mirror ? 1-centre : centre);
        const base=width*(right-left)/w/screen.scale;
        expect(base).toBeCloseTo(style.foot);
        expect(base/(2*tree.radius)).toBeGreaterThanOrEqual(1);
        expect(base/(2*tree.radius)).toBeLessThanOrEqual(1.6);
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

test('a rival closer than the player stays within twice its painted pixels',()=>{
    const {art,calls,engine}=drawing();
    const k=required(engine.karts[1]);
    art.begin(4,14,false);
    art.kart(k,'singe',.1,{x:k.x+3*Math.cos(k.angle),y:k.y+3*Math.sin(k.angle),angle:k.angle},1,179,false,false);
    expect(calls.find(c=>c[0]==='tutu-rival')?.[4]).toBe(2*192/4);
});

test.each([[390,844,3],[844,390,3],[600,836,2]])('side by side a rival is as tall as the player on %i × %i',(w,h,dpr)=>{
    const {art,engine,calls}=drawing();
    const player=required(engine.karts[0]),rival=required(engine.karts[1]);
    Object.assign(rival,{x:player.x,y:player.y});
    art.begin(h*dpr/640,0,false);
    const scale=playerScale(w*dpr,h*dpr,dpr);
    art.kart(player,'panda',0,player,scale,176,false,false);
    art.kart(rival,'singe',0,player,scale,175,false,false);
    const tall=(page:string,width:number,height:number)=>required(calls.find(c=>c[0]===page))[4]*height/width;
    expect(tall('tutu-rival',192,224)).toBeCloseTo(tall('boubou',488,512),4);
});

test.each([[390,844,3],[844,390,3],[1080,1920,1]])('the sprite itself draws a rival as tall as the player on %i × %i',(w,h,dpr)=>{
    const {art,engine}=drawing();
    vi.spyOn(art,'sprite').mockRestore();
    const sizes=new Map<string,number>();
    const image=(_x:number,_y:number,key:string)=>{
        const page=key.replace('derapage-meadow-','');
        const drawn:Record<string,unknown>={};
        const self=new Proxy(drawn,{get:(_,name)=>name==='frame' ? page.endsWith('-rival') ? {width:192,height:224} : {width:488,height:512}
            : name==='setDisplaySize' ? (_w:number,height:number)=>{sizes.set(page,height);return self;} : ()=>self}) as unknown;
        return self;
    };
    Object.assign(art,{owner:{add:{image}}});
    const player=required(engine.karts[0]),rival=required(engine.karts[1]);
    Object.assign(rival,{x:player.x,y:player.y});
    art.begin(h*dpr/640,0,false);
    const scale=playerScale(w*dpr,h*dpr,dpr);
    art.kart(player,'panda',0,player,scale,176,false,false);
    art.kart(rival,'singe',0,player,scale,175,false,false);
    expect(required(sizes.get('tutu-rival'))/required(sizes.get('boubou'))).toBeCloseTo(1,2);
});

test.each([[0,'droit'],[50,'rotation50D'],[-65,'arriereG'],[90,'profilD'],[-90,'profilG'],[112,'rotation112D'],[-135,'avantG'],[160,'faceD'],[180,'face'],[-180,'face']])('a rival turned by %i° shows %s',(degrees,view)=>{
    const {art,engine,calls}=drawing();
    const player=required(engine.karts[0]),rival=required(engine.karts[1]);
    art.begin(2,0,false);
    expect(art.kart(rival,'singe',degrees*Math.PI/180,rival,1,175,false,false)).toBe(view);
    expect(calls.some(([page,name])=>page==='tutu-rival' && name===view)).toBe(true);
    // The player is always seen from behind.
    expect(art.kart(player,'panda',degrees*Math.PI/180,player,1,176,false,false)).toMatch(/^(droit|gauche3|droite3)$/);
});
test('a rival met head-on keeps facing the player when hit or jumping',()=>{
    const {art,engine}=drawing(),rival=required(engine.karts[1]);
    art.begin(2,0,false);
    const seen=(change:object)=>art.kart(Object.assign(rival,{jumpMs:0,railHitMs:0},change),'singe',Math.PI,rival,1,175,false,false);
    expect(seen({railHitMs:200})).toBe('faceChoc');
    expect(seen({jumpMs:200})).toBe('faceSaut');
});

async function paintedScene() {
    const {DerapageScene}=await import('../src/games/derapage/scene');
    const {PlaySession}=await import('../src/shell/pause');
    const session=new PlaySession(true);
    const scene=new DerapageScene(session) as unknown as {engine:Engine;draw():void;tick(ms:number):void;held:Set<string>;
        reaction():void;drawnKart():void;drawnRamp():void;drawnBonus():void;drawSky():void;drawnProp():void;drawnTree():void;drawnParis():void;
        area:{height:number};setupPortraits():void; updateArt():void; panels():void; view3d:boolean;};
    const {art,calls}=drawing();
    art.state='ready';
    const border=vi.fn();
    const brush:unknown=new Proxy({},{get:(_,key)=>key==='strokeRect' ? border : ()=>brush});
    const blocks=vi.fn();
    const layer:unknown=new Proxy({},{get:(_,key)=>key==='fillRoundedRect' ? blocks : ()=>layer});
    const summary={textContent:''};
    const children:{textContent:string}[]=[];
    const hud={className:'',classList:{contains:(name:string)=>hud.className===name,toggle:vi.fn()},
        append:(span:typeof children[number])=>children.push(span),removeAttribute:vi.fn(),style:{},children,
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

test.each(ids)('painted pause, win and loss use the selected portraits for %s',async id=>{
    const {scene}=await paintedScene();
    const art=drawing(id).art;
    art.state='ready';
    Object.assign(scene,{hero:{id},meadow:art});
    const sheet={close:vi.fn()};
    vi.stubGlobal('createImageBitmap',()=>Promise.resolve(sheet));
    vi.stubGlobal('fetch',(url:string)=>Promise.resolve(new Response(readFileSync(url.replace('./','public/')))));
    const atlas=JSON.parse(readFileSync('public/derapage/pilotes/portraits.json','utf8')) as Atlas;
    const canvas=()=>{
        const drawImage=vi.fn();
        const context=new Proxy({drawImage},{get:(target,key)=>key==='drawImage' ? target.drawImage : vi.fn()});
        return {className:'',dataset:{},drawImage,setAttribute:vi.fn(),remove:vi.fn(),
            getContext(){return this.className==='pistouille-podium' ? null : context;}};
    };
    type Face=ReturnType<typeof canvas>;
    const shown=new Map<string,Face>();
    vi.stubGlobal('document',{body:document.body,createElement:canvas,querySelector:(selector:string)=>
        ['#pause-panel','#result'].includes(selector) ? {append:(face:Face)=>shown.set(selector,face)} : null});
    scene.setupPortraits();
    scene.updateArt();
    await vi.waitFor(()=>{ expect(sheet.close).toHaveBeenCalledOnce(); });
    for(const [status,mood] of [['playing','dodo'],['won','joie'],['lost','triste']] as const) {
        scene.engine.status=status;
        scene.panels();
        const face=required(shown.get(status==='playing' ? '#pause-panel' : '#result'));
        const crop=face.drawImage.mock.lastCall?.[0] as Face;
        const {x,y,w,h}=required(atlas.frames[driverPage(id,id)+'-'+mood]).frame;
        expect(crop.drawImage).toHaveBeenCalledWith(sheet,x,y,w,h,0,0,192,192);
    }
    scene.view3d=false;
    scene.updateArt();
    expect(shown.get('#pause-panel')).toMatchObject({width:120});
});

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
    // Fourth across the line: no cheering.
    for(const other of scene.engine.karts.slice(1,4)) other.finishMs=(k.finishMs ?? 0)-1;
    calls.length=0;
    scene.draw();
    const lost=calls.find(c=>c[0]==='boubou')?.[1];
    expect(lost).toBeDefined();
    expect(lost).not.toBe('joie');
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

test.each([[390,844],[844,390]])('the requested heading is an arrow around the kart, on %i × %i',async(w,h)=>{
    const {scene,session}=await paintedScene();
    const lines:number[][]=[];
    let color=0;
    const hud:unknown=new Proxy({},{get:(_,key)=>(...args:number[])=>{
        if(key==='lineStyle') color=required(args[1]);
        if(key==='lineBetween' && (color===0x80efac || color===0x14281e)) lines.push(args);
        return hud;
    }});
    const state=scene as unknown as {heading?:number;chase?:number};
    Object.assign(scene,{hud3d:hud,game:{canvas:{width:3*w,height:3*h,setAttribute:vi.fn()}}});
    session.send('start');
    scene.draw();
    expect(lines).toHaveLength(0);
    const chase=state.chase ?? required(scene.engine.karts[0]).angle;
    // Right, up, left, then a diagonal: each points away from the kart's body.
    for(const [turn,dx,dy] of [[Math.PI/2,1,0],[0,0,-1],[-Math.PI/2,-1,0],[Math.PI/4,1,-1]] as const) {
        state.heading=chase+turn;
        lines.length=0;
        scene.draw();
        expect(lines).toHaveLength(6);
        const [x,y,tipX,tipY]=required(lines[0]) as [number,number,number,number];
        expect(Math.sign(Math.round(tipX-x))).toBe(dx);
        expect(Math.sign(Math.round(tipY-y))).toBe(dy);
        // 26 CSS pixels long in both orientations.
        expect(Math.hypot(tipX-x,tipY-y)*h/640).toBeCloseTo(26);
        for(const line of lines.slice(1,3)) expect(line.slice(0,2)).toEqual([tipX,tipY]);
    }
    state.heading=undefined;
    lines.length=0;
    scene.draw();
    expect(lines).toHaveLength(0);
});

test.each([[23,'pot'],[28,'luge'],[28,'sapin'],[28,'tonneaux'],[0,'cerisier'],[0,'feuillu'],[0,'buisson'],[0,'rocher'],[0,'foin']] as const)('obstacles of course %i painted large, stay within two pixels per painted one',(level,name)=>{
    const tour=required(tours[level]);
    if(tour.painted) expect(tour.painted).toContain(name);
    if(level) {
        const segment=tour.places.find(p=>p.obstacle===name)?.start ?? 0;
        expect(obstaclePlace(tour,new Map(),segment)).toEqual({page:'obstacles',obstacle:name});
    }
    const page='obstacles';
    const file=JSON.parse(readFileSync(`public/derapage/${tour.folder}/${page}.json`,'utf8')) as Atlas;
    const painted=required(file.frames[name]).frame.w;
    let shown=0;
    const image={frame:{width:painted,height:painted},setDisplaySize:(width:number)=>{ shown=width; return image; }} as Record<string,unknown>;
    for(const key of ['setCrop','clearTint','setTexture','setOrigin','setDepth','setPosition','setVisible','setFlip','setRotation','setAlpha']) image[key]=()=>image;
    const art=new Meadow({add:{image:()=>image}} as never,'panda',level);
    Object.assign(art,{tour});
    const zoom=390*3/640;
    art.begin(zoom,0,false);
    art.sprite(page,name,100,500,1.5*painted/zoom,170,.5,1,undefined,true);
    expect(shown*zoom/painted).toBeCloseTo(1.5);
    art.sprite(page,name,100,500,9*painted/zoom,170,.5,1,undefined,true);
    expect(shown*zoom/painted).toBeCloseTo(2);
});

test.each(['decor','variete','arbres'])('a %s painting beside the road never passes twice its own pixels',page=>{
    let shown=0;
    const image={frame:{width:180,height:146},setDisplaySize:(width:number)=>{ shown=width; return image; }} as Record<string,unknown>;
    for(const key of ['setCrop','clearTint','setTexture','setOrigin','setDepth','setPosition','setVisible','setFlip','setRotation','setAlpha']) image[key]=()=>image;
    const art=new Meadow({add:{image:()=>image}} as never,'panda',23);
    Object.assign(art,{tour:required(tours[23])});
    const zoom=1170/640;
    art.begin(zoom,0,false);
    art.sprite(page,'droite',100,500,466.1/zoom,30,.5,1,undefined,true);
    expect(shown*zoom/180).toBeCloseTo(2);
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
        this.state='ready';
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
async function inputGrid(width:number,height:number,top=false) {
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
    const resume=Object.assign(element(),{disabled:false,closest:()=>true});
    const menu=element();
    const doc=Object.assign(element(),{body:element(),createElement:element,
        querySelector:(s:string)=>s==='#resume' ? resume : s==='#game-menu' ? menu : s==='#game' || s==='#play-area' ? canvas : null});
    vi.stubGlobal('document',doc);
    vi.stubGlobal('window',Object.assign(element(),{localStorage:{getItem:()=>top ? JSON.stringify({view:'top',unlocked:1,best:0}) : null}}));
    vi.stubGlobal('location',{search:''});
    vi.stubGlobal('matchMedia',element);
    vi.stubGlobal('HTMLElement',vi.fn());
    vi.stubGlobal('Image',vi.fn());
    setupPause(new Inputs(),session);
    const scene=new DerapageScene(session) as unknown as {
        active3d:boolean;engine:Engine;tick(ms:number):void;create():void;draw():void;panels():void;updateArt():void;thumb:{x:number;y:number}|null;held:Set<string>;
    };
    const gate=Promise.withResolvers<undefined>();
    vi.spyOn(Meadow.prototype,'load').mockImplementation(async function(this:Meadow){
        await gate.promise;
        this.state='ready';
    });
    let submitted:(()=>void)|undefined;
    Object.assign(scene,{events:{once:vi.fn()},sys:{isActive:()=>true},textures:{exists:()=>true},
        add:{image:()=>({setVisible:vi.fn()}),graphics:()=>({setDepth:vi.fn()})},
        game:{canvas,loop:{now:5000},events:{once:(_:string,callback:()=>void)=>{submitted=callback;}}}});
    vi.spyOn(scene,'panels').mockImplementation(()=>{});
    vi.spyOn(scene,'draw').mockImplementation(()=>{scene.updateArt();});
    if(top) {
        await vi.advanceTimersByTimeAsync(5100);
        expect(resume.disabled).toBe(true);
        resume.dispatchEvent(new Event('click'));
        expect(session.state).toBe('ready');
    }
    scene.create();
    const touch=(type='pointerdown')=>canvas.dispatchEvent(Object.assign(new Event(type),{
        pointerType:'touch',pointerId:1,clientX:.75*width,clientY:.65*height,
    }));
    const key=(code:string)=>doc.dispatchEvent(Object.assign(new Event('keydown'),{code,repeat:false}));
    const submit=()=>{ required(submitted)(); };
    const reveal=async()=>{
        gate.resolve(undefined);
        await gate.promise;
        await Promise.resolve();
        submit();
    };
    const switchView=()=>{
        const view=menu.append.mock.calls.flat().find((button:HTMLElement)=>button.id==='derapage-view') as EventTarget;
        view.dispatchEvent(new Event('click'));
    };
    return {scene,session,touch,key,reveal,resume,switchView,gate,submit};
}

test('the drift lasts until the last of its keys is let go',async()=>{
    vi.useFakeTimers();
    const {scene,submit,resume,key}=await inputGrid(1280,720,true);
    const release=(code:string)=>document.dispatchEvent(Object.assign(new Event('keyup'),{code}));
    const held=(scene as unknown as {held:Set<string>}).held;
    submit();
    resume.dispatchEvent(new Event('click'));
    key('Space'); key('ShiftLeft');
    expect(held.has('drift')).toBe(true);
    release('Space');
    expect(held.has('drift')).toBe(true);
    release('ShiftLeft');
    expect(held.has('drift')).toBe(false);
});

test('a key pressed during the pause never prolongs a later drift',async()=>{
    vi.useFakeTimers();
    const {scene,submit,resume,key,session}=await inputGrid(1280,720,true);
    const release=(code:string)=>document.dispatchEvent(Object.assign(new Event('keyup'),{code}));
    const held=(scene as unknown as {held:Set<string>}).held;
    submit();
    resume.dispatchEvent(new Event('click'));
    session.send('toggle');
    expect(session.paused).toBe(true);
    key('ShiftLeft');
    session.send('toggle');
    expect(session.paused).toBe(false);
    key('Space');
    expect(held.has('drift')).toBe(true);
    release('Space');
    expect(held.has('drift')).toBe(false);
});


test('switch from above activates chase controls only with the submitted frame',async()=>{
    vi.useFakeTimers();
    const {scene,submit,resume,switchView,gate,session,key}=await inputGrid(1280,720,true);
    // Submit the overhead frame before starting the delayed atlas request.
    submit();
    resume.dispatchEvent(new Event('click'));
    switchView();
    expect(session.startBlocked).toBe(true);
    expect(scene.active3d).toBe(false);
    gate.resolve(undefined);
    await gate.promise;
    await Promise.resolve();
    expect(scene.active3d).toBe(false);
    submit();
    expect(scene.active3d).toBe(true);
    key('ArrowUp');
    expect(scene.held.has('up')).toBe(true);
});

test('a context lost during the switch holds the clock until a frame is really shown',async()=>{
    vi.useFakeTimers();
    const {scene,submit,resume,switchView,gate,session}=await inputGrid(1280,720,true);
    const game=(scene as unknown as {game:{renderer?:{contextLost:boolean}}}).game;
    submit();
    resume.dispatchEvent(new Event('click'));
    const renderer:{contextLost:boolean}={contextLost:true};
    game.renderer=renderer;
    switchView();
    gate.resolve(undefined);
    await gate.promise;
    await Promise.resolve();
    submit();
    expect(session.startBlocked).toBe(true);
    await vi.advanceTimersByTimeAsync(6000);
    expect(session.startBlocked).toBe(true);
    expect(scene.active3d).toBe(false);
    renderer.contextLost=false;
    scene.updateArt();
    submit();
    expect(session.startBlocked).toBe(false);
    expect(scene.active3d).toBe(true);
});

test('first arrow reaches the fixed camera while focus still belongs to the hidden resume button',async()=>{
    vi.useFakeTimers();
    const {scene,reveal,resume,session}=await inputGrid(390,844,true);
    await reveal();
    resume.dispatchEvent(new Event('click'));
    expect(session.paused).toBe(false);
    vi.stubGlobal('HTMLElement',EventTarget);
    const event=Object.assign(new Event('keydown'),{code:'ArrowUp',repeat:false});
    Object.defineProperty(event,'target',{value:resume});
    document.dispatchEvent(event);
    scene.tick(0);
    expect(scene.engine.snapshot().controls.heading).toBe(-Math.PI/2);
});

test('common atlas uploads yield before the whole kit is installed',async()=>{
    const {art,keys}=loader();
    art.prepareGround=async()=>{};
    const batches:number[]=[];
    vi.stubGlobal('scheduler',{yield:()=>{batches.push(keys.size);return Promise.resolve();}});
    await art.load(0);
    expect(batches.some(n=>n>0 && n<keys.size)).toBe(true);
    art.destroy();
});

test.each([[390,844],[844,390]])('right thumb steers on the painted track at %i × %i',async(width,height)=>{
    const {scene,reveal,touch}=await inputGrid(width,height);
    await reveal();
    // The first touch only starts the race, on release; the next one steers.
    touch();
    expect(scene.thumb).toBeNull();
    touch('pointerup');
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
    if(input==='touch') { expect(session.state).toBe('ready'); touch('pointerup'); }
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

test('a stalled common page settles when the grid deadline aborts the atlas',async()=>{
    vi.useFakeTimers();
    const {scene,session,loading}=await loadingScene();
    loading.mockRestore();
    const {textures}=loader();
    // Neither the initial requests nor the fallback observe abort.
    vi.mocked(fetch).mockImplementation(()=>new Promise(()=>{}));
    Object.assign(scene,{textures,ground3d:{release:vi.fn(),hide:vi.fn()},add:{mesh2d:vi.fn()}});
    Object.assign(document.body,{classList:{add:vi.fn(),toggle:vi.fn(),remove:vi.fn()}});
    const load=vi.spyOn(Meadow.prototype,'load');
    scene.view3d=true;
    scene.draw();
    const settled=vi.fn();
    const first=required(load.mock.results[0]);
    if(first.type!=='return') throw new Error('Missing load promise');
    void first.value.then(settled,settled);
    await vi.advanceTimersByTimeAsync(5000);
    expect(session.startBlocked).toBe(false);
    expect(load).toHaveBeenCalledTimes(2);
    expect(settled).toHaveBeenCalledTimes(1);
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

test('panorama copies cover a wide frame at high resolution',()=>{
    const {art,calls}=drawing();
    art.begin(5,0,false);
    const band=art.sky(1400,.7);
    expect(band.top).toBe(0);
    const tiles=calls.filter(c=>c[1]==='panorama');
    expect(required(tiles[0])[2]).toBeLessThanOrEqual(180-700);
    for(const [i,tile] of tiles.entries()) {
        expect(tile[4]*5).toBeLessThanOrEqual(2*2044.00001);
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
        let bytes=0;
        for(const key of keys) {
            const page=key.slice(meadowKey('').length);
            const path=['piste','horizon','decor','variete'].includes(page) ? kit : 'lot1';
            const {meta}=JSON.parse(readFileSync('public/derapage/'+path+'/'+page+'.json','utf8')) as {meta:{size:{w:number;h:number}}};
            bytes+=4*meta.size.w*meta.size.h;
        }
        expect(art.memory()).toBe(bytes);
        expect(keys.size).toBe(kit==='volcan' ? 12 : 13);
        expect(scene.session.startBlocked).toBe(false);
        expect(revoke).toHaveBeenCalledTimes(i*13-(i>26 ? 1 : 0));
    }
    const last=required(scene.updateArt());
    scene.view3d=false;
    scene.updateArt();
    expect(last.memory()).toBe(0);
    expect(keys.size).toBe(0);
    expect(revoke).toHaveBeenCalledTimes(389);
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
        // Ahead of the kart, well inside the 296 units of a phone held upright.
        if(i===581) expect(Math.abs(required(seen[0])-180)).toBeLessThan(60);
    }
    expect(k.treeHits).toBe(1);
});

test.each([[390,844],[430,932],[600,836]])('the painted panorama reaches the top at %i × %i',(w,h)=>{
    const {art}=drawing(),zoom=h*3/640,fillGradientStyle=vi.fn();
    art.begin(zoom,0,true);
    const band=art.sky(w*3/zoom,0,{fillGradientStyle} as never);
    expect(band.top).toBe(0);
    expect(band.height*zoom/724).toBeLessThanOrEqual(2);
    expect(fillGradientStyle).not.toHaveBeenCalled();
});
test.each([[430,1500]])('beyond twice its pixels the panorama fades to the top at %i × %i',async(w,h)=>{
    const {art}=loader();
    await art.load();
    vi.spyOn(art,'sprite').mockReturnValue({setRotation:vi.fn()} as never);
    const fillRect=vi.fn(),fillGradientStyle=vi.fn(()=>({fillRect}));
    const zoom=h*3/640,width=w*3/zoom;
    art.begin(zoom,0,true);
    const band=art.sky(width,0,{fillGradientStyle} as never);
    expect(band.height*zoom).toBeCloseTo(2*724);
    expect(band.width*zoom).toBeCloseTo(2*2044);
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

test('frozen frames neither clear nor repaint until a change, resize or context restore',async()=>{
    const {EventEmitter}=await import('node:events');
    const {scene}=await paintedScene();
    const config={clearBeforeRender:true},camera={visible:true};
    const renderer=Object.assign(new EventEmitter(),{config,snapshotState:{callback:null}});
    const state=scene as unknown as {keepStillFrame():void;inputs:{dispose():void};game:{canvas:{width:number}}};
    Object.assign(scene,{manual:true});
    scene.tick(0);
    Object.assign(scene,{sys:{renderer},cameras:{main:camera}});
    state.keepStillFrame();
    function frame() {
        renderer.emit('prerenderclear');
        const drawn=camera.visible;
        expect(config.clearBeforeRender).toBe(drawn);
        renderer.emit('postrender');
        expect(config.clearBeforeRender && camera.visible).toBe(true);
        return drawn;
    }
    expect(frame()).toBe(true);
    expect(frame()).toBe(false);
    scene.draw();
    expect(frame()).toBe(true);
    expect(frame()).toBe(false);
    renderer.emit('restorewebgl');
    expect(frame()).toBe(true);
    state.game.canvas.width++;
    expect(frame()).toBe(true);
    state.inputs.dispose();
    expect(renderer.eventNames()).toEqual([]);
});

test('each new crowd swaps its two complete poses at the same pivot, three times a second',()=>{
    for(const level of new Set(courses.map(kit=>courses.indexOf(kit)))) {
        const {art,calls,engine}=drawing('panda',level);
        const stands=meadowScenery(engine.track).filter(o=>o.kind==='stand');
        expect(stands).toHaveLength(4);
        for(const stand of stands) {
            calls.length=0;
            for(const frame of [0,19,20,39,40,60]) {
                art.begin(3,frame,frame===60);
                art.prop(stand,{x:180,y:300,depth:20,scale:11},162);
            }
            const name=required(stand.paint).name;
            expect(calls.map(c=>c[1])).toEqual([1,1,2,2,1,1].map(n=>name+String(n)));
            for(const call of calls) expect(call.slice(2)).toEqual(required(calls[0]).slice(2));
        }
    }
});

test('each circuit frames a unique landmark and pairs the crowds at the grid and a bend',async()=>{
    const {at}=await import('../src/engines/derapage/track');
    const {propId,turnAhead}=await import('../src/games/derapage/scenery');
    const {draw3d}=await import('../src/games/derapage/view3d');
    const {collections}=await import('../src/games/derapage/variety-data');
    const sequences=new Set<string>(),skies=new Set<number>();
    const g=new Proxy({},{get:()=>()=>{}});
    setCameraHeight(MEADOW_HEIGHT);
    for(const [level,kit] of kits.entries()) {
        const {art,engine}=drawing('panda',level);
        const snap=engine.snapshot(false),t=snap.track,k=required(snap.karts[0]);
        const props=meadowScenery(t).filter(o=>o.kind!=='tree');
        expect(props).toEqual(meadowScenery(new Engine(level,73).track).filter(o=>o.kind!=='tree'));
        const sequence=props.slice().sort((a,b)=>nearest(t,a).along-nearest(t,b).along).map(propId);
        const panels=props.filter(p=>p.fenceLine);
        if(panels.length) {
            expect(panels).toHaveLength(4);
            for(const [i,p] of panels.slice(1).entries()) {
                const prev=required(panels[i]);
                expect(Math.hypot(p.x-prev.x,p.y-prev.y)).toBeLessThan(p.radius+prev.radius);
            }
        }
        sequences.add(sequence.join('/'));
        skies.add(art.sky(360,0).x);
        const monument=required(collections[kit].courses[level+1]).monument;
        const landmarks=props.filter(o=>o.paint?.design.type==='monument');
        expect(landmarks.map(o=>o.paint?.name)).toEqual([monument]);
        const m=required(landmarks[0]),n=nearest(t,m);
        expect(((m.x-n.x)*n.nx+(m.y-n.y)*n.ny)*turnAhead(t,n.along-10)).toBeLessThan(0);
        const stands=props.filter(o=>o.kind==='stand');
        expect(stands).toHaveLength(4);
        for(const i of [0,2]) {
            const a=required(stands[i]),b=required(stands[i+1]);
            expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeLessThanOrEqual(22);
            expect(a.paint?.name).not.toBe(b.paint?.name);
        }
        const start=nearest(t,required(stands[0])).along;
        expect(Math.min(start,t.length-start),kit).toBeLessThan(60);
        const gap=Math.abs(nearest(t,required(stands[2])).along-start);
        expect(Math.min(gap,t.length-gap)).toBeGreaterThan(t.length*.2);
        let far=0;
        for(let s=0;s<t.length;s+=3) {
            const p=at(t,s),q=at(t,s+2);
            Object.assign(k,p,{angle:Math.atan2(q.y-p.y,q.x-p.x)});
            for(const width of [390*640/844,844*640/390]) {
                const large=new Map<string,number>();
                const count=(o:typeof props[number],a:{depth:number;x:number})=>{
                    if(!o.grove && !o.patch && !o.fenceLine && !o.obstacle && o.kind!=='sign') {
                        const id=propId(o);
                        large.set(id,(large.get(id) ?? 0)+1);
                    }
                    if(width<360 && o.paint?.name===monument && Math.abs(a.x-180)<width/2) far=Math.max(far,a.depth);
                };
                draw3d(g as never,snap,()=>{},undefined,count,()=>true,(o,_,a)=>{
                    count(o as typeof props[number],a);
                    return true;
                },true,undefined,width,k.angle,0,true,true);
                if(Math.max(...large.values())>2) throw new Error(kit+' '+String(s));
            }
        }
        expect(far,monument).toBeGreaterThan(35);
    }
    expect(sequences.size).toBe(30);
    expect(skies.size).toBe(30);
},20000);

test('physical silhouettes alternate around both banks including the lap seam',async()=>{
    const {propId}=await import('../src/games/derapage/scenery');
    for(const level of kits.keys()) {
        const t=new Engine(level,28).track;
        const trees=meadowScenery(t).filter(o=>o.kind==='tree');
        expect(trees.map(({x,y,radius})=>({x,y,radius}))).toEqual(t.trees);
        const styles=trees.map(o=>required(o.obstacle));
        expect(styles.every(style=>style.scale>=.85 && style.scale<=1.2)).toBe(true);
        expect(new Set(styles.map(style=>style.mirror)).size).toBe(2);
        expect(new Set(styles.map(style=>style.tint)).size).toBeGreaterThan(1);
        const ordered=trees.map(o=>({o,n:nearest(t,o)})).sort((a,b)=>a.n.along-b.n.along);
        for(const side of [0,1,-1]) {
            const ids=ordered.filter(({o,n})=>!side || side*((o.x-n.x)*n.nx+(o.y-n.y)*n.ny)>0).map(({o})=>propId(o));
            for(const [i,id] of ids.entries()) expect(id).not.toBe(ids[(i+1)%ids.length]);
        }
        // The daytime clock is narrower than even the smallest collision.
        expect(new Set(trees.map(propId)).size).toBeGreaterThanOrEqual(kits[level]==='ville-jour' ? 3 : 4);
        for(const o of trees) {
            const ratio=required(o.obstacle).foot/(2*o.radius);
            expect(ratio).toBeGreaterThanOrEqual(1);
            expect(ratio).toBeLessThanOrEqual(1.6);
        }
    }
});

test('every roadside drawing keeps its reference height and atlas aspect ratio at both zooms',()=>{
    for(const [level,kit] of kits.entries()) {
        let worst=0,drawn=0,height=0;
        const sheets=new Map<string,Record<string,{frame:{w:number;h:number}}>>();
        const image={
            frame:{width:0,height:0},
            setTexture(key:string,name:string) {
                if(!sheets.has(key)) {
                    const page=key.slice(meadowKey('').length);
                    const path='public/derapage/'+(page==='arbres' ? 'lot1' : kit)+'/'+page+'.json';
                    sheets.set(key,(JSON.parse(readFileSync(path,'utf8')) as {frames:Record<string,{frame:{w:number;h:number}}>}).frames);
                }
                const {w,h}=required(sheets.get(key)?.[name]).frame;
                this.frame={width:w,height:h};
                return this;
            },
            setDisplaySize(w:number,h:number) {
                drawn++;
                height=h;
                worst=Math.max(worst,Math.abs(w*this.frame.height/(h*this.frame.width)-1));
                return this;
            },
            setCrop(){return this;},clearTint(){return this;},setTint(){return this;},
            setPosition(){return this;},setOrigin(){return this;},setDepth(){return this;},
            setVisible(){return this;},setFlip(){return this;},setFlipX(){return this;},setRotation(){return this;},setAlpha(){return this;},
        };
        const art=new Meadow({add:{image:()=>image}} as never,'panda',level);
        const t=new Engine(level,28).track;
        const drawings=[...meadowScenery(t),...treeline(t),...foreground(t),...groundCover(t).flatMap(cell=>cell.members)];
        for(const cell of groundCover(t)) for(const p of cell.members) {
            expect(p.canopy || p.paint?.design.type==='silhouette' || p.paint?.design.type==='sol').toBeTruthy();
            expect(roadClearance(t,p)).toBeGreaterThanOrEqual(p.radius+1.5);
        }
        for(const h of [390,844]) for(const scale of [4,35]) {
            art.begin(h*3/640,scale===4 ? 0 : 20,false);
            const screen={x:180,y:212+scale*MEADOW_HEIGHT,depth:220/scale,scale};
            for(const o of drawings) {
                if(o.obstacle) art.obstacle(o,screen,2);
                else art.prop(o,screen,2);
                // Only a drawing stopped at twice its painted size may look smaller.
                const stopped=Math.abs(height*h*3/640/image.frame.height-2)<1e-9;
                if(o.paint) {
                    const d=o.paint.design;
                    const ratio=height*d.utile[1]/d.size[1]/(scale*KART_HEIGHT*d.hauteur);
                    if(ratio<.85 && !stopped || ratio>1.2) throw new Error(kit+' '+drawingId(o)+' scale '+String(ratio));
                } else if(!stopped && (o.obstacle && !o.obstacle.compact || o.canopy) && height<=2.5*scale*KART_HEIGHT) {
                    throw new Error(kit+' undersized '+drawingId(o));
                }
            }
        }
        expect(drawn).toBe(4*drawings.length);
        expect(worst,kit).toBeLessThan(1e-10);
    }
},20000);

test('the daytime street lamp casts a soft shadow the size of its foot',async()=>{
    const {draw3d}=await import('../src/games/derapage/view3d');
    const snap=new Engine(2,28).snapshot(false);
    const lamp=required(meadowScenery(snap.track).find(o=>o.paint?.name==='reverbere'));
    const camera={x:lamp.x-10,y:lamp.y,angle:0};
    Object.assign(required(snap.karts[0]),camera);
    setCameraHeight(MEADOW_HEIGHT);
    const base=required(projectPoint(lamp,camera) ?? undefined);
    const widths:number[]=[];
    let alpha=1,opacity=0;
    const g=new Proxy({
        fillStyle(_color:number,value=1) { alpha=value; },
        fillEllipse(x:number,y:number,width:number) {
            if(Math.hypot(x-base.x,y-base.y)>.01) return;
            widths.push(width);
            opacity+=alpha*(1-opacity);
        },
    },{get:(obj,key)=>key==='fillStyle' || key==='fillEllipse' ? obj[key] : ()=>{}});
    draw3d(g as never,snap,()=>{},undefined,()=>{},()=>true,()=>true,true,undefined,360,0,0,true,true);
    expect(new Set(widths).size).toBeGreaterThan(1);
    expect(Math.max(...widths)).toBeCloseTo(required(lamp.obstacle).foot*base.scale);
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThanOrEqual(.25);
});

test('rotation keeps the central scenery and extends both banks in depth',async()=>{
    const {at}=await import('../src/engines/derapage/track');
    const {draw3d}=await import('../src/games/derapage/view3d');
    const g=new Proxy({},{get:()=>()=>{}});
    setCameraHeight(MEADOW_HEIGHT);
    const crop=390*640/844;
    for(const race of [3,5,11,14,18,20,23,26,29]) {
        const snap=new Engine(race-1,28).snapshot(false),t=snap.track,k=required(snap.karts[0]);
        for(let distance=0;distance<t.length;distance+=2) {
            const p=at(t,distance),q=at(t,distance+2);
            Object.assign(k,p,{angle:Math.atan2(q.y-p.y,q.x-p.x)});
            const near:string[]=[];
            const banks=[new Set<number>(),new Set<number>()];
            const frame=(width:number)=>{
                const centre:string[]=[];
                draw3d(g as never,snap,()=>{},undefined,(o,a)=>{
                    if(o.patch && !o.paint) throw new Error('Unanchored decoration');
                    if(o.bed) near.push(required(o.paint).name);
                    if(!o.bed && a.depth<=120 && o.paint?.design.type==='silhouette' &&
                        o.paint.unit*o.paint.design.hauteur*a.scale>=37) {
                        required(banks[a.x<180 ? 0 : 1]).add(a.depth);
                    }
                    if(Math.abs(a.x-180)<=crop/2) centre.push(JSON.stringify([drawingId(o),a]));
                },()=>true,(o,_,a)=>{
                    if(Math.abs(a.x-180)<=crop/2+o.radius*a.scale) centre.push(JSON.stringify([o,a]));
                    return true;
                },true,undefined,width,k.angle,0,true,true);
                return centre;
            };
            const wide=frame(844*640/390);
            const where=String(race)+' at '+String(distance);
            expect(near.length,where).toBe(2);
            expect(near,where).not.toEqual(['kiosque','kiosque']);
            for(const bank of banks) expect(bank.size,where).toBeGreaterThanOrEqual(5);
            expect(frame(crop),where).toEqual(wide);
        }
    }
},30000);

test.each(['variete.json','variete.webp'])('missing %s keeps the kit and retries just that atlas',async file=>{
    const {art,keys}=loader(file);
    const pending=art.load();
    expect(art.state).toBe('loading');
    await pending;
    expect(art.ready).toBe(true);
    expect(art.variety).toBe('failed');
    for(const page of ['arbres','boubou','piste']) expect(keys.has(meadowKey(page))).toBe(true);
    const {art:draw,calls}=drawing();
    draw.variety=art.variety;
    const screen={x:180,y:300,depth:30,scale:7};
    for(const item of meadowScenery(new Engine(0,28).track)) {
        if(item.obstacle) draw.obstacle(item,screen,152);
        else draw.prop(item,screen,152);
    }
    expect(calls.some(([page])=>page==='variete')).toBe(false);
    expect(calls.some(([page])=>page==='arbres')).toBe(true);
    const before=art.memory();
    loader();
    await art.loadVariety();
    expect(art.variety).toBe('ready');
    expect(keys.size).toBe(13);
    expect(art.memory()).toBeGreaterThan(before);
    art.destroy();
});

test.each([true,false])('a failed kit retries once on the same course and driver, online event %s',async online=>{
    const {DerapageScene}=await import('../src/games/derapage/scene');
    const {textures}=loader('piste.webp');
    const scene=new DerapageScene() as unknown as {
        updateArt():Meadow|undefined;retryArt(online:boolean):void;meadow:Meadow;session:{startBlocked:boolean};
    };
    Object.assign(scene,{view3d:true,textures,sys:{isActive:()=>false}});
    const loads=vi.spyOn(Meadow.prototype,'load');
    scene.updateArt();
    await expect(loads.mock.results[0]?.value).rejects.toThrow();
    expect(scene.meadow.state).toBe('failed');
    scene.updateArt();
    expect(loads).toHaveBeenCalledTimes(1);
    loader();
    scene.retryArt(online);
    scene.updateArt();
    expect(scene.session.startBlocked).toBe(!online);
    scene.retryArt(online);
    scene.updateArt();
    expect(loads).toHaveBeenCalledTimes(2);
    await loads.mock.results[1]?.value;
    expect(scene.updateArt()?.ready).toBe(true);
    scene.meadow.destroy();
});

const silentGraphics=new Proxy({},{get:()=>()=>{}});
const widths=[390*640/844,844*640/390,360*640/800,800*640/360];

test('every course draws at least three close obstacle silhouettes from atlases alone',()=>{
    for(const level of kits.keys()) {
        const {art,calls}=drawing('panda',level);
        const snap=new Engine(level,28).snapshot(false);
        const primitive=vi.fn();
        const layer=new Proxy({},{get:()=>primitive});
        const trees=meadowScenery(snap.track).filter(o=>o.obstacle);
        for(const tree of trees) {
            Object.assign(required(snap.karts[0]),{x:tree.x-4,y:tree.y,angle:0});
            const before=calls.length;
            draw3d(silentGraphics as never,snap,()=>{},z=>z===172 ? layer as never : silentGraphics as never,
                ()=>{},()=>true,(o,_,a,z)=>{
                    if(o.x===tree.x && o.y===tree.y) art.obstacle(o,a,z);
                    return true;
                },true,undefined,widths[1],0,0,true,true);
            expect(calls).toHaveLength(before+1);
            const [page,name]=required(calls[before]);
            expect([page,name]).toEqual(tree.paint ? ['variete',tree.paint.name] :
                [tree.obstacle?.compact ? 'decor' : 'arbres',tree.obstacle?.frame]);
        }
        expect(primitive).not.toHaveBeenCalled();
        expect(new Set(calls.map(([page,name])=>page+'/'+name)).size).toBeGreaterThanOrEqual(3);
    }
},15000);

test('the banked oval garage cannot cover the driver, including the opaque base',()=>{
    const snap=new Engine(13,28).snapshot(false),tree=required(snap.track.trees[23]);
    const item=required(meadowScenery(snap.track).filter(o=>o.obstacle)[23]);
    expect(item.paint?.name).not.toBe('garage');
    const k=required(snap.karts[0]);
    setCameraHeight(MEADOW_HEIGHT);
    // Alpha >= 128 in the straight driver frame spans [24,464) x [38,504).
    const unit=playerScale(1170,2532,3)/(2532/640);
    const player={left:180-220*unit,right:180+220*unit,top:499.2-466*unit,bottom:499.2};
    const opacity:number[]=[];
    for(const [lead,lateral] of [[2,6],[1,0],[1,4],[1,4.6],[1,5.3]] as const) {
        Object.assign(k,{x:tree.x+lead,y:tree.y+lateral,angle:0});
        const point=required(projectPoint(tree,k) ?? undefined);
        const primitive=vi.fn();
        const layer=new Proxy({},{get:()=>primitive});
        const image={
            alpha:1,frame:{width:156,height:251},width:0,
            setDisplaySize(w:number){this.width=w;return this;},
            setAlpha(value:number){this.alpha=value;return this;},
        };
        const sprite:unknown=new Proxy(image,{get:(obj,key)=>(Reflect.get(obj,key) as unknown) ?? (()=>sprite)});
        const art=new Meadow({add:{image:()=>sprite}} as never,'panda',13);
        const names:string[]=[];
        draw3d(silentGraphics as never,snap,()=>{},z=>z===182-point.depth ? layer as never : silentGraphics as never,
            ()=>{},()=>true,(o,_,a,z)=>{
                if(o.x===tree.x && o.y===tree.y) names.push(art.obstacle(o,a,z));
                return true;
            },true,undefined,widths[1],0,0,true,true);
        expect(primitive).not.toHaveBeenCalled();
        expect(names).toEqual(['topiaire']);
        const [lo,hi,w]=required(bases.anneaux.topiaire);
        const foot=image.width*(hi-lo)/w;
        // Its foot follows the collider until the drawing reaches twice its size.
        expect(foot).toBeCloseTo(Math.min(required(item.obstacle).foot*point.scale,2*image.frame.width*(hi-lo)/w));
        const overlaps=point.x+foot/2>player.left && point.x-foot/2<player.right &&
            point.y>player.top && point.y-image.width*image.frame.height/w<player.bottom;
        if(lateral===6) expect(overlaps).toBe(false);
        else {
            if(!lateral) {
                expect(overlaps).toBe(true);
                expect(image.alpha).toBeLessThanOrEqual(.3);
            }
            expect(image.alpha).toBeGreaterThan(0);
            opacity.push(image.alpha);
        }
    }
    expect(opacity).toEqual(opacity.slice().sort((a,b)=>a-b));
    expect(new Set(opacity).size).toBeGreaterThanOrEqual(3);
});

test('painted obstacles use coverage only during their own WebGL submission',()=>{
    const steps:Phaser.Types.GameObjects.RenderWebGLStep[]=[];
    const observed:string[]=[];
    const context={alphaStrategy:'keep',setAlphaStrategy(value:string){this.alphaStrategy=value;}};
    const image={
        frame:{width:156,height:251},
        addRenderStep(fn:Phaser.Types.GameObjects.RenderWebGLStep){steps.push(fn);},
        renderWebGLStep(){observed.push(context.alphaStrategy);},
    };
    const sprite:unknown=new Proxy(image,{get:(obj,key)=>(Reflect.get(obj,key) as unknown) ?? (()=>sprite)});
    const art=new Meadow({add:{image:()=>sprite}} as never,'panda',13);
    const tree=required(meadowScenery(new Engine(13,28).track).filter(o=>o.obstacle)[23]);
    for(const physical of [true,false,true]) {
        art.begin(1,0,false);
        if(physical) art.obstacle(tree,{x:180,y:500,depth:6,scale:220/6},176);
        else art.sprite('decor','foin',0,0,20,10);
        expect(steps).toHaveLength(1);
        required(steps[0])(null as never,sprite as never,context as never);
        expect(context.alphaStrategy).toBe('keep');
    }
    expect(observed).toEqual(['dither','keep','dither']);
});

test('a rival crossing behind a painted obstacle stays readable throughout the fade',()=>{
    const snap=new Engine(13,28).snapshot(false),tree=required(snap.track.trees[23]);
    const player=required(snap.karts[0]),rival=required(snap.karts[1]);
    setCameraHeight(MEADOW_HEIGHT);
    const opacity:number[]=[];
    // Look outwards from the bank, well clear of the projected racing line.
    const n=nearest(snap.track,tree);
    const angle=Math.atan2(tree.y-n.y,tree.x-n.x);
    const c=Math.cos(angle),s=Math.sin(angle);
    Object.assign(player,{x:tree.x-10*c+18*s,y:tree.y-10*s-18*c,angle});
    for(const gap of [0,1,2,3,4,5,6,7,8,9,10]) {
        const offset=18*20/16+gap;
        Object.assign(rival,{x:player.x+14*c-offset*s,y:player.y+14*s+offset*c});
        draw3d(silentGraphics as never,snap,()=>{},undefined,()=>{},()=>true,o=>{
            if(o.x===tree.x && o.y===tree.y) opacity.push(required(o.obstacle).opacity ?? 1);
            return true;
        },true,undefined,widths[1],angle,0,true,true);
    }
    expect(opacity).toHaveLength(11);
    expect(required(opacity[0])).toBeGreaterThan(0);
    expect(required(opacity[0])).toBeLessThanOrEqual(.3);
    expect(opacity.at(-1)).toBe(1);
    expect(new Set(opacity).size).toBeGreaterThanOrEqual(3);
    expect(opacity).toEqual(opacity.slice().sort((a,b)=>a-b));
});

test('the volcanic obstacle stays submitted from 24 to 8 units before contact',()=>{
    const snap=new Engine(26,28).snapshot(false),t=snap.track,tree=required(t.trees[14]);
    const along=nearest(t,tree).along;
    setCameraHeight(MEADOW_HEIGHT);
    for(const lead of [24,20,16,12,8]) {
        const p=at(t,along-lead),q=at(t,along-lead+2);
        const angle=Math.atan2(q.y-p.y,q.x-p.x);
        Object.assign(required(snap.karts[0]),p,{angle});
        const seen:number[]=[];
        draw3d(silentGraphics as never,snap,()=>{},undefined,()=>{},()=>true,(o,_,a)=>{
            if(o.x===tree.x && o.y===tree.y) seen.push(a.depth);
            return true;
        },true,undefined,widths[1],angle,0,true,true);
        expect(seen, String(lead)).toHaveLength(1);
    }
});

test.each([0,1,2,3])('all four crops submit physical obstacles at the centre, both kerbs and six units beyond part %i',part=>{
    setCameraHeight(MEADOW_HEIGHT);
    for(const level of kits.keys()) {
        if(level%4!==part) continue;
        const snap=new Engine(level,28).snapshot(false),t=snap.track,k=required(snap.karts[0]);
        for(let distance=0;distance<t.length;distance+=24) {
            const p=at(t,distance),q=at(t,distance+2),n=nearest(t,p);
            const half=required(t.widths[n.index])/2;
            for(const offset of [0,half,-half,half+6,-half-6]) {
                Object.assign(k,{x:p.x+offset*n.nx,y:p.y+offset*n.ny,angle:Math.atan2(q.y-p.y,q.x-p.x)});
                for(const width of widths) {
                    const seen=new Set<number>();
                    const cost=draw3d(silentGraphics as never,snap,()=>{},undefined,()=>{},()=>true,(o,_,a)=>{
                        const i=t.trees.findIndex(v=>v.x===o.x && v.y===o.y);
                        if(i<0 || seen.has(i) || a.scale<=0) throw new Error('Unexpected obstacle');
                        seen.add(i);
                        return true;
                    },true,undefined,width,k.angle,0,true,true);
                    if((cost.sites ?? Infinity)>600) throw new Error('Site budget');
                    for(const [i,o] of t.trees.entries()) {
                        const a=projectPoint(o,k);
                        if(a && a.y<=640 && Math.abs(a.x-180)<=width/2+o.radius*a.scale && !seen.has(i)) {
                            throw new Error(JSON.stringify({level,distance,offset,width,i}));
                        }
                    }
                }
            }
        }
    }
},20000);

test('the arrow of every bend clears nearer scenery at multiple approach distances in both crops',()=>{
    setCameraHeight(MEADOW_HEIGHT);
    for(const level of kits.keys()) {
        const snap=new Engine(level,28).snapshot(false),t=snap.track,k=required(snap.karts[0]);
        for(const bend of bends(t)) {
            const sign=required(meadowScenery(t).find(o=>o.bend===bend.along && o.mirror===!bend.right));
            let count=0;
            for(let lead=6;lead<=70 && count<2;lead+=2) {
                const p=at(t,bend.along-lead),q=at(t,bend.along-lead+2);
                Object.assign(k,p,{angle:Math.atan2(q.y-p.y,q.x-p.x)});
                const a=projectPoint(sign,k);
                if(!a || Math.abs(a.x-180)+a.scale*2>147) continue;
                if(widths.slice(0,2).every(width=>{
                    const arrow={visible:false};
                    const check=(o:typeof sign,b:typeof a)=>{
                        if(o.x===sign.x && o.y===sign.y) arrow.visible=true;
                        else if(arrow.visible && o.paint?.design.type!=='sol') {
                            // With coverage below 25% the arrow remains visible through the painting.
                            if((o.obstacle?.opacity ?? 1)<=.25) return;
                            const height=20;
                            const half=o.obstacle ? o.obstacle.width/2 : o.radius;
                            // The centre of the yellow strokes is 136 px above the base in a 300 px frame.
                            if(b.y-height*b.scale<a.y-7*136/300*a.scale && Math.abs(b.x-a.x)<half*b.scale) arrow.visible=false;
                        }
                    };
                    draw3d(silentGraphics as never,snap,()=>{},undefined,check,()=>true,(o,_,b)=>{
                        check(o as typeof sign,b);
                        return true;
                    },true,undefined,width,k.angle,0,true,true);
                    return arrow.visible;
                })) count++;
            }
            expect(count,JSON.stringify({level,bend})).toBe(2);
        }
    }
},30000);

async function desktopRace(level:number,seed=28) {
    const {scene,session,calls}=await paintedScene();
    const race=scene as typeof scene & {
        meadow:Meadow; hud:HTMLElement; treeViews:string[]; decorViews:string[]; kartViews:string[];
        horizonView:ReturnType<Meadow['sky']>|null;
    };
    Object.assign(race,{manual:true,touchPlay:false,scale:{zoom:1},
        game:{canvas:{width:1280,height:812,setAttribute:vi.fn()}}});
    race.engine.loadLevel(level,seed,true);
    Object.assign(race.meadow,{level,kit:kits[level]});
    return {race,session,calls};
}

test('manual desktop frames agree after grouped steps, zero and pause',async()=>{
    async function run(times:number[]) {
        const {race,session}=await desktopRace(0,461);
        const read=()=>({state:race.engine.snapshot(),trees:[...race.treeViews],decor:[...race.decorViews],
            karts:[...race.kartViews],sky:race.horizonView});
        session.send('start');
        for(const ms of times) race.tick(ms);
        const result=read();
        expect(result.state.frames).toBe(times.reduce((sum,ms)=>sum+ms,0)*60/1000);
        expect(result.decor.length).toBeGreaterThan(0);
        race.tick(0);
        expect(read()).toEqual(result);
        session.send('toggle');
        race.tick(0);
        const paused=read();
        race.tick(1000);
        expect(read()).toEqual(paused);
        return result;
    }
    expect(await run([250,250,250,250])).toEqual(await run([1000]));
    expect(await run(Array<number>(13).fill(250))).toEqual(await run([3250]));
});

test('desktop trees include painted groves and exclude non-tree obstacles',async()=>{
    for(const [level,names] of [
        [8,['pommier','feuillu','peuplier']],[13,['topiaire']],[5,['feuillu','cerisier','cypres','saule']],
        [16,['bambou','cerisier','bambous','pin']],[27,['sapin','epicea','meleze']],
    ] as const) {
        const {race,calls}=await desktopRace(level);
        const trees=race.engine.track.trees,tree=required(trees[Math.floor(trees.length/2)]);
        Object.assign(required(race.engine.karts[0]),{x:tree.x-14,y:tree.y,angle:0});
        race.draw();
        const species=new Set<string>(names);
        const drawn=calls.filter(([page,name])=>page==='arbres' || page==='variete' && species.has(name)).map(c=>c[1]);
        expect(drawn.length).toBeGreaterThan(0);
        expect(race.treeViews).toEqual(drawn);
        expect(race.decorViews.some(name=>species.has(name))).toBe(false);
    }
});

test('desktop decor reports the course landmark, signs and compact obstacles',async()=>{
    for(const [level,name] of [[1,'ancre'],[21,'observatoire'],[9,'gauche'],[4,'dauphin']] as const) {
        const {race,calls}=await desktopRace(level);
        const {points}=race.engine.track,seen=new Set<string>();
        for(const [i,p] of points.entries()) {
            const q=required(points[(i+1)%points.length]);
            Object.assign(required(race.engine.karts[0]),p,{angle:Math.atan2(q.y-p.y,q.x-p.x)});
            calls.length=0;
            race.draw();
            if(race.decorViews.includes(name)) expect(calls.some(c=>c[1]===name)).toBe(true);
            for(const key of race.decorViews) seen.add(key);
            if(seen.has(name) && seen.has('foin')) break;
        }
        expect(seen).toContain(name);
        expect(seen).toContain('foin');
    }
},15000);

test('desktop panorama joins at the centre and fallback reports its first drawn copy',async()=>{
    for(const level of [5,16,26]) {
        const {race,calls}=await desktopRace(level);
        const sky=(angle:number)=>{
            required(race.engine.karts[0]).angle=angle;
            calls.length=0;
            race.draw();
            return required(race.horizonView ?? undefined);
        };
        const a=sky(0),w=a.width;
        expect(a.key).toBe(kits[level]);
        const origin=180-320*390/844-(.28+level*.381966)*w;
        expect((a.x-origin)/w).toBeCloseTo(Math.round((a.x-origin)/w),9);
        expect(((a.x-sky(.5).x)%w+w)%w).toBeCloseTo(.5*w/Math.PI,3);
        expect(sky((a.x+w-180)*Math.PI/w).x+w).toBeCloseTo(180,3);
        const tiles=calls.filter(c=>c[1]==='panorama');
        expect(required(tiles[0])[2]+w).toBeCloseTo(180,3);
        expect(required(tiles[1])[2]).toBeCloseTo(180,3);
        const positions:number[]=[];
        const image:unknown=new Proxy({},{get:(_,key)=>key==='setPosition' ?
            (x:number)=>{positions.push(x);return image;} : ()=>image});
        Object.assign(race,{textures:{exists:()=>true},add:{image:()=>image}});
        (race as unknown as {drawSky(t:Engine['track'],angle:number):void}).drawSky(race.engine.track,0);
        expect(race.horizonView?.x).toBe(positions[0]);
        expect(positions[1]).toBe(0);
    }
});

test('offline fallback and top view have their textures on the first paused draw',async()=>{
    const {race,session}=await desktopRace(5);
    const queued=new Map<string,string>(),done=Promise.withResolvers<undefined>();
    const image:unknown=new Proxy({},{get:()=>()=>image});
    const loader={
        addFile:(file:{load():void})=>{file.load();},
        image:(key:string,url:string)=>{queued.set(key,url);},
        isLoading:()=>true,
        nextFile:()=>{done.resolve(undefined);},
    };
    vi.stubGlobal('navigator',{onLine:false});
    const draw=vi.fn();
    Object.assign(race,{load:loader,textures:{exists:(key:string)=>queued.has(key)},
        treePaint:{begin:vi.fn(),draw},decorPaint:{begin:vi.fn(),draw},
        add:{image:()=>image,graphics:()=>image},hud:undefined});
    (race as unknown as {preload():void}).preload();
    await done.promise;
    expect([...queued.values()].every(url=>url.startsWith('data:image/webp'))).toBe(true);
    // One horizon at the start, the one of this circuit.
    const skies=()=>[...queued.keys()].filter(key=>HORIZONS.some(id=>horizonTexture(id)===key));
    expect(skies()).toEqual([horizonTexture('rapide')]);
    const state=race.engine.snapshot();
    race.meadow.state='failed';
    race.draw();
    expect(race.horizonView?.key).toBe('rapide');
    Object.assign(race,{view3d:false});
    const trees=race.engine.track.trees;
    const tree=required(trees[Math.floor(trees.length/2)]);
    Object.assign(required(race.engine.karts[0]),{x:tree.x-14,y:tree.y,angle:0});
    race.draw();
    expect(race.treeViews.some(k=>k.endsWith('_top'))).toBe(true);
    expect(draw.mock.calls.some(([key])=>String(key).endsWith('_top'))).toBe(true);
    race.engine.loadLevel(1,28);
    const barrier=required(drawnDecor(race.engine.track).find(o=>o.kind==='barrier'));
    Object.assign(required(race.engine.karts[0]),{x:barrier.x,y:barrier.y,angle:0});
    race.draw();
    expect(race.decorViews).toContain('barriere_dessus');
    expect(draw.mock.calls.some(([key])=>key==='derapage-decor-barriere_dessus')).toBe(true);
    expect(session.paused).toBe(true);
    expect(race.engine.frames).toBe(state.frames);
    // Another circuit fetches its own, once, and only when it is drawn.
    const next=required(circuits.findIndex((_,i)=>horizonOf(buildTrack(i))==='bambou'));
    Object.assign(loader,{once:(_:string,then:()=>void)=>{then();},start:vi.fn()});
    race.engine.loadLevel(next,28);
    Object.assign(race,{view3d:true,sys:{isActive:()=>true}});
    race.draw();race.draw();
    await vi.waitFor(()=>{ expect(skies()).toEqual([horizonTexture('rapide'),horizonTexture('bambou')]); });
    race.draw();
    expect(race.horizonView?.key).toBe('bambou');
    expect(loader).toHaveProperty('start.mock.calls.length',1);
});

async function deferredTextures(levelIndex=0) {
    const {Ground3d}=await import('../src/games/derapage/ground3d');
    const {DerapageScene}=await import('../src/games/derapage/scene');
    const {textures}=loader('',levelIndex);
    const after=new Set<()=>void>(),live=new Map<string,number>();
    let peak=0,uploads=0;
    function allocate(key:string,bytes:number) {
        live.set(key,bytes);
        peak=Math.max(peak,[...live.values()].reduce((a,b)=>a+b,0));
    }
    const manager={
        game:{events:{once:(_event:string,fn:()=>void)=>after.add(fn),off:(_event:string,fn:()=>void)=>after.delete(fn)}},
        exists:(key:string)=>live.has(key),
        remove:(key:string)=>live.delete(key),
        renameTexture(from:string,to:string){live.set(to,required(live.get(from)));live.delete(from);},
        addAtlas(key:string,image:HTMLImageElement,data:Parameters<typeof textures.addAtlas>[2]){
            allocate(key,4*(image.naturalWidth || image.width)*(image.naturalHeight || image.height));
            return textures.addAtlas(key,image,data);
        },
        get:()=>({source:[{}],get:()=>({cutX:0,cutY:0,cutWidth:32,cutHeight:32,source:{width:64,height:64}})}),
        addUint8Array(key:string,data:Uint8Array){ uploads++;allocate(key,data.byteLength);return {source:[{}]}; },
    };
    const scene={textures:manager} as never;
    const ground=new Ground3d(scene);
    const race=new DerapageScene() as unknown as {engine:Engine;meadow:Meadow;newArt():Meadow};
    Object.assign(race,{textures:manager,ground3d:ground,hero:{id:'panda'}});
    const course=(level:number)=>{
        race.engine.loadLevel(level,28);
        race.meadow=race.newArt();
        return race.meadow;
    };
    return {scene,course,ground,live,after,manager,peak:()=>peak,uploads:()=>uploads,
        render(){for(const fn of [...after]) {after.delete(fn);fn();}}};
}

test('the first frame consumes the field built in slices during loading',async()=>{
    const pool=await deferredTextures();
    const art=pool.course(0);
    const {groundField}=await import('../src/games/derapage/ground3d');
    const pause=vi.fn(()=>Promise.resolve());
    vi.stubGlobal('scheduler',{yield:pause});
    const prepare=vi.spyOn(pool.ground,'prepare');
    await art.load(0);
    expect(prepare).toHaveBeenCalledOnce();
    const [track,tour]=required(prepare.mock.calls[0]);
    const expected=groundField(track,1024,true,tour);
    const upload=vi.spyOn(pool.manager,'addUint8Array');
    pool.ground.ready(track,art.palette,tour);
    expect(Buffer.compare(required(upload.mock.calls[0])[1],expected.data)).toBe(0);
    expect(Buffer.compare(required(upload.mock.calls[1])[1],expected.mark)).toBe(0);
    expect(pause.mock.calls.length).toBeGreaterThan(5);
    art.destroy();
    pool.render();
});

test('a suspended renderer frees the batch once without retiring the next course',async()=>{
    const pool=await deferredTextures();
    const art=new Meadow(pool.scene,'panda');
    await art.load(0);
    vi.useFakeTimers();
    art.destroy();
    const late=required([...pool.after][0]);
    expect(art.sheets.size).toBe(0);
    await vi.advanceTimersByTimeAsync(150);
    expect(pool.after.size).toBe(0);
    vi.useRealTimers();
    const next=new Meadow(pool.scene,'panda');
    await next.load(0);
    next.destroy();
    const textures=pool.manager as never;
    const batch=required(pendingTextures(textures));
    const bytes=batch.bytes,keys=new Map(pool.live);
    expect(bytes).toBeGreaterThan(0);
    let released=false;
    void batch.done.then(()=>{ released=true; });
    late();
    await Promise.resolve();
    expect(pool.live).toEqual(keys);
    expect(pendingTextures(textures)?.bytes).toBe(bytes);
    expect(pendingTextures(textures)?.done).toBe(batch.done);
    expect(released).toBe(false);
    pool.render();
    await Promise.resolve();
    expect(released).toBe(true);
    expect(pendingTextures(textures)).toBeUndefined();
    for(const key of batch.keys) expect(pool.live.has(key)).toBe(false);
    expect(pool.live.size).toBe(0);
});

test.each([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,23,24,26,27,28,29])('resident lap %i fits with the ground and all textures awaiting postrender',async level=>{
    const pool=await deferredTextures(level);
    const art=pool.course(level);
    await art.load(0);
    const tour=required(art.tour);
    pool.ground.ready(new Engine(level,28).track,art.palette,tour,art.sheets.get('piste')?.shadows,art.memory());
    for(const place of [...tour.places.slice(1),required(tour.places[0])]) {
        art.follow(place.start);
        expect(pool.after.size).toBe(0);
        pool.render();
        await vi.waitFor(()=>{expect(placePair(tour,place.start).every(p=>art.sheets.has(p.page))).toBe(true);});
        expect(art.memory()+pool.ground.memory()).toBe([...pool.live.values()].reduce((a,b)=>a+b,0));
    }
    console.log({level,peak:pool.peak()});
    expect(pool.uploads()).toBe(2);
    const bytes=pool.peak()+2*StreetPass.bufferBytes;
    if(tour.autumn || tour.folder==='brumes' || level===15 || level===1 || level===4 || level===6 || level===7 || level===5 || level===13 || level===12 || level===11 || level===10 || level===9 || level===8 || level===27 || level===21 || level===29) expect(bytes).toBeLessThan(73_000_000);
    else expect(bytes).toBeLessThanOrEqual(74_000_000);
    art.destroy();
    pool.ground.destroy();
    pool.render();
    expect(pool.live.size).toBe(0);
});

test('the largest classic kit fits with its ground',async()=>{
    const pool=await deferredTextures();
    const art=pool.course(5);
    await art.load();
    pool.ground.ready(new Engine(5,28).track,art.palette,undefined,undefined,art.memory());
    expect(pool.peak()).toBe(art.memory()+pool.ground.memory());
    expect(pool.peak()).toBeLessThanOrEqual(74_000_000);
    art.destroy();
    pool.render();
    expect(pool.live.size).toBe(0);
});

test.each([[2,22],[23,11]])('course index %i keeps all boats across restarts',async(level,count)=>{
    const {moorings}=await import('../src/games/derapage/coast');
    const pool=await deferredTextures();
    loader('',level);
    const art=pool.course(level);
    await art.load(0);
    const race=()=>{
        const {track}=new Engine(level,28);
        pool.ground.ready(track,art.palette,art.tour,art.sheets.get('piste')?.shadows);
        return moorings(track);
    };
    const boats=required(race()),uploads=pool.uploads();
    const {street}=await import('../src/games/derapage/street');
    const fixed=street(new Engine(level,28).track,required(art.tour)).filter(o=>o.site[1]==='barge');
    expect(boats.size+fixed.length).toBe(count);
    expect(race()).toBe(boats);
    expect(race()).toBe(boats);
    expect(pool.uploads()).toBe(uploads);
    art.destroy();
    pool.render();
});

test.each(['replay','place','course'])('peak with deferred postrender on %s',async change=>{
    const pool=await deferredTextures();
    let art=pool.course(0);
    await art.load(0);
    const draw=()=>pool.ground.ready(new Engine(art.level,28).track,art.palette,art.tour,art.sheets.get('piste')?.shadows);
    draw();
    const peak=pool.peak();
    expect(peak).toBe(art.memory()+pool.ground.memory());
    if(change==='replay') draw();
    else {
        const reads=vi.spyOn(await import('../src/games/derapage/offline'),'readPainting');
        vi.useFakeTimers();
        let pending:Promise<void>|undefined;
        if(change==='course') {
            art.destroy();
            loader('',2);
            art=pool.course(2);
            pending=art.load(0);
        } else art.follow(required(tours[0]?.places[1]).start);
        await Promise.all(reads.mock.results.map(result=>result.value as unknown));
        await vi.advanceTimersByTimeAsync(20);
        expect(pool.after.size>0).toBe(change==='course');
        if(change==='place') expect(art.sheets.has('lieu2')).toBe(true);
        expect.soft(art.memory()+pool.ground.memory()).toBe(peak);
        pool.render();
        vi.useRealTimers();
        if(pending) {await pending;draw();}
        else await vi.waitFor(()=>{expect(art.sheets.has('lieu3')).toBe(true);});
    }
    expect(pool.peak()).toBeLessThanOrEqual(74_000_000);
    expect(pool.uploads()).toBe(change==='course' ? 4 : 2);
    art.destroy();
    pool.ground.destroy();
    pool.render();
    expect(pool.live.size).toBe(0);
},20000);

describe.each([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,23,24,26,27,28,29])('streamed course at index %i',level=>{
    const tour=required(tours[level]),second=required(tour.places[1]).start;
    const resident=['piste',...tour.places.map(p=>p.page)].sort();
    test('one lap keeps every place, including the wrap, within the texture budget',async()=>{
        const {keys,art}=loader('',level);
        await art.load(90);
        for(const index of [90,...tour.places.map(p=>p.start)]) {
            art.follow(index);
            await vi.waitFor(()=>{
                expect(art.ready).toBe(true);
                expect([...art.sheets.keys()].sort()).toEqual(resident);
            });
            expect(art.memory()+4*(1024**2+256**2)).toBeLessThanOrEqual(74_000_000);
            expect(keys.has(meadowKey('variete'))).toBe(false);
        }
        art.destroy();
        expect(keys.size).toBe(0);
    });

    test.each(['lieu1.webp','lieu2.json','lieu3.webp',...(tour.coast || tour.resident || tour.painted ? ['obstacles.webp','obstacles.json'] : [])])('missing %s restores the complete previous kit',async file=>{
        const {keys,art}=loader(file,level);
        await art.load(0);
        if(file==='lieu3.webp') art.follow(second);
        await vi.waitFor(()=>{
            expect(art.ready).toBe(true);
            expect(art.tour).toBeUndefined();
            expect(art.sheets.size).toBe(0);
            expect(keys).toEqual(new Set(pages('panda').filter(key=>level!==26 || key!=='arbres').map(meadowKey)));
        });
        art.destroy();
    });

    test('a transient outage retries without online only at a later boundary',async()=>{
        const clock=vi.spyOn(performance,'now').mockReturnValue(100);
        const {art}=loader('lieu2.webp',level);
        await art.load(90);
        art.follow(0);
        await vi.waitFor(()=>{ expect(art.variety).toBe('ready'); });
        loader('',level);
        art.follow(second);
        expect(fetch).not.toHaveBeenCalled();
        clock.mockReturnValue(10100);
        art.follow(second+1);
        expect(fetch).not.toHaveBeenCalled();
        art.follow(0);
        expect(art.ready).toBe(true);
        await vi.waitFor(()=>{ expect([...art.sheets.keys()].sort()).toEqual(resident); });
        expect(art.usingFallback).toBe(false);
        expect(art.memory()+4*(1024**2+256**2)).toBeLessThanOrEqual(74_000_000);
        art.destroy();
    });

    test('a persistent outage leaves the fallback intact between bounded attempts',async()=>{
        const clock=vi.spyOn(performance,'now').mockReturnValue(0);
        const {art,keys}=loader('lieu2.webp',level);
        await art.load(0);
        const original=new Set(keys),bytes=art.memory();
        const done=vi.fn();
        art.onPlacesChanged=done;
        for(const now of [5000,10000]) {
            clock.mockReturnValue(now);
            art.follow(second);
            await vi.waitFor(()=>{expect(done).toHaveBeenCalledTimes(now/5000);});
            const calls=vi.mocked(fetch).mock.calls.length;
            for(let i=0;i<30;i++) art.follow(i%2 ? 0 : second);
            expect(fetch).toHaveBeenCalledTimes(calls);
            expect(art.ready && art.usingFallback).toBe(true);
            expect(keys).toEqual(original);
            expect(art.memory()).toBe(bytes);
        }
        art.destroy();
    });

    test.each([true,false])('a complete fallback retries at the next boundary or start (online %s)',async online=>{
        const {DerapageScene}=await import('../src/games/derapage/scene');
        const {art,textures}=loader('lieu2.webp',level);
        const scene=new DerapageScene() as unknown as {
            meadow:Meadow;retryArt(online:boolean):void;updateArt():Meadow|undefined;
        };
        Object.assign(scene,{engine:new Engine(level,28),meadow:art,view3d:true,textures,sys:{isActive:()=>false},startPlace:()=>90});
        await art.load(90);
        art.follow(0);
        await vi.waitFor(()=>{ expect(art.variety).toBe('ready'); });
        expect(art.ready).toBe(true);
        loader('',level);
        scene.retryArt(online);
        if(online) {
            art.follow(10);
            expect(art.ready && !art.tour).toBe(true);
            art.follow(second);
        } else scene.updateArt();
        await vi.waitFor(()=>{
            expect(scene.meadow.ready).toBe(true);
            expect([...scene.meadow.sheets.keys()].sort()).toEqual(resident);
        });
        scene.meadow.destroy();
    });

    test.each(['fetch','cache','decode'])('a stalled place %s expires and restores the fallback',async stage=>{
        const {art}=loader('',level);
        const started=Promise.withResolvers<undefined>();
        const stuck=()=>{started.resolve(undefined);return new Promise<never>(()=>{});};
        let signal:AbortSignal|undefined;
        const original=fetch;
        vi.stubGlobal('fetch',(url:string,options:RequestInit)=>{
            if(url.endsWith('lieu2.webp')) {
                signal=options.signal ?? undefined;
                if(stage==='fetch') return stuck();
            }
            return original(url,options);
        });
        if(stage==='cache') vi.stubGlobal('caches',{open:()=>Promise.resolve({
            match:(url:string)=>url.endsWith('lieu2.webp') ? stuck() : undefined,
            put:()=>Promise.resolve(),
        })});
        if(stage==='decode') vi.stubGlobal('createImageBitmap',stuck);
        vi.useFakeTimers();
        const loading=art.load(90);
        await started.promise;
        art.follow(required(tour.places[4]).start);
        await vi.advanceTimersByTimeAsync(3999);
        expect(signal?.aborted).not.toBe(true);
        await vi.advanceTimersByTimeAsync(1);
        vi.useRealTimers();
        if(stage!=='cache') expect(signal?.aborted).toBe(true);
        await loading;
        expect(art.usingFallback && art.ready).toBe(true);
        art.destroy();
    });

    test('a cached course can be reloaded and advanced while disconnected',async()=>{
        const {art,textures}=loader('',level);
        const cache=new Map<string,Response>();
        vi.stubGlobal('caches',{open:()=>Promise.resolve({
            match:(url:string)=>Promise.resolve(cache.get(url)?.clone()),
            put:(url:string,response:Response)=>{ cache.set(url,response);return Promise.resolve(); },
        })});
        await art.load(90);
        art.follow(0);
        await vi.waitFor(()=>{ expect(art.sheets.has('lieu2')).toBe(true); });
        art.destroy();
        const fetch=vi.fn();
        vi.stubGlobal('navigator',{onLine:false});
        vi.stubGlobal('fetch',fetch);
        const offline=new Meadow({textures} as never,'panda',level);
        await offline.load(90);
        offline.follow(0);
        await vi.waitFor(()=>{ expect(offline.sheets.has('lieu2')).toBe(true); });
        expect(fetch).not.toHaveBeenCalled();
        offline.destroy();
    });

    test('a frozen desktop switch at the third place waits for all banks without a simulation step',async()=>{
        const {race,session}=await desktopRace(level);
        const doc=document;
        const {textures}=loader('',level);
        const next=Promise.withResolvers<undefined>();
        const get=fetch;
        vi.stubGlobal('fetch',async(url:string,options:RequestInit)=>{
            if(url.endsWith('lieu4.webp')) await next.promise;
            return get(url,options);
        });
        Object.assign(doc.body,{style:document.body.style});
        Object.assign(doc.body.classList,{add:vi.fn(),remove:vi.fn()});
        vi.stubGlobal('document',doc);
        let submit:(()=>void)|undefined;
        const mesh:unknown=new Proxy({frame:{width:64,height:64}},{get:(obj,key)=>key==='frame'?obj.frame:()=>mesh});
        Object.assign(race,{meadow:undefined,view3d:false,textures,sys:{isActive:()=>true},
            ground3d:{release:vi.fn(),hide:vi.fn(),ready:()=>true,draw:vi.fn()},
            add:{mesh2d:()=>mesh,extern:()=>mesh,image:()=>mesh,graphics:()=>mesh},
            game:{canvas:{width:1280,height:812,setAttribute:vi.fn()},loop:{now:5000},events:{once:(_:string,callback:()=>void)=>{submit=callback;}}}});
        session.send('start');
        race.engine.step(1000);
        const k=required(race.engine.karts[0]),track=race.engine.track;
        const third=required(tour.places[2]).start+1;
        const pos=at(track,required(track.distances[third])),nextPos=at(track,required(track.distances[third+1]));
        Object.assign(k,{...pos,angle:Math.atan2(nextPos.y-pos.y,nextPos.x-pos.x)});
        race.draw();
        expect(race.hud.className).toBe('');
        expect(race.hud.children.length).toBeGreaterThan(0);
        Object.assign(race,{view3d:true});
        const load=vi.spyOn(Meadow.prototype,'load');
        race.draw();
        expect(session.startBlocked).toBe(true);
        expect(race.hud.className).toBe('meadow-hud');
        expect(race.hud.children[2]?.textContent).toBe('00:01.00');
        next.resolve(undefined);
        await load.mock.results[0]?.value;
        expect(race.meadow.sheets.has('lieu3')).toBe(true);
        expect([...race.meadow.sheets.keys()].sort()).toEqual(resident);
        expect(race.horizonView?.key).toBe(tour.folder);
        expect(session.startBlocked).toBe(true);
        required(submit)();
        expect(session.startBlocked).toBe(false);
        expect(race.engine.frames).toBe(60);

        race.meadow.destroy();
    });

    test('returning to the grid retains every border',async()=>{
        const {art}=loader('',level);
        await art.load(30);
        art.follow(90);
        expect(art.loadingPlace).toBe(false);
        expect(art.sheets.size).toBe(7);
        const track=new Engine(level,28).track,s=required(track.distances[90]);
        const p=at(track,s),q=at(track,s+2);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const batches=tourBatches(track,tour,art.sheets,camera,s,1385,0,false);
        // Billboards have a flat baseline, unlike the continuous verge.
        expect.soft(batches.some(b=>b.page!=='piste' && b.vertices[5]===b.vertices[13])).toBe(true);
        await vi.waitFor(()=>{expect([...art.sheets.keys()].sort()).toEqual(resident);});
        expect(art.loadingPlace).toBe(false);
        art.destroy();
    });
});

test.each([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,23,24,26,27,28,29])('obstacles retain their exact page and frame across boundaries on course %i',async level=>{
    const {art}=loader('',level);
    await art.load(0);
    const image={setFlipX(){return this;},setTint(){return this;}};
    const sprite=vi.spyOn(art,'sprite').mockImplementation(()=>image as never);
    const track=new Engine(level,28).track,items=meadowScenery(track).filter(item=>item.obstacle);
    expect(items).toHaveLength(track.trees.length);
    const point={x:123,y:367,scale:7,depth:20};
    const places=required(art.tour).places;
    const seen=new Set<string>();
    for(const [i,place] of places.entries()) {
        const previous=required(places[(i+places.length-1)%places.length]);
        for(const player of [previous.start,place.start]) {
            art.follow(player);
            await vi.waitFor(()=>{ expect(art.sheets.has(place.page)).toBe(true); });
            for(const item of items) {
                const index=nearest(track,item).index;
                if(places.filter(p=>p.start<=index).pop()!==place) continue;
                const style=required(item.obstacle);
                const [page,prop]=level===5 ? ['obstacles','bacBuis'] : level===13 ? ['obstacles','tonneauSpi'] : level===12 ? ['obstacles','tonneauPort'] : level===11 ? ['obstacles','soucheBocage'] : level===10 ?
                    (index>=76 && index<89) || index%4===3 ? ['obstacles','soucheMontagne'] :
                    index%4===0 ? ['lieu3','cuivre'] : index%4===1 ? ['lieu4','auge'] : ['lieu5','hotte'] :
                    level===9 ?
                    [1,9,23,37,53,61,72,81,91].includes(index) ? ['lieu3','panier'] :
                    [4,13,27,39,55,64,75,84,93].includes(index) ? ['lieu5','pommes'] :
                    [7,18,29,41,57,67,79,88].includes(index) ? ['lieu4','foin'] : ['obstacles','tonneauVigne'] :
                    level!==6 ? ['obstacles',''] :
                    [2,9,16,23,33,43,53,61,72,80,87,94].includes(index) ? ['lieu5','bottes'] :
                    [4,13,21,28,37,48,59,67,75,83,91].includes(index) ? ['lieu1','bac'] :
                    [7,17,26,32,41,46,55,63,70,79,85].includes(index) ? ['lieu4','bobines'] : ['obstacles','soucheCol'];
                const frame=art.tour?.resident?.obstacle==='bacFleurs' ? 'bacFleurs' : level===7 ? 'soucheMarais' : level===5 || level===13 || level===12 || level===11 || level===10 || level===6 || level===9 ? prop : level===4 ? 'bornePort' : level===1 ? 'borneOr' : level===8 ? 'soucheFleurie' : level===27 ? 'soucheAlpine' : level===21 ? 'buisObstacle' : level===29 ? 'gresRouge' : level===24 ? 'bloc' : level===14 ? 'tonneau' : level===23 ? 'pot' : level===17 ? 'souche' : level===26 || level===3 ? 'roche' : place.obstacle ?? style.frame;
                const name=art.obstacle(item,point,162);
                const [actual,...args]=required(sprite.mock.calls.at(-1));
                expect([actual,args[0],name]).toEqual([page,frame,frame]);
                seen.add(name);
                expect(args.slice(1,3)).toEqual([123,367]);
                expect(args[4]).toBe(162);
                expect(args[6]).toBe(1);
            }
        }
    }
    if(level===23) expect([...seen]).toEqual(['pot']);
    if(level===2) expect([...seen].sort()).toEqual(['borne','casiers','futs']);
    if(!level) expect([...seen].sort()).toEqual(['buisson','cerisier','feuillu','foin','rocher']);
    art.destroy();
});

// Bounds of the lowest tenth at alpha >= 90, measured on the shipped frames.
test.each([28,0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,23,24,26,27,29])('painted feet are centred and match collision diameters on course %i',async level=>{
    const {art}=loader('',level);
    await art.load(0);
    const image={setFlipX(){return this;},setTint(){return this;}};
    const sprite=vi.spyOn(art,'sprite').mockImplementation(()=>image as never);
    const masks=new Map<string,Buffer>();
    const tour=required(art.tour);
    const track=new Engine(level,28).track;
    for(const place of tour.places) {
        art.follow(place.start);
        await vi.waitFor(()=>{expect(placePair(tour,place.start).every(p=>art.sheets.has(p.page))).toBe(true);});
        for(const item of meadowScenery(track)) {
            if(!item.obstacle || placePair(tour,item.obstacle.segment)[0]!==place) continue;
            const name=art.obstacle(item,{x:123,y:367,scale:7,depth:20},162);
            const [page,,,,width,,pivot]=required(sprite.mock.calls.at(-1));
            const folder=page==='arbres' ? 'lot1' : page==='obstacles' && !tour.resident && !tour.painted ? 'commun' : tour.folder;
            const path='public/derapage/'+folder+'/'+page;
            const sheet=JSON.parse(readFileSync(path+'.json','utf8')) as import('../src/games/derapage/meadow-atlas').Atlas;
            const mask=masks.get(path) ?? alphaMask(path+'.webp');
            masks.set(path,mask);
            const f=required(sheet.frames[name]).frame,w=f.w;
            let l=w,r=0;
            for(let y=Math.floor(f.h*.9);y<f.h;y++) for(let x=0;x<w;x++) {
                if(required(mask[(f.y+y)*sheet.meta.size.w+f.x+x])<90) continue;
                l=Math.min(l,x);
                r=Math.max(r,x+1);
            }
            const mirror=level===0 && item.obstacle.mirror;
            expect(Math.abs(width*(r-l)/w/(14*item.radius)-1),name).toBeLessThan(.1);
            expect(pivot,name).toBeCloseTo(mirror ? 1-(l+r)/(2*w) : (l+r)/(2*w),3);
        }
    }
    art.destroy();
});

test('port tree 6 keeps its image after the place changes at 27',async()=>{
    const {art,keys}=loader('',2);
    await art.load(26);
    const sprite=vi.spyOn(art,'sprite').mockImplementation(()=>({}) as never);
    const track=new Engine(2,28).track,tree=required(track.trees[6]);
    const item=required(meadowScenery(track).find(o=>o.x===tree.x && o.y===tree.y));
    const draw=()=>{
        art.obstacle(item,{x:526,y:393,scale:14,depth:20},162);
        return required(sprite.mock.calls.at(-1)).slice(0,2);
    };
    const before=draw();
    expect(before[1]).toBe('futs');
    art.follow(27);
    await vi.waitFor(()=>{expect(art.sheets.has('lieu2')).toBe(true);expect(art.sheets.has('lieu4')).toBe(true);});
    expect(draw()).toEqual(before);
    expect(keys.has(meadowKey('obstacles'))).toBe(true);
    art.destroy();
});

test('saved top view blocks Play from preload through the first submitted frame',async()=>{
    vi.useFakeTimers();
    const {resume,session,reveal}=await inputGrid(390,844,true);
    expect(resume.disabled).toBe(true);
    await reveal();
    expect(resume.disabled).toBe(false);
    resume.dispatchEvent(new Event('click'));
    expect(session.state).toBe('playing');
});

test('streamed mesh leaves the display list before its source expires at postrender',async()=>{
    const handler=createRequire(import.meta.url)('../node_modules/phaser/src/renderer/webgl/renderNodes/submitter/SubmitterMeshToQuad.js') as
        {prototype:{run(...args:unknown[]):void;_submitQuad:unknown}};
    const {textures,keys}=loader();
    const key=meadowKey('lieu1'),source=[{glTexture:{}}];
    const after:(()=>void)[]=[];
    const manager={...textures,game:{events:{once:(event:string,fn:()=>void)=>{
        expect(event).toBe('postrender');
        after.push(fn);
    }}},renameTexture:(from:string,to:string)=>{keys.delete(from);keys.add(to);},
    remove:(name:string)=>{keys.delete(name);source.length=0;}};
    const mesh={texture:{key,source},visible:true,customRenderNodes:{batch:{batchWithUV:vi.fn()}},
        setTexture(){return this;},setOrigin(){return this;},setDepth(){return this;},
        setVisible(show:boolean){this.visible=show;return this;},destroy(){this.visible=false;}};
    const scene={textures:manager,add:{mesh2d:()=>mesh}};
    const art=new Meadow(scene as never,'panda');
    await art.load(0);
    const view=new TourView(scene as never);
    Object.assign(art,{view});
    const indices=[0,1,2,0,1,2,3,0];
    view.draw([{page:'lieu1',depth:1,vertices:[],indices}]);
    art.destroy();
    // Phaser reads source[page] on submission, even when the simulation is frozen.
    expect(art.sheets.has('lieu3')).toBe(false);
    if(mesh.visible) handler.prototype.run.call({
        onRunBegin:vi.fn(),onRunEnd:vi.fn(),setRenderOptions:vi.fn(),batchHandler:'batch',
        _submitQuad:handler.prototype._submitQuad,_tempPoint:{set:vi.fn()},
    },{},mesh,null,{setupMatrix:vi.fn(),transformVertex:vi.fn()});
    expect(mesh.visible).toBe(false);
    expect(source).toHaveLength(1);
    keys.add(key);
    for(const submit of after) submit();
    expect(art.sheets.size).toBe(0);
    expect(source).toHaveLength(0);
    expect(keys.has(key)).toBe(true);
    art.destroy();
});

test('a late place response cannot repaint a closed scene or replace the new course',async()=>{
    const {art,keys,textures}=loader();
    const original=fetch,started=Promise.withResolvers<undefined>(),late=Promise.withResolvers<undefined>();
    const reads=vi.spyOn(await import('../src/games/derapage/offline'),'readPainting');
    vi.stubGlobal('fetch',async(url:string,options:RequestInit)=>{
        if(url.endsWith('lieu3.webp')) {
            started.resolve(undefined);
            await late.promise;
        }
        return original(url,options);
    });
    const repaint=vi.fn();
    art.onPlacesChanged=repaint;
    const pending=art.load(0).catch(()=>undefined);
    await started.promise;
    art.destroy();
    vi.stubGlobal('fetch',original);
    await pending;
    const next=new Meadow({textures} as never,'panda');
    await next.load(0);
    const installed=new Set(keys);
    late.resolve(undefined);
    const index=reads.mock.calls.findIndex(([file])=>file.endsWith('lieu3.webp'));
    await Promise.allSettled([required(reads.mock.results[index]).value]);
    expect(repaint).not.toHaveBeenCalled();
    expect(art.state).toBe('destroyed');
    expect(keys).toEqual(installed);
    next.destroy();
});

// Compare both endpoints even when the renderer has nothing to submit.
// A change of atlas membership must not hide an object from the oracle.
test.each([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,23,24,26,27,28,29])('roadside transitions every 0.4 units across seven lanes on course %i',async level=>{
    const {groundField}=await import('../src/games/derapage/ground3d');
    const {billboards}=await import('../src/games/derapage/tour-view');
    const {halfWidth,offset}=await import('../src/games/derapage/places');
    const lens=await import('../src/games/derapage/view3d');
    const {art}=loader('',level);
    await art.load(0);
    const course=required(tours[level]),track=new Engine(level,28).track;
    groundField(track,1024,true,course);
    const subjectsFor=(portrait:boolean)=>course.places.flatMap(place=>{
        const atlas=JSON.parse(readFileSync('public/derapage/'+course.folder+'/'+place.page+'.json','utf8')) as import('../src/games/derapage/meadow-atlas').Atlas;
        return billboards(track,course,place,atlas,portrait).map(item=>({item,page:place.page}));
    });
    const planned=course.places.reduce((sum,p)=>sum+p.left.length+p.right.length,0);
    const rejected=planned-subjectsFor(false).length;
    const steps=Math.ceil(track.length/.4);
    let absent=0,cuts=0,unloaded=0;
    const headings=Array.from({length:101},(_,i)=>(i-50)*Math.PI/180);
    let index=0;
    const stations=[];
    for(let i=0;i<steps;i++) {
        const s=i*.4;
        while(required(track.distances[index+1])<=s) index++;
        art.follow(index);
        if(!placePair(course,index).every(p=>art.sheets.has(p.page))) {
            await vi.waitFor(()=>{expect(placePair(course,index).every(p=>art.sheets.has(p.page))).toBe(true);});
        }
        const pages=new Set(art.sheets.keys());
        absent+=course.places.filter(p=>!pages.has(p.page)).length;
        const edge=halfWidth(track,index)+(track.circuit.theme.urban ? 1.8 : 3);
        const p=at(track,s),q=at(track,s+.01);
        stations.push({pages,angle:Math.atan2(q.y-p.y,q.x-p.x),
            lanes:Array.from({length:7},(_,lane)=>offset(track,s,edge*(lane-3)/3))});
    }
    for(const height of [844,390]) {
        const width=640*(1234-height)/height;
        const eye=lens.tourCamera(width,course.camera);
        const subjects=subjectsFor(height===844);
        const left=180-width/2,right=left+width;
        for(const {item,page} of subjects) {
            // The whole near-plane section of the viewing cone is inside
            // this disc for every heading. Outside it only a page change
            // can cut an interior slice. Keep a margin for the next step.
            const reach=Math.hypot(lens.BEHIND-2,width/lens.FOCAL+item.width/2);
            const tall=eye-item.height-item.lift<=856/lens.FOCAL;
            for(let i=0;i<steps;i++) {
                const a=required(stations[i]),b=required(stations[(i+1)%steps]);
                const from=a.pages.has(page),to=b.pages.has(page);
                if(from===to && !tall) continue;
                for(let lane=0;lane<7;lane++) {
                    const p=required(a.lanes[lane]),q=required(b.lanes[lane]);
                    const dx=item.world.x-p.x,dy=item.world.y-p.y;
                    if(from===to && dx*dx+dy*dy>(reach+1)**2 &&
                        (item.world.x-q.x)**2+(item.world.y-q.y)**2>(reach+1)**2) continue;
                    if(dx*dx+dy*dy>80**2) continue;
                    for(const turn of headings) {
                        const angle=a.angle+turn;
                        const first=from && projectPoint(item.world,{...p,angle});
                        const last=to && projectPoint(item.world,{...q,angle});
                        if(Boolean(first)===Boolean(last)) continue;
                        let visible=first || last;
                        if(from===to && visible) {
                            // Exclude natural exits through the screen edges between samples.
                            // Interpolate to the exact crossing, before near clipping.
                            const hidden=first ? q : p;
                            const c=Math.cos(angle),sn=Math.sin(angle);
                            const x=item.world.x-hidden.x,y=item.world.y-hidden.y;
                            const depth=x*c+y*sn+lens.BEHIND;
                            const ratio=(visible.depth-2)/(visible.depth-depth);
                            const side=(visible.x-180)/visible.scale;
                            const scale=lens.FOCAL/2;
                            visible={depth:2,scale,x:180+(side+ratio*(y*c-x*sn-side))*scale,y:lens.HORIZON+eye*scale};
                        }
                        if(!visible) continue;
                        let area=0;
                        for(const box of item.first) {
                            const w=item.width*visible.scale,h=item.height*visible.scale;
                            const y=visible.y-item.lift*visible.scale;
                            const x0=Math.max(left,visible.x+w*box.l),x1=Math.min(right,visible.x+w*box.r);
                            area+=Math.max(0,x1-x0)*Math.max(0,Math.min(640,y+h*box.b)-Math.max(0,y+h*box.t));
                        }
                        if(area>.005*width*640) {
                            if(from===to) cuts++;
                            else unloaded++;
                        }
                    }
                }
            }
        }
    }
    console.log({level,steps,planned,rejected,absent,cuts,unloaded});
    if(level===14) expect(rejected).toBe(0);
    // The three houses use fixed walls and gables instead of billboards.
    if(level===24) expect(rejected).toBe(3);
    art.destroy();
    expect({cuts,unloaded,absent}).toEqual({cuts:0,unloaded:0,absent:0});
},60000);

test('roadside paintings stay sharp on a phone on all thirty courses',()=>{
    for(let level=0;level<30;level++) for(const o of meadowScenery(new Engine(level,28).track)) {
        if(!o.obstacle || !o.paint) continue;
        const magnified=o.obstacle.width*6.83651*844*3/640/o.paint.design.size[0];
        expect(magnified,`${String(level+1)} ${o.paint.name}`).toBeLessThanOrEqual(2);
    }
});

test.each([1,5,9,18,29])('an obstacle beside the kart is never drawn beyond twice its painting on course %i',level=>{
    const drawn:number[]=[],zoom=844*3/640;
    const image={frame:{width:0,height:0},setDisplaySize(w:number){drawn.push(w*zoom/image.frame.width);return sprite;}};
    const sprite:unknown=new Proxy(image,{get:(obj,key)=>(Reflect.get(obj,key) as unknown) ?? (()=>sprite)});
    const art=new Meadow({add:{image:()=>sprite}} as never,'panda',level);
    for(const tree of meadowScenery(new Engine(level,28).track)) {
        if(!tree.obstacle || !tree.paint) continue;
        [image.frame.width,image.frame.height]=tree.paint.design.size;
        for(const depth of [6,15,32,90]) {
            art.begin(zoom,0,false);
            art.obstacle(tree,{x:20,y:500,depth,scale:220/depth},176);
        }
    }
    expect(drawn.length).toBeGreaterThan(8);
    expect(Math.max(...drawn)).toBeLessThanOrEqual(2+1e-9);
    // Farther away the drawing still follows the perspective.
    expect(Math.min(...drawn)).toBeLessThan(1);
});

test('canopy heights are three to 3.6 karts in world units',()=>{
    const heights=circuits.flatMap((_,i)=>{
        const track=buildTrack(i);
        return [...treeline(track),...groundCover(track).flatMap(cell=>cell.members)]
            .flatMap(tree=>tree.canopy ? [tree.canopy.height] : []);
    });
    expect(heights.length).toBeGreaterThan(0);
    // The reference kart is 3.68 world units high.
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(11.04);
    expect(Math.max(...heights)).toBeLessThanOrEqual(13.248);
});

test('the autumn fallback joins at the centre and the painted bend uses flower tubs',async()=>{
    const {art}=loader('clairiere/piste.webp',18);
    await art.load(0);
    expect(art.tour).toBeUndefined();
    expect(art.ready).toBe(true);
    vi.spyOn(art,'sprite').mockImplementation(()=>({}) as never);
    const width=640*390/844;
    art.begin(3*844/640,0,false);
    const a=art.sky(width,0),b=art.sky(width,.5);
    expect(a.key).toBe('automne');
    expect(a.width/a.height).toBeCloseTo(2044/724,9);
    expect(a.top+a.height).toBe(212);
    expect(a.height).toBe(212);
    const origin=180-width/2-(.28+18*.381966)*a.width;
    const copies=(a.x-origin)/a.width;
    expect(copies).toBeCloseTo(Math.round(copies),6);
    const join=art.sky(width,(a.x+a.width-180)*Math.PI/a.width);
    expect(join.x+a.width).toBeCloseTo(180,3);
    const delta=((a.x-b.x)%a.width+a.width)%a.width;
    expect(delta).toBeCloseTo(.5*a.width/Math.PI,3);
    art.destroy();
    const painted=loader('',18).art;
    await painted.load(0);
    expect(painted.tour?.folder).toBe('clairiere');
    vi.spyOn(painted,'sprite').mockImplementation(()=>({}) as never);
    const track=new Engine(18,28).track,tree=required(track.trees[Math.floor(track.trees.length/2)]);
    const camera={x:tree.x-14,y:tree.y,angle:0};
    const keys=[];
    for(const item of meadowScenery(track)) {
        const p=projectPoint(item,camera);
        if(!item.obstacle || !p || Math.abs(p.x-180)>width/2 || p.y>=640) continue;
        keys.push(painted.obstacle(item,p,162));
    }
    console.log({a,delta,keys});
    expect(keys.length).toBeGreaterThan(0);
    expect(new Set(keys)).toEqual(new Set(['bacFleurs']));
    painted.destroy();
});
