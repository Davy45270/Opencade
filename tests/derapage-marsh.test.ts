import { marshShift } from '../src/games/derapage/marsh';
import { scan } from './derapage-coverage';
import { alphaMask } from './derapage-alpha';
import { willows } from '../src/games/derapage/marsh-view';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { groundField, tourShader } from '../src/games/derapage/ground3d';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { offset, station, tours } from '../src/games/derapage/places';
import { meadowScenery } from '../src/games/derapage/scenery';
import { billboards, tourBatches } from '../src/games/derapage/tour-view';
import { projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(7,28).track,course=required(tours[7]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/roseaux/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : page==='lieu4' ? .95 : page==='lieu5' ? .78 : .72;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the marsh panorama follows the heading through a full turn at %i',cols=>{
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

const masks=new Map([['lieu4',alphaMask('public/derapage/roseaux/lieu4.webp')]]);

test.each([[844,390],[932,430],[1280,800],[390,844],[430,932],[800,1280]] as const)(
    'unbroken canopy at %i × %i including both shoulders',(cols,rows)=>{
        const width=640*cols/rows;
        tourCamera(width,course.camera);
        const start=49,end=56;
        for(let step=0;step<=(end-start)*8;step++) for(const side of [-1,0,1]) for(const turn of [-.25,0,.25]) {
            const i=Math.min(end-.001,start+step/8),along=station(track,i);
            const eye={...camera(Math.floor(i)),shift:marshShift(i,width),...offset(track,along,side*required(track.widths[Math.floor(i)])/2)};
            eye.angle+=turn;
            const faces=willows(track,pages,eye,along,width);
            if(faces.some(b=>(b.alpha ?? 1)!==1)) throw new Error('Transparent willow');
            const top=scan(pages,masks,faces,cols,rows,320/rows);
            const horizon=scan(pages,masks,faces,cols,rows,212);
            const edge=(side:number)=>{
                const p=projectPoint(offset(track,station(track,end),side),eye);
                return p ? (p.x-180)*rows/640+cols/2 : side<0 ? 0 : cols;
            };
            const left=edge(-19),right=edge(19);
            for(let x=0;x<cols;x++) {
                if(!top[x] || (!horizon[x] && (x+.5<left || x+.5>right))) {
                    throw new Error('Gap at '+JSON.stringify({i,side,turn,x,top:top[x],horizon:horizon[x],left,right}));
                }
            }
        }
    });

test('the deck follows stations 57 through 70 and both accelerators stay on the road',()=>{
    const field=groundField(track,1024,true,course);
    const deck=[];
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]);
        const x=Math.floor(((p.x+q.x)/2-field.x)*256/field.extent);
        const y=Math.floor(((p.y+q.y)/2-field.y)*256/field.extent);
        const k=4*(y*256+x);
        if(Math.hypot(required(field.mark[k+2])-127.5,required(field.mark[k+3])-127.5)>91) deck.push(i);
        expect(field.mark[k]).toBe(i>=49 && i<56 ? 0 : 128);
    }
    expect(deck).toEqual([57,58,59,60,61,62,63,64,65,66,67,68,69,70]);
    expect(track.boosts.map(b=>b.index)).toEqual([15,63]);
    expect(track.trees).toHaveLength(32);
    expect(track.walls.filter(Boolean)).toHaveLength(24);
    const shader=tourShader(2,false,false,false,[],'marsh');
    expect(shader).toContain('atlas(uWood');
    expect(shader).toContain('atlas(uWater');
    expect(shader).toContain('uDrift.z');
});

test.each([390,844])('both signs clear the controls and daylight returns after the willows at %i',cols=>{
    const width=cols*640/(1234-cols),zoom=(1234-cols)*3/640;
    tourCamera(width,course.camera);
    const signs=meadowScenery(track).filter(s=>s.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[156,false],[360,false]]);
    const eye=(i:number)=>({...camera(i),shift:marshShift(i,width)});
    for(const [j,i] of [23,62].entries()) {
        const p=required(projectPoint(required(signs[j]),eye(i)) ?? undefined);
        expect(p.y).toBeLessThan(410);
        expect(Math.abs(p.x-180)+3.5*p.scale).toBeLessThan(width*.37);
    }
    const view=(i:number,frame:number)=>tourBatches(track,course,pages,eye(i),station(track,i),width,frame,true,zoom);
    expect(view(51,0).some(b=>b.page==='lieu4' && b.rockDepths)).toBe(true);
    expect(view(57,0).some(b=>b.page==='lieu4' && b.rockDepths)).toBe(false);
    expect(view(27,0)).toEqual(view(27,20));
});

test('all eighteen animal groups and the stumps stand on the painted bank',()=>{
    const field=groundField(track,1024,true,course);
    const animals=course.places.flatMap(place=>billboards(track,course,place,required(pages.get(place.page)),true))
        .filter(item=>item.second);
    expect(animals).toHaveLength(18);
    for(const p of [...track.trees,...animals.map(item=>item.world)]) {
        const x=Math.floor((p.x-field.x)*256/field.extent-.5);
        const y=Math.floor((p.y-field.y)*256/field.extent-.5);
        for(const i of [x,x+1]) for(const j of [y,y+1])
            expect(field.mark[4*(j*256+i)+1]).toBeGreaterThan(189);
    }
});
