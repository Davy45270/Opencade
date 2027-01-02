import { bocageShift } from '../src/games/derapage/bocage';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { groundField } from '../src/games/derapage/ground3d';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { station, tours } from '../src/games/derapage/places';
import { meadowScenery } from '../src/games/derapage/scenery';
import { billboards, ribbons, tourBatches } from '../src/games/derapage/tour-view';
import { projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(11,28).track,course=required(tours[11]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/bocage/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : .78;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the bocage panorama follows the heading through a full turn at %i',cols=>{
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

test('the meadow, gorse, pond and market meet the road at the painted boundaries',()=>{
    const field=groundField(track,1024,true,course);
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]);
        const x=Math.floor(((p.x+q.x)/2-field.x)*256/field.extent);
        const y=Math.floor(((p.y+q.y)/2-field.y)*256/field.extent);
        expect(field.mark[4*(y*256+x)+1],String(i)).toBe(i<51 ? 0 : i<62 ? 160 : i<79 ? 255 : 64);
        expect(track.walls[i]).toBe(i%24<8);
    }
    expect(track.boosts.map(b=>b.index)).toEqual([10,46,82]);
    expect(track.trees).toHaveLength(23);
});

test.each([390,844])('six signs clear the controls and petals drift through the orchard at %i',cols=>{
    const width=cols*640/(1234-cols),zoom=(1234-cols)*3/640;
    tourCamera(width,course.camera);
    const signs=meadowScenery(track).filter(s=>s.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[94,true],[136,false],[290,true],[338,false],[418,true],[448,false]]);
    const eye=(i:number)=>({...camera(i),shift:bocageShift(i,width)});
    for(const [j,i] of [82,26,56,66,81,77].entries()) {
        const p=required(projectPoint(required(signs[j]),eye(i)) ?? undefined);
        expect(p.y).toBeLessThan(410);
        expect(Math.abs(p.x-180)+3.5*p.scale).toBeLessThan(width*.37);
    }
    const farm=required(projectPoint(required(signs[0]),eye(16)) ?? undefined);
    expect(farm.y).toBeLessThan(300);
    expect(Math.abs(farm.x-180)+3.5*farm.scale).toBeLessThan(width*.42);
    const view=(i:number,frame:number)=>tourBatches(track,course,pages,eye(i),station(track,i),width,frame,true,zoom);
    for(const i of [40,53,68]) expect(view(i,0)).toEqual(view(i,20));
    const reflection=view(68,0).find(b=>b.page==='lieu5' && b.alpha===.31);
    expect(reflection?.vertices).toHaveLength(4*16);
    const petals=(i:number,frame:number)=>tourBatches(track,course,pages,eye(i),station(track,i),width,frame,false,zoom)
        .find(b=>b.depth===1.9);
    expect(petals(40,1)?.vertices.length).toBe(48*16);
    expect(petals(55,1)?.vertices.length).toBe(48*16);
    expect(petals(56,0)?.vertices.length).toBeLessThanOrEqual(9*16);
    expect(petals(40,1)).not.toEqual(petals(40,20));
});

test('each stop has three animal groups standing on the ground',()=>{
    for(const place of course.places) {
        const animals=billboards(track,course,place,required(pages.get(place.page)),true).filter(item=>item.second);
        expect(animals.map(item=>item.lift),place.name).toEqual([0,0,0]);
    }
});

test('both walls descend from the orchard to the heath without opening early',()=>{
    for(const half of [2.565,4.311]) for(const side of [-1,1]) {
        const posts=ribbons(track,course,half).filter(b=>b.side===side).flatMap(b=>b.columns);
        for(const [i,rise] of [[48,6.2],[50,5],[53,.75],[55,.75]] as const) {
            const joint=posts.filter(p=>Math.abs(p.s-station(track,i))<.01);
            expect(joint.length,String(i)).toBeGreaterThan(0);
            for(const p of joint) expect(p.rise).toBeCloseTo(rise,2);
        }
    }
});

test.each([390,844])('pond clumps break the straight waterline and reflect at %i',cols=>{
    const width=cols*640/(1234-cols),zoom=(1234-cols)*3/640;
    tourCamera(width,course.camera);
    const sheet=required(pages.get('lieu5')),{w,h}=sheet.meta.size;
    const frames=['rive6','rive7','touffe4'].map(n=>required(sheet.frames[n]).frame);
    let widest=0,reflected=0,clumps=0,rings=0,relief=0;
    for(const i of [66,68,73,76]) {
        const eye={...camera(i),shift:bocageShift(i,width)};
        for(const b of tourBatches(track,course,pages,eye,station(track,i),width,0,true,zoom)) {
            if(b.page==='piste' && b.waterEffect && b.vertices.length>=8*16) rings++;
            if(b.page!=='lieu5' || b.depth<=3) continue;
            const v=b.vertices;
            for(let j=0;j<v.length;j+=16) {
                const x=required(v[j+2])*w,y=required(v[j+3])*h;
                const f=frames.find(r=>x>=r.x && x<r.x+r.w && y>=r.y && y<r.y+r.h);
                if(!f) continue;
                if(required(v[j+7])<required(v[j+3])) { reflected++; continue; }
                if(required(v[j+7])*h<f.y+.8*f.h) continue;
                clumps++;
                const dy=Math.abs(required(v[j+5])-required(v[j+13]));
                const height=Math.abs(required(v[j+5])-required(v[j+1]));
                if(height>0) relief=Math.max(relief,dy/height);
                if(dy<height*.002)
                    widest=Math.max(widest,Math.abs(required(v[j+10])-required(v[j+2]))*w/(f.w-1));
            }
        }
    }
    console.log({cols,widest,reflected,clumps,rings,relief});
    expect(clumps).toBeGreaterThan(10);
    expect(widest).toBeLessThan(.3);
    expect(relief).toBeGreaterThan(.04);
    expect(reflected).toBeGreaterThan(10);
    expect(rings).toBeGreaterThan(5);
});
