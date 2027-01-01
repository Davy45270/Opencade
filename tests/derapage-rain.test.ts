import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { tours } from '../src/games/derapage/places';
import { drizzle, riverSky, waterfront } from '../src/games/derapage/rain-view';
import { roadClearance } from '../src/games/derapage/scenery';
import { tourBatches } from '../src/games/derapage/tour-view';
import { groundPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const city=required(tours[21]);
const track=new Engine(21,28).track;
const sheets=new Map(['piste',...city.places.map(p=>p.page)].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/pluie/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' || page==='lieu5' ? 1 : page==='lieu2' ? .92 : .675;
    return [page,sheet];
}));

test('course 21 shelters the gallery and leaves five active pads',()=>{
    expect(track.boosts.map(p=>p.index)).toEqual([12,22,32,68,89]);
    expect(track.walls.filter(Boolean)).toHaveLength(96);
    for(const i of [0,53,75,95]) {
        expect(drizzle(i,false,296)).toBe(46);
        expect(drizzle(i,false,1385)).toBe(98);
    }
    for(let i=0;i<96;i++) {
        expect(drizzle(i,true,1385)).toBe(0);
        if(i>=54 && i<=74) expect(drizzle(i,false,296)).toBe(0);
    }
});

test('course 21 has continuous shop fronts along the parvis, terrace and gallery',()=>{
    const houses=waterfront(city);
    expect(new Set(houses.map(o=>o.site[1])).size).toBe(35);
    for(const [first,last,count] of [[0,39,10],[54,75,6]] as const) for(const reverse of [false,true]) {
        const row=houses.filter(h=>h.reverse===reverse && h.site[0]>=first && h.site[0]<last);
        expect(row).toHaveLength(count-(reverse && first===54 ? 1 : 0));
        for(const [i,house] of row.entries()) {
            const next=row[i+1];
            if(!next) continue;
            // Undo the roof overhang on each end of the actual front.
            const joint=(h:typeof house,end:'a'|'b',axis:'x'|'y')=>
                h[end][axis]+(h.site[1]==='eventail' ? 0 : (end==='a' ? 1 : -1)*.055/1.11*(h.b[axis]-h.a[axis]));
            for(const axis of ['x','y'] as const) expect(joint(house,'b',axis)).toBeCloseTo(joint(next,'a',axis),7);
        }
    }
});

test.each([390,844])('course 21 keeps the reflected doors on the paving at width %i',cols=>{
    const rows=1234-cols,width=640*cols/rows;
    tourCamera(width,city.camera);
    const corners=[[48,95],[56,79],[18,82],[26,76]] as const;
    for(const i of [53,54,55,56,57]) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const scene=tourBatches(track,city,sheets,camera,required(track.distances[i]),width,0,false,3*rows/640);
        const pool=required(scene.find(b=>b.page==='lieu5' && b.floorDepths && required(b.vertices[2])<.01));
        expect(pool.alpha).toBeCloseTo(.92);
        for(const [k,[x,y]] of corners.entries()) {
            const v=pool.vertices,z=required(pool.floorDepths?.[k]);
            const pos=groundPoint(required(v[4*k]),required(v[4*k+1]),camera);
            expect(pos.x).toBeCloseTo(x,6);
            expect(pos.y).toBeCloseTo(y,6);
            expect(roadClearance(track,pos)).toBeGreaterThan(3);
            expect((required(v[4*k+1])-212)*z).toBeCloseTo(cols===390 ? 3905.92 : 2872,5);
            expect(required(v[4*k+3])*869).toBeCloseTo(k%2 ? 421.5 : 212);
        }
        const fronts=scene.flatMap(b=>b.plane && !b.plane.wall ? [b.plane.site[1]] : []);
        expect(fronts).toContain('eventail');
        expect(new Set(fronts).size).toBe(fronts.length);
    }
});

test('course 21 uses the six original painted sheets in district order',()=>{
    const hash=createHash('sha256');
    for(let i=1;i<=6;i++) hash.update(readFileSync('public/derapage/pluie/lieu'+String(i)+'.webp'));
    expect(hash.digest('hex')).toBe('6b0d62dfe61eb21aa0a84356ac4b0d093b7a16dee96f1700ef488c03d7e40301');
});

test.each([390,844])('course 21 maps distinct painted shop fronts and complete roofs at width %i',cols=>{
    const rows=1234-cols,width=640*cols/rows;
    tourCamera(width,city.camera);
    const shops=new Set<string>();
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const scene=tourBatches(track,city,sheets,camera,required(track.distances[i]),width,0,false,3*rows/640);
        const seen=new Set<string>();
        for(const b of scene) {
            if(!b.plane || b.plane.site[1]==='eventail') continue;
            const key=b.plane.site[1],sheet=required(sheets.get(b.page));
            const frame=required(sheet.frames[b.plane.wall ? required(city.gables?.[key])[0] : key]).frame;
            const {w,h}=sheet.meta.size;
            // A negative light selects a generated surface in the street pass.
            expect(b.rockFootprint).toBeUndefined();
            expect(b.light ?? 1).toBeGreaterThan(0);
            expect(required(b.vertices[3])*h).toBeCloseTo(frame.y+.5,5);
            expect(required(b.vertices[7])*h).toBeCloseTo(frame.y+frame.h-.5,5);
            const left=required(b.vertices[2])*w,right=required(b.vertices[10])*w;
            expect(left).toBeGreaterThanOrEqual(frame.x+.499);
            expect(right).toBeLessThanOrEqual(frame.x+frame.w-.499);
            expect(right).toBeGreaterThan(left);
            if(b.plane.wall) continue;
            const id=[b.page,frame.x,frame.y].join('/');
            expect(seen.has(id),key).toBe(false);
            seen.add(id);
            shops.add(key);
        }
    }
    expect([...shops].sort()).toEqual((
        'librairie magasin rouge gateaux ondine couture fournil jardin jazz angle orange rotonde astre '+
        'the bistro fleuriste rayures salon jade sauge gare musique opera lustres hotel serre verriere '+
        'arcades cristal bibliotheque expo passage escale laiton'
    ).split(' ').sort());
});

test('course 21 closes the quay ends and keeps the distant gallery out of the river',()=>{
    const width=640*844/390;
    tourCamera(width,city.camera);
    const faces=(i:number)=>{
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        return tourBatches(track,city,sheets,camera,required(track.distances[i]),width,0,false,3*390/640,2.565)
            .flatMap(b=>b.plane ? [b.plane.site[1]+(b.plane.wall ? '-gable' : '')] : []).sort();
    };
    expect(faces(40)).toEqual([]);
    expect(faces(41)).toEqual(['musique','musique-gable']);
    expect(faces(77)).toContain('verriere-gable');
    expect(faces(83)).toEqual(['escale','escale-gable']);
    const hall=required(waterfront(city).find(h=>h.site[1]==='musique'));
    expect(hall.a).toEqual({x:90.88,y:68.12});
    expect(hall.b).toEqual({x:73.12,y:85.88});
});

test('course 21 overlaps the moving river with the painted bank on both lenses',()=>{
    for(const [w,h,min] of [[390,844,271],[844,390,355],[430,932,256],[932,430,355]] as const) {
        const width=w*640/h,zoom=3*h/640;
        tourCamera(width,city.camera);
        const camera={...required(track.points[51]),angle:1.6};
        const sky=required(tourBatches(track,city,sheets,camera,required(track.distances[51]),width,0,false,zoom)[0]);
        const bottom=required(sky.vertices[5]);
        expect(bottom).toBeGreaterThan(min);
        const {start,end}=riverSky(width,zoom);
        expect(start).toBeGreaterThanOrEqual(241);
        expect(end-start).toBeGreaterThan(12);
        expect(end).toBeLessThanOrEqual(bottom-1);
    }
});

test('course 21 dresses the exposed gables on the approach to the line',()=>{
    const width=844*640/390;
    tourCamera(width,city.camera);
    const p=required(track.points[91]),q=required(track.points[92]);
    const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
    const scene=tourBatches(track,city,sheets,camera,required(track.distances[91]),width,0,false,3*390/640);
    const windows=scene.filter(b=>b.plane?.wall && b.page==='lieu1' && b.vertices.length>=32)
        .map(b=>[b.plane?.site[1],Math.floor(required(b.vertices.at(-13))*required(sheets.get(b.page)).meta.size.h)]);
    expect(windows).toEqual([['gateaux',57],['librairie',61],['magasin',60]]);
});
