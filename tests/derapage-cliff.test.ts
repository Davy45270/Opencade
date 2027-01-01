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

// Interpolate UV / depth and 1 / depth like the street pass. Only holes
// in the three painted arches count as intentional openings.
function scan(faces:ReturnType<typeof tunnels>,cols:number,rows:number,y:number) {
    const covered=new Uint8Array(cols);
    for(const {vertices:v,indices,rockDepths,page} of faces) {
        const {w,h}=required(pages.get(page)).meta.size,mask=required(masks.get(page));
        const depths=required(rockDepths);
        for(let j=0;j<indices.length;j+=4) {
            const hits=[];
            for(let k=0;k<3;k++) {
                const a=required(indices[j+k]),b=required(indices[j+(k+1)%3]);
                const top=required(v[4*a+1]),bottom=required(v[4*b+1]);
                if((top>y)===(bottom>y)) continue;
                const t=(y-top)/(bottom-top),l=(1-t)/required(depths[a]),r=t/required(depths[b]);
                const x=required(v[4*a])*(1-t)+required(v[4*b])*t;
                hits.push({x:(x-180)*rows/640+cols/2,z:l+r,
                    u:required(v[4*a+2])*l+required(v[4*b+2])*r,
                    v:required(v[4*a+3])*l+required(v[4*b+3])*r});
            }
            if(!hits.length) continue;
            const [a,b]=hits.sort((l,r)=>l.x-r.x).map(required);
            if(!a || !b) throw new Error('Incomplete triangle');
            for(let col=Math.ceil(a.x-.5);col+.5<b.x;col++) {
                const t=(col+.5-a.x)/(b.x-a.x),z=a.z*(1-t)+b.z*t;
                const u=Math.floor(w*(a.u*(1-t)+b.u*t)/z),v=Math.floor(h*(a.v*(1-t)+b.v*t)/z);
                if(required(mask[v*w+u])>=128) covered[col]=1;
                else if(page==='lieu2' && v>=643 && v<=675 &&
                    ((u>=788 && u<=826) || (u>=850 && u<=889) || (u>=912 && u<=950))) covered[col]=2;
            }
        }
    }
    return covered;
}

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
                const top=scan(faces,cols,rows,320/rows);
                const horizon=scan(faces,cols,rows,212);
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
