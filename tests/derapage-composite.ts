import { spawnSync } from 'node:child_process';
import { openSync, closeSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { required } from '../src/engines/derapage/access';
import { Engine, FIXED_MS } from '../src/engines/derapage/engine';
import { nearest } from '../src/engines/derapage/track';
import { Ground3d } from '../src/games/derapage/ground3d';
import { MeadowAtlas, residentScale, type Atlas } from '../src/games/derapage/meadow-atlas';
import { playerScale } from '../src/games/derapage/meadow';
import { tours } from '../src/games/derapage/places';
import { tourBatches } from '../src/games/derapage/tour-view';
import { BEHIND, FOCAL, HORIZON, tourCamera } from '../src/games/derapage/view3d';

// Distinct material IDs survive the shader's shadow and distance filters.
// Asphalt red, planks yellow, kerb green, rock magenta, distant scenery blue.
export function composite(dir:string,level:number,w:number,stations:number[]) {
    const race=new Engine(level,28),track=race.track,course=required(tours[level]);
    const pages=new Map(['piste',...course.places.map(p=>p.page)].map(key=>{
        const atlas=JSON.parse(readFileSync('public/derapage/'+course.folder+'/'+key+'.json','utf8')) as Atlas;
        atlas.resident=key==='piste' ? 1 : residentScale(course,key);
        return [key,atlas];
    }));
    const h=1234-w,width=640*w/h,zoom=3*h/640,height=tourCamera(width,course.camera);
    const kartHalf=220*playerScale(w*3,h*3,3)*BEHIND/(FOCAL*zoom);
    const uploads:Uint8Array[]=[],atlas=Buffer.alloc(16*16*4);
    const colors:Record<string,number[]>={bitume:[255,0,0],tablier:[255,255,0],vibreur:[0,255,0],bois:[255,0,255],herbe:[255,0,255]};
    let tile=0;
    const textures={
        exists:()=>false,addUint8Array:(_:string,data:Uint8Array)=>{uploads.push(data);},
        get:()=>({get:(name:string)=>{
            const cutX=tile%4*4,cutY=Math.floor(tile++/4)*4;
            for(let y=0;y<4;y++) for(let x=0;x<4;x++) atlas.set([...(colors[name] ?? [255,255,255]),255],4*((15-cutY-y)*16+cutX+x));
            return {cutX,cutY,cutWidth:4,cutHeight:4,source:{width:16,height:16}};
        }}),
    };
    type Program={fragmentSource:string;setupUniforms:(set:(name:string,value:number|number[])=>void)=>void};
    let shader:Program|undefined,depth=NaN;
    const add={shader:(config:Program)=>{
        shader=config;
        return {setOrigin(){return this;},setDepth(z:number){depth=z;return this;},setPosition(){return this;},
            setSize(){return this;},setDisplaySize(){return this;},setVisible(){return this;}};
    }};
    const ground=new Ground3d({textures,add} as never);
    ground.ready(track,new MeadowAtlas({} as never,'panda').palette,course);
    const commands:string[]=[];
    const views=stations.map(i=>{
        const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        return {camera,along:required(track.distances[i])};
    });
    if(level===24) {
        // With untouched steering the kart leaves the last open section.
        for(const step of [2220,2340,2465]) {
            race.step((step-race.frames)*FIXED_MS);
            const {x,y,angle}=required(race.karts[0]);
            views.push({camera:{x,y,angle},along:nearest(track,{x,y}).along});
        }
    }
    for(const {camera,along} of views) {
        ground.draw(track,camera,{left:180-width/2,width,horizon:HORIZON,heightFocal:height*FOCAL,
            focal:FOCAL,behind:BEHIND,zoom,skyFade:0,kartHalf},{top:0,high:0,haze:0});
        required(shader).setupUniforms((name,value)=>{
            const v=Array.isArray(value) ? value : [value];
            commands.push(name,String(v.length),...v.map(String));
        });
        const layers=tourBatches(track,course,pages,camera,along,width,0,false,zoom,kartHalf)
            .filter(b=>b.depth<1.9 && b.indices.length).map(b=>{
                const xy:number[]=[];
                for(const [j,k] of b.indices.entries()) if(j%4!==3) {
                    xy.push(2*(required(b.vertices[k*4])-180)/width,1-required(b.vertices[k*4+1])/320);
                }
                return {depth:b.depth,data:[xy.length/2,b.alpha ?? 1,...xy]};
            });
        layers.push({depth,data:[0,1]});
        commands.push('frame',String(layers.length));
        for(const layer of layers.sort((a,b)=>a.depth-b.depth)) commands.push(layer.data.join(' '));
    }
    const source=join(dir,'ground.frag');
    writeFileSync(source,required(shader).fragmentSource);
    const input=join(dir,'frames');
    writeFileSync(input,Buffer.concat([...uploads,atlas,Buffer.from(commands.join(' '))]));
    const fd=openSync(input,'r');
    const result=spawnSync(join(dir,'composite'),[String(w),String(h),source],{
        stdio:[fd,'pipe','pipe'],maxBuffer:36_000_000,
        env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}});
    closeSync(fd);
    if(result.error) throw result.error;
    if(result.status!==0) throw new Error('GLES '+String(result.status)+' '+result.stderr.toString());
    const errors:string[]=[];
    const first=Math.floor(h*.17),rows=Math.floor(h*.42)-first;
    if(result.stdout.length!==views.length*rows*w*4) throw new Error('incomplete GLES frames');
    for(const frame of views.keys()) {
        const i=stations[frame];
        const bridge=level===24 && i!==undefined && i>=54 && i<=61;
        let front=0,under=0,contact=0;
        const kerb=[0,0],rock=[0,0],voids=[0,0];
        for(let row=0;row<rows;row++) for(let x=0;x<w;x++) {
            const k=4*((frame*rows+row)*w+x);
            const r=required(result.stdout[k]),g=required(result.stdout[k+1]),b=required(result.stdout[k+2]);
            const side=x<w/2 ? 0 : 1;
            if(r>140 && b<40 && (bridge ? g>150 : g<40) && Math.abs(x-w/2)<.15*w) {
                if(row+first<h*.26) under++;
                else front++;
            }
            if(b>200 && r>140 && g<40 && Math.abs(x-w/2)<20 && Math.abs(row+first-h*.22)<5) contact++;
            if(g>140 && r<40 && b<40) kerb[side]=required(kerb[side])+1;
            if(b>200 && r>140 && g<40) rock[side]=required(rock[side])+1;
            if(b>200 && r<40 && g<40 && Math.abs(x-w/2)>.3*w) voids[side]=required(voids[side])+1;
        }
        if(i===undefined) {
            if(contact<300) errors.push(JSON.stringify({frame,contact}));
            continue;
        }
        // In the hairpin the next length of roadway fills the right side.
        const cliff=i<18 || (i>=28 && i<49) ? 1 : 0;
        const canyon=bridge ? Math.min(...voids) : Math.min(...rock,required(voids[cliff]));
        if(Math.min(front,under,...kerb)<100 || (level===24 && canyon<100)) {
            errors.push(JSON.stringify({i,front,under,kerb,rock,voids}));
        }
    }
    return errors;
}
