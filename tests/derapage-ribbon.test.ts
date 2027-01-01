import { flightDrift, ribbonHorizon, ribbonShift } from '../src/games/derapage/ribbon';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { layout, station, tours } from '../src/games/derapage/places';
import { meadowScenery } from '../src/games/derapage/scenery';
import { groundField } from '../src/games/derapage/ground3d';
import { billboards, tourBatches } from '../src/games/derapage/tour-view';
import { projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(6,28).track,course=required(tours[6]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/rubans/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' || page==='lieu5' ? 1 : .68;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the lake panorama follows the heading through a full turn at %i',cols=>{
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
        expect(centre).toBeCloseTo((.15+i/360)%1,4);
        expect(edge).toBeCloseTo(180+width/2,6);
    }
});

test.each([390,844])('wind, framing and physical scenery around the hills at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows,zoom=rows*3/640;
    const eye=(i:number)=>({...camera(i),shift:ribbonShift(i,width)});
    const view=(i:number,frame=0,reduced=false)=>{
        tourCamera(width,course.camera,ribbonHorizon(i,width));
        return tourBatches(track,course,pages,eye(i),station(track,i),width,frame,reduced,zoom);
    };
    expect(track.trees).toHaveLength(46);
    expect(track.walls.filter(Boolean)).toHaveLength(24);
    expect(course.places.map(place=>place.start)).toEqual([0,21,36,45,63,74]);
    expect(layout(track,course).size).toBe(62);
    const signs=meadowScenery(track).filter(s=>s.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[166,false],[356,false]]);
    for(const [j,i] of [26,61].entries()) {
        view(i);
        const point=required(projectPoint(required(signs[j]),eye(i)) ?? undefined);
        expect(point.y).toBeLessThan(410);
        expect(Math.abs(point.x-180)+3.5*point.scale).toBeLessThan(width*.37);
    }
    const fronts=new Set(),ends=new Set();
    let peak=0;
    for(let i=0;i<96;i++) for(const b of view(i)) {
        if(b.depth<5 || b.plane) expect(b.alpha ?? 1).toBe(1);
        if(!b.plane) continue;
        (b.plane.wall ? ends : fronts).add(b.plane.site[1]);
        const sheet=required(pages.get(b.page));
        const v=b.vertices;
        for(let j=0;j<v.length;j+=8) {
            const pixels=(required(v[j+5])-required(v[j+1]))*rows/640;
            const source=(required(v[j+7])-required(v[j+3]))*Math.floor(sheet.meta.size.h*required(sheet.resident));
            peak=Math.max(peak,pixels/source);
        }
    }
    expect(fronts.size).toBe(13);
    expect(ends).toEqual(fronts);
    expect(3*peak).toBeLessThan(cols===390 ? 9.67 : 25.88);
    const moving=[
        [7,'lieu1','moulinet'],[0,'lieu1','noeuds'],[17,'lieu2','signal1'],
        [29,'lieu3','lessive'],[32,'lieu3','signal2'],[48,'lieu4','carpe'],[84,'lieu6','mat'],
    ] as const;
    for(const [i,page,key] of moving) {
        const {frames,meta}=required(pages.get(page));
        const f=required(frames[key]).frame;
        const vertices=(frame:number)=>required(view(i,frame).find(b=>{
            if(b.page!==page || !b.vertices.length) return false;
            const x=required(b.vertices[2])*meta.size.w,y=required(b.vertices[3])*meta.size.h;
            return x>=f.x && y>=f.y && x<f.x+f.w && y<f.y+f.h;
        })).vertices;
        expect(vertices(0),key).not.toEqual(vertices(33));
    }
    for(const i of [0,7,17,29,40,48,66,84]) {
        expect(view(i,0,true)).toEqual(view(i,33,true));
    }
    const flight=(i:number,frame=0)=>required(view(i,frame).find(b=>b.page==='lieu5' && b.depth>35)).vertices;
    expect(flight(66,20)).not.toEqual(flight(66));
    for(const [i,share,narrow,wide] of [
        [65,-.375,170.98,61.06],[66,0,180,180],[68,.25,187.83,271.80],[70,.5,196.71,319.44],
    ] as const) {
        const v=flight(i);
        expect(flightDrift(i)).toBeCloseTo(share,6);
        const centre=(required(v[0])+required(v[8]))/2;
        expect(centre).toBeCloseTo(cols===390 ? narrow : wide,1);
    }
});

test('the stream leaves a dry bank around all stumps and animal groups',()=>{
    const field=groundField(track,1024,true,course);
    const animals=course.places.flatMap(place=>billboards(track,course,place,required(pages.get(place.page)),true))
        .filter(item=>item.second);
    expect(animals).toHaveLength(18);
    const feet=[...track.trees,...animals.map(item=>({...item.world,radius:item.width/2}))];
    let wet=0;
    for(let i=0;i<field.size*field.size;i++) {
        const col=i%field.size,row=Math.floor(i/field.size);
        const mark=4*((row>>2)*field.markSize+(col>>2));
        if(!required(field.mark[mark+1])) continue;
        const d=(required(field.data[4*i])/127.5-1)*40;
        // The two grass samples shift the stream by at most 1.8 units.
        if(d<20.7 || d>28.5) continue;
        wet++;
        const x=field.x+(col+.5)*field.extent/field.size;
        const y=field.y+(row+.5)*field.extent/field.size;
        for(const foot of feet) if(Math.hypot(foot.x-x,foot.y-y)<=foot.radius)
            throw new Error('Wet foot at '+String(foot.x)+', '+String(foot.y));
    }
    expect(wet).toBeGreaterThan(1000);
});

test.each([390,844])('whole flock from the ravine to the meadow at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows;
    const sheet=required(pages.get('lieu5')),f=required(sheet.frames.vol).frame;
    let length=0,previous=0;
    const singles:number[]=[];
    for(let i=0;i<96;i++) {
        tourCamera(width,course.camera,ribbonHorizon(i,width));
        const eye={...camera(i),shift:ribbonShift(i,width)};
        const batches=tourBatches(track,course,pages,eye,station(track,i),width,36,false,rows*3/640);
        const flight=batches.find(b=>b.page==='lieu5' && b.vertices.length &&
            Math.abs(required(b.vertices[2])*sheet.meta.size.w-f.x-.5)<.1 &&
            Math.abs(required(b.vertices[3])*sheet.meta.size.h-f.y-.5)<.1);
        if(batches.some(b=>b.page==='lieu5' && b.vertices.length &&
            Math.abs(required(b.vertices[3])*sheet.meta.size.h-f.y-283.5)<.1)) singles.push(i);
        const height=flight ? required(flight.vertices[5])-required(flight.vertices[1]) : 0;
        expect(Math.abs(height-previous)).toBeLessThan(24);
        previous=height;
        if(i>=48 && i<=77) expect(height).toBeGreaterThanOrEqual(30);
        if(!flight) continue;
        const v=flight.vertices;
        expect(flight.alpha ?? 1).toBe(1);
        expect(required(v[10])*sheet.meta.size.w).toBeCloseTo(f.x+f.w-.5,5);
        expect(required(v[7])*sheet.meta.size.h).toBeCloseTo(f.y+f.h-.5,5);
        expect(required(v[5])).toBeLessThan(ribbonHorizon(i,width)+29);
        expect.soft(required(v[0])).toBeGreaterThan(180-width/2);
        expect.soft(required(v[8])).toBeLessThan(180+width/2);
        expect(required(v[1])).toBeGreaterThanOrEqual(cols===390 ? 111 : 82);
        if(required(v[5])-required(v[1])>=30 && required(v[0])>180-width/2 && required(v[8])<180+width/2)
            length+=required(track.distances[i+1])-required(track.distances[i]);
    }
    expect(singles).toEqual(expect.arrayContaining([8,28,44,86]));
    console.log({cols,percent:100*length/track.length});
    expect(length/track.length).toBeGreaterThan(.30);
});
