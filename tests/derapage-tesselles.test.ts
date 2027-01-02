import { createHash } from 'node:crypto';
import { alphaMask } from './derapage-alpha';
import { regateShift } from '../src/games/derapage/regate';
import { spisShift } from '../src/games/derapage/spis';
import { playerScale } from '../src/games/derapage/meadow';
import { waterAt } from '../src/games/derapage/harbour';
import { lifting, port } from '../src/games/derapage/tesselles-view';
import { tessellesShift } from '../src/games/derapage/tesselles';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { groundField } from '../src/games/derapage/ground3d';
import { residentScale, type Atlas } from '../src/games/derapage/meadow-atlas';
import { station, tours } from '../src/games/derapage/places';
import { meadowScenery } from '../src/games/derapage/scenery';
import { billboards, ribbons, tourBatches } from '../src/games/derapage/tour-view';
import { BEHIND, FOCAL, projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(15,28).track,course=required(tours[15]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/tesselles/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' ? 1 : residentScale(course,page);
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the tesselles panorama follows the heading through a full turn at %i',cols=>{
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
        expect(centre).toBeCloseTo((.41+i/360)%1,4);
        expect(edge).toBeCloseTo(180+width/2,6);
    }
});

test('the tiled banks follow the collision map',()=>{
    expect(track.boosts.map(p=>p.index)).toEqual([14,40,66,84]);
    expect(track.walls.filter(Boolean)).toHaveLength(40);
    expect(track.trees).toHaveLength(48);
    const animals=course.places.flatMap(place=>billboards(track,course,place,required(pages.get(place.page)),true))
        .filter(item=>item.second);
    expect(animals).toHaveLength(18);
});

test.each([390,844])('all three signs clear the controls on the quay at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    const signs=meadowScenery(track).filter(s=>s.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[116,false],[248,false],[426,false]]);
    for(const [j,i] of [13,45,82].entries()) {
        const eye={...camera(i),shift:tessellesShift(i,width)};
        const p=required(projectPoint(required(signs[j]),eye) ?? undefined);
        expect(p.y).toBeLessThan(410);
        expect(Math.abs(p.x-180)+3.5*p.scale).toBeLessThan(width*.37);
    }
});

test.each([390,844])('the three cranes enter small, move slowly and stop in reduced motion at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows,zoom=rows*3/640;
    tourCamera(width,course.camera);
    const eye={...camera(57),shift:tessellesShift(57,width)};
    const sheet=required(pages.get('piste'));
    const arms=lifting(track,eye,0).filter(c=>c.arm);
    expect(arms.map(c=>c.name)).toEqual(['brasTurquoise','brasCorail','brasCitron']);
    for(const arm of arms) {
        const {w,h}=required(sheet.frames[arm.name]).frame;
        const far={...eye,x:eye.x-(179-arm.depth)*Math.cos(eye.angle),y:eye.y-(179-arm.depth)*Math.sin(eye.angle)};
        const first=required(lifting(track,far,0).find(a=>a.name===arm.name));
        expect(first.column(0,w,h,zoom).h*rows/640).toBeLessThan(24);
        const tip=arm.column(1,w,h,zoom);
        const next=required(lifting(track,eye,1).find(a=>a.name===arm.name)).column(1,w,h,zoom);
        expect(Math.hypot(next.x-tip.x,next.y-tip.y)).toBeGreaterThan(.01);
        expect(Math.hypot(next.x-tip.x,next.y-tip.y)).toBeLessThan(16);
    }
    const scene=(frame:number,reduced:boolean)=>tourBatches(track,course,pages,eye,station(track,57),width,frame,reduced,zoom)
        .filter(b=>arms.some(a=>b.depth===3+100/(1+a.depth)) && b.page==='piste');
    expect(scene(0,true).length).toBeGreaterThanOrEqual(6);
    expect(scene(60,true)).toEqual(scene(0,true));
    expect(scene(60,false)).not.toEqual(scene(0,false));
});

test.each([390,844])('dry cargo and floating plants at all 96 stations at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    groundField(track,1024,true,course);
    const seen=new Set<string>();
    for(let i=0;i<96;i++) {
        const eye={...camera(i),shift:tessellesShift(i,width)};
        for(const item of port(track,eye,width)) {
            seen.add(item.name);
            expect(item.pond).toBe(waterAt(track,item));
            if(item.page!=='piste' && !item.name.startsWith('touffe')) expect(item.pond).toBe(false);
        }
    }
    expect(seen.size).toBeGreaterThan(18);
});

test.each([12,13,15,16,18])('open quay %i has spaced posts on paving with a continuous rope',level=>{
    const route=new Engine(level,28).track,tour=required(tours[level]);
    const cols=844,rows=390,width=cols*640/rows;
    tourCamera(width,tour.camera);
    const open=ribbons(route,tour,2.565).filter(b=>b.name===tour.border?.open);
    const signatures:Record<number,string>={
        12:'6e4f45a5afc5ed25b21b987a15e98e77bce3c2bd6bb11a773347569d40eb9763',
        13:'7daf9baab3012d80a408e50c992f568fafae76bacef28bcaa7ba253549dc4f8e',
        18:'33ef1acdc7888e83260ecbb0aea72431e2ddf2130d61dcfa9f3dd22280c113ed',
        16:'c9344bf31fa7774459d35aaf3ca6db65dd9485f401f4ace5997c9300a911ed06',
        15:'f55edc0beade676886f1ae03035c3f805985945a606b1b8480f9bf4cf41c5802',
    };
    const mesh=open.map(b=>b.columns.map(p=>[p.x,p.y,p.rope,!!p.post].map(v=>
        typeof v==='number' ? Math.round(1e4*v) : v)));
    expect(createHash('sha256').update(JSON.stringify(mesh)).digest('hex')).toBe(signatures[level]);
    const posts=open.flatMap(strip=>strip.columns.filter(p=>p.post));
    expect(posts.length).toBeGreaterThanOrEqual(50);
    let gap=Infinity;
    for(const [i,p] of posts.entries()) {
        for(const q of posts.slice(i+1)) gap=Math.min(gap,Math.hypot(p.x-q.x,p.y-q.y));
    }
    expect(gap).toBeGreaterThanOrEqual(4*1.92);
    for(const strip of open) {
        expect(strip.columns.every(p=>Number.isFinite(p.rope))).toBe(true);
        for(const [j,p] of strip.columns.entries()) {
            if(!p.post) continue;
            const a=required(strip.landing?.[j]);
            expect(Math.hypot(a.x+a.dx-p.x,a.y+a.dy-p.y)).toBeLessThan(.001);
            expect(a.reach).toBeGreaterThanOrEqual(2);
        }
    }
    const sheets=new Map(['piste',...tour.places.map(place=>place.page)].map(page=>
        [page,JSON.parse(readFileSync('public/derapage/'+tour.folder+'/'+page+'.json','utf8')) as Atlas]));
    const sheet=required(sheets.get('piste')),f=required(sheet.frames.ouvert).frame;
    const heights=[];
    for(const [i,p] of route.points.entries()) {
        const q=required(route.points[(i+1)%96]);
        const eye={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const scene=tourBatches(route,tour,sheets,eye,station(route,i),width,0,false,3*rows/640,2.565);
        for(const b of scene) {
            if(b.page!=='piste' || !b.edgeDepths) continue;
            const v=b.vertices;
            for(let k=0;k<v.length;k+=16) {
                const x=required(v[k+2])*sheet.meta.size.w,y=required(v[k+3])*sheet.meta.size.h;
                if(x<f.x || x>=f.x+f.w || y<f.y || y>=f.y+f.h) continue;
                if(required(b.edgeDepths[k/8])>16 || required(v[k+5])>640) continue;
                heights.push((required(v[k+5])-required(v[k+1]))*rows/640);
            }
        }
    }
    console.log({level,posts:posts.length,gap,height:Math.min(...heights)});
    expect(heights.length).toBeGreaterThan(20);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(24);
});

test.each([390,844])('one striped stall and one of each floral motif per view at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    groundField(track,1024,true,course);
    let peak=0;
    for(let i=0;i<96;i++) {
        const eye={...camera(i),shift:tessellesShift(i,width)};
        const keys=Array.from(port(track,eye,width),p=>['stand','etal'].includes(p.name) ? 'stall' : p.name)
            .filter(k=>/^(stall|brin|ponton|touffe)/.test(k));
        for(const key of keys) peak=Math.max(peak,keys.filter(k=>k===key).length);
    }
    expect(peak).toBe(1);
});

test.each([390,844])('quay cargo and market halls never hang above the sea at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows;
    tourCamera(width,course.camera);
    groundField(track,1024,true,course);
    const sheet=required(pages.get('piste'));
    const stone=required(sheet.frames.galets).frame,wood=required(sheet.frames.lattes).frame;
    let walls=0,piers=0;
    const planters=new Set<number>();
    const floating=new Set<string>();
    for(let i=0;i<96;i++) {
        const eye={...camera(i),shift:tessellesShift(i,width)};
        const scene=tourBatches(track,course,pages,eye,station(track,i),width,0,false,3*rows/640);
        const matches=(b:typeof scene[number],f:typeof stone)=>{
            if(b.page!=='piste' || !b.indices.length || b.rail) return false;
            const x=required(b.vertices[2])*sheet.meta.size.w,y=required(b.vertices[3])*sheet.meta.size.h;
            return x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h;
        };
        const decks=scene.filter(b=>matches(b,wood));
        for(const [j,tree] of track.trees.entries()) {
            const p=projectPoint(tree,eye);
            if(!p || p.y>640 || Math.abs(p.x-180)>width/2 || !waterAt(track,tree)) continue;
            expect(decks.some(deck=>deck.depth===3+100/(1.04+p.depth))).toBe(true);
            planters.add(j);
        }
        const bases=scene.filter(b=>matches(b,stone));
        for(const wall of scene) {
            if(!wall.plane || !wall.indices.length) continue;
            const z=wall.plane.z;
            if(!z.some(d=>d>15)) continue;
            expect(bases.some(base=>base.depth===wall.depth),String(i)).toBe(true);
            walls++;
        }
        for(const item of port(track,eye,width)) {
            if(item.pond) {
                expect(item.name).toMatch(/^(chalutier[01]|balise|embruns|ponton[0-3])$/);
                floating.add(item.name);
                continue;
            }
            if(item.page==='piste') continue;
            const p=required(projectPoint(item,eye) ?? undefined);
            if(p.y>640) continue; // Only the crown is in frame.
            const b=scene.find(b=>b.page===item.page && b.depth===3+100/(1+p.depth) && b.vertices.length===16);
            if(!b) continue;
            const span=required(b.vertices[8])-required(b.vertices[0]);
            for(const sign of [-1,0,1]) {
                const d=sign*span/(2*p.scale);
                if(!waterAt(track,{x:item.x-d*Math.sin(eye.angle),y:item.y+d*Math.cos(eye.angle)})) continue;
                expect(decks.some(deck=>deck.depth===3+100/(1.04+p.depth)),item.name).toBe(true);
                piers++;
            }
        }
    }
    console.log({cols,walls,piers,planters:planters.size});
    expect(planters.size).toBe(48);
    expect(walls).toBeGreaterThan(50);
    expect(piers).toBeGreaterThan(10);
    expect(floating).toEqual(new Set(['balise','embruns','chalutier0','chalutier1','ponton0','ponton1','ponton2','ponton3']));
},30000);

test.each([12,13,15])('mooring spans on %i terminate on iron heads and carry twisted strands',level=>{
    const route=new Engine(level,28).track,tour=required(tours[level]);
    const pages=new Map(['piste',...tour.places.map(place=>place.page)].map(page=>
        [page,JSON.parse(readFileSync('public/derapage/'+tour.folder+'/'+page+'.json','utf8')) as Atlas]));
    const sheet=required(pages.get('piste'));
    const line=required(sheet.frames.ligne).frame,iron=required(sheet.frames.ouvert).frame;
    const mask=alphaMask('public/derapage/'+tour.folder+'/piste.webp');
    const shift=level===12 ? regateShift : level===13 ? spisShift : tessellesShift;
    const key=(a:number,h:number)=>a.toFixed(3)+','+h.toFixed(3);
    const headsPerBase=new Set<number>();
    for(const cols of [390,844]) {
        const rows=1234-cols,width=cols*640/rows,zoom=3*rows/640;
        tourCamera(width,tour.camera);
        const half=220*playerScale(cols*3,rows*3,3)*BEHIND/(FOCAL*zoom);
        const strips=ribbons(route,tour,half,width<640);
        let loose=0,touches=0,misses=0,length=0,sum=0,squares=0;
        for(const [j,strip] of strips.entries()) {
            if(strip.name!==tour.border?.open) continue;
            for(const sign of [-1,1]) {
                const next=strips[j+sign]?.side===strip.side ? strips[j+sign] :
                    strips.filter(other=>other.side===strip.side).at(sign<0 ? -1 : 0);
                if(next?.side===strip.side && next.name===strip.name) continue;
                if(!required(strip.columns.at(sign<0 ? 0 : -1)).post) loose++;
            }
        }
        for(const [i,p] of route.points.entries()) {
            const q=required(route.points[(i+1)%96]);
            const eye={...p,shift:shift(i,width),angle:Math.atan2(q.y-p.y,q.x-p.x)};
            const scene=tourBatches(route,tour,pages,eye,station(route,i),width,0,false,zoom,half);
            const knots=new Set<string>(),heads:string[]=[];
            const cords=new Map<string,{x:number;y:number;X:number;Y:number;h:number;H:number;light:number}[]>();
            for(const b of scene) {
                if(b.page!=='piste' || !b.edgeDepths || (b.alpha ?? 1)<1) continue;
                const v=b.vertices;
                for(let k=0;k<v.length;k+=16) {
                    const x=required(v[k+2])*sheet.meta.size.w,y=required(v[k+3])*sheet.meta.size.h;
                    const inside=(f:typeof line)=>x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h;
                    const l=required(v[k]),r=required(v[k+8]),top=required(v[k+1]),bottom=required(v[k+5]);
                    if(inside(iron) && Math.abs((l+r)/2-180)<width/2-2 && bottom<640 && top>0) {
                        const row=iron.y+Math.floor(.18*iron.h);
                        const end=required(v[k+10])*sheet.meta.size.w;
                        const solid=(u:number)=>required(mask[row*sheet.meta.size.w+u])>=128;
                        let runs=0;
                        for(let u=Math.floor(x);u<end;u++) if(solid(u) && (u===Math.floor(x) || !solid(u-1))) runs++;
                        headsPerBase.add(runs);
                        if(!solid(Math.floor((x+end)/2))) misses++;
                        heads.push(key((l+r)/2,top+.18*(bottom-top)));
                    }
                    if(!inside(line)) continue;
                    const Y=required(v[k+9]),H=required(v[k+13])-Y;
                    const start=key(l,top),bands=cords.get(start) ?? [];
                    bands.push({x:l,y:top,X:r,Y,h:bottom-top,H,light:b.light ?? 1});
                    cords.set(start,bands);
                }
            }
            // Sample the projected centreline, counting only the visible
            // strand at each point. Neutral grey isolates the twist from grain.
            for(const bands of cords.values()) {
                const core=required(bands[0]);
                knots.add(key(core.x,core.y+core.h/2));
                knots.add(key(core.X,core.Y+core.H/2));
                if(Math.abs(core.X-core.x)*zoom<4) continue;
                if(Math.max(Math.abs(core.x-180),Math.abs(core.X-180))>=width/2 ||
                    Math.max(core.y+core.h,core.Y+core.H)>640) continue;
                let low=255,high=0;
                for(let n=0;n<12;n++) {
                    const t=(n+.5)/12;
                    const y=(1-t)*(core.y+core.h/2)+t*(core.Y+core.H/2);
                    let light=core.light;
                    for(const b of bands.slice(1)) {
                        const u=t*(core.X-core.x)/(b.X-b.x);
                        const top=b.y+u*(b.Y-b.y);
                        if(u>=0 && u<=1 && y>=top && y<=top+b.h+u*(b.H-b.h)) light=b.light;
                    }
                    low=Math.min(low,light*225);
                    high=Math.max(high,light*225);
                    length++;
                    sum+=light*225;
                    squares+=(light*225)**2;
                }
                if(high-low<60) misses++;
            }
            for(const head of heads) {
                if(knots.has(head)) touches++;
                else misses++;
            }
        }
        const variance=squares/length-(sum/length)**2;
        console.log({level,cols,variance,loose,touches,misses});
        expect.soft(headsPerBase).toEqual(new Set([1]));
        expect.soft(variance).toBeGreaterThan(900);
        expect.soft(loose).toBe(0);
        expect.soft(touches).toBeGreaterThan(50);
        expect.soft(misses).toBe(0);
    }
});
