import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { groundField, tourShader } from '../src/games/derapage/ground3d';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { station, tours } from '../src/games/derapage/places';
import { meadowScenery } from '../src/games/derapage/scenery';
import { tourBatches } from '../src/games/derapage/tour-view';
import { projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(1,28).track,course=required(tours[1]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/musee/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : .76;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the museum panorama follows the heading through a full turn at %i',cols=>{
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
        expect(centre).toBeCloseTo((.545+i/360)%1,4);
        expect(edge).toBeCloseTo(180+width/2,6);
    }
});

test.each([390,844])('museum streets have 24 unique painted fronts and returns and four arrows at %i',cols=>{
    const width=cols*640/(1234-cols),zoom=(1234-cols)*3/640;
    tourCamera(width,course.camera);
    const fronts=new Set<string>(),returns=new Set<string>();
    for(let i=0;i<96;i++) {
        const seen=new Set<string>();
        for(const b of tourBatches(track,course,pages,camera(i),station(track,i),width,0,false,zoom)) {
            if(!b.plane) continue;
            const key=b.plane.site[1];
            if(b.plane.wall) returns.add(key);
            else {
                expect(seen.has(key)).toBe(false);
                seen.add(key);
                fronts.add(key);
            }
        }
    }
    expect(fronts.size).toBe(24);
    expect(returns).toEqual(fronts);
    const arrows=meadowScenery(track).filter(item=>item.kind==='sign');
    expect(arrows.map(a=>[a.bend,a.mirror])).toEqual([[64,false],[154,false],[282,true],[334,false]]);
    if(cols===844) {
        const arrow=required(arrows[2]);
        const p=required(projectPoint(arrow,camera(65)) ?? undefined);
        const scale=390/640;
        expect(422+(p.x-180+arrow.radius*p.scale)*scale).toBeLessThan(747);
        expect(2*arrow.radius*p.scale*scale).toBeLessThan(70);
    }
    for(const [j,i] of [5,24,57,68].entries()) {
        const v=required(projectPoint(required(arrows[j]),camera(i)) ?? undefined);
        expect(Math.abs(v.x-180)+3*v.scale).toBeLessThan(width/2);
        expect(v.depth).toBeGreaterThan(10);
        expect(v.depth).toBeLessThan(90);
    }
});

test('both pools stop outside the square and carry the current around the bend',()=>{
    const {mark}=groundField(track,1024,true,course);
    const samples=[[141,174],[155,138],[128,168],[144,132],[123,167],[123,127],[117,167],[110,129],[110,169],[100,131],[100,171],[92,133]] as const;
    expect(samples.map(([x,y])=>{
        const i=4*(256*y+x);
        return Array.from(mark.slice(i+1,i+4));
    })).toEqual([[0,55,23],[0,40,35],[255,255,135],[255,254,139],[255,73,243],[255,52,230],
        [255,20,59],[255,17,64],[255,160,4],[255,177,10],[0,251,161],[0,250,163]]);
    const shader=tourShader(0,false,false,false,[],'museum');
    for(const paint of ['atlas(uSquare,uv)','abs(d-10.)','atlas(uWater,flow-vec2(0.,uDrift.x))',
        'atlas(uWater,flow-vec2(0.,uDrift.y))','atlas(uChalk,vec2(along,across)/6.)'])
        expect(shader).toContain(paint);
    expect(track.walls.filter(Boolean)).toHaveLength(96);
});

test.each([390,844])('flag and two water arcs move above fixed feet and stop with reduced motion at %i',cols=>{
    const width=cols*640/(1234-cols),zoom=(1234-cols)*3/640;
    tourCamera(width,course.camera);
    for(const i of [1,61,62,63,64,65]) {
        const page=i===1 ? 'lieu1' : 'lieu5',sheet=required(pages.get(page));
        const {w,h}=sheet.meta.size;
        for(const name of i===1 ? ['soleil'] : ['jet','cascade']) {
            const f=required(sheet.frames[name]).frame;
            const vertices=(frame:number,reduced:boolean)=>required(tourBatches(track,course,pages,camera(i),
                station(track,i),width,frame,reduced,zoom).find(b=>{
                if(b.page!==page) return false;
                const x=required(b.vertices[2])*w,y=required(b.vertices[3])*h;
                return x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h;
            })).vertices;
            const still=vertices(0,true);
            expect(vertices(21,true)).toEqual(still);
            const first=vertices(0,false),second=vertices(21,false);
            expect(first).not.toEqual(second);
            const ys=first.filter((_,k)=>k%4===1);
            const bottom=Math.max(...ys);
            expect(bottom-Math.min(...ys)).toBeGreaterThan(name==='jet' ? 60 : 115);
            for(let j=0;j<first.length;j+=4) if(first[j+1]===bottom) {
                expect(first[j]).toBe(still[j]);
                expect(second[j]).toBe(still[j]);
            }
        }
    }
});
