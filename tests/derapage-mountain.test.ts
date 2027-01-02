import { mountainShift } from '../src/games/derapage/mountain';
import { scan } from './derapage-coverage';
import { alphaMask } from './derapage-alpha';
import { chestnuts } from '../src/games/derapage/mountain-view';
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

const track=new Engine(10,28).track,course=required(tours[10]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/chevres/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : page==='lieu2' || page==='lieu5' ? .86 : page==='lieu4' ? .765 : .73;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the mountain panorama follows the heading through a full turn at %i',cols=>{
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

const masks=new Map([['lieu5',alphaMask('public/derapage/chevres/lieu5.webp')]]);

test.each([[844,390],[932,430],[1280,800],[390,844],[430,932],[800,1280]] as const)(
    'unbroken canopy at %i × %i including both shoulders',(cols,rows)=>{
        const width=640*cols/rows;
        tourCamera(width,course.camera);
        const start=67,end=71;
        for(let step=0;step<=(end-start)*8;step++) for(const side of [-1,0,1]) for(const turn of [-.25,0,.25]) {
            const i=Math.min(end-.001,start+step/8),along=station(track,i);
            const eye={...camera(Math.floor(i)),shift:mountainShift(i,width),...offset(track,along,side*required(track.widths[Math.floor(i)])/2)};
            eye.angle+=turn;
            const faces=chestnuts(track,pages,eye,along,width,rows*3/640);
            if(faces.some(b=>(b.alpha ?? 1)!==1)) throw new Error('Transparent chestnuts');
            const top=scan(pages,masks,faces,cols,rows,320/rows);
            if(top.includes(0)) throw new Error('Canopy gap '+JSON.stringify({i,side,turn,x:top.indexOf(0)}));
            const foliage=scan(pages,masks,faces,cols,rows,65);
            if(foliage.includes(0)) throw new Error('Canopy too shallow '+JSON.stringify({i,side,turn}));
        }
    });

test('the bridge follows stations 76 through 88 and all three accelerators stay on the road',()=>{
    const field=groundField(track,1024,true,course);
    const deck=[];
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]);
        const x=Math.floor(((p.x+q.x)/2-field.x)*256/field.extent);
        const y=Math.floor(((p.y+q.y)/2-field.y)*256/field.extent);
        const k=4*(y*256+x);
        expect(required(field.mark[k+1])>127).toBe(i>=76 && i<=88);
        if(Math.hypot(required(field.mark[k+2])-127.5,required(field.mark[k+3])-127.5)>91) deck.push(i);
        expect(field.mark[k]).toBe(i>=67 && i<71 ? 0 : 128);
    }
    expect(deck).toEqual([76,77,78,79,80,81,82,83,84,85,86,87,88]);
    expect(track.boosts.map(b=>b.index)).toEqual([11,42,84]);
    expect(track.trees).toHaveLength(31);
    expect(track.walls.filter(Boolean)).toHaveLength(32);
    const shader=tourShader(3,false,false,false,[],'mountain');
    expect(shader).toContain('atlas(uWood');
    expect(shader).toContain('atlas(uSquare');
    expect(shader).toContain('atlas(uRails');
});

test.each([390,844])('six signs clear the controls and daylight returns after the chestnuts at %i',cols=>{
    const width=cols*640/(1234-cols),zoom=(1234-cols)*3/640;
    tourCamera(width,course.camera);
    const signs=meadowScenery(track).filter(s=>s.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[128,false],[180,true],[214,false],[318,true],[368,false],[460,false]]);
    const eye=(i:number)=>({...camera(i),shift:mountainShift(i,width)});
    for(const [j,i] of [18,34,32,61,72,84].entries()) {
        const p=required(projectPoint(required(signs[j]),eye(i)) ?? undefined);
        expect(p.y).toBeLessThan(410);
        expect(Math.abs(p.x-180)+3.5*p.scale).toBeLessThan(width*.37);
    }
    const view=(i:number,frame:number)=>tourBatches(track,course,pages,eye(i),station(track,i),width,frame,true,zoom);
    expect(chestnuts(track,pages,eye(76),station(track,76),width,zoom)).toEqual([]);
    expect(view(68,0)).toEqual(view(68,20));
    const leaves=(frame:number)=>tourBatches(track,course,pages,eye(27),station(track,27),width,frame,false,zoom)
        .find(b=>b.depth===1.9);
    expect(leaves(0)?.vertices).toHaveLength(cols===390 ? 128 : 144);
    expect(leaves(0)).not.toEqual(leaves(20));
});

test('each stop has three animal groups standing on the ground',()=>{
    for(const place of course.places) {
        const animals=billboards(track,course,place,required(pages.get(place.page)),true).filter(item=>item.second);
        expect(animals.map(item=>item.lift),place.name).toEqual([0,0,0]);
    }
});

test.each(['river','piers'])('bridge %s stays within two screen pixels per resident texel',part=>{
    const peaks=[];
    for(const cols of [390,844]) {
        const width=cols*640/(1234-cols),zoom=(1234-cols)*3/640;
        tourCamera(width,course.camera);
        let peak=0,at=0,approach=0;
        for(let i=58;i<95;i++) {
            const eye={...camera(i),shift:mountainShift(i,width)};
            for(const b of tourBatches(track,course,pages,eye,station(track,i),width,0,true,zoom)) {
                if(part==='river' ? b.depth!==.2 : b.depth<=.3 || b.depth>=.4) continue;
                const sheet=required(pages.get(b.page)),{w,h}=sheet.meta.size,ratio=sheet.resident ?? 1;
                const v=b.vertices;
                for(let j=0;j<v.length;j+=16) {
                    const delta=(k:number,t:number)=>required(v[j+k+t])-required(v[j+t]);
                    for(const k of [4,8]) {
                        const src=Math.hypot(delta(k,2)*Math.floor(w*ratio),delta(k,3)*Math.floor(h*ratio));
                        const scale=zoom*Math.hypot(delta(k,0),delta(k,1))/src;
                        if(i===78) approach=Math.max(approach,scale);
                        if(scale>peak) { peak=scale; at=i; }
                    }
                }
            }
        }
        console.log({part,cols,peak,at,approach});
        expect(approach).toBeGreaterThan(0);
        expect(peak).toBeGreaterThan(0);
        peaks.push(peak);
    }
    expect(Math.max(...peaks)).toBeLessThanOrEqual(2);
});
