import { alphaMask } from './derapage-alpha';
import { Ground3d, groundField } from '../src/games/derapage/ground3d';
import { gardenView, groves } from '../src/games/derapage/brumes-view';
import { street } from '../src/games/derapage/street';
import { brumesShift } from '../src/games/derapage/brumes';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { placePair, station, tours } from '../src/games/derapage/places';
import { meadowScenery } from '../src/games/derapage/scenery';
import { billboards, tourBatches } from '../src/games/derapage/tour-view';
import { projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(16,28).track,course=required(tours[16]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/brumes/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : page==='lieu2' ? .92 : page==='lieu4' ? .82 : .75;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the brumes panorama follows the heading through a full turn at %i',cols=>{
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
        expect(centre).toBeCloseTo((.671+i/360)%1,4);
        expect(edge).toBeCloseTo(180+width/2,6);
    }
});

test.each([390,844])('all five signs clear the controls in the bamboo garden at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    const signs=meadowScenery(track).filter(s=>s.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[62,true],[174,false],[426,false],[468,true],[506,false]]);
    for(const [j,i] of [12,25,61,81,79].entries()) {
        const eye={...camera(i),shift:brumesShift(i,width)};
        const p=required(projectPoint(required(signs[j]),eye) ?? undefined);
        expect(p.y).toBeLessThan(410);
        expect(Math.abs(p.x-180)+3.5*p.scale).toBeLessThan(width*.37);
    }
});

test('the six bamboo garden districts keep their gates, animals and engine obstacles',()=>{
    expect(course.places.map(p=>p.start)).toEqual([0,7,21,33,54,76]);
    expect(course.places.flatMap(p=>p.crossings.map(c=>c[0]))).toEqual([0,5,18,25,46,61,89]);
    expect(track.boosts.map(p=>p.index)).toEqual([19,43,59,73]);
    expect(track.walls.filter(Boolean)).toHaveLength(44);
    expect(track.trees).toHaveLength(92);
    const animals=course.places.map(place=>billboards(track,course,place,required(pages.get(place.page)),true)
        .filter(item=>item.second).map(item=>item.pose).sort());
    expect(animals).toEqual(['pandas','grues','roux','petits','danseurs','complices']
        .map(name=>[name+'1',name+'B1',name+'C1']));
});

test.each([390,844])('the pavilion carries the moving sun through the pass at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows;
    tourCamera(width,course.camera);
    for(const i of [75,76,77,78]) {
        const eye={...camera(i),shift:brumesShift(i,width)};
        const frame=(tick:number)=>tourBatches(track,course,pages,eye,station(track,i),width,tick,true,rows*3/640);
        const view=frame(0);
        const gate=required(view.find(b=>b.sun!==undefined && b.indices.length>0));
        expect(gate.sun).toBeCloseTo(i,5);
        expect(gate.page).toBe('lieu6');
        expect(frame(80)).toEqual(view);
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
        if(p.name===q.name) distance=Math.min(distance,Math.hypot(p.x-q.x,p.y-q.y));
    }
    expect(plants.length).toBeGreaterThan(1100);
    expect(distance).toBeGreaterThan(3);
});

test.each([390,844])('brumes houses, botanical silhouettes and flower beds at all 96 stations at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows;
    tourCamera(width,course.camera);
    const borders=new Map<string,number>();
    for(const place of course.places) {
        const sheet=required(pages.get(place.page)),stride=sheet.meta.size.w;
        const alpha=alphaMask('public/derapage/brumes/'+place.page+'.webp');
        for(const [name,{frame:f}] of Object.entries(sheet.frames)) {
            if(!course.landmarks?.includes(name) && !/^(bambou|rive)/.test(name)) continue;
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
        const eye={...camera(i),shift:brumesShift(i,width)};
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

test.each([390,844])('brumes terrain begins above every visible foot at all 96 stations at %i',cols=>{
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
        const eye={...camera(i),shift:brumesShift(i,width)};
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

test.each([true,false])('brumes lots separate all eighteen footprints in portrait %s',portrait=>{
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

test('the coral crossing has two uninterrupted bamboo shafts below the lanterns',()=>{
    const sheet=required(pages.get('lieu5')),f=required(sheet.frames.corail).frame;
    const alpha=alphaMask('public/derapage/brumes/lieu5.webp');
    for(const x of [26,260]) for(let y=50;y<138;y++)
        expect(alpha[(f.y+y)*sheet.meta.size.w+f.x+x]).toBe(255);
});

// Percentage of near plant drawings in each district, excluding the moss
// underneath the beds. The last column collects lilies and white flowers.
const families=[/^mousse/,/^(iris|brin1)/,/^(oyat|brin0)/,/^(azalee|brin2|ilot[023567])/,
    /^(fougere|fleurs)/,/^(canne|bambou)/,/^pilier/,/^(brin3|ilot[14])/];

test.each([390,844])('stones and planting by district over all 96 views at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    const districts=[
        [0,7,4,[29,26,4,7,0,28,0,7],[19,9,8,10,0,38,0,16]],
        [7,21,6,[25,47,13,5,0,1,0,9],[19,42,11,10,0,1,0,17]],
        [21,33,2,[14,1,41,32,0,0,0,12],[15,4,45,14,0,0,0,24]],
        [33,54,2,[0,0,19,68,8,1,0,4],[0,0,16,74,2,0,0,7]],
        [54,76,6,[4,0,5,11,40,28,1,10],[4,0,8,18,36,18,1,16]],
        [76,96,0,[27,0,3,4,0,56,3,7],[19,0,6,8,2,43,6,14]],
    ] as const;
    for(const [start,end,limit,portrait,landscape] of districts) {
        const counts=families.map(()=>0);
        let total=0;
        for(let i=start;i<end;i++) {
            const eye={...camera(i),shift:brumesShift(i,width)};
            const active=placePair(course,i).map(place=>place.page);
            const close=new Set<string>();
            let stones=0;
            for(const plant of gardenView(track,course,eye,width)) {
                const {name,page}=plant;
                if(page!=='piste' && !active.includes(page)) continue;
                if(name.startsWith('massif')) {
                    // The former wide drawings each contained a pair.
                    stones+=/^massif[12]$/.test(name) ? 2 : 1;
                    continue;
                }
                if(name==='herbe') continue;
                if((projectPoint(plant,eye)?.y ?? 0)>=365) {
                    expect(close.has(name),name+' at '+String(i)).toBe(false);
                    close.add(name);
                }
                if(!plant.near) continue;
                const family=families.findIndex(pattern=>pattern.test(name));
                counts[family]=required(counts[family])+1;
                total++;
            }
            expect.soft(stones,'station '+String(i)).toBeLessThanOrEqual(limit);
        }
        expect.soft(counts.map(n=>Math.round(100*n/total)),String(start)).toEqual(cols===390 ? portrait : landscape);
    }
});

test('each outcrop pairs a large rock with one smaller neighbour',()=>{
    const stones=groves(track).filter(p=>p.name.startsWith('massif'));
    expect(stones).toHaveLength(28);
    for(const stone of stones) {
        const neighbours=stones.filter(q=>q!==stone && Math.hypot(stone.x-q.x,stone.y-q.y)<4);
        expect(neighbours).toHaveLength(1);
        const other=required(neighbours[0]);
        expect(Math.max(stone.width,other.width)).toBeGreaterThan(2*Math.min(stone.width,other.width));
    }
});
