import { scan } from './derapage-coverage';
import { alphaMask } from './derapage-alpha';
import { tunnels } from '../src/games/derapage/cliff-view';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { groundField, tourShader } from '../src/games/derapage/ground3d';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { offset, station, tours } from '../src/games/derapage/places';
import { meadowScenery } from '../src/games/derapage/scenery';
import { tourBatches } from '../src/games/derapage/tour-view';
import { projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});
afterEach(()=>{ setCameraHeight(7); });

const track=new Engine(4,28).track,course=required(tours[4]);
const pages=new Map(['piste','lieu1','lieu2','lieu3','lieu4','lieu5','lieu6'].map(page=>{
    const sheet=JSON.parse(readFileSync('public/derapage/rocher/'+page+'.json','utf8')) as Atlas;
    sheet.resident=page==='piste' || page==='lieu1' ? 1 : .75;
    return [page,sheet];
}));

function camera(i:number) {
    const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
    return {...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
}

test.each([390,844])('the cliff panorama follows the heading through a full turn at %i',cols=>{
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

test.each([390,844])('cliff streets have 24 unique painted fronts and returns and six arrows at %i',cols=>{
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
    const signs=meadowScenery(track).filter(item=>item.kind==='sign');
    expect(signs.map(s=>[s.bend,s.mirror])).toEqual([[102,false],[168,true],[212,false],[328,false],[400,true],[440,false]]);
    for(const [j,i] of [9,33,42,55,81,78].entries()) {
        const v=required(projectPoint(required(signs[j]),camera(i)) ?? undefined);
        expect(Math.abs(v.x-180)+3.5*v.scale).toBeLessThan(width*.37);
        expect(v.y).toBeLessThan(425);
    }
});

test.each([390,844])('two galleries open on the bay and leave the wheels clear at %i',cols=>{
    const width=cols*640/(1234-cols),zoom=(1234-cols)*3/640;
    tourCamera(width,course.camera);
    const view=(i:number,frame=0)=>tourBatches(track,course,pages,camera(i),station(track,i),width,frame,true,zoom);
    for(const i of [12,15,25,27]) {
        const scene=view(i);
        const roof=scene.filter(b=>b.rockDepths && b.page==='piste' && b.light===.41);
        expect(roof.length).toBeGreaterThan(0);
        for(const b of roof) {
            for(let j=1;j<b.vertices.length;j+=4) expect(required(b.vertices[j])).toBeLessThan(212);
        }
        expect(scene.some(b=>b.rockDepths && b.page==='lieu2' && b.light===.78)).toBe(true);
    }
    expect(view(19).filter(b=>b.light===.41).every(b=>Math.min(...required(b.rockDepths))>15)).toBe(true);
    for(const i of [0,31,32,33]) expect(view(i).some(b=>b.light===.41)).toBe(false);
    expect(view(31,20)).toEqual(view(31));
});

test('both underground intervals stop at the thresholds and leave the docks in daylight',()=>{
    const field=groundField(track,1024,true,course);
    const sample=(i:number)=>{
        const a=required(track.points[i]),b=required(track.points[i+1]);
        const x=Math.floor(((a.x+b.x)/2-field.x)*256/field.extent);
        const y=Math.floor(((a.y+b.y)/2-field.y)*256/field.extent);
        return field.mark[4*(y*256+x)];
    };
    expect(Array.from({length:32},(_,i)=>sample(i))).toEqual([
        128,128,128,128,128,128,128,128,128,128,128,0,0,0,0,0,0,0,0,128,128,128,128,128,0,0,0,0,0,0,0,128,
    ]);
    expect(track.walls.filter(Boolean)).toHaveLength(96);
    expect(track.trees).toHaveLength(31);
    const shader=tourShader(1,false,false,false,[],'cliff');
    expect(shader).toContain('water/81.');
    expect(shader).toContain('uDrift.z');
    expect(shader).toContain('atlas(uRails');
});

test('both portals and their interiors are solid from first sight to exit',()=>{
    const width=640*844/390;
    tourCamera(width,course.camera);
    for(const [start,end] of [[11,19],[24,31]] as const) {
        let visible=false;
        for(let i=start-11;i<end;i+=.125) {
            const along=station(track,i);
            const faces=tunnels(track,pages,{...camera(Math.floor(i)),...offset(track,along,0)},along,width);
            for(const b of faces) {
                if(b.light===1) visible=true;
                expect(b.alpha ?? 1,'station '+String(i)).toBe(1);
            }
        }
        expect(visible).toBe(true);
    }
});

const masks=new Map(['piste','lieu2'].map(page=>[page,alphaMask('public/derapage/rocher/'+page+'.webp')]));

test.each([[844,390],[932,430],[1280,800],[390,844],[430,932],[800,1280]] as const)(
    'unbroken gallery at %i × %i including both shoulders',(cols,rows)=>{
        const width=640*cols/rows;
        tourCamera(width,course.camera);
        for(const [start,end] of [[11,19],[24,31]] as const) {
            for(let step=0;step<=(end-start)*8;step++) for(const side of [-1,0,1]) for(const turn of [-.25,0,.25]) {
                const i=Math.min(end-.001,start+step/8),along=station(track,i);
                const eye={...camera(Math.floor(i)),...offset(track,along,side*required(track.widths[Math.floor(i)])/2)};
                eye.angle+=turn;
                const faces=tunnels(track,pages,eye,along,width);
                const top=scan(pages,masks,faces,cols,rows,320/rows);
                const horizon=scan(pages,masks,faces,cols,rows,212);
                const edge=(side:number)=>{
                    const p=projectPoint(offset(track,station(track,end),side),eye);
                    return p ? (p.x-180)*rows/640+cols/2 : side<0 ? 0 : cols;
                };
                const left=edge(-16),right=edge(16);
                for(let x=0;x<cols;x++) {
                    if(!top[x] || (!horizon[x] && (x+.5<left || x+.5>right))) {
                        throw new Error('Gap at '+JSON.stringify({i,side,turn,x,top:top[x],horizon:horizon[x],left,right}));
                    }
                }
            }
        }
    });

test('the painted grotto faces the road beside the shell',()=>{
    const width=640*844/390;
    tourCamera(width,course.camera);
    const scene=tourBatches(track,course,pages,camera(92),station(track,92),width,0,false,390*3/640);
    const front=required(scene.find(b=>b.plane?.site[1]==='grotte' && !b.plane.wall));
    const xs=front.vertices.filter((_,i)=>i%4===0).map(x=>422+(x-180)*390/640);
    expect(Math.min(...xs)).toBeLessThan(90);
    expect(Math.max(...xs)-Math.min(...xs)).toBeGreaterThan(150);
});

test('the overview and painted road use the same two gallery intervals',async()=>{
    const {inTunnel,tunnelIntervals}=await import('../src/games/derapage/surface');
    expect(tunnelIntervals(track)).toEqual([[11,19],[24,31]]);
    expect(track.points.flatMap((_,i)=>inTunnel(track,i) ? [i] : [])).toEqual([
        11,12,13,14,15,16,17,18,24,25,26,27,28,29,30,
    ]);
});

test.each([390,844])('the solid portal grows continuously through the old cutoff at %i',cols=>{
    const width=cols*640/(1234-cols);
    tourCamera(width,course.camera);
    for(const start of [11,24]) {
        const area=(distance:number)=>{
            const along=station(track,start)-distance;
            const eye={...camera(start-10),...offset(track,along,0)};
            let sum=0;
            for(const b of tunnels(track,pages,eye,along,width)) {
                if(b.light!==1) continue;
                expect(b.alpha ?? 1).toBe(1);
                const v=b.vertices;
                for(let j=0;j<b.indices.length;j+=4) {
                    const a=4*required(b.indices[j]),l=4*required(b.indices[j+1]),r=4*required(b.indices[j+2]);
                    const dx=(k:number)=>required(v[k])-required(v[a]);
                    const dy=(k:number)=>required(v[k+1])-required(v[a+1]);
                    sum+=Math.abs(dx(l)*dy(r)-dx(r)*dy(l))/2;
                }
            }
            return sum;
        };
        expect(Math.abs(area(52.001)-area(51.999))).toBeLessThan(12);
        for(const d of [53,52,48,44,40,36,32,30]) {
            for(const step of [-.001,.001]) expect(Math.abs(area(d+step)-area(d))).toBeLessThan(12);
        }
        expect(area(42)).toBeGreaterThan(0);
        expect(area(42)).toBeLessThan(area(32));
    }
});
