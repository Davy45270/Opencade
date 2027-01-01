import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { groundField, tourShader } from '../src/games/derapage/ground3d';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { station, tours } from '../src/games/derapage/places';
import { meadowScenery } from '../src/games/derapage/scenery';
import { currentDrift } from '../src/games/derapage/tour-ground';
import { tourBatches } from '../src/games/derapage/tour-view';
import { FOCAL, HORIZON, projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(8,28).track,course=required(tours[8]);
const root='public/derapage/lavandes/';
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync(root+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : .754;
    return [page,sheet];
}));

test('the six original sheets and the panorama are the approved paintings',()=>{
    const hash=createHash('sha256');
    for(const place of course.places) hash.update(readFileSync(root+place.page+'.webp'));
    expect(hash.digest('hex')).toBe('85d0f6c32590220de56609eb88c3956b0a2233872b6c8e1c8678f0f999a0d96c');
    expect(createHash('sha256').update(readFileSync(root+'piste.webp')).digest('hex'))
        .toBe('84079d966e975f652e9884838ee681a8dafc423645c22a65ad08b5c62f886e43');
});

test.each([390,844])('one turn of the fields and clouds at %i, independent of station',cols=>{
    const width=cols*640/(1234-cols),zoom=(1234-cols)*3/640;
    tourCamera(width,course.camera);
    const sky=new Map([['piste',required(pages.get('piste'))]]);
    function panels(i:number,angle:number) {
        const camera={...required(track.points[i]),angle};
        return tourBatches(track,course,sky,camera,station(track,i),width,0,false,zoom)
            .filter(b=>b.depth<=.11).map(b=>b.vertices);
    }
    const fixed=panels(0,3.8);
    expect(fixed.length).toBe(25);
    for(const i of [19,28,44,60,77,95]) expect(panels(i,3.8)).toEqual(fixed);
    for(let i=0;i<=360;i++) {
        const v=required(panels(i%96,i*Math.PI/180)[0]);
        let edge=180-width/2;
        for(let j=0;j<v.length;j+=16) {
            const x=required(v[j]),right=required(v[j+8]);
            expect(x).toBeLessThanOrEqual(edge+1e-6);
            expect(required(v[j+2])*2048).toBeCloseTo(2.5,6);
            expect(required(v[j+10])*2048).toBeCloseTo(1925.5,6);
            if(x<=180 && right>180) expect((180-x)/(right-x)).toBeCloseTo((.405+i/360)%1,6);
            edge=right;
        }
        expect(edge).toBeGreaterThanOrEqual(180+width/2-1e-6);
    }
});

test('both banks follow the second fold, with the irrigation channel on the right',()=>{
    const {mark}=groundField(track,1024,true,course);
    const samples=[[201,45],[209,50],[215,55],[219,62],[223,69],[186,78],[187,78],[188,79],[189,81],[190,82]] as const;
    expect(samples.map(([x,y])=>{
        const i=4*(256*y+x);
        return Array.from(mark.slice(i+1,i+4));
    })).toEqual([
        [64,37,38],[64,136,0],[64,219,39],[64,255,129],[64,215,220],
        [70,63,18],[70,133,0],[70,217,36],[70,253,151],[70,221,215],
    ]);
    // The shader chooses the boost by half-plane before sampling its paint.
    expect(track.boosts.map(p=>[p.index,Math.sign(p.x),p.radius])).toEqual([[23,1,2.5],[72,-1,2.5]]);
    for(const pad of track.boosts) expect(Math.abs(pad.x)).toBeGreaterThan(pad.radius);
    const shader=tourShader(2,false,false,false,[],'lavender');
    for(const sample of ['vec4 paint=uRows','vec2(edge/8.4,4.*along)','vec2(2.*along','atlas(uWater,uv-vec2(uDrift.x,0.))',
        'atlas(uWater,uv-vec2(uDrift.y,0.))','vec2(.75*w.x,2.25*w.y)','atlas(uChalk,w/1.62)','3.*atan(phase.y,phase.x)'])
        expect(shader).toContain(sample);
    expect(shader).not.toContain('mirrored(');
    expect([0,90,180,270,360].map(currentDrift)).toEqual([
        [-.08,0,1],[-.04,.04,.5],[0,-.08,0],[.04,-.04,.5],[-.08,0,1],
    ]);
    // The broad painting gives the colour of the rows and currents.
    // Fine brushwork and the road use physical texels at the near corners.
    const density=Math.min(357/2,342/2.1,201/1.26,201/1.27,243/1.62,171/1.26,417*3/9.13,165*.86,205*.75,63*2.25);
    for(const [w,h] of [[390,844],[844,390],[430,932],[932,430]] as const) {
        const width=w*640/h,height=tourCamera(width,course.camera);
        const near=height*FOCAL/(640-HORIZON);
        expect(Math.hypot(FOCAL,width/2,640-HORIZON)*h*3/640/(near*density)).toBeLessThanOrEqual(2);
    }
});

test.each([390,844])('all fourteen farm buildings have painted returns and unique fronts at %i',cols=>{
    const rows=1234-cols,width=640*cols/rows;
    tourCamera(width,course.camera);
    const fronts=new Set<string>(),returns=new Set<string>();
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]),camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const seen=new Set<string>();
        for(const b of tourBatches(track,course,pages,camera,station(track,i),width,0,false,3*rows/640)) {
            if(!b.plane) continue;
            const key=b.plane.site[1],sheet=required(pages.get(b.page));
            const name=b.plane.wall ? required(course.gables?.[key])[0] : key;
            const f=required(sheet.frames[name]).frame;
            expect(b.rockFootprint).toBeUndefined();
            expect(required(b.vertices[3])*sheet.meta.size.h).toBeCloseTo(f.y+.5,5);
            expect(required(b.vertices[7])*sheet.meta.size.h).toBeCloseTo(f.y+f.h-.5,5);
            const painting=b.page+'/'+name;
            expect(seen.has(painting),painting).toBe(false);
            seen.add(painting);
            (b.plane.wall ? returns : fronts).add(key);
        }
    }
    expect(fronts.size).toBe(14);
    expect(returns.size).toBe(14);
});

test.each([390,844])('the six arrows enter the approach view at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    const arrows=meadowScenery(track).filter(item=>item.kind==='sign');
    expect(arrows.map(a=>[a.bend,a.mirror])).toEqual([
        [78,true],[124,false],[206,true],[236,false],[324,true],[374,false],
    ]);
    for(const [j,i] of [9,18,37,39,57,69].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const v=required(projectPoint(required(arrows[j]),camera) ?? undefined);
        expect(Math.abs(v.x-180)+3*v.scale).toBeLessThan(width/2);
        expect(v.depth).toBeGreaterThan(10);
        expect(v.depth).toBeLessThan(90);
        expect(v.y).toBeLessThan(640);
    }
});
