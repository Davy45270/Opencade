import { clairiereShift } from '../src/games/derapage/clairiere';
import { brumesShift } from '../src/games/derapage/brumes';
import { tessellesShift } from '../src/games/derapage/tesselles';
import { gardenHorizon, jardinShift } from '../src/games/derapage/jardin';
import { spisShift } from '../src/games/derapage/spis';
import { regateShift } from '../src/games/derapage/regate';
import { bocageShift } from '../src/games/derapage/bocage';
import { mountainShift } from '../src/games/derapage/mountain';
import { vineyardShift } from '../src/games/derapage/vineyard';
import { marshShift } from '../src/games/derapage/marsh';
import { streetFragment } from '../src/games/derapage/street-gl';
import { alphaMask } from './derapage-alpha';
import { spawnSync } from 'node:child_process';
import { openSync, closeSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { required } from '../src/engines/derapage/access';
import { Engine, FIXED_MS } from '../src/engines/derapage/engine';
import { nearest } from '../src/engines/derapage/track';
import { Ground3d } from '../src/games/derapage/ground3d';
import { MeadowAtlas, residentScale, type Atlas } from '../src/games/derapage/meadow-atlas';
import { playerScale } from '../src/games/derapage/meadow';
import { obstaclePlace, tours } from '../src/games/derapage/places';
import { tourBatches } from '../src/games/derapage/tour-view';
import { BEHIND, FOCAL, HORIZON, projectPoint, tourCamera } from '../src/games/derapage/view3d';

// Distinct material IDs survive the shader's shadow and distance filters.
// Asphalt red, planks yellow, kerb green, rock magenta, distant scenery blue.
type WallReport={peak:number;over:number;count:number;stone:number;detail:number};
export function composite(dir:string,level:number,w:number,stations:number[],mode:'vines'):{over:number;green:number[]};
export function composite(dir:string,level:number,w:number,stations:number[],sharp:true|'detail'):WallReport;
export function composite(dir:string,level:number,w:number,stations:number[]):string[];
export function composite(dir:string,level:number,w:number,stations:number[],mode:'shore'):{water:number;bank:number};
export function composite(dir:string,level:number,w:number,stations:number[],mode:'quay'|'soil'|'empty'|'sea'):{peak:number;mean:number;shares:number[]};
export function composite(dir:string,level:number,w:number,stations:number[],mode:boolean|'vines'|'quay'|'detail'|'shore'|'soil'|'empty'|'sea'=false) {
    const sharp=mode===true || mode==='detail',soil=mode==='quay' || mode==='sea' || mode==='soil' || mode==='empty',vines=mode==='vines',shore=vines || mode==='shore' || soil;
    const race=new Engine(level,28),track=race.track,course=required(tours[level]);
    const clipped=course.autumn && !sharp;
    const mosaic=course.folder==='tesselles';
    const mist=course.autumn || course.folder==='brumes';
    const full=mist || mosaic || level===5 || level===13 || level===12 || level===11 || level===10 || level===1 || level===4 || level===7 || level===8 || level===9 || level===27 || level===21 || sharp || level===29 || level===24;
    const keys=['piste',...course.places.map(p=>p.page),...(full ? ['obstacles'] : [])];
    const pages=new Map(keys.map(key=>{
        const atlas=JSON.parse(readFileSync('public/derapage/'+course.folder+'/'+key+'.json','utf8')) as Atlas;
        atlas.resident=key==='piste' ? 1 : residentScale(course,key);
        return [key,atlas];
    }));
    const masks:Buffer[]=[];
    for(const key of full && mode!=='quay' ? keys : []) {
        const {w,h}=required(pages.get(key)).meta.size;
        masks.push(Buffer.from([w&255,w>>8,h&255,h>>8]),alphaMask('public/derapage/'+course.folder+'/'+key+'.webp'));
    }
    const h=1234-w,width=640*w/h,zoom=3*h/640,height=tourCamera(width,course.camera);
    const kartHalf=220*playerScale(w*3,h*3,3)*BEHIND/(FOCAL*zoom);
    const uploads:Uint8Array[]=[],atlas=Buffer.alloc(16*16*4);
    // The marsh grille is the start checker painted on the road.
    const colors:Record<string,number[]>={bitume:[255,0,0],lattes:[255,255,0],or:[255,0,255],jade:[255,0,255],tablier:[255,255,0],vibreur:[0,255,0],rouge:[255,0,255],gravier:[255,0,255],braise:[255,0,255],bois:[255,0,255],dalles:[255,0,255],galets:[255,0,255],grille:mist || mosaic || level===5 || level===13 || level===12 || level===11 || level===10 || level===7 || level===9 ? [255,0,0] : [255,0,255],eau:[255,0,255],herbe:[255,0,255]};
    // Cyan water, magenta exposed bank (including grass), blue scenery.
    if(mist) colors.bordSable=[255,0,255];
    if(shore && !soil) for(const key of ['or','jade','eau']) colors[key]=[0,255,255];
    // Empty ground includes moss, leaves and grass at every distance.
    // Flat landing meshes do not count as upright cover in this pass.
    if(mode==='sea') {
        colors.panorama=colors.jade=colors.eau=[255,0,255];
        if(mist) { colors.or=[255,0,255]; colors.panorama=colors.bordSable=[0,0,0]; }
        colors.galets=colors.lattes=colors.herbe=[0,0,0];
    } else if(mode==='empty') {
        if(mosaic) { colors.panorama=colors.jade=colors.eau=[0,0,0]; colors.lattes=[255,0,255]; }
        else if(mist) { colors.panorama=colors.or=colors.jade=colors.eau=[0,0,0]; colors.lattes=[255,0,255]; }
        else if(level===5) { colors.jade=colors.eau=[0,0,0]; colors.lattes=[255,0,255]; }
        else if(level===13 || level===12) colors.or=colors.jade=colors.eau=[0,0,0];
        else if(level===11) colors.lattes=[255,0,255];
        else colors.eau=[0,0,0];
    } else if(soil && level===11) {
        colors.or=colors.jade=colors.eau=colors.herbe=[0,0,0];
    } else if(soil && level===10) {
        // Gravel and paving count as bare. Moss, leaf litter and water do not.
        colors.or=colors.jade=colors.eau=[0,0,0];
    } else if(soil) colors.herbe=[0,0,0];
    let tile=0;
    const textures={
        exists:()=>false,addUint8Array:(_:string,data:Uint8Array)=>{uploads.push(data);},
        get:()=>({get:(name:string)=>{
            if(vines) {
                const sheet=required(pages.get('piste')),f=required(sheet.frames[name]).frame;
                return {cutX:f.x,cutY:f.y,cutWidth:f.w,cutHeight:f.h,source:{width:sheet.meta.size.w,height:sheet.meta.size.h}};
            }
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
    const stream:Buffer[]=[];
    const commands:string[]=[];
    const views=stations.map(i=>{
        const p=required(track.points[i]),q=required(track.points[(i+1)%96]);
        const camera={...p,...(course.autumn ? {shift:clairiereShift(i,width)} : mist ? {shift:brumesShift(i,width)} : mosaic ? {shift:tessellesShift(i,width)} : level===5 ? {shift:jardinShift(i,width)} : level===13 ? {shift:spisShift(i,width)} : level===12 ? {shift:regateShift(i,width)} : level===11 ? {shift:bocageShift(i,width)} : level===10 ? {shift:mountainShift(i,width)} : level===9 ? {shift:vineyardShift(i,width)} : level===7 ? {shift:marshShift(i,width)} : {}),angle:Math.atan2(q.y-p.y,q.x-p.x)};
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
    for(const [index,{camera,along}] of views.entries()) {
        const elevation=course.folder==='jardin' ? tourCamera(width,course.camera,gardenHorizon(required(stations[index]),width)) : height;
        ground.draw(track,camera,{left:180-width/2,width,horizon:HORIZON,heightFocal:elevation*FOCAL,
            focal:FOCAL,behind:BEHIND,zoom,skyFade:0,kartHalf},{top:0,high:0,haze:0});
        required(shader).setupUniforms((name,value)=>{
            const v=Array.isArray(value) ? value : [value];
            commands.push(name,String(v.length),...v.map(String));
        });
        const scene=mode==='quay' ? [] : tourBatches(track,course,pages,camera,along,width,0,false,zoom,kartHalf);
        if(full && mode!=='quay') {
            const standard=course.autumn ? ['bacFleurs',51.5,83.5] as const : mist ? ['bacFleurs',62.5,81.5] as const : mosaic ? ['bacFleurs',59,81] as const : level===5 ? ['bacBuis',38.5,61.5] as const : level===13 ? ['tonneauSpi',70.5,81.5] as const : level===12 ? ['tonneauPort',64.5,77.5] as const : level===11 ? ['soucheBocage',76.5,80.5] as const : level===10 ? ['soucheMontagne',65,68] as const : level===9 ? ['tonneauVigne',43.5,63.5] as const : level===7 ? ['soucheMarais',55.5,66.5] as const : level===4 ? ['bornePort',62.5,70.5] as const : level===1 ? ['borneOr',39.5,40.5] as const : level===8 ? ['soucheFleurie',56,66] as const : level===27 ? ['soucheAlpine',69.5,69.5] as const : level===21 ? ['buisObstacle',67.5,67.5] as const : level===23 ? ['pot',147/.91,226] as const :
                level===26 ? ['roche',67,79] as const : level===29 ? ['gresRouge',81,81] as const : ['bloc',80,81] as const;
            for(const tree of track.trees) {
                const p=projectPoint(tree,camera);
                if(!p) continue;
                const prop=level===10 || level===9 ? obstaclePlace(course,pages,nearest(track,tree).index) : undefined;
                const page=prop?.page ?? 'obstacles',sheet=required(pages.get(page)),{w,h}=sheet.meta.size;
                const [name,base,centre]=prop?.obstacle==='cuivre' ? ['cuivre',45,52] as const :
                    prop?.obstacle==='auge' ? ['auge',45.5,50.5] as const :
                    prop?.obstacle==='hotte' ? ['hotte',37.5,39.5] as const :
                    prop?.obstacle==='foin' ? ['foin',46,50] as const :
                    prop?.obstacle==='panier' ? ['panier',45,54] as const :
                    prop?.obstacle==='pommes' ? ['pommes',45.5,46.5] as const : standard;
                const f=required(sheet.frames[name]).frame;
                const scale=Math.min(tree.radius*p.scale/base,(name==='bacFleurs' || name==='bacBuis' || name==='tonneauPort' ? 1.99 : 2)/zoom);
                const vertices=[];
                for(const u of [0,1]) for(const v of [0,1]) {
                    vertices.push(p.x+(u*f.w-centre)*scale,p.y+(v-1)*f.h*scale,(f.x+u*f.w)/w,(f.y+v*f.h)/h);
                }
                scene.push({page,vertices,depth:3+100/(1+p.depth),indices:[0,1,2,0,1,2,3,0]});
            }
        }
        // Perspective-correct UV and depth per corner. Use the actual
        // silhouettes so openings in arches and ledges remain transparent.
        // Falling petals, ripples and reflections are not upright cover.
        // The procedural cloud has no atlas texels and cannot count as planting.
        const painted=scene.filter(b=>!b.fog);
        // A raised turf patch is still bare ground. Classify by atlas
        // coordinates so an old batch mixing grass and flowers also works.
        const turf=course.autumn && soil ? ['herbe','bordSable','or','brin0','brin1','brin2','brin3'].map(key=>{
            const sheet=required(pages.get('piste')),f=required(sheet.frames[key]).frame;
            return (u:number,v:number)=>{
                const x=u*sheet.meta.size.w,y=v*sheet.meta.size.h;
                return x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h;
            };
        }) : [];
        const upright=(mist || mosaic || level===5 || level===13 || level===12 || level===11) && soil ? painted.filter(b=>b.depth!==1.9 && b.alpha!==.31 && !b.waterEffect) : painted;
        const plants=(b:typeof scene[number])=>{
            if(b.vegetation) return true;
            if(b.edgeDepths || b.depth<=3 || b.rail || b.plane || b.rockDepths || b.floorDepths) return false;
            const sheet=required(pages.get(b.page));
            const x=required(b.vertices[2])*sheet.meta.size.w,y=required(b.vertices[3])*sheet.meta.size.h;
            return Object.entries(sheet.frames).some(([name,{frame:f}])=>
                /^(herbe|or$|bordSable|massif|brin|arbre|touffe|rive|cep)/.test(name) &&
                x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h);
        };
        const layers=upright.filter(b=>(!vines || plants(b)) && ((mode!=='empty' && mode!=='sea') || !b.floorDepths) && (full || b.depth<1.9) && b.indices.length).map(b=>{
            const xy:number[]=[];
            for(let j=0;j<b.indices.length;j+=4) {
                const tri=b.indices.slice(j,j+3);
                const start=required(tri[0])*4;
                if(b.page==='piste' && !b.edgeDepths && b.depth>3 &&
                    turf.some(matches=>matches(required(b.vertices[start+2]),required(b.vertices[start+3])))) continue;
                const ys=tri.map(k=>required(b.vertices[k*4+1]));
                if(!sharp && !shore && (Math.min(...ys)>534 || Math.max(...ys)<369)) continue;
                for(const k of tri) {
                    const z=b.rockDepths?.[k] ?? b.floorDepths?.[k] ?? b.edgeDepths?.[k>>1] ?? b.plane?.z[k>>1] ??
                        (b.depth>3 ? 100/(b.depth-3)-1 : 0);
                    xy.push(2*(required(b.vertices[k*4])-180)/width,1-required(b.vertices[k*4+1])/320,
                        required(b.vertices[k*4+2]),required(b.vertices[k*4+3]),z);
                }
            }
            const mask=full ? (clipped && b.vegetation ? -1 : 1)*(keys.indexOf(b.page)+1) : 0;
            const alpha=vines ? 1 : b.alpha ?? 1;
            const sheet=required(pages.get(b.page)),ratio=sheet.resident ?? 1;
            // A constant-colour return has no painted texture axes.
            const face=mode==='detail' ? !b.plane : level===29 ? b.rockDepths : b.plane && b.vertices[2]!==b.vertices[10];
            const size=sheet.meta.size;
            const info=sharp && face ? [Math.floor(size.w*ratio),Math.floor(size.h*ratio),b.rockFootprint ?? 0,
                ...(b.rockMap ?? [0,0,0,0]),...(b.rockLimits ?? [0,0,0,0])] : [];
            return {info,depth:b.depth,fade:b.depth>3 && alpha<1,alpha,mask,xy};
        }).filter(layer=>layer.xy.length);
        layers.push({info:[],depth,fade:false,alpha:1,mask:0,xy:[]});
        commands.push('frame',String(layers.length));
        stream.push(Buffer.from(commands.join(' ')+'\n'));
        commands.length=0;
        // Transfer the same float precision as the vertex buffer.
        for(const {alpha,mask,xy,info} of layers.sort((a,b)=>Number(a.fade)-Number(b.fade) || a.depth-b.depth)) {
            stream.push(Buffer.from([xy.length/5,alpha,mask,...(sharp && xy.length ? info.length ? info : [0,0,0,0,0,0,0,0,0,0,0] : [])].join(' ')+'\n'));
            if(xy.length) stream.push(Buffer.from(Float32Array.from(xy).buffer));
        }
    }
    const source=join(dir,'ground.frag');
    // Count even a sliver of soil in the fade into the panorama. Keep the
    // real outer edge and all silhouettes but remove attenuation inside it.
    const fragment=required(shader).fragmentSource;
    // Mark every fragment that actually samples the sea beneath the quay.
    // Probe the base layer alone so props and translucent overlays cannot hide leaks.
    const groundSource=vines ? fragment.replace('vec4(color*opacity,opacity)',
        'vec4(d<=1.26 ? 1. : 0.,color.g>max(color.r,color.b)*1.04 ? 1. : 0.,0.,1.)') : mist && soil ? fragment.replace('vec4(color*opacity,opacity)',
        `vec4(d>1.26 && mark.g${mode==='sea' ? '>' : '<='}.76 ? vec3(1.,0.,1.) : vec3(0.),1.)`) : mode==='quay' ? fragment
        .replace('vec3 atlas(vec4 rect,vec2 p) {',`bool wetPixel=false;
vec3 atlas(vec4 rect,vec2 p) {
    if(all(equal(rect,uWater))) wetPixel=true;`)
        .replace('gl_FragColor=vec4(color*opacity,opacity);',`
    bool apron=mark.b>.1 && d>1.26 && coarse<=uKerbStyle.y+.5;
    gl_FragColor=vec4(apron ? (wetPixel ? vec3(1.,0.,1.) : vec3(0.,1.,0.)) :
        vec3(0.,0.,wetPixel ? 1. : 0.),1.);`) : soil ? fragment.replace('vec4(color*opacity,opacity)',
        'vec4(color,sign(opacity))') : fragment;
    if(soil && groundSource===fragment) throw new Error('Missing ground opacity probe');
    writeFileSync(source,sharp ? groundSource.replace('void main','void surface')+
        '\nvoid main(){surface();gl_FragColor=vec4(0.,0.,0.,1.);}' : groundSource);
    const probe=join(dir,'walls.frag');
    if(sharp) writeFileSync(probe,wallProbe());
    if(clipped) {
        // Execute the production discard path before writing diagnostic
        // colours. Red is locked after drawing the road, blue marks foliage.
        const plant=streetFragment.replace('varying vec2 paint;', 'const vec2 paint=vec2(1.,101.);')
            .replace('void main()', 'void foliage()');
        writeFileSync(probe,plant+`
uniform vec4 ink;
void main(){
    vec4 c=texture2D(sheet,uv);
    if(ink.r>0.) foliage();
    else if(c.a<.5) discard;
    gl_FragColor=vec4(0.,${vines ? 'c.g>max(c.r,c.b)*1.04 ? 1. : 0.' : '0.'},1.,ink.a);
}`);
    }
    const input=join(dir,'frames');
    writeFileSync(input,Buffer.concat([...uploads,atlas,Buffer.from([masks.length/2]),...masks,...stream]));
    const fd=openSync(input,'r');
    const result=spawnSync(join(dir,'composite'),[String(w),String(h),source,...(clipped ? [probe,vines ? 'vines' : shore ? 'shore' : 'road'] : sharp ? [probe] : shore ? ['shore'] : [])],{
        stdio:[fd,'pipe','pipe'],maxBuffer:sharp || shore ? views.length*w*h*4 : 36_000_000,
        env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}});
    closeSync(fd);
    if(result.error) throw result.error;
    if(result.status!==0) throw new Error('GLES '+String(result.status)+' '+result.stderr.toString());
    if(vines) {
        if(result.stdout.length!==views.length*w*h*4) throw new Error('incomplete vineyard frames');
        let over=0;
        const green=views.map((_,frame)=>{
            let count=0,area=0;
            for(let k=4*frame*w*h;k<4*(frame*w*h+w*Math.floor(h*(640-213)/640));k+=4) {
                if(result.stdout[k]===255) {
                    if(result.stdout[k+2]===255) over++;
                } else {
                    area++;
                    if(result.stdout[k+1]===255) count++;
                }
            }
            return count/area;
        });
        return {over,green};
    }
    if(soil) {
        const pixels=w*h;
        if(result.stdout.length!==views.length*pixels*4) throw new Error('incomplete soil frames');
        const shares=views.map((_,frame)=>{
            let bare=0,sea=0,stone=0;
            for(let k=4*frame*pixels;k<4*(frame+1)*pixels;k+=4) {
                if(mode==='quay') {
                    if(result.stdout[k+1]===255) stone++;
                    if(result.stdout[k]===0 && result.stdout[k+2]===255) sea++;
                }
                if(required(result.stdout[k])>110 && required(result.stdout[k+2])>110 && required(result.stdout[k+1])<110) bare++;
            }
            if(mode==='quay' && (!sea || !stone)) throw new Error('Missing sea or stone in quay probe');
            return bare/pixels;
        });

        if(mist) console.log({w,mode,shares:shares.map((n,k)=>[stations[k],Math.round(n*10000)])});
        return {shares,peak:Math.max(...shares),mean:shares.reduce((a,b)=>a+b)/shares.length};
    }
    if(shore) {
        const pixels=views.length*w*h;
        if(result.stdout.length!==pixels*4) throw new Error('incomplete shore frames');
        let water=0,bank=0;
        for(let i=0;i<result.stdout.length;i+=4) {
            if(required(result.stdout[i+2])<150) continue;
            const r=required(result.stdout[i]),g=required(result.stdout[i+1]);
            if(g-r>80) water++;
            if(r-g>80) bank++;
        }
        return {water:water/pixels,bank:bank/pixels};
    }
    if(sharp) {
        if(result.stdout.length!==views.length*w*h*4) throw new Error('incomplete wall frames');
        // Blue 254 carries the red intensity of the procedural surface.
        // Count horizontal contrasts of at least 12 levels within that surface.
        let peak=0,over=0,count=0,stone=0,edges=0;
        for(let i=0;i<result.stdout.length;i+=4) {
            if(required(result.stdout[i+2])===254) {
                stone++;
                if(i%(4*w) && result.stdout[i-2]===254 &&
                    Math.abs(required(result.stdout[i])-required(result.stdout[i-4]))>=12) edges++;
                continue;
            }
            if(required(result.stdout[i+2])!==255) continue;
            const size=(256*required(result.stdout[i])+required(result.stdout[i+1]))/100;
            count++;
            peak=Math.max(peak,size);
            if(size>2) over++;
        }
        const detail=edges/stone;
        console.log({level,w,peak,over,count,stone,detail});
        return {peak,over,count,stone,detail};
    }
    const errors:string[]=[];
    const first=Math.floor(h*.17),rows=Math.floor(h*.42)-first;
    if(result.stdout.length!==views.length*rows*w*4) throw new Error('incomplete GLES frames');
    for(const frame of views.keys()) {
        const i=stations[frame];
        const bridge=i!==undefined && (level===10 ? i>=76 && i<=88 : level===9 ? i>=63 && i<=74 : level===7 ? i>=57 && i<=70 : level===24 && i>=54 && i<=61);
        let front=0,under=0,contact=0;
        const kerb=[0,0],rock=[0,0],voids=[0,0];
        let clear=0;
        for(let row=0;row<rows;row++) {
            let streak=0,widest=0;
            for(let x=0;x<w;x++) {
                const k=4*((frame*rows+row)*w+x);
                const r=required(result.stdout[k]),g=required(result.stdout[k+1]),b=required(result.stdout[k+2]);
                const side=x<w/2 ? 0 : 1;
                // Red asphalt, yellow timber and white paint or boost
                // all belong to the same connected driveable interval.
                streak=r>140 && (b<60 || g>120) && Math.abs(x-w/2)<.32*w ? streak+1 : 0;
                widest=Math.max(widest,streak);
                if(r>140 && b<40 && (bridge ? g>150 : g<40) && Math.abs(x-w/2)<.15*w) {
                    if(row+first<h*.26) under++;
                    else front++;
                }
                if(b>200 && r>140 && g<40 && Math.abs(x-w/2)<20 && Math.abs(row+first-h*.22)<5) contact++;
                if(g>140 && r<40 && b<40) kerb[side]=required(kerb[side])+1;
                if(b>200 && r>140 && g<40) rock[side]=required(rock[side])+1;
                if(b>200 && r<40 && g<40 && Math.abs(x-w/2)>.3*w) voids[side]=required(voids[side])+1;
            }
            if(widest>=Math.min(.22*w,.32*h)) clear++;
        }
        if(full && i!==undefined && clear<.65*rows) errors.push(JSON.stringify({i,clear,rows}));
        if(i===undefined) {
            if(contact<300) errors.push(JSON.stringify({frame,contact}));
            continue;
        }
        // In the hairpin the next length of roadway fills the right side.
        const cliff=i<18 || (i>=28 && i<49) ? 1 : 0;
        const canyon=bridge ? Math.min(...voids) : Math.min(...rock,required(voids[cliff]));
        if(Math.min(front,under,...kerb)<100 || (level===24 && canyon<100) || (level===29 && Math.min(...rock)<100)) {
            errors.push(JSON.stringify({i,front,under,kerb,rock,voids}));
        }
    }
    return errors;
}

// Give the base coat a colour outside the output gamut. Any contribution
// from it survives the real fragment shader, including an added detail layer.
// Invert the perspective UV Jacobian at each visible sample. The buffer is
// CSS-sized, the physical display has three pixels per sample along each axis.
function wallProbe() {
    return `#extension GL_OES_standard_derivatives : enable
#define ROCK_DERIVATIVES
`+streetFragment.replace('varying vec2 paint;',`uniform vec2 paint;
uniform vec2 pixels;`).replace('void main()', 'void surface()')
        .replace('texture2D(sheet,uv)', 'vec4(vec3(4096.),texture2D(sheet,vec2(uv.x,1.-uv.y)).a)')+`
void main(){
    float w=gl_FragCoord.w;
    vec2 p=uv*pixels*w;
    vec2 x=dFdx(p)-uv*pixels*dFdx(w),y=dFdy(p)-uv*pixels*dFdy(w);
    float det=abs(x.x*y.y-x.y*y.x);
    float size=3.*w*max(length(vec2(x.x,y.x)),length(vec2(x.y,y.y)))/max(det,1.e-16);
    surface();
    float code=min(65535.,ceil(size*100.));
    if(pixels.x>0. && gl_FragColor.r<=1.5){
        gl_FragColor=vec4(gl_FragColor.r,0.,254./255.,1.);
        return;
    }
    gl_FragColor=pixels.x>0. && det>0. ? vec4(floor(code/256.),mod(code,256.),255.,255.)/255. : vec4(0.,0.,0.,1.);
}`;
}
