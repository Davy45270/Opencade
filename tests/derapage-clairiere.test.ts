import { meadowScenery } from '../src/games/derapage/scenery';
import { alphaMask } from './derapage-alpha';
import { Ground3d, groundField } from '../src/games/derapage/ground3d';
import { autumnGroves as groves } from '../src/games/derapage/clairiere-view';
import { street } from '../src/games/derapage/street';
import { clairiereShift } from '../src/games/derapage/clairiere';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { placePair, station, tours } from '../src/games/derapage/places';
import { billboards, ribbons, tourBatches } from '../src/games/derapage/tour-view';
import { projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(18,28).track,course=required(tours[18]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/clairiere/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : page==='lieu4' ? .95 : .75;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the clairiere panorama follows the heading through a full turn at %i',cols=>{
    const width=cols*640/(1234-cols),zoom=(1234-cols)*3/640;
    tourCamera(width,course.camera);
    const sky=new Map([['piste',required(pages.get('piste'))]]);
    for(let i=0;i<=360;i++) {
        const heading={...camera(i%96),angle:i*Math.PI/180};
        const panel=(s:number)=>required(tourBatches(track,course,sky,heading,s,width,0,false,zoom)[0]).vertices;
        const v=panel(0);
        expect(panel(station(track,i%96))).toEqual(v);
        let edge=180-width/2,centre=NaN,last=NaN;
        for(let j=0;j<v.length;j+=16) {
            const x=required(v[j]),right=required(v[j+8]);
            const u=(required(v[j+2])*2048-2.5)/2043,U=(required(v[j+10])*2048-2.5)/2043;
            if(Math.abs(x-edge)>1e-6 || U<=u || (j && Math.abs(last-u-Math.round(last-u))>1e-6))
                throw new Error('Panorama joint at '+String(i));
            if(x<=180 && right>180) centre=u+(U-u)*(180-x)/(right-x);
            edge=right;
            last=U;
        }
        expect(centre).toBeCloseTo((.279+i/360)%1,4);
        expect(edge).toBeCloseTo(180+width/2,6);
    }
});

test('the banks support every foot, flower tub and timber return',()=>{
    const field=groundField(track,1024,true,course);
    const material=({x,y}:{x:number;y:number})=>{
        const address=(d:number)=>Math.min(field.markSize-1,Math.max(0,Math.floor(d*field.markSize/field.extent)));
        const i=address(x-field.x),j=address(y-field.y);
        return required(field.mark[(i+j*field.markSize)*4+1]);
    };
    for(const portrait of [true,false]) {
        const houses=street(track,course,portrait);
        expect(houses).toHaveLength(18);
        for(const {a,b,corner,end} of houses) for(const front of [a,b]) for(let i=0;i<=10;i++) {
            const x=front.x+(end.x-corner.x)*i/10,y=front.y+(end.y-corner.y)*i/10;
            expect(material({x,y})).toBeLessThan(181);
        }
        const all=course.places.flatMap(place=>billboards(track,course,place,required(pages.get(place.page)),portrait));
        expect(new Set(all.map(item=>item.pose)).size).toBe(all.length);
        for(const item of all) expect(material(item.world),item.pose).toBeLessThan(181);
    }
    for(const p of [...track.trees,...groves(track)]) expect(material(p)).toBeLessThan(181);
});

test('neighbouring clumps use different drawings around the entire loop',()=>{
    const plants=groves(track);
    let distance=Infinity;
    for(const [i,p] of plants.entries()) for(let j=0;j<i;j++) {
        const q=required(plants[j]);
        if(p.name!=='herbe' && p.name===q.name) distance=Math.min(distance,Math.hypot(p.x-q.x,p.y-q.y));
    }
    expect(plants.length).toBeLessThanOrEqual(24);
    expect(plants.some(p=>p.name==='massif3')).toBe(true);
    expect(plants.some(p=>p.name==='herbe' || p.name.startsWith('brin'))).toBe(false);
    expect(distance).toBeGreaterThan(3);
});

test.each([390,844])('clairiere houses, botanical silhouettes and flower beds at all 96 stations at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows;
    tourCamera(width,course.camera);
    const borders=new Map<string,number>();
    for(const place of course.places) {
        const sheet=required(pages.get(place.page)),stride=sheet.meta.size.w;
        const alpha=alphaMask('public/derapage/clairiere/'+place.page+'.webp');
        for(const [name,{frame:f}] of Object.entries(sheet.frames)) {
            if(!course.landmarks?.includes(name) && !/^(arbre|rive)/.test(name)) continue;
            let peak=0;
            // The packed art has up to two transparent guard texels.
            for(const x of [0,1,2,f.w-3,f.w-2,f.w-1]) {
                let length=0;
                for(let y=0;y<f.h;y++) {
                    length=alpha[(f.y+y)*stride+f.x+x]===255 ? length+1 : 0;
                    peak=Math.max(peak,length);
                }
            }
            borders.set(name,peak/f.h);
        }
    }
    const seen=new Set<string>(),fronts=new Set<string>();
    let overlap=0,repeat=0,edge=0,flowers=0;
    for(let i=0;i<96;i++) {
        const eye={...camera(i),shift:clairiereShift(i,width)};
        const active=new Map([['piste',required(pages.get('piste'))]]);
        for(const {page} of placePair(course,i)) active.set(page,required(pages.get(page)));
        const scene=tourBatches(track,course,active,eye,station(track,i),width,0,false,3*rows/640);
        const houses=new Map<string,{lo:number;hi:number}>(),plants=new Set<string>();
        for(const b of scene) {
            const v=b.vertices,site=b.plane?.site ?? b.roofSite;
            if(site) {
                if(b.plane && !b.plane.wall) fronts.add(site[1]);
                const span=houses.get(site[1]) ?? {lo:Infinity,hi:-Infinity};
                for(let k=0;k<v.length;k+=4) {
                    span.lo=Math.min(span.lo,required(v[k]));
                    span.hi=Math.max(span.hi,required(v[k]));
                }
                houses.set(site[1],span);
                continue;
            }
            if(!v.length || b.depth<=3 || b.rockDepths || b.edgeDepths || b.floorDepths) continue;
            const sheet=required(pages.get(b.page)),{w,h}=sheet.meta.size;
            const u=required(v[2])*w,y=required(v[3])*h;
            const key=Object.entries(sheet.frames).find(([, {frame:f}])=>u>=f.x && y>=f.y && u<f.x+f.w && y<f.y+f.h);
            if(!key) continue;
            const [name,{frame:f}]=key;
            if(/^(brin|ilot|touffe)/.test(name)) {
                if(plants.has(name)) repeat++;
                plants.add(name);
                flowers++;
            }
            if(!borders.has(name)) continue;
            const height=(required(v[5])-required(v[1]))*(f.h-1)/((required(v[7])-required(v[3]))*h);
            edge=Math.max(edge,height*rows/640*required(borders.get(name)));
            seen.add(name);
        }
        let right=-Infinity;
        for(const span of [...houses.values()].sort((a,b)=>a.lo-b.lo)) {
            if(span.lo<right) { overlap++; break; }
            right=span.hi;
        }
    }
    console.log({cols,overlap,repeat,edge,flowers});
    expect.soft(fronts.size).toBe(18);
    expect.soft(overlap).toBe(0);
    expect.soft(repeat).toBe(0);
    expect.soft(flowers).toBeGreaterThan(96);
    expect.soft(edge).toBeLessThanOrEqual(24);
    for(const name of required(course.landmarks)) expect(seen.has(name),name).toBe(true);
},60000);

test.each([390,844])('clairiere terrain begins above every visible foot at all 96 stations at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows,height=tourCamera(width,course.camera);
    let top=Infinity;
    const add={shader:()=>({
        setOrigin(){return this;},setDepth(){return this;},setSize(){return this;},setDisplaySize(){return this;},
        setPosition(_:number,y:number){top=y;return this;},setVisible(){return this;},
    })};
    const textures={exists:()=>false,addUint8Array:()=>{},get:()=>({get:()=>({
        cutX:0,cutY:0,cutWidth:32,cutHeight:32,source:{width:64,height:64},
    })})};
    const ground=new Ground3d({textures,add} as never);
    ground.ready(track,{bitume:[68,62,115],herbe:[99,159,14],vibreur:[241,146,146]},course);
    const feet=[...track.trees,...groves(track),...street(track,course,cols===390).flatMap(b=>[b.a,b.b,b.end]),
        ...course.places.flatMap(p=>billboards(track,course,p,required(pages.get(p.page)),cols===390).map(item=>item.world))];
    let floating=0;
    for(let i=0;i<96;i++) {
        const eye={...camera(i),shift:clairiereShift(i,width)};
        ground.draw(track,eye,{left:180-width/2,width,horizon:212,heightFocal:height*(cols===390 ? .425*width : 318),
            focal:cols===390 ? .425*width : 318,behind:cols===390 ? 13.6 : 10,zoom:rows*3/640,skyFade:0},
            {top:0,high:0,haze:0});
        for(const foot of feet) {
            const p=projectPoint(foot,eye);
            if(p && Math.abs(p.x-180)<width/2 && p.y<top) floating++;
        }
    }
    console.log({cols,top,floating});
    expect(floating).toBe(0);
},60000);

test.each([true,false])('clairiere lots separate all eighteen footprints in portrait %s',portrait=>{
    const lots=street(track,course,portrait).map(({a,b,corner,end,site})=>{
        const dx=end.x-corner.x,dy=end.y-corner.y;
        const vertices=[a,b,{x:a.x+dx,y:a.y+dy},{x:b.x+dx,y:b.y+dy}];
        return {vertices,axes:[[dx,dy],[b.x-a.x,b.y-a.y]] as const,name:site[1]};
    });
    // Separating axes of the two rectangles, including the outer eaves.
    for(const [i,a] of lots.entries()) for(const b of lots.slice(0,i)) {
        const clear=[...a.axes,...b.axes].some(([dx,dy])=>{
            const projection=(p:{x:number;y:number})=>p.x*dx+p.y*dy;
            const x=a.vertices.map(projection),y=b.vertices.map(projection);
            return Math.max(...x)<Math.min(...y) || Math.max(...y)<Math.min(...x);
        });
        expect.soft(clear,a.name+' / '+b.name).toBe(true);
    }
});


test.each([390,844])('the five warnings stay clear of both controls at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    const signs=meadowScenery(track).filter(s=>s.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[96,true],[142,false],[362,true],[400,false],[494,false]]);
    const points=cols===390 ? [19,29,69,77,88] : [20,29,70,78,90];
    for(const [j,i] of points.entries()) {
        const eye={...camera(i),shift:clairiereShift(i,width)};
        const p=required(projectPoint(required(signs[j]),eye) ?? undefined);
        expect(p.y).toBeLessThan(410);
        expect(Math.abs(p.x-180)+3.5*p.scale).toBeLessThan(width*.37);
    }
});

test.each([390,844])('the glazed roof grows above the mist and clears it at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows;
    tourCamera(width,course.camera);
    const sheet=required(pages.get('lieu4')),{w,h}=sheet.meta.size;
    const f=required(sheet.frames.vernisse).frame;
    const heights=[];
    for(let i=33;i<=42;i++) {
        const eye={...camera(i),shift:clairiereShift(i,width)};
        const scene=tourBatches(track,course,pages,eye,station(track,i),width,0,true,rows*3/640);
        const roof=required(scene.find(b=>{
            if(b.page!=='lieu4' || b.depth<=3 || b.plane) return false;
            const x=required(b.vertices[2])*w,y=required(b.vertices[3])*h;
            return x>=f.x && y>=f.y && x<f.x+f.w && y<f.y+f.h;
        }));
        expect(roof.alpha ?? 1).toBe(1);
        const ys=roof.vertices.filter((_,k)=>k%4===1);
        const height=Math.max(...ys)-Math.min(...ys);
        expect(height).toBeGreaterThanOrEqual((heights.at(-1) ?? 0)-.01);
        heights.push(height);
        if(i>=41) expect(height).toBeGreaterThan(cols===390 ? 197 : 226);
        const cloud=scene.find(b=>b.fog);
        if(i===42) expect(cloud).toBeUndefined();
        else {
            const fog=required(cloud);
            expect(fog.vertices[5]).toBe(319);
            expect(fog.depth).toBeGreaterThan(roof.depth);
            if(i===39) expect(required(fog.vertices[1])).toBeLessThan(65);
            if(i===41) expect(required(fog.vertices[1])).toBeGreaterThan(285);
        }
    }
    console.log({cols,heights});
});

test.each([390,844])('mist never slices a house vertically at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows;
    tourCamera(width,course.camera);
    let cut=0;
    // A wall can pass through a fog plane between two track samples.
    for(let i=0;i<96;i+=i>=32 && i<42 ? 1/16 : 1) {
        const j=Math.floor(i),a=camera(j),b=camera((j+1)%96);
        const eye={x:a.x+(b.x-a.x)*(i-j),y:a.y+(b.y-a.y)*(i-j),angle:a.angle,shift:clairiereShift(i,width)};
        const scene=tourBatches(track,course,pages,eye,station(track,i),width,0,false,3*rows/640);
        for(const fog of scene) if(fog.fog && (fog.alpha ?? 1)>.5) {
            const z=100/(fog.depth-3)-1;
            for(const b of scene) if(b.plane) {
                for(let j=0;j<b.vertices.length;j+=16) {
                    const a=required(b.plane.z[j/8]),d=required(b.plane.z[j/8+1]);
                    if((a-z)*(d-z)>=0) continue;
                    // Perspective projection of the wall's intersection with the cloud.
                    const u=(z-a)*d/((d-a)*z);
                    const at=(k:number)=>required(b.vertices[j+k])*(1-u)+required(b.vertices[j+k+8])*u;
                    if(Math.abs(at(0)-180)>width/2) continue;
                    const top=Math.max(0,at(1),required(fog.vertices[1]));
                    const base=Math.min(640,at(5),required(fog.vertices[5]));
                    cut=Math.max(cut,(base-top)*rows/640);
                }
            }
        }
    }
    console.log({cols,cut});
    expect(cut).toBeLessThanOrEqual(24);
});

test.each([390,844])('open stretches have a stone post at each end at %i',cols=>{
    const rails=ribbons(track,course,cols===390 ? 4.311 : 2.565,cols===390);
    const ends=new Map<string,{post:boolean;heights:number[]}>();
    for(const strip of rails) if(strip.landing) {
        for(const p of strip.columns) expect(required(p.rope)).toBeGreaterThan(0);
        for(const p of [required(strip.columns[0]),required(strip.columns.at(-1))]) {
            const key=[strip.side,p.x.toFixed(5),p.y.toFixed(5)].join('/');
            const joint=ends.get(key) ?? {post:false,heights:[]};
            joint.post ||= Boolean(p.post);
            joint.heights.push(required(p.rope));
            ends.set(key,joint);
        }
    }
    expect(ends.size).toBeGreaterThan(0);
    for(const {post,heights} of ends.values()) {
        expect(Math.max(...heights)-Math.min(...heights)).toBeLessThan(.001);
        if(heights.length===1) expect(post).toBe(true);
    }
});

test.each([390,844])('quiet banks and rolling mist at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows;
    tourCamera(width,course.camera);
    let panels=0,clumps=0,tiles=0,rails=0,shelves=Infinity;
    for(let i=0;i<96;i++) {
        const eye={...camera(i),shift:clairiereShift(i,width)};
        const scene=tourBatches(track,course,pages,eye,station(track,i),width,0,false,3*rows/640);
        let count=0,rowsInView=0;
        for(const b of scene) {
            if(b.depth<=3 || b.fog || b.plane || b.rail) continue;
            const sheet=required(pages.get(b.page)),{w,h}=sheet.meta.size;
            const v=b.vertices,x=required(v[2])*w,y=required(v[3])*h;
            const name=Object.entries(sheet.frames).find(([, {frame:f}])=>
                x>=f.x && y>=f.y && x<f.x+f.w && y<f.y+f.h)?.[0] ?? '';
            // Only the granary has a stone plinth. Repeated terracing at
            // the verge uses perspective columns, unlike the granary.
            if(name.startsWith('socle') && (name!=='socle3' || b.edgeDepths)) tiles++;
            if(b.edgeDepths && (name==='lattes' || name==='ligne')) rails++;
            if(name==='massif1' && b.edgeDepths) rowsInView++;
            else if(/^(massif|brin|touffe|herbe|rive|fleurs)/.test(name)) count++;
        }
        panels=Math.max(panels,count+rowsInView);
        clumps=Math.max(clumps,count);
        if(i>=36 && i<=39) {
            const clouds=scene.filter(b=>b.fog && (b.alpha ?? 1)>.55 &&
                required(b.vertices[5])-required(b.vertices[1])>=55);
            shelves=Math.min(shelves,new Set(clouds.map(b=>b.depth)).size);
        }
    }
    console.log({cols,panels,clumps,tiles,shelves});
    expect.soft(tiles).toBe(0);
    expect.soft(rails).toBe(0);
    expect.soft(panels).toBeLessThanOrEqual(72);
    expect.soft(clumps).toBeLessThanOrEqual(12);
    expect(shelves).toBeGreaterThanOrEqual(2);
});
