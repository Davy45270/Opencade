import { sandstone } from '../src/games/derapage/gorges-view';
import { canyonAir } from '../src/games/derapage/canyon-view';
import { calderaHills } from '../src/games/derapage/caldera-hills';
import { street } from '../src/games/derapage/street';
import * as coverage from '../src/games/derapage/tour-cover';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { alphaMask } from './derapage-alpha';
import { describe, afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { controller } from '../src/engines/derapage/ai';
import { meadowScenery, roadClearance } from '../src/games/derapage/scenery';
import { Engine, FIXED_MS } from '../src/engines/derapage/engine';
import { resolveRail } from '../src/engines/derapage/physics';
import { nearest, at } from '../src/engines/derapage/track';
import { SNOW_KERB_OVERLAP } from '../src/games/derapage/tour-ground';
import { moorings } from '../src/games/derapage/coast';
import { playerScale } from '../src/games/derapage/meadow';
import { type Site, URBAN_MARGIN, streetPlan, layout, castShadows, crossingOffset, halfWidth, frames, offset, station, tours, placePair } from '../src/games/derapage/places';
import { BEHIND, FOCAL, HORIZON, chaseAngle, groundPoint, projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';
import { billboards, facingPost, ribbons, tourBatches } from '../src/games/derapage/tour-view';
import { residentScale, type Atlas } from '../src/games/derapage/meadow-atlas';

vi.setConfig({testTimeout:20000});

const t=new Engine().track,tour=required(tours[0]);
function atlas(name:string,folder=tour.folder):Atlas {
    return JSON.parse(readFileSync('public/derapage/'+folder+'/'+name+'.json','utf8')) as Atlas;
}
afterEach(()=>{ vi.restoreAllMocks();setCameraHeight(7); });

const screens=[[320,568],[360,800],[390,844],[412,932],[568,320],[640,360],
    [720,360],[752,390],[800,360],[844,390],[896,414],[932,412]] as const;

test('the whole dragon clears the frame at the launch in every phone format',()=>{
    const track=new Engine(26,28).track,course=required(tours[26]);
    const s=station(track,45),p=at(track,s),q=at(track,s+2);
    const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
    const pages=new Map(['piste',...placePair(course,45).map(place=>place.page)].map(k=>[k,atlas(k,course.folder)]));
    const sheet=required(pages.get('lieu4')),f=required(sheet.frames.dragon).frame;
    const {w,h}=sheet.meta.size;
    for(const [x,y] of screens) {
        const width=640*x/y;
        tourCamera(width,course.camera);
        const half=220*playerScale(x*3,y*3,3)*BEHIND/(FOCAL*y*3/640);
        const batches=tourBatches(track,course,pages,camera,s,width,0,true,y*3/640,half);
        expect(batches.some(({page,vertices})=>{
            const u=required(vertices[2])*w,t=required(vertices[3])*h;
            return page==='lieu4' && u>=f.x && u<f.x+f.w && t>=f.y && t<f.y+f.h;
        })).toBe(true);
        const place=required(course.places[3]);
        const dragon=required(billboards(track,course,place,sheet).find(item=>item.pose==='dragon'));
        const foot=required(projectPoint(dragon.world,camera) ?? undefined);
        const height=dragon.height*foot.scale;
        expect(Math.abs(foot.x-180)+dragon.width*foot.scale/2).toBeLessThan(width/2);
        expect(foot.y-height).toBeGreaterThan(0);
        expect(foot.y).toBeLessThan(640);
        expect(height).toBeGreaterThanOrEqual(160);
    }
});

// Look straight down the tangent so the two bases have the same depth.
// Read the submitted bottom edges, including the tiled volcanic supports.
function crossingFeet(track:typeof t,place:typeof tour.places[number],index:number,portrait:boolean,course=required(tours[23]),width=portrait ? 640*390/844 : 640*844/390,half=2) {
    const s=station(track,index);
    const origin=at(track,s),a=at(track,s-.5),b=at(track,s+.5);
    const tangent=Math.atan2(b.y-a.y,b.x-a.x);
    const angle=index===0 && (course.courtyards || course.sand==='museum' || (course.sand==='lavender' || course.sand==='cliff' || course.sand==='jardin' || course.sand==='regate' || course.sand==='bocage' || course.sand==='mountain' || course.sand==='vineyard' || course.sand==='marsh' || course.sand==='ribbon') || course.sand==='alpine' || course.sand==='rain' || course.sand==='canyon' || course.sand==='gorges') ?
        Math.atan2(track.finishLine.b.x-origin.x,track.finishLine.a.y-origin.y) :
        index===54 && course.sand==='canyon' ? tangent-.38 : index===45 && course.sand==='gorges' ? tangent+.33 : tangent;
    const distance=course.sand==='museum' || (course.sand==='lavender' || course.sand==='cliff' || course.sand==='jardin' || course.sand==='regate' || course.sand==='bocage' || course.sand==='mountain' || course.sand==='vineyard' || course.sand==='marsh' || course.sand==='ribbon') || course.sand==='alpine' || course.sand==='rain' || course.sand==='canyon' || course.sand==='gorges' ? 71 : course.sand==='fair' ? 65 : course.sand==='beach' ? 76 : course.passage?.posts ? 18 : 26;
    const camera={x:origin.x-distance*Math.cos(angle),y:origin.y-distance*Math.sin(angle),angle};
    tourCamera(width,course.camera);
    const sheets=new Map(['piste',place.page].map(k=>[k,atlas(k,course.folder)]));
    const base=required(projectPoint(origin,camera) ?? undefined);
    const meshes=tourBatches(track,course,sheets,camera,course.sand==='gorges' ? s : s-distance,width,0,true,1,half);
    const feet=[],sides=new Set<number>();
    for(const {page,vertices:v,depth,arch} of meshes) {
        if(course.sand && !arch) continue;
        if(page!==place.page || Math.abs(depth-(3+100/(1+base.depth)))>1e-6) continue;
        for(let i=0;i<v.length;i+=16) {
            if(Math.abs(required(v[i+5])-base.y)>1e-6) continue;
            expect(v[i+13]).toBeCloseTo(base.y,6);
            const left=required(v[i+4]),right=required(v[i+12]);
            expect(right).toBeGreaterThan(left);
            expect(Math.sign(left-base.x)).toBe(Math.sign(right-base.x));
            sides.add(Math.sign(left-base.x));
            feet.push([left,right].map(x=>groundPoint(x,base.y,camera)));
        }
    }
    if(course.sand==='cliff' && [38,42].includes(index)) {
        expect(feet).toEqual([]);
        expect(meshes.some(b=>b.arch && b.page===place.page && b.vertices.length)).toBe(true);
        return feet.flat();
    }
    // The trimmed post feet contain several adjacent alpha runs.
    if(course.sand==='museum' || (course.sand==='lavender' || course.sand==='cliff' || course.sand==='jardin' || course.sand==='regate' || course.sand==='bocage' || course.sand==='mountain' || course.sand==='vineyard' || course.sand==='marsh' || course.sand==='ribbon') || course.sand==='alpine' || course.sand==='rain' || course.sand==='canyon' || course.sand==='gorges') expect(feet.length).toBeGreaterThanOrEqual(2);
    else expect(feet).toHaveLength(2);
    expect(sides.size).toBe(2);
    return feet.flat();
}

describe.each([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,23,24,26,27,28,29])('course at index %i',level=>{
    const t=new Engine(level,28).track,tour=required(tours[level]);
    const path='public/derapage/'+tour.folder+'/';
    const portraitHalf=220*293/440*13.6/(390*3*.395);
    const banks=ribbons(t,tour,portraitHalf);
    function edgeAtKart(camera:Parameters<typeof projectPoint>[1],s:number,side:number) {
        // At the inner bank of a tight bend the kerb can leave the frame
        // at tyre contact. Measure the actual verge alongside the kart.
        // Straight driver frame, from its top to the contact pivot.
        const top=499.2-504*(293/440)*640/(844*3);
        let distance=Infinity;
        for(const strip of banks) {
            if(strip.side!==side) continue;
            for(const p of strip.columns) {
                const d=(p.s-s+t.length*1.5)%t.length-t.length*.5;
                if(d < -19 || d>79) continue;
                const point=projectPoint(p,camera);
                if(point && point.y>=top && point.y<=499.2) {
                    distance=Math.min(distance,Math.abs(point.x-180));
                }
            }
        }
        // Inside this hairpin the neighbouring stretches meet before a
        // fence fits between them. Check the actual chalk line there.
        const cliffFold=level===4 && (side<0 ? s>=station(t,38) && s<station(t,42) :
            (s>=station(t,46) && s<station(t,52)) || (s>=station(t,29) && s<station(t,30)));
        if(cliffFold || (level===8 || level===24 || level===27) && side===1 && s>=station(t,level===8 ? 46 : 49) && s<station(t,54)) {
            const p=projectPoint(offset(t,s+.8,side*5.45),camera);
            expect(p?.y).toBeGreaterThanOrEqual(top);
            expect(p?.y).toBeLessThanOrEqual(499.2);
            return Math.abs(required(p ?? undefined).x-180);
        }
        return distance;
    }
    test('each verge is a closed strip outside the kerb, with complete texture periods',()=>{
        const strips=ribbons(t,tour);
        for(const side of [-1,1]) {
            const bank=strips.filter(b=>b.side===side);
            expect(bank.length).toBeGreaterThan(12);
            let s=0;
            for(const [i,strip] of bank.entries()) {
                const start=required(strip.columns[0]),end=required(strip.columns.at(-1));
                const next=required(required(bank[(i+1)%bank.length]).columns[0]);
                expect(start.s).toBeCloseTo(s,8);
                expect(start.u).toBeCloseTo(0);
                expect(end.u).toBeCloseTo(1);
                expect(Math.hypot(next.x-end.x,next.y-end.y)).toBeLessThan(1e-8);
                for(const p of strip.columns) {
                    const edge=nearest(t,p);
                    expect(edge.distance).toBeGreaterThan(halfWidth(t,edge.index)+(tour.border ? .75 : 1.4));
                    expect(p.s-s).toBeGreaterThanOrEqual(-1e-8);
                    s=p.s;
                }
            }
            expect(s).toBeCloseTo(t.length);
        }
    });

    test('both feet of every crossing clear the drawn verge at phone widths',()=>{
        const masks=tour.places.map(place=>alphaMask(path+place.page+'.webp'));
        for(const [w,h] of screens) {
            const width=640*w/h;
            tourCamera(width,tour.camera);
            const half=220*playerScale(w*3,h*3,3)*BEHIND/(FOCAL*h*3/640);
            const margin=t.circuit.theme.urban ? URBAN_MARGIN : tour.border?.margin;
            for(const [i,place] of tour.places.entries()) {
                const data=atlas(place.page,tour.folder),alpha=required(masks[i]);
                for(const [index,name,,span] of place.crossings) {
                    const feet=tour.canals || (tour.passage?.posts && name!=='porte') ? crossingFeet(t,place,index,w<h,tour,width,half) : [];
                    if(!tour.canals && (!tour.passage?.posts || name==='porte')) {
                        const f=required(data.frames[name]).frame;
                        const sides=new Set<number>();
                        for(let x=0;x<f.w;x++) {
                            if(required(alpha[(f.y+f.h-3)*data.meta.size.w+f.x+x])<90) continue;
                            for(const col of [x,x+1]) {
                                const d=crossingOffset(tour,col*2/f.w-1,w<h)*span*halfWidth(t,index);
                                sides.add(Math.sign(d));
                                feet.push(offset(t,station(t,index),d));
                            }
                        }
                        expect(sides.size).toBe(2);
                    }
                    let gap=Infinity;
                    for(const foot of feet) {
                        const edge=nearest(t,foot),radius=halfWidth(t,edge.index);
                        const limit=margin===undefined ? radius*(tour.border?.offset ?? 1.108) : radius+margin+half;
                        gap=Math.min(gap,edge.distance-limit);
                    }
                    expect(gap,[w,h,index,name].join(' ')).toBeGreaterThan(0);
                }
            }
        }
    });

    test('both orientations draw the same places and the portrait camera shows both edges at kart height',()=>{
        const pages=new Map(['piste',...tour.places.map(p=>p.page)].map(name=>[name,atlas(name,tour.folder)]));
        for(const p of tour.places) for(const name of frames(p)) expect(pages.get(p.page)?.frames[name]).toBeDefined();
        for(const index of tour.places.flatMap(p=>[p.start,p.start+4])) {
            const s=station(t,index),a=at(t,s),b=at(t,s+2);
            const camera={...a,angle:Math.atan2(b.y-a.y,b.x-a.x)};
            const pair=placePair(tour,index);
            const sheets=new Map(['piste',...pair.map(p=>p.page)].map(k=>[k,required(pages.get(k))]));
            for(const width of [640*390/844,640*844/390]) {
                tourCamera(width,tour.camera);
                const meshes=tourBatches(t,tour,sheets,camera,s,width,0,false,1,width<640 ? portraitHalf : 2.565);
                expect(meshes.some(m=>m.page===pair[0]?.page)).toBe(true);
                expect(meshes.every(m=>m.vertices.every(Number.isFinite))).toBe(true);
                expect(projectPoint(a,camera)?.y).toBeCloseTo(499.2);
                if(width<640) for(const side of [-1,1]) {
                    expect(edgeAtKart(camera,s,side)).toBeLessThan(width/2);
                }
            }
        }
    });

    test('both sides stay in the portrait frame at each centre-line sample',()=>{
        const width=640*390/844;
        tourCamera(width,tour.camera);
        for(const [i,p] of t.points.entries()) {
            const s=station(t,i),b=at(t,s+2);
            const camera={...p,angle:Math.atan2(b.y-p.y,b.x-p.x)};
            for(const side of [-1,1]) {
                expect(edgeAtKart(camera,s,side),[i,side].join(" ")).toBeLessThan(width/2);
            }
        }
    });

    test('turning around preloads the other neighbour and preserves the lap seam',()=>{
        expect(placePair(tour,0,-1).map(p=>p.page)).toEqual(['lieu1','lieu6']);
        expect(placePair(tour,95,1).map(p=>p.page)).toEqual(['lieu6','lieu1']);
    });
});

test('the market changes buildings and stalls, bridge spectators stay behind the rail',()=>{
    const street=required(tour.places[2]);
    for(const pattern of [/^(serre|halle|clocher|boulangerie|tourelle|galerie|the|porche|fleuriste|oriel|atelier)$/,
        /^(poteries|jus|glaces|fraises|fromages|fleurs|gateaux)$/]) {
        const sequence=street.left.concat(street.right).sort((a,b)=>a[0]-b[0]).map(site=>site[1]).filter(name=>pattern.test(name));
        expect(sequence.length).toBeGreaterThan(6);
        for(let i=1;i<sequence.length;i++) expect(sequence[i]).not.toBe(sequence[i-1]);
    }
    const bridge=required(tour.places[3]);
    for(const [,name,x,w] of bridge.left.concat(bridge.right)) if(bridge.crowd.includes(name)) expect(x-w/2).toBeGreaterThan(1.108);
});

test('bridge willows stay on dry banks even at full opening and the obstacle has a grass rim',async()=>{
    const {bridgeAxis,groundField}=await import('../src/games/derapage/ground3d');
    const engine=new Engine();
    engine.loadLevel(0,28);
    const track=engine.track,bridge=required(tour.places[3]);
    const [x=0,y=0,dx=0,dy=0]=bridgeAxis(track,tour),length=Math.hypot(dx,dy);
    let willows=0;
    for(const side of [-1,1]) for(const [index,name,lateral] of side<0 ? bridge.left : bridge.right) {
        if(name!=='saule') continue;
        willows++;
        const p=offset(track,station(track,index),side*lateral*14);
        const along=((p.x-x)*dx+(p.y-y)*dy)/length;
        const across=Math.abs((p.y-y)*dx-(p.x-x)*dy)/length;
        expect(Math.min(along,length-along)+1.65*Math.max(0,across-20)).toBeLessThan(-3);
    }
    expect(willows).toBe(2);
    const tree=required(track.trees[26]);
    expect(nearest(track,tree).index).toBe(54);
    const field=groundField(track,1024,true,tour);
    castShadows(track,tour,required(atlas('piste').shadows),field);
    const {mark,markSize:n,extent}=field;
    let rim=0;
    for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
        const d=Math.hypot(field.x+(i+.5)*extent/n-tree.x,field.y+(j+.5)*extent/n-tree.y);
        if(d>tree.radius+3) continue;
        const k=4*(j*n+i);
        expect([mark[k+2],mark[k+3]]).toEqual([255,255]);
        if(d>tree.radius) rim++;
    }
    expect(rim).toBeGreaterThan(35);
});

test('market facades enter the right side of the portrait view and laundry clears the counters',()=>{
    const width=640*390/844;
    tourCamera(width);
    const street=required(tour.places[2]),page=atlas(street.page);
    const sheets=new Map([['piste',atlas('piste')],[street.page,page]]);
    for(const index of [32,42]) {
        const s=station(t,index),a=at(t,s),b=at(t,s+2);
        const camera={...a,angle:Math.atan2(b.y-a.y,b.x-a.x)};
        const batches=tourBatches(t,tour,sheets,camera,s,width,0,false);
        function projected(name:string) {
            const f=required(page.frames[name]).frame;
            return batches.filter(batch=>batch.page===street.page).flatMap(({vertices:v})=>{
                const points=[];
                for(let i=0;i<v.length;i+=4) {
                    const u=required(v[i+2])*page.meta.size.w-f.x;
                    const h=required(v[i+3])*page.meta.size.h-f.y;
                    if(u>=0 && u<f.w && h>=0 && h<f.h) points.push({x:required(v[i]),y:required(v[i+1])});
                }
                return points;
            });
        }
        const facade=projected(index===32 ? 'fleuriste' : 'boulangerie');
        expect(facade.some(p=>p.x>180 && p.x<180+width/2-20 && p.y>80 && p.y<410)).toBe(true);
        expect(projected('linge').some(p=>p.y>=0 && p.y<80 && Math.abs(p.x-180)<width/2-12)).toBe(false);
    }
});

test('the places renderer uses one filtered distance sample and no empty pad tests',async()=>{
    const {GROUND_FRAGMENT,tourShader,groundField,SDF_RANGE}=await import('../src/games/derapage/ground3d');
    const fragment=tourShader(t.boosts.length);
    expect(GROUND_FRAGMENT).not.toMatch(/uTour|uRiver|uMeadow|uStone|uBridge/);
    expect(fragment).not.toMatch(/nearEdge|padColor|uPad|uSky/);
    expect(fragment.match(/texture2D\(uField,/g)).toHaveLength(1);
    expect(tourShader(1)).toContain('padColor(color,w,uPad0)');
    const field=groundField(t,512,true,tour);
    const original=groundField(t,512,true);
    let error=0,count=0,maxPhaseStep=0;
    for(let i=0;i<field.data.length;i+=4) {
        const d=(required(field.data[i])*2/255-1)*SDF_RANGE;
        if(Math.abs(d+1)>=2.6 && Math.abs(d+11)>=2.6) continue;
        const fine=6*required(field.data[i+1])/255-(d < -7 ? 14 : 4);
        const old=((256*required(original.data[i])+required(original.data[i+1]))*2/65535-1)*SDF_RANGE;
        error=Math.max(error,Math.abs(fine-old));
        if(old>=-3 && old<=1.5) {
            for(const j of [i+4,i+4*field.size]) {
                maxPhaseStep=Math.max(maxPhaseStep,Math.hypot(
                    required(field.data[i+2])-required(field.data[j+2]),
                    required(field.data[i+3])-required(field.data[j+3])));
            }
        }
        count++;
    }
    expect(count).toBeGreaterThan(10000);
    expect(error).toBeLessThan(.013);
    // Even at half resolution, adjacent texels must not jump a quarter
    // of the painted period (a chord of 127.5 * sqrt(2)).
    expect(maxPhaseStep).toBeLessThan(180);
});

test('switching to places and back reuses all three programs and clips the covered ground',async()=>{
    const {Ground3d,GROUND_FRAGMENT,tourShader}=await import('../src/games/derapage/ground3d');
    const programs:string[]=[],tops:number[]=[];
    // Exercise Phaser's real vertex layout and lazy ProgramManager allocation.
    const ShaderQuad=createRequire(import.meta.url)('../node_modules/phaser/src/renderer/webgl/renderNodes/ShaderQuad.js') as
        new(manager:unknown,config:unknown)=>{programManager:{getCurrentProgramSuite():unknown}};
    const buffers:ArrayBuffer[]=[],vaos:object[]=[];
    const renderer={
        gl:{FLOAT:5126},shaderSetters:{constants:{5126:{size:1,bytes:4}}},
        shaderProgramFactory:{getKey:()=>'default',getShaderProgram:()=>({})},
        createVertexBuffer:(data:ArrayBuffer)=>{buffers.push(data);return data;},
        createVAO:()=>{const vao={};vaos.push(vao);return vao;},
    };
    const visible=new Set<string>(),boundPrograms=new Set<string>();
    const uniforms=new Map<string,unknown>();
    let generation=0;
    const add={shader:(config:{fragmentSource:string;setupUniforms(set:(key:string,value:unknown)=>void):void})=>{
        let bound=generation;
        const source=config.fragmentSource;
        programs.push(source);
        boundPrograms.add(source);
        const quad=new ShaderQuad({renderer,getNode:()=>undefined},config);
        return {
            setOrigin(){return this;},setDepth(){return this;},setSize(){return this;},setTextures(keys:string[]){
                if(keys.length) boundPrograms.add(source);
                else boundPrograms.delete(source);
                bound=generation;
                return this;
            },
            setPosition(_x:number,y:number){tops.push(y);return this;},
            setDisplaySize(){return this;},destroy(){visible.delete(source);boundPrograms.delete(source);},
            setVisible(show:boolean){
                if(show) {
                    expect(bound).toBe(generation);
                    quad.programManager.getCurrentProgramSuite();
                    uniforms.clear();
                    config.setupUniforms((key,value)=>{ uniforms.set(key,value); });
                    visible.add(source);
                } else visible.delete(source);
                return this;
            },
        };
    }};
    const textures={
        get:()=>({get:()=>({cutX:0,cutY:0,cutWidth:32,cutHeight:32,source:{width:64,height:64}})}),
        exists:()=>false,addUint8Array:(key:string)=>{
            if(key==='derapage-ground-field') expect(boundPrograms.size).toBe(0);
            generation++;
        },
    };

    const ground=new Ground3d({textures,add} as never);
    const port=required(tours[2]),third=new Engine(2,28).track;
    for(const place of [undefined,tour,tour,port,undefined,tour,port,undefined]) {
        const track=place===port ? third : t;
        ground.ready(track,{bitume:[68,62,115],herbe:[99,159,14],vibreur:[241,146,146]},place);
        ground.draw(track,{x:generation,y:0,angle:0},{left:0,width:360,horizon:212,heightFocal:2872,focal:220,behind:10,zoom:1,skyFade:0},
            {top:0,high:0,haze:0});
        if(place===port) expect(uniforms.get('uDisk')).toBe(2);
        expect(uniforms.get('uCamera')).toEqual([generation,0,1,0]);
        expect([...boundPrograms]).toEqual([...visible]);
        expect([...visible]).toEqual([place ? tourShader(track.boosts.length,place===port) : GROUND_FRAGMENT]);
    }
    expect([buffers.length,vaos.length]).toEqual([3,3]);
    expect(programs).toEqual([GROUND_FRAGMENT,tourShader(0),tourShader(1,true)]);
    ground.destroy();
    expect(visible.size).toBe(0);
    expect(tops).toEqual([211,241,241,241,211,241,241,211]);
},15000);

test('both kerbs stay continuous across the wooden bridge and its two joints',async()=>{
    const {groundField}=await import('../src/games/derapage/ground3d');
    const field=groundField(t,1024,true,tour);
    const bridge=tour.places.findIndex(place=>place.surface==='wood');
    const start=station(t,required(tour.places[bridge]).start);
    const end=station(t,required(tour.places[bridge+1]).start);
    for(const side of [-1,1]) {
        let last:number|undefined,wood=0;
        // Walk down the middle of the 1.4-unit stripe, including both banks.
        for(let s=start-2;s<=end+2;s+=.1) {
            const p=offset(t,s,side*(field.half+.7));
            const x=Math.floor((p.x-field.x)*field.size/field.extent);
            const y=Math.floor((p.y-field.y)*field.size/field.extent);
            const i=4*(y*field.size+x);
            const mark=4*((y>>2)*field.markSize+(x>>2));
            if(field.mark[mark+2]===255) wood++;
            const distance=6*required(field.data[i+1])/255-4;
            expect(distance).toBeGreaterThan(0);
            expect(distance).toBeLessThan(1.4);
            const phase=Math.atan2(required(field.data[i+3])-127.5,required(field.data[i+2])-127.5);
            if(last!==undefined) {
                const step=Math.atan2(Math.sin(phase-last),Math.cos(phase-last));
                // No jump by even half of one of the eight stripes in a repeat.
                expect(Math.abs(step)).toBeLessThan(Math.PI/8);
            }
            last=phase;
        }
        expect(wood).toBeGreaterThan((end-start)*9);
    }
});

test.each([[2,28],[2,73],[23,28],[23,73]])('hulls stay afloat and obstacles have solid ground on course %i, seed %i',async(level,seed)=>{
    const {groundField}=await import('../src/games/derapage/ground3d');
    const t=new Engine(level,seed).track,tour=required(tours[level]);
    const field=groundField(t,1024,true,tour);
    const {mark,markSize:n,extent}=field;
    function water(x:number,y:number) {
        const i=Math.floor((x-field.x)*n/extent),j=Math.floor((y-field.y)*n/extent);
        return required(mark[4*(j*n+i)+1])>128;
    }
    for(const place of tour.places) {
        const data=atlas(place.page,tour.folder);
        const alpha=tour.canals ? undefined : alphaMask('public/derapage/'+tour.folder+'/'+place.page+'.webp');
        for(const [index,name,,span] of place.crossings) for(const portrait of [false,true]) {
            const f=required(data.frames[name]).frame;
            let peak=0;
            const points=tour.canals ? crossingFeet(t,place,index,portrait) : [];
            if(alpha) for(let col=0;col<f.w;col++) {
                if(required(alpha[(f.y+f.h-3)*data.meta.size.w+f.x+col])<90) continue;
                const d=crossingOffset(tour,(col+.5)*2/f.w-1,portrait)*span*halfWidth(t,index);
                points.push(offset(t,station(t,index),d));
            }
            for(const p of points) {
                const i=Math.floor((p.x-field.x)*n/extent-.5),j=Math.floor((p.y-field.y)*n/extent-.5);
                for(const k of [0,1,n,n+1]) peak=Math.max(peak,required(mark[4*(j*n+i+k)+1]));
            }
            expect(peak,[index,name,portrait].join(' ')).toBeLessThan(128);
        }
    }
    const boats=required(moorings(t));
    const barges=street(t,tour).filter(o=>o.site[1]==='barge');
    expect(boats.size+barges.length).toBe(level===2 ? 22 : tour.places.flatMap(p=>p.left.concat(p.right)).filter(site=>tour.coast?.boats.includes(site[1])).length);
    for(const {a,b} of barges) {
        for(let i=0;i<=512;i++) expect(water(a.x+(b.x-a.x)*i/512,a.y+(b.y-a.y)*i/512)).toBe(true);
    }
    for(const boat of boats.values()) for(let i=0;i<64;i++) {
        const a=i*Math.PI/32;
        expect(water(boat.x+Math.cos(a)*boat.width/2,boat.y+Math.sin(a)*boat.width/2)).toBe(true);
    }
    for(const tree of t.trees) for(let i=0;i<64;i++) {
        const a=i*Math.PI/32;
        expect(water(tree.x+Math.cos(a)*tree.radius,tree.y+Math.sin(a)*tree.radius)).toBe(false);
    }
});

// Recover every submitted vertex from its original painting, even
// after clipping has removed one end or most of the centre.
function checkLandmark(level:number,index:number,name:string,width:number,turn=0) {
    const track=new Engine(level,28).track,course=required(tours[level]);
    const house=required(street(track,course).find(o=>o.site[1]===name && (name!=='grue' || o.reverse)));
    const sheet=atlas(house.page,course.folder),f=required(sheet.frames[name]).frame;
    const sheets=new Map([['piste',atlas('piste',course.folder)],[house.page,sheet]]);
    const s=station(track,index),a=at(track,s),b=at(track,s+2);
    const camera={...a,angle:Math.atan2(b.y-a.y,b.x-a.x)+turn};
    tourCamera(width,course.camera);
    const meshes=tourBatches(track,course,sheets,camera,s,width,0,true);
    const batch=required(meshes.find(m=>m.plane?.site===house.site && !m.plane.wall));
    const {vertices:v}=batch,{w,h}=sheet.meta.size;
    const eyeX=camera.x-BEHIND*Math.cos(camera.angle),eyeY=camera.y-BEHIND*Math.sin(camera.angle);
    const reverse=(house.a.y-eyeY)*(house.b.x-eyeX)>(house.a.x-eyeX)*(house.b.y-eyeY);
    for(let i=0;i<v.length;i+=4) {
        const u=(required(v[i+2])*w-f.x-.5)/(f.w-1),r=reverse ? 1-u : u;
        const t=(required(v[i+3])*h-f.y-.5)/(f.h-1);
        const point=required(projectPoint({
            x:house.a.x+r*(house.b.x-house.a.x),y:house.a.y+r*(house.b.y-house.a.y),
        },camera) ?? undefined);
        expect(v[i]).toBeCloseTo(point.x,6);
        expect(v[i+1]).toBeCloseTo(point.y-point.scale*house.height*(1-t),6);
    }
    const xs=v.filter((_,k)=>k%4===0);
    return Math.max(...xs)-Math.min(...xs);
}

test('the planted crane stays in view at station 17 with the same proportions',()=>{
    for(const [x,y] of [[320,568],[360,800],[390,844],[412,932],[568,320],[752,390],[932,412]] as const) {
        expect(checkLandmark(2,17,'grue',640*x/y)).toBeGreaterThan(40);
    }
});

test('the nearer brick house remains in front of the bridge throughout the reverse turn',()=>{
    const track=new Engine(23,28).track,canals=required(tours[23]);
    const place=required(canals.places[3]),sheet=atlas(place.page,canals.folder);
    const sheets=new Map([['piste',atlas('piste',canals.folder)],[place.page,sheet]]);
    const s=station(track,60),a=at(track,s),b=at(track,s-2),width=640*752/390;
    tourCamera(width,canals.camera);
    const half=220*playerScale(752*3,390*3,3)*BEHIND/(FOCAL*390*3/640);
    for(const turn of [-.970,-.971,-.972]) {
        const camera={...a,angle:Math.atan2(b.y-a.y,b.x-a.x)+turn};
        const meshes=tourBatches(track,canals,sheets,camera,s,width,0,true,390*3/640,half);
        const bridge=required(place.left.find(site=>site[1]==='proue'));
        const house=required(street(track,canals).find(o=>o.site[0]===54.78));
        const plane=required(meshes.find(m=>m.plane?.site===house.site && !m.plane.wall)?.plane);
        const arch=required(meshes.find(m=>m.plane?.site===bridge)?.plane);
        expect(Math.max(...plane.z)).toBeLessThan(Math.min(...arch.z));
    }
});

test('the bridge stays anchored throughout the approach and the market through the left turn',()=>{
    for(const width of [640*390/844,640*844/390]) {
        for(let i=46;i<=51;i++) expect(checkLandmark(23,i,'proue',width)).toBeGreaterThan(width*.08);
        expect(checkLandmark(23,48,'proue',width,-Math.PI/6)).toBeGreaterThan(0);
        expect(checkLandmark(23,72,'halle',width,-Math.PI/6)).toBeGreaterThan(width*.2);
    }
});

test('the ordinary ground and meadow programs retain their original bytes',async()=>{
    const {createHash}=await import('node:crypto');
    const {GROUND_FRAGMENT,tourShader}=await import('../src/games/derapage/ground3d');
    const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
    expect(digest(GROUND_FRAGMENT)).toBe('0bfe2ac1fc77e352d074f24dce192cd5198a0031a6c39a481a860794054b1a74');
    expect(digest(tourShader(0))).toBe('69b4c078d943a3033ad40bd1ae55635ac75ef720df601d00d4a1a1d4be3bc97f');
    const port=tourShader(1,true);
    expect(port).toContain('vec2 tile=w/8.');
    for(const shader of [port,tourShader(7,false,true)]) expect(shader).toContain('texture2D(uDisk,');
    expect(tourShader(1,true).match(/texture2D\(uField,/g)).toHaveLength(1);
});

test('the portrait quay shows houses, a reflection and three distinct facades',async()=>{
    const {groundField}=await import('../src/games/derapage/ground3d');
    const t=new Engine(2,28).track,tour=required(tours[2]);
    groundField(t,1024,true,tour);
    const width=640*390/844,zoom=2532/640;
    tourCamera(width,tour.camera);
    const a=at(t,0),b=at(t,2);
    const camera={...a,angle:Math.atan2(b.y-a.y,b.x-a.x)};
    const pages=new Map(['piste','lieu1','lieu2'].map(k=>[k,atlas(k,tour.folder)]));
    const page=required(pages.get('lieu1'));
    const visible=new Set<string>();
    const meshes=tourBatches(t,tour,pages,camera,0,width,0,false,zoom);
    for(const mesh of meshes) {
        expect(mesh.depth).toBeLessThan(184);
        if(mesh.page!=='lieu1') continue;
        const v=mesh.vertices;
        for(const name of required(tour.facades)) {
            const f=required(page.frames[name]).frame;
            for(let i=0;i<v.length;i+=16) {
                const u=required(v[i+2])*page.meta.size.w-f.x;
                const y=required(v[i+3])*page.meta.size.h-f.y;
                if(u<0 || u>=f.w || y<0 || y>=f.h) continue;
                if(required(v[i+8])>180-width/2 && required(v[i])<180) visible.add(name);
                expect((required(v[i+5])-required(v[i+1]))*zoom).toBeLessThanOrEqual(2*f.h+.001);
            }
        }
    }
    expect(visible.size).toBeGreaterThanOrEqual(3);
    expect(meshes.some(m=>m.depth===2 && m.alpha && m.alpha<1)).toBe(true);
});

// Nominal 4-unit kart, then the straight silhouette in the two phone crops.
const urbanWidths=[2,220*.27*640/466*10/318,220*293/440*13.6/(390*3*.395)];
test.each([2,23].flatMap(level=>urbanWidths.map(half=>[level,half] as const)))(
    'urban ribbons meet the real rail around course %i, half width %f',(level,half)=>{
    const engine=new Engine(level,28),track=engine.track;
    for(const side of [-1,1]) {
        const segments=new Set<number>();
        for(const strip of ribbons(track,required(tours[level]),half).filter(b=>b.side===side)) {
            for(const p of strip.columns) {
                const edge=nearest(track,p);
                // Inside hairpins multiple stations share one nearest segment.
                if(p.s<track.length) segments.add(track.distances.filter(d=>d<=p.s).length-1);
                for(const delta of [-.01,.01]) {
                    const ratio=1-(half-delta)/edge.distance;
                    const x=edge.x+(p.x-edge.x)*ratio,y=edge.y+(p.y-edge.y)*ratio;
                    const kart={...required(engine.karts[0]),x,y};
                    resolveRail(kart,track);
                    expect(kart.x!==x || kart.y!==y,[edge.index,edge.distance-half-halfWidth(track,edge.index)].join(' ')).toBe(delta>0);
                }
            }
        }
        expect(segments.size).toBe(track.points.length);
    }
});

test('opening another course does not construct the harbour',async()=>{
    vi.resetModules();
    const module=await import('../src/games/derapage/docks');
    const build=vi.spyOn(module,'docks');
    try {
        const {tours}=await import('../src/games/derapage/places');
        expect(tours[25]).toBeUndefined();
        expect(tours[5]?.places).toHaveLength(6);
        expect(tours[4]?.places).toHaveLength(6);
        expect(tours[1]?.places).toHaveLength(6);
        expect(tours[0]?.places).toHaveLength(6);
        expect(build).not.toHaveBeenCalled();
        const port=required(tours[2]);
        expect(tours[2]).toBe(port);
        expect(build).toHaveBeenCalledTimes(1);
    } finally {
        build.mockRestore();
    }
});

test('both slalom poles stay on their physical feet above scenery on every approach',()=>{
    const track=new Engine(28,28).track,snow=required(tours[28]);
    const pages=new Map(['piste',...snow.places.map(place=>place.page)].map(name=>[name,atlas(name,snow.folder)]));
    const road=required(pages.get('piste'));
    expect(track.slalom.map(g=>g.index)).toEqual([8,16,24,32,40,48]);
    const zoom=1170/640;
    let capped=false;
    for(const width of [640*390/844,640*844/390]) {
        tourCamera(width,snow.camera);
        for(const [n,gate] of track.slalom.entries()) for(let distance=0;distance<=48;distance+=2) {
            const s=station(track,gate.index)-distance,p=at(track,s),q=at(track,s+2);
            const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
            const pair=placePair(snow,nearest(track,p).index);
            const sheets=new Map(['piste',...pair.map(place=>place.page)].map(k=>[k,required(pages.get(k))]));
            const batches=tourBatches(track,snow,sheets,camera,s,width,0,false,zoom);
            const front=Math.max(...batches.filter(b=>b.page!=='piste').map(b=>b.depth));
            // One colour per gate, red first, on both of its poles.
            const drawn=n%2,name=drawn ? 'bleu' : 'rouge';
            for(const i of [0,1]) {
                const d=(2*i-1)*gate.half;
                const foot=projectPoint({x:gate.x+gate.nx*d,y:gate.y+gate.ny*d},camera);
                if(!foot || Math.abs(foot.x-180)>width/2 || foot.y>640) continue;
                const f=required(road.frames[name]).frame;
                // Head-on, both poles share one depth: read every corner of the drawing.
                const poles=batches.filter(({page,vertices:v,depth})=>{
                    const x=required(v[2])*road.meta.size.w,y=required(v[3])*road.meta.size.h;
                    return page==='piste' && x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h &&
                        Math.abs(depth-(182-foot.depth/200))<1e-6;
                });
                expect(poles.length).toBeGreaterThan(0);
                // At most two screen pixels for one painted pixel, on a dense screen.
                const close=Math.min(1,2*(f.h-1)/(zoom*9*foot.scale));
                const planted:number[]=[];
                for(const {vertices:v,depth} of poles) {
                    expect(depth).toBeGreaterThan(front);
                    expect(depth).toBeLessThan(184);
                    for(let k=0;k<v.length;k+=4) {
                        const u=(required(v[k+2])*road.meta.size.w-f.x-.5)/(f.w-1);
                        planted.push(required(v[k])+((i ? .82 : .18)-(i===drawn ? u : 1-u))*3.4*foot.scale*close);
                    }
                    const ys=v.filter((_,k)=>k%4===1);
                    expect(Math.max(...ys)).toBeCloseTo(foot.y);
                    expect((Math.max(...ys)-Math.min(...ys))*zoom).toBeLessThanOrEqual(Math.max(52*zoom,2*(f.h-1))+1e-6);
                }
                expect(Math.min(...planted.map(x=>Math.abs(x-foot.x)))).toBeLessThan(.005);
                capped||=close<1;
            }
        }
    }
    expect(capped).toBe(true);
});

// Only the outside cap at the mill road's 39/40 joint is ambiguous.
// Segment 39 reconstructs the common endpoint 4.44e-16 lower than 40.
// The drawing keeps the lower-index wall up to the outgoing normal.
function bankOwner(level:number,track:Engine['track'],side:number,edge:ReturnType<typeof nearest>) {
    if(level!==27 || side!==-1 || edge.index!==40) return edge.index;
    const tip=required(track.points[40]);
    return edge.x===tip.x && edge.y===tip.y ? 39 : edge.index;
}

test.each([8,28,26,14,24,27,29,18].flatMap(level=>[1,28,73,461,999].map(seed=>[level,seed] as const)))('ribbons match resolveRail at every joint on course %i seed %i',(level,seed)=>{
    const engine=new Engine(level,seed),track=engine.track;
    for(const half of [2.565,4.311]) {
        const tour=required(tours[level]),open=tour.border?.open ?? 'herbe';
        const strips=ribbons(track,tour,half);
        for(const side of [-1,1]) {
            const segments=new Set<number>();
            const bank=strips.filter(b=>b.side===side);
            let joints=0;
            for(const [j,strip] of bank.entries()) {
                for(const [i,p] of strip.columns.entries()) {
                    const q=strip.columns[i+1];
                    if(!q) continue;
                    const wall=strip.name!==open;
                    const start=nearest(track,p);
                    expect(start.distance-half-halfWidth(track,bankOwner(level,track,side,start))).toBeCloseTo(3,2);
                    const joint=(i===0 && (bank[(j+bank.length-1)%bank.length]?.name===open)===wall) ||
                        (i===strip.columns.length-2 && (bank[(j+1)%bank.length]?.name===open)===wall);
                    if(joint) joints++;
                    const fractions=joint ? [.001,...Array.from({length:99},(_,k)=>(k+1)/100),.999] : [.1,.5,.9];
                    for(const f of fractions) {
                        const point={x:p.x+(q.x-p.x)*f,y:p.y+(q.y-p.y)*f};
                        const edge=nearest(track,point);
                        const owner=bankOwner(level,track,side,edge);
                        segments.add(owner);
                        // At every wall/open joint probe the visible contact to
                        // 0.01. Elsewhere straddle the full local width step.
                        const widths=[-1,0,1].map(d=>halfWidth(track,(edge.index+d+track.points.length)%track.points.length));
                        const step=joint ? 0 : Math.max(...widths)-Math.min(...widths);
                        for(const delta of [-.01-step,.01+step]) {
                            const ratio=1-(half-delta)/edge.distance;
                            const x=edge.x+(point.x-edge.x)*ratio,y=edge.y+(point.y-edge.y)*ratio;
                            const kart={...required(engine.karts[0]),x,y};
                            let expected=wall;
                            if(level===27 && side===-1 && owner===39) {
                                const contact=nearest(track,kart);
                                if(bankOwner(level,track,side,contact)!==contact.index)
                                    expected=required(track.walls[contact.index]);
                            }
                            resolveRail(kart,track);
                            if((kart.x!==x || kart.y!==y)!==(delta>0 && expected))
                                throw new Error(JSON.stringify({side,half,s:p.s,f,delta,segment:edge.index,wall}));
                        }
                        expect(track.walls[owner]).toBe(wall);
                    }
                }
            }
            expect(joints).toBe(2*track.walls.filter((wall,i)=>wall!==track.walls[(i+1)%96]).length);
            if(level===8 && side===1) expect(track.points.flatMap((_,i)=>segments.has(i) ? [] : [i])).toEqual([48,49,50,51,52]);
            else if(level===27 && side===1) expect(track.points.flatMap((_,i)=>segments.has(i) ? [] : [i])).toEqual(half>4 ? [49,50,51,52,53,83] : [49,50,51,52,53]);
            else if(level===24 && side===1) expect(track.points.flatMap((_,i)=>segments.has(i) ? [] : [i])).toEqual([49,50,51,52,53]);
            else if(level===29 && side===1) expect(track.points.flatMap((_,i)=>segments.has(i) ? [] : [i]))
                .toEqual(half>4 ? [30,46,47,48,49] : [46,47,48]);
            else expect(segments.size).toBe(track.points.length);
        }
    }
});

test('both poles of gate 24 remain projected during a U-turn',()=>{
    const track=new Engine(28,28).track,snow=required(tours[28]);
    const pages=new Map(['piste','lieu2','lieu3'].map(name=>[name,atlas(name,snow.folder)]));
    const gate=required(track.slalom.find(g=>g.index===24));
    tourCamera(1385,snow.camera);
    const positions:number[]=[];
    for(const angle of [.60379,.56889,.58044563,.58044363]) {
        const camera={x:-42.288,y:48.067,angle};
        const batches=tourBatches(track,snow,pages,camera,nearest(track,camera).along,1385,0,false);
        for(const d of [-gate.half,gate.half]) {
            const foot=required(projectPoint({x:gate.x+gate.nx*d,y:gate.y+gate.ny*d},camera) ?? undefined);
            const pole=required(batches.find(b=>b.page==='piste' && b.depth===182-foot.depth/200));
            if(d>0) positions.push(Math.min(...pole.vertices.filter((_,i)=>i%4===0))-foot.x);
        }
    }
    expect(Math.abs(required(positions[2])-required(positions[3]))).toBeLessThan(.001);
});

test('each mountain crowd painting occurs at most twice in any 36-unit stretch',()=>{
    const track=new Engine(28,28).track,snow=required(tours[28]);
    for(const place of snow.places) for(const name of place.crowd) {
        const groups=place.left.concat(place.right).filter(site=>site[1]===name);
        const positions=groups.map(site=>required(layout(track,snow).get(site))).sort((a,b)=>a.along-b.along);
        for(const [i,p] of positions.entries()) {
            const prev=positions[i-1];
            // On opposite banks the centreline omits the gap across the road.
            if(prev) {
                const gap=p.along-prev.along;
                if(prev.lateral*p.lateral<0 && gap<=20) expect(Math.hypot(p.x-prev.x,p.y-prev.y)).toBeGreaterThan(20);
                else expect(gap).toBeGreaterThan(20);
            }
            if(i>1) expect(p.along-required(positions[i-2]).along).toBeGreaterThan(36);
        }
    }
});

test('snow lane paint follows the axis through width steps and the kerb reaches both fences',async()=>{
    const {groundField}=await import('../src/games/derapage/ground3d');
    const track=new Engine(28,28).track,snow=required(tours[28]);
    const field=groundField(track,1024,true,snow);
    function paint(p:{x:number;y:number}) {
        const x=(p.x-field.x)*field.size/field.extent-.5,y=(p.y-field.y)*field.size/field.extent-.5;
        const i=Math.floor(x),j=Math.floor(y);
        const sample=(a:number,b:number)=>18*required(field.data[4*(b*field.size+a)+1])/255-8;
        const row=(b:number)=>sample(i,b)*(1-x+i)+sample(i+1,b)*(x-i);
        return row(j)*(1-y+j)+row(j+1)*(y-j);
    }
    let lane=0,edge=0;
    for(let s=0;s<track.length;s+=.1) for(const side of [-1,1]) {
        const p=offset(track,s,side*3.43);
        lane=Math.max(lane,Math.abs(paint(p)+field.half-nearest(track,p).distance));
    }
    for(const half of [2.565,4.311]) for(const strip of ribbons(track,snow,half)) {
        for(const p of strip.columns) edge=Math.max(edge,Math.abs(paint(p)-3-half));
    }
    console.log({lane,edge});
    expect(lane).toBeLessThan(.08);
    expect(edge).toBeLessThan(SNOW_KERB_OVERLAP);
});

test('caldera keeps the landscape foreground within the painting and screen budgets',()=>{
    const track=new Engine(26,28).track,course=required(tours[26]);
    const pages=new Map(['piste',...course.places.map(p=>p.page)].map(k=>[k,atlas(k,course.folder)]));
    const width=640*844/390,zoom=390/640;
    tourCamera(width,course.camera);
    const half=220*playerScale(844*3,390*3,3)*BEHIND/(FOCAL*zoom*3);
    const buildings=new Set(['boutique','pagode','dome','forge','four','moulin','coupe','tribune','loge','galerie']);
    for(const place of course.places) for(const [,name] of place.left.concat(place.right)) {
        expect(Boolean(streetPlan(course,place.page,name)),name).toBe(buildings.has(name));
    }
    let peak=0,magnification=0;
    const samples=Array.from({length:track.points.length*8},(_,i)=>({index:i/8,turn:0}));
    samples.push({index:39,turn:30},{index:60,turn:-40});
    for(const {index,turn} of samples) {
        const along=station(track,index),p=at(track,along),q=at(track,along+2);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)+turn*Math.PI/180};
        const batches=tourBatches(track,course,pages,camera,along,width,0,true,zoom*3,half);
        const areas=new Map<Site,number>();
        for(const batch of batches) {
            if(batch.rail || batch.depth<=2) continue;
            const key=batch.plane?.site,v=batch.vertices;
            const area=(key ? areas.get(key) ?? 0 : 0)+submittedArea(v,width);
            if(key) areas.set(key,area);
            peak=Math.max(peak,area);
            if(batch.plane?.wall) continue;
            // Each vertical edge spans a known number of painted rows. The
            // projected span varies linearly across a perspective quad.
            const rows=required(pages.get(batch.page)).meta.size.h;
            for(let j=0;j<v.length;j+=16) {
                const x=required(v[j]),X=required(v[j+8]);
                const l=Math.max(x,180-width/3),r=Math.min(X,180+width/3);
                if(l>=r) continue;
                const pixels=(required(v[j+7])-required(v[j+3]))*rows;
                const h=required(v[j+5])-required(v[j+1]),H=required(v[j+13])-required(v[j+9]);
                for(const u of [l,r]) magnification=Math.max(magnification,zoom*(h+(H-h)*(u-x)/(X-x))/pixels);
            }
        }
    }
    console.log({peak,magnification});
    expect(peak).toBeLessThanOrEqual(.25);
    expect(magnification).toBeLessThanOrEqual(2);
},30000);

// Integrate each submitted quad inside the viewport. The integral of
// clamp(y,0,640) handles sloping rails and inverted reflections too.
function submittedArea(v:number[],width:number) {
    const integral=(y:number)=>y<=0 ? 0 : y<640 ? y*y/2 : 640*(y-320);
    let area=0;
    for(let i=0;i<v.length;i+=16) {
        const x=required(v[i]),dx=required(v[i+8])-x;
        if(!dx) continue;
        const u=(180-width/2-x)/dx,w=(180+width/2-x)/dx;
        const a=Math.max(0,Math.min(u,w)),b=Math.min(1,Math.max(u,w));
        if(b<=a) continue;
        const mean=(k:number)=>{
            const y=required(v[i+k]),dy=required(v[i+k+8])-y;
            if(Math.abs(dy)<1e-8) return Math.max(0,Math.min(640,y));
            return (integral(y+b*dy)-integral(y+a*dy))/((b-a)*dy);
        };
        area+=Math.abs(dx*(b-a)*(mean(5)-mean(1)));
    }
    return area/(640*width);
}

// Keep the comparison between the volcano and the canal in the same part.
const budgetParts=[[23,26],[0,1,2,3],[4,6,7,8],[9,10,14],[11],[12],[13],[5],[15],[16],[18],[17,21,24],[27,28,29]];
test('every painted course has a fragment budget',()=>{
    expect(budgetParts.flat().sort((a,b)=>a-b)).toEqual(Object.keys(tours).map(Number));
});
test.each(budgetParts.map(levels=>({levels})))(
    'each tour stays within its fragment and transparent geometry budgets $levels',async({levels})=>{
    const {groundField,hazardZones,tourShader}=await import('../src/games/derapage/ground3d');
    const costs=new Map<number,number[]>();
    for(const level of levels) {
        const track=new Engine(level,28).track,course=required(tours[level]);
        const pages=new Map(['piste',...course.places.map(p=>p.page)].map(k=>[k,atlas(k,course.folder)]));
        const zones=course.hazards ? hazardZones(track) : [];
        const shader=tourShader(track.boosts.length,Boolean(course.coast),course.frost,course.canals,zones,course.sand,course.autumn ? 'clairiere' : course.folder==='brumes' ? 'brumes' : course.folder==='tesselles' ? 'tesselles' : course.folder==='spis');
        expect(shader).not.toMatch(/\b(?:for|while|do)\b\s*[({]/);
        // Count texture sites including the calls through sampling helpers.
        // Count arithmetic separately so unrolling a loop also trips the guard.
        const code=shader.replace(/\/\/[^\n]*/g,'');
        const reads=code.match(/\b(?:texture2D|atlas|mirrored|padColor)\s*\(/g)?.length ?? 0;
        const math=code.match(/[+*/?-]|\b(?:dot|mix|smoothstep|length|abs|clamp|cover)\s*\(/g)?.length ?? 0;
        if(course.hazards) {
            expect(shader).not.toContain('uClip');
            expect(tourShader(track.boosts.length,false,false,false,[...zones,...zones.filter(z=>z.kind==='lava')]).trim().replace(/\s+/g,' '))
                .toBe(shader.trim().replace(/\s+/g,' '));
        }
        if(course.coast) groundField(track,1024,true,course);
        const area=[390,844].map(height=>{
            const width=640*(1234-height)/height,zoom=height*3/640;
            tourCamera(width,course.camera);
            const half=220*playerScale((1234-height)*3,height*3,3)*BEHIND/(FOCAL*zoom);
            let sum=0;
            for(const [i,p] of track.points.entries()) {
                const along=required(track.distances[i]),q=at(track,along+2);
                const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
                for(const batch of tourBatches(track,course,pages,camera,along,width,i*17,false,zoom,half)) {
                    // The opaque panorama is background, like the ground shader.
                    if(batch.depth===(course.autumn || course.folder==='brumes' || level===1 || level===4 || level===6 || level===7 || level===5 || level===13 || level===12 || level===11 || level===10 || level===9 || level===8 || level===27 || level===21 || level===24 || level===29 ? .1 : 1.5)) continue;
                    sum+=submittedArea(batch.vertices,width);
                }
            }
            return sum/track.points.length;
        });
        costs.set(level,[reads,math,...area]);
        console.log(level,reads,math,area);
    }
    // Static limits stay deterministic on CI machines without GLES.
    // Order: texture calls, arithmetic sites, landscape and portrait screens.
    const limits:Record<number,number[]>={
        0:[15,217,1.11,.70],2:[17,180,.91,.66],23:[22,172,1.4,.9],
        1:[17,180,1.4,.9],4:[17,180,1.4,.9],6:[17,180,1.4,.9],7:[17,180,1.4,.9],9:[17,180,1.4,.9],10:[17,180,1.4,.9],11:[17,180,1.4,.9],12:[17,180,1.4,.9],18:[17,180,1.4,.9],16:[17,180,1.4,.9],15:[17,180,1.4,.9],13:[17,180,1.4,.9],5:[17,180,1.4,.9],8:[17,180,1.4,.9],27:[17,180,1.4,.9],21:[17,180,1.4,.9],3:[17,180,1.4,.9],14:[17,180,1.4,.9],29:[17,180,1.4,.9],24:[17,180,1.4,.9],17:[17,180,1.4,.9],26:[14,189,1.4,.9],28:[21,156,1.4,.9],
    };
    for(const [level,values] of costs) {
        const budget=required(limits[level]);
        for(const [i,value] of values.entries()) {
            expect(value,String(level+1)+' budget '+String(i)).toBeLessThanOrEqual(required(budget[i]));
            if(level===26 && i<2) expect(value).toBeLessThanOrEqual(required(required(costs.get(23))[i])*1.1);
        }
    }
},20000);

test.each([17,26])('the facade cuts only use solid interiors on course %i',async level=>{
    const {opaque}=await import('../src/games/derapage/tour-opaque');
    const course=required(tours[level]);
    for(const {page} of course.places) {
        const sheet=atlas(page,course.folder),stride=sheet.meta.size.w;
        const alpha=alphaMask('public/derapage/'+course.folder+'/'+page+'.webp');
        for(const [name,{frame:f}] of Object.entries(sheet.frames)) {
            const runs=opaque[course.folder+'/'+page+name];
            if(!runs) continue;
            for(let i=0;i<runs.length;i+=3) {
                const x=required(runs[i]),top=required(runs[i+1]),end=required(runs[i+2]);
                for(let y=top;y<=end;y++) for(let u=x;u<=x+5 && u<f.w;u++) {
                    if(alpha[(f.y+y)*stride+f.x+u]!==255) throw new Error(page+' '+name+' '+String(i));
                }
            }
        }
    }
});

test.each([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,23,24,26,27,28,29])('every swept disc clears the whole track on course %i',async level=>{
    const {groundField}=await import('../src/games/derapage/ground3d');
    const track=new Engine(level,28).track,course=required(tours[level]);
    groundField(track,1024,true,course);
    const margin=track.circuit.theme.urban ? URBAN_MARGIN : course.border?.margin;
    const edge=margin===undefined ? 14*.108 : margin+220*293/440*13.6/(320*3*.395);
    const signs=meadowScenery(track).filter(o=>o.kind==='sign').map(o=>({...o,width:o.radius*2}));
    const feet=[...layout(track,course).values(),...moorings(track)?.values() ?? [],...signs];
    if(level===26) for(const bank of calderaHills(track,course).values()) feet.push(...bank.values());
    expect(Math.min(...feet.map(p=>roadClearance(track,p)-p.width/2))).toBeGreaterThan(edge);
});

test.each([0,2,3,14,17,23,24,26,28].flatMap(level=>
    Array.from({length:12},(_,part)=>[level,part] as const)))(
    'fixed scenery through a driven lap and one-degree turns on course %i part %i',checkScenery,60000);

async function checkScenery(level:number,part:number) {
    const {groundField}=await import('../src/games/derapage/ground3d');
    // Inspect even the surfaces behind opaque walls. Density tests
    // rasterize the clipped batches with the real coverage enabled.
    vi.spyOn(coverage,'wholeGroup').mockReturnValue(true);
    vi.spyOn(coverage,'facadeCover').mockImplementation(()=>({
        record:()=>{},hidden:()=>({start:Infinity,end:-Infinity}),
    }));
    const engine=new Engine(level,28),track=engine.track,kart=required(engine.karts[0]);
    const original=required(tours[level]);
    const course={...original,places:original.places.map(p=>({...p,crossings:[]}))};
    groundField(track,1024,true,original);
    const pages=new Map(['piste',...course.places.map(p=>p.page)].map(k=>[k,atlas(k,course.folder)]));
    const poses:{index:number;along:number;x:number;y:number;angle:number}[]=[];
    let angle=kart.angle;
    for(let i=0;i<6000 && !kart.lap;i++) {
        engine.input(controller(kart,track));
        engine.step(FIXED_MS);
        angle=chaseAngle(track,kart,angle,FIXED_MS);
        const {index,along}=nearest(track,kart);
        poses.push({index,along,x:kart.x,y:kart.y,angle});
    }
    expect(kart.lap).toBe(1);
    // The twelve parts of eight segments cover the whole lap.
    expect(new Set(poses.map(p=>Math.floor(p.index/8)))).toEqual(new Set([0,1,2,3,4,5,6,7,8,9,10,11]));
    let error=0,checked=0;
    for(const height of [844,390]) {
        const width=640*(1234-height)/height,zoom=height*3/640;
        const lensHeight=tourCamera(width,course.camera);
        const half=220*playerScale((1234-height)*3,height*3,3)*BEHIND/(FOCAL*zoom);
        let previous=-1;
        for(const pose of poses) {
            if(Math.floor(pose.index/8)!==part) { previous=pose.index; continue; }
            const pair=placePair(course,pose.index);
            const sheets=new Map(['piste',...pair.map(p=>p.page)].map(k=>[k,required(pages.get(k))]));
            const subjects=course.places.filter(p=>pair.includes(p)).flatMap(place=>{
                const sheet=required(pages.get(place.page));
                return billboards(track,course,place,sheet,height===844).map(item=>({item,sheet,place}));
            });
            // At depth 2 the longitudinal component is known. Check both
            // possible headings analytically, including between degree samples.
            const z=2-BEHIND;
            for(const {item} of subjects) {
                const dx=item.world.x-pose.x,dy=item.world.y-pose.y;
                const across=dx*dx+dy*dy-z*z;
                if(across<0 || across>(item.width/2+width/FOCAL)**2 ||
                    lensHeight-item.height-item.lift>856/FOCAL) continue;
                for(const side of [-1,1]) {
                    const turn=Math.atan2(dy,dx)+side*Math.atan2(Math.sqrt(across),z)-pose.angle;
                    if(Math.cos(turn)>=Math.cos(50*Math.PI/180)) throw new Error('Near cut '+item.pose);
                }
            }
            // Drive every tick, sweeping the full angular range at each new segment.
            const sweep=previous===pose.index ? 0 : 50;
            previous=pose.index;
            for(let degrees=-sweep;degrees<=sweep;degrees++) {
                const camera={...pose,angle:pose.angle+degrees*Math.PI/180};
                const frame=degrees+50;
                const batches=tourBatches(track,course,sheets,camera,pose.along,width,frame,false,zoom,half);
                let next=0;
                for(const {item,sheet,place} of subjects) {
                    const p=projectPoint(item.world,camera);
                    const distance=Math.hypot(item.world.x-camera.x,item.world.y-camera.y);
                    if(!p || distance>=100) continue;
                    const second=item.second && Math.floor(frame/20+item.index*1.7)%2;
                    const name=second ? item.pose.slice(0,-1)+'2' : item.pose;
                    const f=required(sheet.frames[name]).frame;
                    // Perspective holds until the drawing reaches twice its pixels.
                    const pixels=2/zoom;
                    const close=Math.min(1,pixels*(item.f.w-1)/(item.width*p.scale),pixels*(item.f.h-1)/(item.height*p.scale));
                    const w=item.width*p.scale*close,h=item.height*p.scale*close,y=p.y-item.lift*p.scale;
                    const runs=second ? required(item.second) : item.first;
                    if(!runs.some(box=>p.x+box.l*w<=180+width/2 && p.x+box.r*w>=180-width/2 &&
                        y+box.t*h<=640 && y+box.b*h>=0)) continue;
                    // Invert the first submitted UV slice, including the half-texel inset.
                    while(batches[next]?.page==='piste' || batches[next]?.depth===2 || (level===24 && (batches[next]?.depth ?? Infinity)<2)) next++;
                    const batch=required(batches[next++]),v=batch.vertices,{w:sw,h:sh}=sheet.meta.size;
                    const dx=(required(v[8])-required(v[0]))/((required(v[10])-required(v[2]))*sw);
                    const dy=(required(v[5])-required(v[1]))/((required(v[7])-required(v[3]))*sh);
                    const anchor=sheet.frames[name]?.anchor ?? .5;
                    const x=required(v[0])+(f.x+.5+anchor*(f.w-1)-required(v[2])*sw)*dx;
                    const foot=required(v[1])+(f.y+f.h-.5-required(v[3])*sh)*dy;
                    if(batch.page!==place.page || Math.abs((batch.alpha ?? 1)-Math.min(1,(100-distance)/20))>1e-8 || Math.abs(batch.depth-3-100/(1+p.depth))>1e-8)
                        throw new Error([name,pose.index,degrees,batch.depth].join(' '));
                    error=Math.max(error,Math.abs(x-p.x),Math.abs(y-foot),Math.abs(w-Math.abs(dx)*(f.w-1)),Math.abs(h-dy*(f.h-1)));
                    checked++;
                }
            }
        }
    }
    console.log({level,positions:poses.length,checked,error});
    expect(checked).toBeGreaterThan(10000);
    expect(error).toBeLessThan(.5);
}

test.each([[0,false],[2,false],[3,false],[17,false],[23,false],[26,false],[26,true],[28,false]] as const)('walls keep the atlas aspect, miss each other and clear every lane on course %i (portrait %s)',(level,portrait)=>{
    const track=new Engine(level,28).track,course=required(tours[level]);
    const houses=street(track,course,portrait);
    const sites=course.places.flatMap(p=>p.left.concat(p.right).filter(site=>streetPlan(course,p.page,site[1])));
    expect(houses.map(o=>o.site)).toEqual(sites);
    expect(houses.length).toBe(Object.keys(required(course.lots)).length);
    if(course.facadeAtlas) {
        expect(houses.filter(o=>course.facades?.includes(o.site[1]))).toHaveLength(268);
        const shared=atlas(required(course.facadeAtlas).page,course.folder);
        for(const place of course.places) {
            const local=atlas(place.page,course.folder);
            for(const name of required(course.facades)) {
                const frame=required(local.frames[name]),copy=required(shared.frames[name]);
                expect([frame.frame.w,frame.frame.h]).toEqual([copy.frame.w,copy.frame.h]);
                expect(frame.boxes).toEqual(copy.boxes);
            }
        }
    }
    const sheets=new Map(course.places.map(p=>[p.page,atlas(p.page,course.folder)]));
    type Point={x:number;y:number};
    const lines:{a:Point;b:Point}[]=[];
    const turn=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    let margin=Infinity;
    for(const {a,b,corner,end,height,site,page} of houses) {
        const frame=required(required(sheets.get(page)).frames[site[1]]).frame;
        expect(Math.hypot(a.x-b.x,a.y-b.y)/height).toBeCloseTo(frame.w/frame.h,9);
        const override=portrait ? course.portraitLots?.[site[0]] : undefined;
        const yaw=required(override ?? course.lots?.[site[0]])[3];
        if(level===26) {
            expect(yaw).toBeGreaterThanOrEqual(10);
            expect(yaw).toBeLessThanOrEqual(25);
            expect(corner).toEqual(end);
            const s=station(track,site[0]),p=offset(track,s,0),n=offset(track,s,1);
            const dx=b.x-a.x,dy=b.y-a.y;
            const side=required(course.places.find(place=>place.page===page)).left.includes(site) ? -1 : 1;
            const angle=Math.atan2(side*(dy*(n.x-p.x)-dx*(n.y-p.y)),dx*(n.x-p.x)+dy*(n.y-p.y));
            expect(angle*180/Math.PI).toBeCloseTo(yaw,8);
        } else if(!course.landmarks?.includes(site[1])) {
            expect(yaw).toBeGreaterThanOrEqual(40);
            expect(yaw).toBeLessThanOrEqual(55);
        }
        expect(height).toBeLessThanOrEqual(39);
        const edges=[{a,b}];
        if(level!==26) edges.push({a:corner,b:end});
        for(const {a,b} of edges) {
            for(const {a:c,b:d} of lines) {
                if(turn(a,b,c)*turn(a,b,d)<=0 && turn(c,d,a)*turn(c,d,b)<=0) throw new Error('Intersecting walls '+String(site[0])+' '+String(lines.findIndex(e=>e.a===c)));
            }
            // Distance to the union of road capsules is 1-Lipschitz.
            // Subtract the maximum distance to a sample for a continuous bound.
            const n=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y));
            for(let i=0;i<=n;i++) {
                const p={x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n};
                margin=Math.min(margin,roadClearance(track,p)-.5);
            }
        }
        lines.push(...edges);
    }
    expect(margin).toBeGreaterThan(URBAN_MARGIN+5.3);
});

test.each([false,true])('caldera buildings lie behind a rail even at the edge of a run-off (portrait %s)',portrait=>{
    const track=new Engine(26,28).track,course=required(tours[26]);
    const segments=track.points.map((a,i)=>{
        const b=required(track.points[(i+1)%track.points.length]);
        const dx=b.x-a.x,dy=b.y-a.y;
        return {a,dx,dy,length2:dx*dx+dy*dy,wall:track.walls[i]};
    });
    const radius=1.2+.05; // kart plus half the sample spacing
    const unsafe=new Set<number>();
    for(const house of street(track,course,portrait)) {
        const [index,name]=house.site;
        if(course.relief?.includes(name) || course.landmarks?.includes(name)) continue;
        const {a,b}=house;
        const count=Math.ceil(10*Math.hypot(a.x-b.x,a.y-b.y));
        for(let i=0;i<=count;i++) {
            const x=a.x+(b.x-a.x)*i/count,y=a.y+(b.y-a.y)*i/count;
            let rail=Infinity,open=Infinity;
            for(const {a,dx,dy,length2,wall} of segments) {
                const u=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/length2));
                const d=Math.hypot(x-a.x-u*dx,y-a.y-u*dy);
                if(wall) rail=Math.min(rail,d);
                else open=Math.min(open,d);
            }
            // Each distance can change by at most radius anywhere in the disc.
            if(open-rail<=2*radius) unsafe.add(index);
        }
    }
    expect([...unsafe]).toEqual([]);
});

test.each([[0,360],[0,1212],[2,360],[2,1212],[3,360],[3,1212],[14,360],[14,1212],[17,360],[17,1212],[21,360],[21,1212],[23,360],[23,1212],[24,360],[24,1212],[29,360],[29,1212],[26,360],[26,1212],[28,360],[28,1212]] as const)(
    'the horizon of course %i scrolls against the steering through a full turn at %i units wide',(level,width)=>{
        const track=new Engine(level,28).track,course=required(tours[level]);
        const sheets=new Map([['piste',atlas('piste',course.folder)]]);
        const sky=(angle:number,along=0)=>{
            const {vertices:v}=required(tourBatches(track,course,sheets,{...at(track,along),angle},along,width,0,false)[0]);
            const corners=[];
            for(let i=0;i<v.length;i+=4) corners.push({x:required(v[i]),u:required(v[i+2])});
            return corners;
        };
        const span=level===21 ? (width<640 ? 990 : 1510) : level===24 || level===29 ? (width<640 ? 1020 : 1920) : level===14 ? (width<640 ? 910 : 980) : Math.max(width,width<640 ? 296 : 1200),step=Math.PI/180;
        if(level===21 || level===24 || level===29) {
            for(let degree=0;degree<360;degree++) {
                const frame=(angle:number,i:number)=>tourBatches(track,course,sheets,
                    {...required(track.points[i]),angle},required(track.distances[i]),width,0,false);
                const reference=frame(degree*step,0);
                for(const i of [14,46,76,90]) {
                    const shot=frame(degree*step,i);
                    if(JSON.stringify(shot)!==JSON.stringify(reference)) throw new Error('Sky drift '+String(i));
                }
                // Compare coordinates on both sides of the wrap. All
                // overlays follow the same angular displacement as the sky.
                const next=frame(degree*step+1e-6,0);
                for(const [j,b] of reference.entries()) {
                    if(!b.vertices.length || !b.vertices.some((x,k)=>k%4===0 && x>180-width/2+.01)) continue;
                    const x=required(b.vertices[0]),other=next[j];
                    if(!other || !other.vertices.some((a,k)=>k%4===0 && Math.abs(a-x+span*1e-6/Math.PI)<1e-6))
                        throw new Error('Broken join '+String(degree));
                }
            }
        }
        for(const along of level===3 ? [0,required(track.distances[44]),required(track.distances[70])] : [0]) for(let degree=-200;degree<200;degree++) {
            const before=sky(degree*step,along),after=sky((degree+1)*step,along);
            const xs=before.map(p=>p.x);
            expect(Math.min(...xs)).toBeLessThanOrEqual(180-width/2+1e-6);
            expect(Math.max(...xs)).toBeGreaterThanOrEqual(180+width/2-1e-6);
            // The same seam moves left by one degree's share of the two copies.
            const moved=before.some(p=>after.some(q=>Math.abs(q.x-p.x+2*span/360)<.01 && Math.abs(q.u-p.u)<1e-6));
            expect(moved,String(degree)).toBe(true);
        }
        expect(sky(2*Math.PI-1e-9)[0]?.u).toBeCloseTo(required(sky(-1e-9)[0]).u);
        // One copy keeps the proportions of its painting.
        const {vertices:v}=required(tourBatches(track,course,sheets,{...at(track,0),angle:0},0,width,0,false)[0]);
        const {w,h}=required(sheets.get('piste')).meta.size;
        const [x1,y1,u1,v1]=v.slice(0,4).map(required),[,y2,,v2]=v.slice(4,8).map(required),[x3,,u3]=v.slice(8,12).map(required);
        const wide=Math.abs(required(x3)-required(x1))/(Math.abs(required(u3)-required(u1))*w);
        const tall=Math.abs(required(y2)-required(y1))/(Math.abs(required(v2)-required(v1))*h);
        expect(Math.abs(wide/tall-1)).toBeLessThan(.02);
    },20000);

test.each([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,23,24,27,28,29])('the sky of course %i fills the largest phones within twice its pixels',level=>{
    const track=new Engine(level,28).track,course=required(tours[level]);
    const sheets=new Map([['piste',atlas('piste',course.folder)]]),{w,h}=required(sheets.get('piste')).meta.size;
    for(const [cssWidth,cssHeight] of [[390,844],[844,390],[430,932],[932,430]] as const) {
        const width=640*cssWidth/cssHeight,physical=cssHeight*3/640;
        for(let degree=0;degree<360;degree+=5) {
            const {vertices:v}=required(tourBatches(track,course,sheets,{...at(track,0),angle:degree*Math.PI/180},0,width,0,false,physical)[0]);
            let left=Infinity,right=-Infinity,top=Infinity;
            for(let i=0;i<v.length;i+=16) {
                const [x1,y1,u1,v1,,y2,,v2,x3,,u3]=v.slice(i,i+11).map(required) as [number,number,number,number,number,number,number,number,number,number,number];
                expect((x3-x1)*physical/(Math.abs(u3-u1)*w)).toBeLessThanOrEqual(2+1e-6);
                expect((y2-y1)*physical/(Math.abs(v2-v1)*h)).toBeLessThanOrEqual(2.005);
                left=Math.min(left,x1); right=Math.max(right,x3); top=Math.min(top,y1);
            }
            expect(left).toBeLessThanOrEqual(180-width/2+1e-6);
            expect(right).toBeGreaterThanOrEqual(180+width/2-1e-6);
            if(level===24) {
                // Check the gradient actually submitted above the painted clouds.
                const air={
                    fillGradientStyle(){return this;},
                    fillRect(x:number,y:number,w:number,h:number){
                        if(x<=180-width/2 && x+w>=180+width/2 && y+h>=top) top=Math.min(y,top);
                    },
                };
                canyonAir(air as never,180-width/2,width,physical);
                for(let i=0;i<v.length;i+=16) expect(required(v[i+10])).toBeGreaterThan(required(v[i+2]));
            }
            expect(top).toBeLessThanOrEqual(1e-6);
        }
    }
});

test('leaving the road at the start never puts an opaque arch post against the camera',()=>{
    const course=required(tours[0]),track=new Engine(0,28).track;
    const sheets=new Map(['piste',...course.places.map(p=>p.page)].map(page=>[page,atlas(page,course.folder)]));
    let faded=0,opaque=0;
    for(const place of course.places) for(const [index,,,span] of place.crossings) {
        const s=station(track,index),origin=at(track,s),next=at(track,s+1);
        const along=Math.atan2(next.y-origin.y,next.x-origin.x);
        for(const lean of [-.4,0,.4]) for(const share of [-1,0,1]) for(let back=-4;back<=26;back+=2) {
            const aside=share*span*halfWidth(track,index);
            const angle=along+lean,x=origin.x-back*Math.cos(angle)-aside*Math.sin(angle),y=origin.y-back*Math.sin(angle)+aside*Math.cos(angle);
            const arches=tourBatches(track,course,sheets,{x,y,angle},0,360,0,false).filter(b=>b.arch && b.page===place.page);
            const post=facingPost(origin,offset(track,s,span*halfWidth(track,index)),angle);
            const own=arches.find(b=>Math.abs(100/(b.depth-3)-1-(back+BEHIND))<1e-6);
            for(const side of [-1,1]) {
                const dx=origin.x+side*(post.x-origin.x)-x,dy=origin.y+side*(post.y-origin.y)-y;
                const near=dx*Math.cos(angle)+dy*Math.sin(angle)+BEHIND;
                // A post whose foot is in the picture, or at its very edge.
                if(Math.abs(dy*Math.cos(angle)-dx*Math.sin(angle))>180*Math.max(2,near)/FOCAL+3) continue;
                if(near<=BEHIND-1) expect(own).toBeUndefined();
                else if(own && near<BEHIND+3) { faded++; expect(own.alpha).toBeLessThan(1); }
            }
            if(own && (own.alpha ?? 1)===1) opaque++;
        }
    }
    expect(faded).toBeGreaterThan(5);
    expect(opaque).toBeGreaterThan(20);
},30000);

test.each([0,2,3,17,23,28].flatMap(level=>[390,844,430,932].map(width=>[level,width] as const)))(
    'standing paintings stay within twice their pixels during a driven lap of course %i at width %i',checkStanding,20000);
test.each([390,844,430,932])('standing paintings stay within twice their pixels during a driven lap of course 14 at width %i',width=>{checkStanding(14,width);},20000);

test.each([390,844,430,932])('standing paintings stay within twice their pixels during a driven lap of course 24 at width %i',width=>{checkStanding(24,width);},20000);

test.each([390,844,430,932])('standing paintings stay within twice their pixels during a driven lap of course 29 at width %i',width=>{checkStanding(29,width);},20000);

function checkStanding(level:number,cols?:number) {
    const course=required(tours[level]),race=new Engine(level,1),kart=required(race.karts[0]);
    const sheets=new Map(['piste',...course.places.map(p=>p.page)].map(page=>[page,{...atlas(page,course.folder),resident:page==='piste' ? 1 : residentScale(course,page)}]));
    // The frames placed one by one, apart from the continuous street fronts.
    const standing=new Map(course.places.map(p=>[p.page,new Set(billboards(race.track,course,p,required(sheets.get(p.page))).map(o=>o.f))]));
    let angle=kart.angle,largest=0,seen=0;
    for(let step=0;step<1500;step++) {
        race.input(controller(kart,race.track));
        race.advance(FIXED_MS);
        if(step%25) continue;
        angle=chaseAngle(race.track,kart,angle,FIXED_MS*25);
        for(const [cssWidth,cssHeight] of [[390,844],[844,390],[430,932],[932,430]] as const) {
            if(cols!==undefined && cols!==cssWidth) continue;
            const width=640*cssWidth/cssHeight,physical=cssHeight*3/640;
            tourCamera(width,course.camera);
            for(const {page,vertices:v} of tourBatches(race.track,course,sheets,{x:kart.x,y:kart.y,angle},0,width,0,false,physical)) {
                const frames=standing.get(page);
                if(!frames) continue;
                const sheet=required(sheets.get(page)),{w,h}=sheet.meta.size;
                // The page as decoded in memory, not as painted.
                const kept=Math.min(Math.floor(w*sheet.resident)/w,Math.floor(h*sheet.resident)/h);
                for(let i=0;i<v.length;i+=16) {
                    const [l,t,u,top,,b,,bottom,r,t2,U]=v.slice(i,i+11).map(required) as [number,number,number,number,number,number,number,number,number,number,number];
                    if(t!==t2 || r-l<1e-6 || b-t<1e-6 || ![...frames].some(f=>
                        u*w>=f.x && U*w<=f.x+f.w && top*h>=f.y-1e-6 && bottom*h<=f.y+f.h+1e-6)) continue;
                    seen++;
                    largest=Math.max(largest,(r-l)*physical/(Math.abs(U-u)*w*kept),(b-t)*physical/((bottom-top)*h*kept));
                }
            }
        }
    }
    expect(seen).toBeGreaterThan(100);
    expect(largest).toBeLessThanOrEqual(2.01);
}

test.each([844,390])('caldera shows at most two springs per view at height %i',height=>{
    const track=new Engine(26,28).track,course=required(tours[26]);
    const pages=new Map(['piste',...course.places.map(p=>p.page)].map(k=>[k,atlas(k,course.folder)]));
    const width=640*(1234-height)/height,zoom=height*3/640;
    tourCamera(width,course.camera);
    const half=220*playerScale((1234-height)*3,height*3,3)*BEHIND/(FOCAL*zoom);
    let peak=0;
    for(let i=0;i<track.points.length*4;i++) {
        const along=station(track,i/4),p=at(track,along),q=at(track,along+2);
        for(const turn of [-40,0,40]) {
            const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)+turn*Math.PI/180};
            // Each painting submits one batch, even when sliced into several quads.
            const springs=tourBatches(track,course,pages,camera,along,width,i,false,zoom,half).filter(batch=>{
                const sheet=required(pages.get(batch.page)),f=sheet.frames.source?.frame;
                if(!f || !batch.vertices.length) return false;
                const x=required(batch.vertices[2])*sheet.meta.size.w,y=required(batch.vertices[3])*sheet.meta.size.h;
                return x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h;
            });
            peak=Math.max(peak,springs.length);
        }
    }
    console.log({height,peak});
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(2);
},30000);

test('caldera springs are separated even across the lap seam',()=>{
    const track=new Engine(26,28).track,course=required(tours[26]);
    const springs=[...layout(track,course)].filter(([site])=>site[1]==='source').map(([,p])=>p);
    expect(springs.length).toBeGreaterThan(1);
    for(const a of springs) for(const b of springs) {
        if(a===b) continue;
        const gap=Math.abs(a.along-b.along);
        expect(Math.min(gap,track.length-gap)).toBeGreaterThan(a.width+b.width);
        expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeGreaterThan(a.width+b.width);
    }
});

test('course 17 keeps the shortcut clear and the two banks planted beyond the first row',()=>{
    const track=new Engine(17,28).track,course=required(tours[17]);
    expect(course.places.map(p=>p.start)).toEqual([0,14,28,50,60,80]);
    expect(course.places.flatMap(p=>p.crossings.map(([index])=>index))).toEqual([0,8,18,33,52,62,81]);
    const a=required(track.points[65]),b=required(track.points[79]),dx=b.x-a.x,dy=b.y-a.y;
    const bases=[...layout(track,course).values()];
    for(const [i,p] of bases.entries()) {
        const u=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
        expect(Math.hypot(p.x-a.x-u*dx,p.y-a.y-u*dy)-p.width/2).toBeGreaterThan(4);
        for(const q of bases.slice(0,i)) if(Math.hypot(p.x-q.x,p.y-q.y)<2.5) throw new Error('Shared base');
    }
    const names=new Set<string>();
    for(const place of course.places) {
        expect(place.right.some(([j])=>j>=65 && j<80)).toBe(false);
        for(const [,name] of place.left.concat(place.right)) {
            if(/^(?:portique|allee|rocaille|repas|rondins|bassin)T?\d$/.test(name)) continue;
            expect(names.has(name),name).toBe(false);
            names.add(name);
        }
    }
    const width=640*844/390;
    tourCamera(width,course.camera);
    const origin=required(track.points[0]),next=required(track.points[1]);
    const camera={...origin,angle:Math.atan2(next.y-origin.y,next.x-origin.x)};
    const rows=[new Set<number>(),new Set<number>()];
    for(const place of course.places) for(const {world} of billboards(track,course,place,atlas(place.page,course.folder))) {
        const p=projectPoint(world,camera);
        if(!p || p.y>=640 || Math.abs(p.x-180)>=width/2 || Math.hypot(world.x-origin.x,world.y-origin.y)>=80) continue;
        const distance=nearest(track,world).distance;
        if(distance<26 || distance>35) required(rows[p.x<180 ? 0 : 1]).add(distance<26 ? 1 : 2);
    }
    for(const row of rows) expect(row).toEqual(new Set([1,2]));
});

test('course 17 leaves the full shortcut open through the raised borders',()=>{
    const track=new Engine(17,28).track,course=required(tours[17]);
    const a=required(track.points[65]),b=required(track.points[79]),dx=b.x-a.x,dy=b.y-a.y;
    for(const half of [2.565,4.311]) {
        let openings=0,clearance=Infinity;
        for(const strip of ribbons(track,course,half)) for(const [i,p] of strip.columns.entries()) {
            const q=strip.columns[i+1];
            if(!q) continue;
            if(p.opening || q.opening) {
                openings++;
                continue;
            }
            const edge=nearest(track,p);
            expect(edge.distance-half-halfWidth(track,edge.index)).toBeCloseTo(3,2);
            for(const fraction of [0,.25,.5,.75,1]) {
                const x=p.x+(q.x-p.x)*fraction-a.x,y=p.y+(q.y-p.y)*fraction-a.y;
                const u=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy)));
                clearance=Math.min(clearance,Math.hypot(x-u*dx,y-u*dy));
            }
        }
        expect(openings).toBeGreaterThan(0);
        expect(clearance).toBeGreaterThan(4);
    }
});

test.each([[1,390,844],[1,844,390],[4,390,844],[4,844,390],[6,390,844],[6,844,390],[7,390,844],[7,844,390],[9,390,844],[9,844,390],[10,390,844],[10,844,390],[11,390,844],[11,844,390],[12,390,844],[12,844,390],[13,390,844],[13,844,390],[15,390,844],[15,844,390],[16,390,844],[16,844,390],[18,390,844],[18,844,390],[5,390,844],[5,844,390],[8,390,844],[8,844,390],[27,390,844],[27,844,390],[21,390,844],[21,844,390],[17,844,390],[3,844,390],[3,390,844],[14,390,844],[14,844,390],[24,390,844],[24,844,390],[29,390,844],[29,844,390]] as const)('course %i fades whole crossings at %i × %i before double resolution',(level,cols,rows)=>{
    const track=new Engine(level,28).track,course=required(tours[level]);
    const scale=(page:string)=>page==='piste' ? 1 : course.autumn ? page==='lieu1' ? 1 : page==='lieu4' ? .95 : .75 : course.folder==='brumes' ? page==='lieu2' ? .92 : page==='lieu1' ? 1 : page==='lieu4' ? .82 : .75 : level===5 ? page==='lieu1' ? 1 : page==='lieu4' ? .82 : .75 : course.folder==='tesselles' || level===13 || level===12 || level===11 ? page==='lieu1' ? 1 : .78 : level===10 ? page==='lieu1' ? 1 : page==='lieu2' || page==='lieu5' ? .86 : page==='lieu4' ? .765 : .73 : level===9 ? page==='lieu1' ? 1 : .75 : level===7 ? page==='lieu1' ? 1 : page==='lieu4' ? .95 : page==='lieu5' ? .78 : .72 : level===6 ? page==='lieu1' || page==='lieu5' ? 1 : .68 : level===4 ? page==='lieu1' ? 1 : .75 : level===1 ? page==='lieu1' ? 1 : .76 : level===8 ? page==='lieu1' ? 1 : .754 : level===27 ? page==='lieu1' ? 1 : .755 : level===21 ? page==='lieu1' || page==='lieu5' ? 1 : page==='lieu2' ? .92 : .675 : level===29 && page==='lieu5' ? .74 : level===14 || level===17 || level===24 || level===29 ? .8 : required([.73,.78,.84,.69,1,.655][Number(page.slice(4))-1]);
    const pages=new Map(['piste',...course.places.map(p=>p.page)].map(page=>[page,{...atlas(page,course.folder),resident:scale(page)}]));
    const width=cols*640/rows,zoom=rows*3/640;
    tourCamera(width,course.camera);
    const seen=new Set<string>();
    let peak=0;
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const batches=tourBatches(track,course,pages,camera,station(track,i),width,0,false,zoom,2.565);
        for(const {arch,vertices:v,page} of batches) {
            if(!arch) continue;
            const {meta:{size:{w,h}},frames}=required(pages.get(page));
            const x=required(v[2])*w,y=required(v[3])*h;
            const [name]=required(Object.entries(frames).find(([, {frame:f}])=>x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h));
            seen.add(name);
            for(let j=0;j<v.length;j+=16) {
                const at=(k:number)=>required(v[j+k]);
                expect(at(0)).toBeGreaterThanOrEqual(180-width/2);
                expect(at(8)).toBeLessThanOrEqual(180+width/2);
                expect(Math.min(at(1),at(9))).toBeGreaterThanOrEqual(level===17 ? 0 : cols===390 ? 111 : 82);
                peak=Math.max(peak,(at(8)-at(0))*zoom/((at(10)-at(2))*Math.floor(w*scale(page))),
                    Math.max(at(5)-at(1),at(13)-at(9))*zoom/((at(7)-at(3))*Math.floor(h*scale(page))));
            }
        }
    }
    console.log({peak});
    expect(seen).toEqual(new Set(course.resident?.obstacle==='bacFleurs' || level===5 ? ['arrivee','ambre','orange','azur','rose','corail','bleu'] : level===13 ? ['arrivee','orange','jadeVert','fuchsia','indigo','ambre','pavois'] : level===12 ? ['arrivee','corail','emeraude','marine','ecume','ambre','pavois'] : level===11 ? ['arrivee','cloches','lierre','fleurs','soleil','poissons','fanions'] : level===10 ? ['arrivee','cloches','fanions','rubans','lampions','feuilles','flammes'] : level===9 ? ['arrivee','feuilles','flammeches','raisins','etoiles','lampions','fleurs'] : level===7 ? ['arrivee','epis','flotteurs','lanternes','frondes','fanions','nids'] : level===6 ? ['arrivee','noeuds','voiles','linge','poissons','epis','roues'] : level===4 ? ['arrivee','pavillons','piliercitrons','nacreHaut','poissonsHaut','pilierroses','pilieretoiles'] : level===1 ? ['arrivee','pilierfanions','pilierpompons','piliercorail','pilierors','piliergouttes','pilierfeuilles'] : level===8 ? ['arrivee','pilierflammes','pilierepis','pilierbouquets','pilierpampres','pilierpoivrons','piliersoleils'] : level===27 ? ['arrivee','fanions','lanternes','branches','roses','sonnailles','rubans'] : level===21 ? ['arrivee','globes','cafe','lampions','etoiles','pendants','cuivre'] : level===29 ? ['arrivee','pilierveilleuses','pilierglands','pilierfanions','pilierlinge','pilierplumes','pilierfete'] : level===24 ? ['portail','arrivee','pilierfanions','pilierpaniers','pilierrubans','pilierescalade','pilieraiguilles'] : level===14 ? ['etoiles','triangles','diamants','bonbons','notes','fanions'] : level===3 ? ['ligne','ivoire','safran','franges','ombrage','voile','portes','fanions'] : ['porte','lanternes','epis','galets','feuilles','jade','glycines']));
    expect(peak).toBeLessThanOrEqual(2);
},20000);

test.each([1,3,4,5,6,7,8,9,10,11,12,13,14,15,16,18,21,24,27,29])('drawn banks follow the collision map on both sides of course %i',level=>{
    const race=new Engine(level,28),track=race.track,course=required(tours[level]);
    const pages=new Map(['piste',...course.places.map(p=>p.page)].map(page=>[page,atlas(page,course.folder)]));
    for(const [cols,rows] of [[844,390],[390,844]] as const) {
        const half=level===14 ? (cols===390 ? 3.652066 : 2.416005) : (cols===390 ? 3.631197 : 2.617339);
        const width=cols*640/rows,margin=course.autumn || level===8 || level===27 || level===14 || level===24 || level===29 ? 3 : 1.8;
        const height=tourCamera(width,course.camera);
        const banks=[new Map<number,number>(),new Map<number,number>()];
        for(const [i,p] of track.points.entries()) {
            const q=required(track.points[(i+1)%96]);
            const angle=Math.atan2(q.y-p.y,q.x-p.x),cos=Math.cos(angle),sin=Math.sin(angle);
            for(const b of tourBatches(track,course,pages,{...p,angle},station(track,i),width,0,false,rows*3/640,half)) {
                if(b.floorDepths) {
                    for(const [k,z] of b.floorDepths.entries()) {
                        const y=required(b.vertices[k*4+1]);
                        if(Math.abs(height-(y-HORIZON)*z/FOCAL)>1e-6) throw new Error('Raised landing');
                    }
                }
                if(!b.rail || !b.edgeDepths) continue;
                // Recover the world footprint even when a painted base
                // occupies the lower part of the fence.
                const foot=(j:number)=>{
                    const z=required(b.edgeDepths?.[j/8]),x=(required(b.vertices[j])-180)*z/FOCAL;
                    return {x:p.x+(z-BEHIND)*cos-x*sin,y:p.y+(z-BEHIND)*sin+x*cos};
                };
                for(let j=0;j<b.vertices.length;j+=16) {
                    const a=foot(j),c=foot(j+8),point={x:(a.x+c.x)/2,y:(a.y+c.y)/2};
                    const e=nearest(track,point);
                    const side=(point.x-e.x)*e.nx+(point.y-e.y)*e.ny>0 ? 1 : -1;
                    const owner=bankOwner(level,track,side,e);
                    const gap=e.distance-required(track.widths[owner])/2-margin-half;
                    if(Math.abs(gap)>.25) continue;
                    const bank=required(banks[side>0 ? 1 : 0]);
                    const top=height-(required(b.vertices[j+1])-HORIZON)*required(b.edgeDepths[j/8])/FOCAL;
                    bank.set(owner,Math.max(top,bank.get(owner) ?? 0));
                }
            }
        }
        for(const [index,side] of banks.entries()) {
            // At the tight inside bend the adjacent segments own the
            // entire offset corner. Check the collision state at each fold.
            const folded=course.folder==='brumes' ? index===1 ? cols===390 ? [75,76,77] : [76] : [] : course.folder==='tesselles' ? index===1 && cols===390 ? [0] : [] : level===10 ? index===1 && cols===390 ? [46] : [] : level===9 ?
                index===0 ? (cols===390 ? [37,38] : [37]) : cols===390 ? [28,29,46] : [] : level===6 && index===1 && cols===390 ? [39] : level===4 ? (index===0 ? cols===390 ? [38,39,40,41] : [38,39,40] : cols===390 ? [0,28,29,30,47,48,49,50,51,95] : [29,47,48,49,50,51]) : level===8 && index===1 ? [48,49,50,51,52] : level===21 && index===1 && cols===390 ? [38,39] : level===29 && index===1 ? [46,47,48] : (level===24 || level===27) && index===1 ? [49,50,51,52,53] : level===3 && index===1 ? [47] : [];
            expect(track.points.flatMap((_,i)=>side.has(i) ? [] : [i])).toEqual(folded);
            for(const i of folded) expect(track.walls[i]).toBe(course.folder==='tesselles' ? i===0 : level===10 ? false : level===9 ? i===28 || i===29 : level===6 ? false : (level!==8 && level!==29) || i>=48);
            for(const [section,rise] of side) {
                if(course.sand==='bocage' && section>=53 && section<=55) {
                    expect(track.walls[section]).toBe(true);
                    expect(rise).toBeCloseTo(.75,4);
                } else if(track.walls[section]) expect(rise).toBeGreaterThan(1);
                else expect(rise,JSON.stringify({cols,index,section})).toBeCloseTo(.45,4);
            }
        }
        if(level===14 && cols===390) {
            // With no steering the kart crosses the former planter on the left.
            const kart=required(race.karts[0]);
            for(let n=0;n<935;n++) race.step(FIXED_MS);
            expect(nearest(track,kart).distance).toBeLessThan(15.324566);
            race.step(FIXED_MS);
            const e=nearest(track,kart);
            expect(e.index).toBe(42);
            expect((kart.x-e.x)*e.nx+(kart.y-e.y)*e.ny).toBeLessThan(-15.324566);
            expect(required(banks[0]).get(42)).toBeCloseTo(.45,4);
        }
    }
},20000);

test.each([1,3,4,5,6,7,8,9,10,11,12,13,14,15,16,18,21,24,27,29])('course %i banks retain their foot and stay within twice the resident pixels',level=>{
    const track=new Engine(level,28).track,course=required(tours[level]);
    const pages=new Map(['piste',...course.places.map(p=>p.page)].map(page=>{
        const sheet=atlas(page,course.folder);
        sheet.resident=page==='piste' ? 1 : residentScale(course,page);
        return [page,sheet] as const;
    }));
    for(const [cols,rows,half] of [[844,390,2.565],[390,844,4.311],[390,844,3.652066]] as const) {
        const width=cols*640/rows,zoom=rows*3/640;
        tourCamera(width,course.camera);
        let peak=0,near=0;
        for(const [i,p] of track.points.entries()) {
            const q=required(track.points[(i+1)%96]);
            const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
            for(const b of tourBatches(track,course,pages,camera,station(track,i),width,0,false,zoom,half)) {
                const {vertices:v,page}=b,sheet=required(pages.get(page)),{w,h}=sheet.meta.size;
                if(!b.rail) continue;
                if(b.floorDepths) {
                    // On the landing both texture coordinates vary along
                    // each edge. Invert the two UV vectors of each triangle.
                    const depths=b.floorDepths;
                    for(let j=0;j<v.length;j+=16) for(const tri of [[0,4,8],[4,8,12]]) {
                        for(const corner of [0,1,2]) {
                            const a=j+required(tri[corner]),z=required(depths[a/4]);
                            const vector=(offset:number)=>{
                                const c=j+required(tri[(corner+offset)%3]),scale=zoom*required(depths[c/4])/z;
                                const delta=(k:number)=>required(v[c+k])-required(v[a+k]);
                                return {x:delta(0)*scale,y:delta(1)*scale,u:delta(2)*w,v:delta(3)*h};
                            };
                            const l=vector(1),r=vector(2),det=Math.abs(l.u*r.v-l.v*r.u);
                            if(det<1e-8) continue;
                            for(const key of ['u','v'] as const) {
                                peak=Math.max(peak,Math.hypot(l.x*r[key]-r.x*l[key],l.y*r[key]-r.y*l[key])/det);
                            }
                        }
                    }
                    continue;
                }
                const ratio=page==='piste' ? 1 : course.autumn ? page==='lieu1' ? 1 : page==='lieu4' ? .95 : .75 : course.folder==='brumes' ? page==='lieu2' ? .92 : page==='lieu1' ? 1 : page==='lieu4' ? .82 : .75 : level===5 ? page==='lieu1' ? 1 : page==='lieu4' ? .82 : .75 : course.folder==='tesselles' || level===13 || level===12 || level===11 ? page==='lieu1' ? 1 : .78 : level===10 ? page==='lieu1' ? 1 : page==='lieu2' || page==='lieu5' ? .86 : page==='lieu4' ? .765 : .73 : level===9 ? page==='lieu1' ? 1 : .75 : level===7 ? page==='lieu1' ? 1 : page==='lieu4' ? .95 : page==='lieu5' ? .78 : .72 : level===6 ? page==='lieu1' || page==='lieu5' ? 1 : .68 : level===4 ? page==='lieu1' ? 1 : .75 : level===1 ? page==='lieu1' ? 1 : .76 : level===8 ? page==='lieu1' ? 1 : .754 : level===27 ? page==='lieu1' ? 1 : .755 : level===21 ? page==='lieu1' || page==='lieu5' ? 1 : page==='lieu2' ? .92 : .675 : level===29 && page==='lieu5' ? .74 : level===14 || level===24 || level===29 ? .8 : required([.73,.78,.84,.69,1,.655][Number(page.slice(4))-1]);
                for(let j=0;j<v.length;j+=16) {
                    const at=(k:number)=>required(v[j+k]);
                    if(Math.max(at(5),at(13))>450) near++;
                    const z=b.edgeDepths?.[j/8] ?? 1,Z=b.edgeDepths?.[j/8+1] ?? 1;
                    const crown=Math.hypot(at(8)-at(0),at(9)-at(1));
                    const foot=Math.hypot(at(12)-at(4),at(13)-at(5));
                    const horizontal=Math.max(crown,foot)*Math.max(z/Z,Z/z)*zoom;
                    peak=Math.max(peak,horizontal/(Math.abs(at(10)-at(2))*Math.floor(w*ratio)));
                    for(const side of [0,8]) {
                        const height=at(side+5)-at(side+1);
                        if(height>1e-6) peak=Math.max(peak,height*zoom/(Math.abs(at(side+7)-at(side+3))*Math.floor(h*ratio)));
                    }
                }
            }
        }
        console.log({level,cols,peak,near});
        expect(near).toBeGreaterThan(1000);
        expect(peak).toBeLessThanOrEqual(2);
    }
},20000);

test('the park shortcut passes through the painted waterfall with a clear exit',()=>{
    const track=new Engine(17,28).track,course=required(tours[17]);
    const pages=new Map(['piste','lieu6'].map(page=>[page,atlas(page,'parc')]));
    const a=required(track.points[65]),b=required(track.points[79]);
    const angle=Math.atan2(b.y-a.y,b.x-a.x);
    for(const [cols,rows] of [[390,844],[844,390]] as const) {
        const width=cols*640/rows;
        tourCamera(width,course.camera);
        const sample=(u:number)=>{
            const camera={x:a.x+u*(b.x-a.x),y:a.y+u*(b.y-a.y),angle};
            return tourBatches(track,course,pages,camera,0,width,0,false,3*rows/640).find(batch=>batch.curtain);
        };
        const curtain=required(sample(0)),{vertices:v}=curtain;
        expect(curtain.page).toBe('lieu6');
        expect(curtain.alpha).toBe(1);
        expect(required(sample(.40)).alpha).toBe(1);
        const fading=required(sample(.44)).alpha;
        expect(fading).toBeGreaterThan(.2);
        expect(fading).toBeLessThan(.7);
        const {frames,meta:{size:{w,h}}}=required(pages.get('lieu6'));
        const f=required(frames.cascade).frame;
        expect(v.length).toBeGreaterThan(16);
        for(let i=0;i<v.length;i+=4) {
            const x=required(v[i+2])*w,y=required(v[i+3])*h;
            if(x<f.x || x>f.x+f.w || y<f.y || y>f.y+f.h) throw new Error('Unpainted spray');
        }
        const xs=v.filter((_,i)=>i%4===0);
        expect(Math.min(...xs)).toBeLessThan(160);
        expect(Math.max(...xs)).toBeGreaterThan(200);
        expect(required(sample(.47)).alpha).toBeLessThan(.2);
        expect(sample(.51)).toBeUndefined();
    }
});

test.each([1,3,4,5,6,7,8,9,10,11,12,13,14,15,16,18,21,24,27,29])('course %i paints the finish line from either direction',level=>{
    const track=new Engine(level,28).track,course=required(tours[level]);
    const pages=new Map(['piste','lieu1'].map(k=>[k,{...atlas(k,course.folder),resident:k==='piste' || level===1 || level===4 || level===6 || level===7 || level===5 || level===13 || level===12 || level===11 || level===10 || level===9 || level===8 ? 1 : level===27 ? 1 : level===3 ? .73 : .8}]));
    const {a,b}=track.finishLine;
    const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
    for(const [w,h] of [[390,844],[844,390]] as const) for(const side of [-1,1]) {
        const angle=Math.atan2(side*(b.x-a.x),side*(a.y-b.y)),width=640*w/h;
        tourCamera(width,course.camera);
        const camera={angle,x:x-55*Math.cos(angle),y:y-55*Math.sin(angle)};
        const batches=tourBatches(track,course,pages,camera,0,width,0,false,3*h/640);
        const gate=required(batches.find(m=>m.arch && Math.abs(100/(m.depth-3)-1-BEHIND-55)<1e-6));
        expect(gate.alpha ?? 1).toBeGreaterThan(.5);
        const feet=[];
        for(let i=0;i<gate.vertices.length;i+=16) {
            const v=(j:number)=>required(gate.vertices[i+j]);
            const p=groundPoint(v(4),v(5),camera);
            if(Math.abs((p.x-x)*Math.cos(angle)+(p.y-y)*Math.sin(angle))<1e-5) feet.push(v(4));
        }
        expect(feet).toHaveLength(2);
        expect(Math.min(...feet)).toBeLessThan(180);
        expect(Math.max(...feet)).toBeGreaterThan(180);
    }
},20000);

test.each([1,4,5,6,7,8,9,10,11,12,13,15,16,18,21,24,27,29])('course %i keeps the houses and their returns clear of the track',level=>{
    const track=new Engine(level,28).track,course=required(tours[level]);
    for(const portrait of [true,false]) {
        const houses=street(track,course,portrait);
        if(level===1 || level===4) expect(houses).toHaveLength(24);
        else if(course.resident?.obstacle==='bacFleurs' || level===5 || level===13 || level===12 || level===11 || level===10 || level===9) expect(houses).toHaveLength(18);
        else if(level===6 || level===7) expect(houses).toHaveLength(13);
        else if(level===8) expect(houses).toHaveLength(14);
        else if(level===27) expect(houses).toHaveLength(15);
        else if(level===21) expect(houses).toHaveLength(35);
        else if(level===29) expect(houses).toHaveLength(12);
        else expect(houses.map(o=>o.site[1])).toEqual(['gare','comptoir','cabane']);
        for(const {a,b,corner,end,site,page,height} of houses) {
            const f=required(atlas(page,course.folder).frames[site[1]]).frame;
            expect(Math.hypot(a.x-b.x,a.y-b.y)/height).toBeCloseTo(f.w/(site[1]==='eventail' ? 210 : f.h),9);
            expect((a.x-b.x)*(corner.x-end.x)+(a.y-b.y)*(corner.y-end.y)).toBeCloseTo(0,7);
            for(const [l,r] of [[a,b],[corner,end]] as const) {
                const count=Math.max(1,Math.ceil(Math.hypot(l.x-r.x,l.y-r.y)*2));
                for(let i=0;i<=count;i++) {
                    const x=l.x+(r.x-l.x)*i/count,y=l.y+(r.y-l.y)*i/count;
                    expect(roadClearance(track,{x,y})-.25,site[1]).toBeGreaterThan(8.3);
                }
            }
        }
    }
},20000);

test.each([390,844])('the fair opens its outer panels through recovery at width %i',cols=>{
    const race=new Engine(14,28),track=race.track,kart=required(race.karts[0]),course=required(tours[14]);
    const pages=new Map(['piste',...course.places.map(p=>p.page)].map(page=>[page,atlas(page,course.folder)]));
    const rows=1234-cols,width=640*cols/rows,zoom=rows*3/640;
    const height=tourCamera(width,course.camera);
    const half=cols===390 ? 3.652066 : 2.416005;
    let furthest=0,panels=0,closest=Infinity;
    for(let step=1;step<=1185;step++) {
        race.step(FIXED_MS);
        if(step<930 || race.recoveries) continue;
        const edge=nearest(track,kart);
        furthest=Math.max(furthest,edge.distance);
        // Reconstruct every upright from the actual mesh and reciprocal depth.
        const cos=Math.cos(kart.angle),sin=Math.sin(kart.angle);
        for(const b of tourBatches(track,course,pages,kart,edge.along,width,0,false,zoom,half)) {
            if(!b.rail || !b.edgeDepths) continue;
            for(const [j,z] of b.edgeDepths.entries()) {
                const x=(required(b.vertices[j*8])-180)*z/FOCAL;
                const y=height-(required(b.vertices[j*8+1])-HORIZON)*z/FOCAL;
                if(y<1) continue;
                const p={x:kart.x+(z-BEHIND)*cos-x*sin,y:kart.y+(z-BEHIND)*sin+x*cos};
                const n=nearest(track,p);
                if(n.distance<23) continue;
                panels++;
                closest=Math.min(closest,Math.hypot(x,z-BEHIND));
            }
        }
    }
    expect(panels).toBeGreaterThan(100);
    expect(closest).toBeGreaterThan(8);
    expect(furthest).toBeGreaterThan(52);
    expect(race.recoveries).toBe(1);
    expect(nearest(track,kart).distance).toBe(0);
},20000);

test.each([[390,844,4.311],[844,390,2.565]] as const)('course 29 frames the slot and the desert at %i × %i',(cols,rows,half)=>{
    const track=new Engine(29,28).track,course=required(tours[29]);
    const pages=new Map(['piste',...course.places.map(p=>p.page)].map(page=>[page,atlas(page,course.folder)]));
    const width=cols*640/rows;
    tourCamera(width,course.camera);
    const sheet=required(pages.get('lieu2'));
    for(const [page,p] of pages) p.resident=page==='piste' ? 1 : page==='lieu5' ? .74 : .8;
    let fallbackU=0,fallbackV=0,baseU=0,baseV=0;
    const faces=['cordages','source','marches','lampes','passerelle','fente','damans','pigments','pli','coude'];
    const seen=new Set<string>();
    const missing:string[]=[];
    expect(sheet.frames.strates).toBeUndefined();
    const {w,h}=sheet.meta.size;
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]),camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const batches=tourBatches(track,course,pages,camera,station(track,i),width,0,false,rows*3/640,half);
        if(i>=10 && i<=33) for(let lane=-3;lane<=3;lane++) {
            const s=station(track,i);
            const eye={...offset(track,s,lane*(halfWidth(track,i)+3)/3),angle:camera.angle};
            const unique=new Set<string>();
            const spans:[number,number][]=[];
            for(const b of lane ? sandstone(track,eye,width,s,sheet,rows*3/640) : batches) {
                if(!b.rockDepths) continue;
                const v=b.vertices,u=required(v[2])*w,t=required(v[3])*h;
                const key=faces.find(name=>{
                    const f=required(sheet.frames[name]).frame;
                    return u>=f.x && u<f.x+f.w && t>=f.y && t<f.y+f.h;
                });
                if(key) {
                    expect(unique.has(key),key).toBe(false);
                    unique.add(key);
                    seen.add(key);
                }
                // The two banks bound a single aperture at eye height.
                // Intersect the actual triangles, including the shaped corner.
                for(let j=0;j<b.indices.length;j+=4) {
                    const xs:number[]=[];
                    for(let k=0;k<3;k++) {
                        const a=required(b.indices[j+k])*4,c=required(b.indices[j+(k+1)%3])*4;
                        const y=required(v[a+1]),Y=required(v[c+1]);
                        if((y<212)===(Y<212)) continue;
                        const x=required(v[a]),X=required(v[c]);
                        xs.push(x+(X-x)*(212-y)/(Y-y));
                    }
                    if(xs.length) spans.push([Math.min(...xs),Math.max(...xs)]);
                    // In homogeneous screen coordinates the map from the
                    // atlas is affine. Invert its two texture axes separately.
                    const a=required(b.indices[j]),c=required(b.indices[j+1]),d=required(b.indices[j+2]);
                    const z=b.rockDepths;
                    const delta=(i:number,k:number)=>required(v[4*i+k])-required(v[4*a+k]);
                    const u=delta(c,2)*w,U=delta(d,2)*w,t=delta(c,3)*h,T=delta(d,3)*h;
                    const det=u*T-U*t;
                    if(Math.abs(det)<1e-8) continue;
                    for(const k of [a,c,d]) {
                        const x=required(v[4*k]),y=required(v[4*k+1]);
                        if(Math.abs(x-180)>width/2+.001 || y<0 || y>640) continue;
                        const depth=required(z[k]);
                        // Even without fragment derivatives the shader must retire
                        // the painting before either projected axis exceeds two.
                        const bound=required(b.rockFootprint)/depth;
                        const derivative=(axis:number)=>{
                            const diff=(i:number)=>required(z[i])*(required(v[4*i+axis])-required(v[4*k+axis]));
                            const l=diff(c)-diff(a),r=diff(d)-diff(a);
                            return [(l*T-r*t)/det,(r*u-l*U)/det] as const;
                        };
                        const [dx,X]=derivative(0),[dy,Y]=derivative(1);
                        const scale=rows*3/640/depth/Math.min(Math.floor(.8*w)/w,Math.floor(.8*h)/h);
                        const sx=Math.hypot(dx,dy)*scale,sy=Math.hypot(X,Y)*scale;
                        fallbackU=Math.max(fallbackU,2*sx/bound);
                        fallbackV=Math.max(fallbackV,2*sy/bound);
                        if(key && !lane) {
                            baseU=Math.max(baseU,sx);
                            baseV=Math.max(baseV,sy);
                        }
                    }
                }
            }
            let right=180-width/2,open=0;
            for(const [l,r] of spans.sort((a,b)=>a[0]-b[0])) {
                if(l>=180+width/2) break;
                if(l>right+.01) open++;
                right=Math.max(right,r);
            }
            if(right<180+width/2-.01) open++;
            if(open>1 || !spans.length) missing.push([i,lane,open].join('/'));
        }
        if(i<57) continue;
        for(const side of [-1,1]) {
            const depths:number[]=[];
            for(const b of batches) {
                if(b.depth<=3 || b.floorDepths || b.arch || (b.alpha ?? 1)<.25) continue;
                const v=b.vertices;
                for(let j=0;j<v.length;j+=8) {
                    const x=(required(v[j])-180)*side,y=required(v[j+1]);
                    if(x<0 || x>width/2 || y>=640 || required(v[j+5])<=0) continue;
                    depths.push(b.edgeDepths?.[j/8] ?? b.plane?.z[j/8] ?? 100/(b.depth-3)-1);
                }
            }
            // Three distinct depth intervals in addition to the skyline.
            const near=Math.min(...depths),far=Math.max(...depths);
            if(!depths.some(z=>z>near+8 && z<far-8)) missing.push([i,side].join('/'));
        }
    }
    console.log({cols,baseU,baseV,fallbackU,fallbackV});
    expect(fallbackU).toBeLessThanOrEqual(2);
    expect(fallbackV).toBeLessThanOrEqual(2);
    expect(seen).toEqual(new Set(faces));
    expect(missing).toEqual([]);
},20000);
