import { waterfront } from '../src/games/derapage/spis-view';
import { spisShift } from '../src/games/derapage/spis';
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

const track=new Engine(13,28).track,course=required(tours[13]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/spis/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : page==='lieu3' ? .82 : .78;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the spis panorama follows the heading through a full turn at %i',cols=>{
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

test('the two coves switch the water and paving at the kerbs',()=>{
    const field=groundField(track,1024,true,course);
    const quay=(i:number,side:number)=>{
        const p=offset(track,station(track,i),side);
        const x=Math.floor((p.x-field.x)*256/field.extent);
        const y=Math.floor((p.y-field.y)*256/field.extent);
        return field.mark[4*(y*256+x)+1];
    };
    for(let i=0;i<96;i++) {
        if([14,30,56,85].includes(i)) continue;
        const reversed=i>14 && i<30 || i>56 && i<85;
        expect(quay(i,-10),String(i)).toBe(reversed ? 255 : 0);
        expect(quay(i,10),String(i)).toBe(reversed ? 0 : 255);
    }
    expect(track.boosts.map(p=>p.index)).toEqual([11,35,73]);
    expect(track.walls.filter(Boolean)).toHaveLength(36);
    expect(track.trees).toHaveLength(32);
    const animals=course.places.flatMap(place=>billboards(track,course,place,required(pages.get(place.page)),true))
        .filter(item=>item.second);
    expect(animals).toHaveLength(18);
});

test.each([390,844])('both signs clear the controls on the quay at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    const signs=meadowScenery(track).filter(s=>s.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[178,false],[402,false]]);
    for(const [j,i] of [29,73].entries()) {
        const eye={...camera(i),shift:spisShift(i,width)};
        const p=required(projectPoint(required(signs[j]),eye) ?? undefined);
        expect(p.y).toBeLessThan(410);
        expect(Math.abs(p.x-180)+3.5*p.scale).toBeLessThan(width*.37);
    }
});

test.each([390,844])('the fleet stays alongside through the bend at %i and stops in reduced motion',cols=>{
    const rows=1234-cols,width=cols*640/rows,zoom=rows*3/640;
    tourCamera(width,course.camera);
    const fleet=required(pages.get('lieu3'));
    const view=(i:number,frame:number,reduced=false)=>tourBatches(track,course,pages,
        {...camera(i),shift:spisShift(i,width)},station(track,i),width,frame,reduced,zoom);
    const names=new Set<string>();
    for(let i=32;i<=39;i++) {
        let span=0;
        for(const b of view(i,36)) {
            if(b.page!=='lieu3' || !b.indices.length) continue;
            const x=required(b.vertices[2])*1500,y=required(b.vertices[3])*757;
            const name=Object.entries(fleet.frames).find(([, {frame:f}])=>x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h)?.[0];
            if(!name || !['spi','voile3','voile6','voile7','voile8'].includes(name)) continue;
            if(i===33) {
                expect(b.light).toBeCloseTo(.51);
                expect(b.warm).toBe(true);
            }
            if(i>=35) expect(b.light).toBeCloseTo(1.08);
            names.add(name);
            const xs=b.vertices.filter((_,k)=>k%4===0);
            span=Math.max(span,(Math.min(180+width/2,Math.max(...xs))-Math.max(180-width/2,Math.min(...xs)))*rows/640);
        }
        expect(span,String(i)).toBeGreaterThan(45);
    }
    expect(names.size).toBe(5);
    expect(view(36,0,true)).toEqual(view(36,120,true));
    expect(view(36,0)).not.toEqual(view(36,120));
});

test.each([390,844])('each piece of quay equipment appears once per view at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    const all=new Set<string>();
    for(let i=0;i<96;i++) {
        const eye={...camera(i),shift:spisShift(i,width)};
        const names=[...waterfront(track,eye,width)].map(item=>item.name);
        expect(new Set(names).size).toBe(names.length);
        for(const name of names) all.add(name);
    }
    expect(all.size).toBe(19);
});

test.each([390,844])('flowered rocks meet their reflections and ripples at %i',cols=>{
    const rows=1234-cols,width=cols*640/rows;
    tourCamera(width,course.camera);
    const models=new Set<string>();
    let contacts=0;
    for(let i=0;i<96;i++) {
        const eye={...camera(i),shift:spisShift(i,width)};
        const layers=tourBatches(track,course,pages,eye,station(track,i),width,36,false,rows*3/640);
        for(const b of layers) {
            if(!b.waterEffect || b.alpha!==.34 || !b.indices.length) continue;
            const v=b.vertices,sheet=required(pages.get(b.page));
            const x=required(v[2])*sheet.meta.size.w,y=required(v[3])*sheet.meta.size.h;
            const name=Object.entries(sheet.frames).find(([, {frame:f}])=>x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h)?.[0];
            if(!name || !/^(brin|touffe)/.test(name)) continue;
            expect(required(v[3])).toBeGreaterThan(required(v[7]));
            if(!layers.some(r=>r.waterEffect && r.page==='piste' && r.depth===b.depth+.0001 && r.indices.length>=32)) continue;
            models.add(name);
            contacts++;
        }
    }
    console.log({cols,contacts,models});
    expect(models.size).toBe(10);
    expect(contacts).toBeGreaterThanOrEqual(96);
});

test('the landscape sea samples the same panorama row as the sky at the join',async()=>{
    const {tourShader}=await import('../src/games/derapage/ground3d');
    const width=844*640/390,zoom=390*3/640;
    tourCamera(width,course.camera);
    const v=required(tourBatches(track,course,pages,camera(55),0,width,0,false,zoom)[0]).vertices;
    const top=(required(v[3])*1078-2.5)/723,bottom=(required(v[7])*1078-2.5)/723;
    const row=top+(bottom-top)*212/309;
    expect(row).toBeCloseTo(.77,5);
    expect(tourShader(3,false,false,false,[],'regate',true)).toContain('uRiver.y+min(row,74.)*uRiver.w');
});

test('both coves support every accessory on its actual ground',()=>{
    const field=groundField(track,1024,true,course);
    const width=844*640/390;
    tourCamera(width,course.camera);
    const errors:string[]=[];
    for(let i=0;i<96;i++) for(const item of waterfront(track,camera(i),width)) {
        const x=Math.floor((item.x-field.x)*256/field.extent);
        const y=Math.floor((item.y-field.y)*256/field.extent);
        const wet=required(field.mark[4*(y*256+x)+1])<128;
        if(wet!==Boolean(item.pond) || wet && !/^(brin|touffe)/.test(item.name)) errors.push(String(i)+' '+item.name);
    }
    expect(errors).toEqual([]);
});
