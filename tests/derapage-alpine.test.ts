import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { nearest } from '../src/engines/derapage/track';
import { alpineSky } from '../src/games/derapage/alpine-view';
import { groundField } from '../src/games/derapage/ground3d';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { layout, station, tours } from '../src/games/derapage/places';
import { tourBatches } from '../src/games/derapage/tour-view';
import { setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(27,28).track,course=required(tours[27]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/alpin/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : .755;
    return [page,sheet];
}));

test('course 27 uses the six original paintings in order',()=>{
    const hash=createHash('sha256');
    for(const place of course.places) hash.update(readFileSync('public/derapage/alpin/'+place.page+'.webp'));
    expect(hash.digest('hex')).toBe('701d5856fc8950d20962c91c00522011adaeb9871a7a55ebeb0fe7166138ea0e');
    for(const folder of ['alpin','gorges']) {
        const {frames}=JSON.parse(readFileSync('public/derapage/'+folder+'/piste.json','utf8')) as Atlas;
        expect(frames.panorama).toBeDefined();
        expect(frames.ciel).toBeUndefined();
    }
});

test('course 27 exposes the valley without moving the clouds at a fixed heading',()=>{
    const width=390*640/844,zoom=844*3/640;
    tourCamera(width,course.camera);
    const camera={...required(track.points[7]),angle:1.75};
    const views=[0,19,29,45,61,77].map(i=>station(track,i));
    expect(views.map(s=>Math.round(alpineSky(track,s,width,zoom).lip))).toEqual([324,332,340,348,356,364]);
    const sky=(s:number)=>tourBatches(track,course,pages,camera,s,width,0,false,zoom,4.311)
        .filter(b=>b.depth===.1).map(b=>b.vertices);
    const first=sky(0);
    expect(first.length).toBeGreaterThan(0);
    for(const s of views) expect(sky(s)).toEqual(first);
});

test('course 27 joins both mill channels and keeps the animals on dry land',()=>{
    const {mark,markSize,x,y,extent}=groundField(track,1024,true,course);
    const bank=(a:number,b:number)=>required(mark[4*(Math.floor((b-y)*markSize/extent)*markSize+Math.floor((a-x)*markSize/extent))+1]);
    for(const [a,b] of [[-52,-17],[13,-36],[50,39],[-14,35],[-105,40],[-125,33],[-139,26],[-126,13],[-118,6]] as const)
        expect(bank(a,b)).toBeGreaterThan(160);
    for(const place of course.places) for(const name of place.crowd) {
        const site=required([...place.left,...place.right].find(([,key])=>key===name));
        const foot=required(layout(track,course).get(site));
        expect(bank(foot.x,foot.y),name).toBeLessThan(128);
    }
    for(const [a,b] of [[-51,-24],[11,-44],[64,-12],[41,34],[-15,40],[-76,8]] as const)
        expect(bank(a,b)).toBeLessThan(128);
});

test.each([390,844])('course 27 alternates the mill wheel and freezes it with reduced motion at %i',cols=>{
    const rows=1234-cols,width=640*cols/rows;
    tourCamera(width,course.camera);
    const p=required(track.points[83]),q=required(track.points[84]);
    const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
    function wheel(frame:number,reduced:boolean) {
        const batches=tourBatches(track,course,pages,camera,station(track,83),width,frame,reduced,3*rows/640,cols===390 ? 4.311 : 2.565);
        const {w,h}=required(pages.get('lieu6')).meta.size;
        return batches.filter(b=>b.page==='lieu6' && b.vertices.length && required(b.vertices[3])*h<358 &&
            required(b.vertices[2])*w<684).map(b=>required(b.vertices[2])*w<342 ? 1 : 2);
    }
    expect([wheel(0,false),wheel(20,false)].sort()).toEqual([[1],[2]]);
    expect(wheel(20,true)).toEqual(wheel(0,false));
});

test('course 27 resolves the outer end of the rail independently of the previous segment',()=>{
    for(const i of [38,41]) {
        const p={...required(track.points[i])};
        nearest(track,p);
        Object.assign(p,{x:91.0347,y:6.83717});
        expect(nearest(track,p).index).toBe(39);
    }
});

test.each([390,844])('course 27 uses complete painted facades once per view at %i',cols=>{
    const rows=1234-cols,width=640*cols/rows;
    tourCamera(width,course.camera);
    const buildings=new Set<string>();
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]),camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const seen=new Set<string>();
        for(const b of tourBatches(track,course,pages,camera,station(track,i),width,0,false,3*rows/640)) {
            if(!b.plane || b.plane.wall) continue;
            const key=b.plane.site[1],sheet=required(pages.get(b.page));
            const frame=required(sheet.frames[key]).frame;
            expect(b.rockFootprint).toBeUndefined();
            expect(b.light ?? 1).toBeGreaterThan(0);
            expect(required(b.vertices[3])*sheet.meta.size.h).toBeCloseTo(frame.y+.5,5);
            expect(required(b.vertices[7])*sheet.meta.size.h).toBeCloseTo(frame.y+frame.h-.5,5);
            expect(seen.has(key),key).toBe(false);
            seen.add(key);
            buildings.add(key);
        }
    }
    expect(buildings.size).toBe(15);
});

test.each([390,844])('course 27 wraps the village once in 360 degrees at %i',cols=>{
    const rows=1234-cols,width=640*cols/rows,zoom=3*rows/640;
    tourCamera(width,course.camera);
    const sheet=required(pages.get('piste'));
    const sky=new Map([['piste',sheet]]);
    // Lock the painted ridge as well as the projection. A straight dissolve
    // through the church would otherwise have exactly the same UVs.
    expect(createHash('sha256').update(readFileSync('public/derapage/alpin/piste.webp')).digest('hex'))
        .toBe('199fd1897af1e94a6239b7443602d9618a37edd4d832191f5160a2d26d89c56a');
    for(let i=0;i<=360;i++) {
        const camera={...required(track.points[i%96]),angle:i*Math.PI/180};
        const v=required(tourBatches(track,course,sky,camera,station(track,i%96),width,0,false,zoom)
            .find(b=>b.depth===.1)).vertices;
        let edge=180-width/2;
        for(let j=0;j<v.length;j+=16) {
            const x=required(v[j]),right=required(v[j+8]);
            expect(x).toBeLessThanOrEqual(edge+1e-6);
            expect(required(v[j+2])*2048).toBeCloseTo(2.5,6);
            expect(required(v[j+10])*2048).toBeCloseTo(1845.5,6);
            if(x<=180 && right>180) expect((180-x)/(right-x)).toBeCloseTo((.405+i/360)%1,6);
            edge=right;
        }
        expect(edge).toBeGreaterThanOrEqual(180+width/2-1e-6);
    }
});

test('course 27 carries the foam downstream without a short square repeat',()=>{
    const {mark,markSize,x,y,extent}=groundField(track,1024,true,course);
    const phases=Array.from({length:24},(_,i)=>{
        const k=4*(Math.floor((-36-y)*markSize/extent)*markSize+Math.floor((i-3-x)*markSize/extent));
        return Math.round(Math.atan2(required(mark[k+3])-128,required(mark[k])-128)*180/Math.PI);
    });
    expect(phases).toEqual([130,143,157,175,-164,-141,-115,-88,-61,-36,-12,-12,11,29,45,58,69,76,83,90,97,106,116,129]);
});
