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
import { URBAN_MARGIN, streetPlan, layout, castShadows, crossingOffset, halfWidth, frames, offset, station, tours, placePair } from '../src/games/derapage/places';
import { BEHIND, FOCAL, chaseAngle, groundPoint, projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';
import { billboards, facingPost, ribbons, tourBatches } from '../src/games/derapage/tour-view';
import { residentScale, type Atlas } from '../src/games/derapage/meadow-atlas';

const t=new Engine().track,tour=required(tours[0]);
function atlas(name:string,folder=tour.folder):Atlas {
    return JSON.parse(readFileSync('public/derapage/'+folder+'/'+name+'.json','utf8')) as Atlas;
}
afterEach(()=>{ vi.restoreAllMocks();setCameraHeight(7); });

// Look straight down the tangent so the two bases have the same depth.
// Read the submitted bottom edges, including the rebuilt canal supports.
function canalFeet(track:typeof t,place:typeof tour.places[number],index:number,portrait:boolean,width=portrait ? 640*390/844 : 640*844/390,half=2) {
    const canals=required(tours[23]),s=station(track,index);
    const origin=at(track,s),a=at(track,s-.5),b=at(track,s+.5);
    const angle=Math.atan2(b.y-a.y,b.x-a.x);
    const camera={x:origin.x-26*Math.cos(angle),y:origin.y-26*Math.sin(angle),angle};
    tourCamera(width,canals.camera);
    const sheets=new Map(['piste',place.page].map(k=>[k,atlas(k,canals.folder)]));
    const base=required(projectPoint(origin,camera) ?? undefined);
    const meshes=tourBatches(track,canals,sheets,camera,s-26,width,0,true,1,half);
    const feet=[],sides=new Set<number>();
    for(const {page,vertices:v,depth} of meshes) {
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
    expect(feet).toHaveLength(2);
    expect(sides.size).toBe(2);
    return feet.flat();
}

describe.each([0,2,23,28])('course at index %i',level=>{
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
        const screens=[[320,568],[360,800],[390,844],[412,932],[568,320],[640,360],
            [720,360],[752,390],[800,360],[844,390],[896,414],[932,412]] as const;
        const masks=tour.places.map(place=>alphaMask(path+place.page+'.webp'));
        for(const [w,h] of screens) {
            const width=640*w/h;
            tourCamera(width,tour.camera);
            const half=220*playerScale(w*3,h*3,3)*BEHIND/(FOCAL*h*3/640);
            const margin=t.circuit.theme.urban ? URBAN_MARGIN : tour.border?.margin;
            for(const [i,place] of tour.places.entries()) {
                const data=atlas(place.page,tour.folder),alpha=required(masks[i]);
                for(const [index,name,,span] of place.crossings) {
                    const feet=tour.canals ? canalFeet(t,place,index,w<h,width,half) : [];
                    if(!tour.canals) {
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
                expect(edgeAtKart(camera,s,side)).toBeLessThan(width/2);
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
            const points=tour.canals ? canalFeet(t,place,index,portrait) : [];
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
        expect(tours[1]).toBeUndefined();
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

test.each([1,28,73,461,999])('snow ribbons match resolveRail at every joint on seed %i',seed=>{
    const engine=new Engine(28,seed),track=engine.track;
    for(const half of [2.565,4.311]) {
        const strips=ribbons(track,required(tours[28]),half);
        for(const side of [-1,1]) {
            const segments=new Set<number>();
            const bank=strips.filter(b=>b.side===side);
            let joints=0;
            for(const [j,strip] of bank.entries()) {
                for(const [i,p] of strip.columns.entries()) {
                    const q=strip.columns[i+1];
                    if(!q) continue;
                    const wall=strip.name!=='herbe';
                    const start=nearest(track,p);
                    expect(start.distance-half-halfWidth(track,start.index)).toBeCloseTo(3,2);
                    const joint=(i===0 && (bank[(j+bank.length-1)%bank.length]?.name==='herbe')===wall) ||
                        (i===strip.columns.length-2 && (bank[(j+1)%bank.length]?.name==='herbe')===wall);
                    if(joint) joints++;
                    const fractions=joint ? [.001,...Array.from({length:99},(_,k)=>(k+1)/100),.999] : [.1,.5,.9];
                    for(const f of fractions) {
                        const point={x:p.x+(q.x-p.x)*f,y:p.y+(q.y-p.y)*f};
                        const edge=nearest(track,point);
                        segments.add(edge.index);
                        // At every wall/open joint probe the visible contact to
                        // 0.01. Elsewhere straddle the full local width step.
                        const widths=[-1,0,1].map(d=>halfWidth(track,(edge.index+d+track.points.length)%track.points.length));
                        const step=joint ? 0 : Math.max(...widths)-Math.min(...widths);
                        for(const delta of [-.01-step,.01+step]) {
                            const ratio=1-(half-delta)/edge.distance;
                            const x=edge.x+(point.x-edge.x)*ratio,y=edge.y+(point.y-edge.y)*ratio;
                            const kart={...required(engine.karts[0]),x,y};
                            resolveRail(kart,track);
                            if((kart.x!==x || kart.y!==y)!==(delta>0 && wall))
                                throw new Error(JSON.stringify({side,half,s:p.s,f,delta,segment:edge.index,wall}));
                        }
                        expect(track.walls[edge.index]).toBe(wall);
                    }
                }
            }
            expect(joints).toBe(16);
            expect(segments.size).toBe(track.points.length);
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

test.each([0,2,23,28])('every swept disc clears the whole track on course %i',async level=>{
    const {groundField}=await import('../src/games/derapage/ground3d');
    const track=new Engine(level,28).track,course=required(tours[level]);
    groundField(track,1024,true,course);
    const margin=track.circuit.theme.urban ? URBAN_MARGIN : course.border?.margin;
    const edge=margin===undefined ? 14*.108 : margin+220*293/440*13.6/(320*3*.395);
    const signs=meadowScenery(track).filter(o=>o.kind==='sign').map(o=>({...o,width:o.radius*2}));
    const feet=[...layout(track,course).values(),...moorings(track)?.values() ?? [],...signs];
    expect(Math.min(...feet.map(p=>roadClearance(track,p)-p.width/2))).toBeGreaterThan(edge);
});

test.each([0,2,23,28])('fixed scenery through a driven lap and one-degree turns on course %i',async level=>{
    const {groundField}=await import('../src/games/derapage/ground3d');
    // Inspect even the surfaces behind opaque walls. Density tests
    // rasterize the clipped batches with the real coverage enabled.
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
    let error=0,checked=0;
    for(const height of [844,390]) {
        const width=640*(1234-height)/height,zoom=height*3/640;
        const lensHeight=tourCamera(width,course.camera);
        const half=220*playerScale((1234-height)*3,height*3,3)*BEHIND/(FOCAL*zoom);
        let previous=-1;
        for(const pose of poses) {
            const pair=placePair(course,pose.index);
            const sheets=new Map(['piste',...pair.map(p=>p.page)].map(k=>[k,required(pages.get(k))]));
            const subjects=course.places.filter(p=>pair.includes(p)).flatMap(place=>{
                const sheet=required(pages.get(place.page));
                return billboards(track,course,place,sheet).map(item=>({item,sheet,place}));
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
                    while(batches[next]?.page==='piste' || batches[next]?.depth===2) next++;
                    const batch=required(batches[next++]),v=batch.vertices,{w:sw,h:sh}=sheet.meta.size;
                    const dx=(required(v[8])-required(v[0]))/((required(v[10])-required(v[2]))*sw);
                    const dy=(required(v[5])-required(v[1]))/((required(v[7])-required(v[3]))*sh);
                    const x=required(v[0])+(f.x+f.w/2-required(v[2])*sw)*dx;
                    const foot=required(v[1])+(f.y+f.h-.5-required(v[3])*sh)*dy;
                    if(batch.page!==place.page || Math.abs((batch.alpha ?? 1)-Math.min(1,(100-distance)/20))>1e-8 || Math.abs(batch.depth-3-100/(1+p.depth))>1e-8)
                        throw new Error([name,pose.index,degrees,batch.depth].join(' '));
                    error=Math.max(error,Math.abs(x-p.x),Math.abs(y-foot),Math.abs(w-dx*(f.w-1)),Math.abs(h-dy*(f.h-1)));
                    checked++;
                }
            }
        }
    }
    console.log({level,positions:poses.length,checked,error});
    expect(checked).toBeGreaterThan(10000);
    expect(error).toBeLessThan(.5);
},120000);

test.each([0,2,23,28])('walls keep the atlas aspect, miss each other and clear every lane on course %i',level=>{
    const track=new Engine(level,28).track,course=required(tours[level]);
    const houses=street(track,course);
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
        const yaw=required(course.lots?.[site[0]])[3];
        if(!course.landmarks?.includes(site[1])) {
            expect(yaw).toBeGreaterThanOrEqual(40);
            expect(yaw).toBeLessThanOrEqual(55);
        }
        expect(height).toBeLessThanOrEqual(39);
        const edges=[{a,b},{a:corner,b:end}];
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

test.each([[0,360],[0,1212],[2,360],[2,1212],[23,360],[23,1212],[28,360],[28,1212]] as const)(
    'the horizon of course %i scrolls against the steering through a full turn at %i units wide',(level,width)=>{
        const track=new Engine(level,28).track,course=required(tours[level]);
        const sheets=new Map([['piste',atlas('piste',course.folder)]]);
        const sky=(angle:number)=>{
            const {vertices:v}=required(tourBatches(track,course,sheets,{...at(track,0),angle},0,width,0,false)[0]);
            const corners=[];
            for(let i=0;i<v.length;i+=4) corners.push({x:required(v[i]),u:required(v[i+2])});
            return corners;
        };
        const span=width<640 ? Math.max(width,296) : Math.max(width,1200),step=Math.PI/180;
        for(let degree=-200;degree<200;degree++) {
            const before=sky(degree*step),after=sky((degree+1)*step);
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
    });

test.each([0,2,23,28])('the sky of course %i fills the largest phones within twice its pixels',level=>{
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

test.each([0,2,23,28])('standing paintings stay within twice their pixels during a driven lap of course %i',level=>{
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
                    largest=Math.max(largest,(r-l)*physical/((U-u)*w*kept),(b-t)*physical/((bottom-top)*h*kept));
                }
            }
        }
    }
    expect(seen).toBeGreaterThan(100);
    expect(largest).toBeLessThanOrEqual(2.01);
},30000);
