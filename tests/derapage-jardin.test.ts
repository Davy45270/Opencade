import { jardinShift } from '../src/games/derapage/jardin';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { FountainClock, jets } from '../src/games/derapage/jardin-view';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { castShadows, layout, station, tours } from '../src/games/derapage/places';
import { meadowScenery } from '../src/games/derapage/scenery';
import { billboards, tourBatches } from '../src/games/derapage/tour-view';
import { projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(5,28).track,course=required(tours[5]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/jardin/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : page==='lieu4' ? .82 : .75;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the jardin panorama follows the heading through a full turn at %i',cols=>{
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

test.each([390,844])('both signs clear the controls in the garden at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    const signs=meadowScenery(track).filter(s=>s.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[140,false],[356,false]]);
    for(const [j,i] of [20,67].entries()) {
        const eye={...camera(i),shift:jardinShift(i,width)};
        const p=required(projectPoint(required(signs[j]),eye) ?? undefined);
        expect(p.y).toBeLessThan(410);
        expect(Math.abs(p.x-180)+3.5*p.scale).toBeLessThan(width*.37);
    }
});

test('the six garden districts keep their gates, animals and engine obstacles',()=>{
    expect(course.places.map(p=>p.start)).toEqual([0,25,37,48,61,73]);
    expect(course.places.flatMap(p=>p.crossings.map(c=>c[0]))).toEqual([0,10,28,40,59,69,89]);
    expect(track.boosts.map(p=>p.index)).toEqual([43]);
    expect(track.walls.filter(Boolean)).toHaveLength(20);
    expect(track.trees).toHaveLength(23);
    const animals=course.places.map(place=>billboards(track,course,place,required(pages.get(place.page)),true)
        .filter(item=>item.second).map(item=>item.pose).sort());
    expect(animals).toEqual(['ecureuils','lapins','colombes','canetons','herissons','mesanges']
        .map(name=>[name+'1',name+'B1',name+'C1']));
});

test('each pair of jets opens 2.8 points ahead, holds, falls and resets',()=>{
    expect(jets).toEqual([[45,4],[48,6],[50,9],[52,12],[54,8],[57,5]]);
    for(const [index] of jets) {
        const clock=new FountainClock();
        const sample=(point:number,ms:number)=>clock.sample(track,station(track,point),ms).get(index);
        expect(sample(index-2.81,0)).toBeUndefined();
        for(const [age,height] of [[0,0],[160,.5],[320,1],[920,1],[1160,.5],[1400,0]] as const)
            expect(sample(index-2.8,age)).toBe(height);
        expect(sample(0,2000)).toBeUndefined();
        expect(sample(index-2.8,3000)).toBe(0);
    }
});

test.each([390,844])('the garden water moves and reduced motion freezes both banks at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows;
    tourCamera(width,course.camera);
    const eye={...camera(49),shift:jardinShift(49,width)};
    const draw=(frame:number,reduced:boolean,height:number)=>tourBatches(track,course,pages,
        eye,station(track,49),width,frame,reduced,rows*3/640,2,82,new Map([[50,height]]));
    expect(draw(0,true,0)).toEqual(draw(100,true,1));
    expect(draw(0,false,0)).not.toEqual(draw(0,false,1));
    const foam=(frame:number)=>draw(frame,false,0).filter(b=>b.page==='lieu4' && b.light!==undefined && b.indices.length>0);
    expect(foam(0)).not.toEqual(foam(36));
});

test('the steps stay at the shadow caster throughout the bend',()=>{
    const width=390*640/844;
    tourCamera(width,course.camera);
    const [site,foot]=required([...layout(track,course)].find(([site])=>site[1]==='escalier'));
    expect(site[0]).toBe(55);
    const mark=new Uint8Array(64*64*4);
    castShadows(track,course,{escalier:required(pages.get('piste')?.shadows?.escalier)},
        {mark,markSize:64,x:foot.x-4,y:foot.y-4,extent:8});
    expect(mark.some(value=>value>128)).toBe(true);
    const sheet=required(pages.get('lieu4')),f=required(sheet.frames.escalier).frame;
    for(let i=44;i<=52;i++) {
        const eye={...camera(i),shift:jardinShift(i,width)};
        const p=required(projectPoint(foot,eye) ?? undefined);
        const steps=required(tourBatches(track,course,pages,eye,station(track,i),width,0,true,844*3/640).find(b=>{
            if(b.page!=='lieu4' || !b.indices.length) return false;
            const x=required(b.vertices[2])*sheet.meta.size.w,y=required(b.vertices[3])*sheet.meta.size.h;
            return x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h;
        }));
        expect(steps.depth).toBeCloseTo(3+100/(1+p.depth),7);
    }
});

test('the garden panorama keeps square texels on a 320 by 900 phone',()=>{
    const width=320*640/900;
    tourCamera(width,course.camera);
    const sky=required(tourBatches(track,course,pages,camera(0),0,width,0,true,900*3/640)[0]);
    const v=sky.vertices,{w,h}=required(pages.get('piste')).meta.size;
    const dx=(required(v[8])-required(v[0]))/((required(v[10])-required(v[2]))*w);
    const dy=(required(v[5])-required(v[1]))/((required(v[7])-required(v[3]))*h);
    expect(dx/dy).toBeCloseTo(1,2);
});
