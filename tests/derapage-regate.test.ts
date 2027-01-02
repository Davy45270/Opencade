import { at } from '../src/engines/derapage/track';
import { regateShift } from '../src/games/derapage/regate';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { groundField } from '../src/games/derapage/ground3d';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { offset, station, tours } from '../src/games/derapage/places';
import { meadowScenery } from '../src/games/derapage/scenery';
import { billboards, tourBatches } from '../src/games/derapage/tour-view';
import { projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(12,28).track,course=required(tours[12]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/regate/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : .78;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the regate panorama follows the heading through a full turn at %i',cols=>{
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
        expect(centre).toBeCloseTo((.033+i/360)%1,4);
        expect(edge).toBeCloseTo(180+width/2,6);
    }
});

test('the sea meets the outside kerb and the paving follows the inside of every turn',()=>{
    const field=groundField(track,1024,true,course);
    const quay=(i:number,side:number)=>{
        const p=offset(track,station(track,i),side);
        const x=Math.floor((p.x-field.x)*256/field.extent);
        const y=Math.floor((p.y-field.y)*256/field.extent);
        return field.mark[4*(y*256+x)+1];
    };
    for(let i=0;i<96;i++) {
        expect(quay(i,-10)).toBe(0);
        expect(quay(i,10)).toBe(255);
    }
    expect(track.boosts.map(p=>p.index)).toEqual([15,39,77]);
    expect(track.walls.filter(Boolean)).toHaveLength(36);
    expect(track.trees).toHaveLength(48);
    const animals=course.places.flatMap(place=>billboards(track,course,place,required(pages.get(place.page)),true))
        .filter(item=>item.second);
    expect(animals).toHaveLength(18);
});

test.each([390,844])('both signs clear the controls on the quay at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    const signs=meadowScenery(track).filter(s=>s.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[192,false],[428,false]]);
    for(const [j,i] of [30,75].entries()) {
        const eye={...camera(i),shift:regateShift(i,width)};
        const p=required(projectPoint(required(signs[j]),eye) ?? undefined);
        expect(p.y).toBeLessThan(410);
        expect(Math.abs(p.x-180)+3.5*p.scale).toBeLessThan(width*.37);
    }
});

test.each([390,844])('the fleet stays alongside through the bend at %i and stops in reduced motion',cols=>{
    const rows=1234-cols,width=cols*640/rows,zoom=rows*3/640;
    tourCamera(width,course.camera);
    const fleet=required(pages.get('lieu4'));
    const view=(i:number,frame:number,reduced=false)=>tourBatches(track,course,pages,
        {...camera(i),shift:regateShift(i,width)},station(track,i),width,frame,reduced,zoom);
    const names=new Set<string>();
    for(let i=48;i<=55;i++) {
        let span=0;
        for(const b of view(i,36)) {
            if(b.page!=='lieu4' || !b.indices.length) continue;
            const x=required(b.vertices[2])*1500,y=required(b.vertices[3])*747;
            const name=Object.entries(fleet.frames).find(([, {frame:f}])=>x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h)?.[0];
            if(!name || !['regate','voile3','voile6','voile7','voile8'].includes(name)) continue;
            names.add(name);
            const xs=b.vertices.filter((_,k)=>k%4===0);
            span=Math.max(span,(Math.min(180+width/2,Math.max(...xs))-Math.max(180-width/2,Math.min(...xs)))*rows/640);
        }
        expect(span,String(i)).toBeGreaterThan(45);
    }
    expect(names.size).toBe(5);
    expect(view(51,0,true)).toEqual(view(51,120,true));
    expect(view(51,0)).not.toEqual(view(51,120));
});

test('the flagship crosses the hundred-unit boundary without a cut on segment 37',()=>{
    const width=390*640/844;
    tourCamera(width,course.camera);
    const atlas=required(pages.get('lieu4')),f=required(atlas.frames.regate).frame;
    const heights=[37.108,37.109].map(i=>{
        const along=station(track,i),eye={...camera(37),...at(track,along),shift:regateShift(i,width)};
        const batch=required(tourBatches(track,course,pages,eye,along,width,0,false,3*844/640).find(b=>{
            if(b.page!=='lieu4' || !b.indices.length) return false;
            const x=required(b.vertices[2])*1500,y=required(b.vertices[3])*747;
            return x>=f.x && y>=f.y && x<f.x+f.w && y<f.y+f.h;
        }));
        expect(batch.alpha ?? 1).toBe(1);
        const ys=batch.vertices.filter((_,k)=>k%4===1);
        return (Math.max(...ys)-Math.min(...ys))*844/640;
    });
    expect(heights[0]).toBeCloseTo(91.402,2);
    expect(heights[1]).toBeCloseTo(91.412,2);
});
