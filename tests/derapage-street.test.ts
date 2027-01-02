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
import { ribbonHorizon, ribbonShift } from '../src/games/derapage/ribbon';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import type Phaser from 'phaser';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { at, nearest } from '../src/engines/derapage/track';
import { groundField } from '../src/games/derapage/ground3d';
import { meadowKey, residentScale, type Atlas } from '../src/games/derapage/meadow-atlas';
import { obstaclePlace, station, tours } from '../src/games/derapage/places';
import { StreetPass } from '../src/games/derapage/street-gl';
import { billboards, TourView, tourBatches } from '../src/games/derapage/tour-view';
import { BEHIND, HEIGHT, HORIZON, FOCAL, projectPoint, setCameraHeight, tourCamera, type Camera } from '../src/games/derapage/view3d';
import { alphaMask } from './derapage-alpha';

vi.setConfig({testTimeout:20000});

afterEach(()=>{ setCameraHeight(7); });
const width=844*640/390;
function course(level:number) {
    const track=new Engine(level,28).track,tour=required(tours[level]);
    groundField(track,1024,true,tour);
    const sheets=new Map<string,Atlas>(),masks=new Map<string,Buffer>();
    for(const page of ['piste',...tour.places.map(p=>p.page)]) {
        const path='public/derapage/'+tour.folder+'/'+page;
        sheets.set(page,JSON.parse(readFileSync(path+'.json','utf8')) as Atlas);
        masks.set(meadowKey(page),alphaMask(path+'.webp'));
    }
    function frame(s:number,degrees:number) {
        tourCamera(width,tour.camera);
        const a=at(track,s-.5),b=at(track,s+.5);
        const camera={...at(track,s),angle:Math.atan2(b.y-a.y,b.x-a.x)+degrees*Math.PI/180};
        return tourBatches(track,tour,sheets,camera,s,width,0,false,390*3/640,2.565)
            .filter(b=>b.depth>3 && b.depth<100);
    }
    return {track,tour,sheets,masks,frame};
}

// Consume the actual interleaved vertices, texture bindings and depth mask.
// White scenery over black measures the contribution of the covered scene.
function raster({sheets,masks,track,tour}:ReturnType<typeof course>,cols:number,rows:number,viewWidth=width,barrels=false) {
    const pixels=new Float32Array(cols*rows),depths=new Float32Array(cols*rows);
    const seen=new Array<string>(cols*rows),strength=new Float32Array(cols*rows);
    let write=true,page='',data=new Float32Array(0);
    const events=new EventEmitter();
    let buffers=0,programs=0,testing=false,buffer:unknown,program:unknown;
    let ordered=true,submitted=0;
    const fades:number[]=[];
    const gl=new Proxy({
        DEPTH_TEST:1,
        enable:(mode:number)=>{ if(mode===1) testing=true; },
        disable:(mode:number)=>{ if(mode===1) testing=false; },
        createBuffer:()=>++buffers,deleteBuffer:()=>{ buffers--; },
        createProgram:()=>++programs,deleteProgram:()=>{ programs--; },
        bindBuffer:(_:number,id:unknown)=>{ buffer=id; },
        useProgram:(id:unknown)=>{ program=id; },
        isContextLost:()=>false,isProgram:()=>true,createShader:()=>({}),getProgramParameter:()=>true,
        depthMask:(value:boolean)=>{write=value;},
        bindTexture:(_:number,key:string)=>{page=key;},
        bufferData:(_:number,v:Float32Array<ArrayBuffer>)=>{data=v;},
        drawArrays:()=>{
            const mask=required(masks.get(page));
            const {frames,meta:{size:{w,h}}}=required(sheets.get(page.slice(meadowKey('').length)));
            const boxes=Object.entries(frames);
            for(let j=0;j<data.length;j+=42) {
                const v=(i:number)=>required(data[j+i]);
                const x=v(0),X=v(14),a=v(4),b=v(18),alpha=v(5);
                const cx=w*(v(2)+v(16))/2,cy=h*(v(3)+v(10))/2;
                const name=page+(boxes.find(([,{frame:f}])=>cx>=f.x && cx<f.x+f.w && cy>=f.y && cy<f.y+f.h)?.[0] ?? '');
                if(!testing || (write ? alpha<1 || submitted>0 : alpha!==fades[submitted++])) ordered=false;
                if(v(6)>110) continue; // Procedural cloud coordinates repeat outside the atlas.
                // The inner arris and the two exit slopes have oblique
                // edges. Rasterize the submitted triangles individually.
                if(v(6)<0 || ((tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon' || tour.sand==='museum') && (v(0)!==v(7) || v(14)!==v(28)))) {
                    for(const start of [0,21]) {
                        const a=start,b=start+7,c=start+14;
                        const x=v(a),y=v(a+1),dx=v(b)-x,dy=v(b+1)-y,X=v(c)-x,Y=v(c+1)-y;
                        const det=dx*Y-dy*X;
                        if(Math.abs(det)<1e-8) continue;
                        const right=Math.min(cols,Math.ceil(Math.max(x,x+dx,x+X)));
                        const bottom=Math.min(rows,Math.ceil(Math.max(y,y+dy,y+Y)));
                        for(let r=Math.max(0,Math.floor(Math.min(y,y+dy,y+Y)));r<bottom;r++) {
                            for(let i=Math.max(0,Math.floor(Math.min(x,x+dx,x+X)));i<right;i++) {
                                const l=((i+.5-x)*Y-(r+.5-y)*X)/det;
                                const t=((r+.5-y)*dx-(i+.5-x)*dy)/det;
                                if(l<0 || t<0 || l+t>1) continue;
                                const p=(1-l-t)/v(a+4),q=l/v(b+4),s=t/v(c+4);
                                const z=1/(p+q+s),k=r*cols+i;
                                if(z<2 || z>required(depths[k])) continue;
                                const u=Math.floor(w*z*(p*v(a+2)+q*v(b+2)+s*v(c+2)));
                                const f=Math.floor(h*z*(p*v(a+3)+q*v(b+3)+s*v(c+3)));
                                if(required(mask[f*w+u])<128) continue;
                                if(write) depths[k]=z;
                                seen[k]=name;
                                strength[k]=alpha;
                                pixels[k]=alpha+(1-alpha)*required(pixels[k]);
                            }
                        }
                    }
                    continue;
                }
                for(let i=Math.max(0,Math.round(Math.min(x,X)));i<Math.min(cols,Math.round(Math.max(x,X)));i++) {
                    const u=(i+.5-x)/(X-x),z=1/((1-u)/a+u/b);
                    if(z<2 || !Number.isFinite(z)) continue;
                    const t=u*z/b,tx=Math.floor(w*(v(2)*(1-t)+v(16)*t));
                    // The second triangle repeats the bottom left at 22.
                    // Its next vertex is the bottom right of the projected wall.
                    const y=v(1)*(1-u)+v(15)*u,Y=v(8)*(1-u)+v(29)*u;
                    for(let r=Math.max(0,Math.round(y));r<Math.min(rows,Math.round(Y));r++) {
                        const k=r*cols+i;
                        if(z>required(depths[k])) continue;
                        const ty=Math.floor(h*(v(3)+(v(10)-v(3))*(r+.5-y)/(Y-y)));
                        if(required(mask[ty*w+tx])<128) continue;
                        if(write) depths[k]=z;
                        seen[k]=name;
                        strength[k]=alpha;
                        pixels[k]=alpha+(1-alpha)*required(pixels[k]);
                    }
                }
            }
        },
    },{get:(target,key)=>(Reflect.get(target,key) as unknown) ?? (()=>{})});
    const object={
        setSize(){return this;},setOrigin(){return this;},setDepth(){return this;},setVisible(){},destroy(){},
        render:()=>{},
    };
    const scene={add:{extern:()=>object},textures:{get:(key:string)=>({source:[{glTexture:{webGLTexture:key}}]})}};
    const owner=scene as unknown as Phaser.Scene;
    const pass=barrels ? new TourView(owner,tour) : new StreetPass(owner);
    const renderer=Object.assign(events,{gl});
    const draw=(batches:Parameters<StreetPass['draw']>[0],camera?:Camera)=>{
        submitted=0;
        fades.length=0;
        for(const b of batches.filter(b=>(b.alpha ?? 1)<1).sort((a,b)=>a.depth-b.depth)) {
            for(let j=0;j<b.vertices.length;j+=16) fades.push(Math.fround(required(b.alpha)));
        }
        pass.draw(batches);
        if(camera && pass instanceof TourView) {
            const {frames}=required(sheets.get('obstacles'));
            const red=tour.folder==='gorges',fair=tour.folder==='fete',canyon=tour.folder==='combe';
            const base=required(tour.resident?.obstacle==='bacFleurs' ? frames.bacFleurs : tour.folder==='jardin' ? frames.bacBuis : tour.folder==='spis' ? frames.tonneauSpi : tour.folder==='regate' ? frames.tonneauPort : tour.folder==='bocage' ? frames.soucheBocage : tour.folder==='chevres' ? frames.soucheMontagne : tour.folder==='vendanges' ? frames.tonneauVigne : tour.folder==='roseaux' ? frames.soucheMarais : tour.folder==='rubans' ? frames.soucheCol : tour.folder==='rocher' ? frames.bornePort : tour.folder==='musee' ? frames.borneOr : tour.folder==='lavandes' ? frames.soucheFleurie : tour.folder==='alpin' ? frames.soucheAlpine : tour.folder==='pluie' ? frames.buisObstacle : red ? frames.gresRouge : canyon ? frames.bloc : fair ? frames.tonneau : frames.roche).frame;
            for(const tree of track.trees) {
                const p=projectPoint(tree,camera);
                if(!p) continue;
                const local=tour.sand==='jardin' || tour.sand==='regate' || tour.folder==='bocage' || tour.folder==='chevres' || tour.folder==='vendanges' || tour.folder==='rubans' ? obstaclePlace(tour,sheets,nearest(track,tree).index) : undefined;
                const page=local?.page ?? 'obstacles',sheet=required(sheets.get(page));
                const {w,h}=sheet.meta.size;
                const f=local?.obstacle ? required(sheet.frames[local.obstacle]).frame : base;
                const [foot,pivot]=tour.autumn ? [103,83.5] as const : tour.folder==='brumes' ? [125,81.5] as const : local?.obstacle==='bacFleurs' ? [118,81] as const : local?.obstacle==='bacBuis' ? [77,61.5] as const :
                    local?.obstacle==='tonneauSpi' ? [141,81.5] as const :
                    local?.obstacle==='tonneauPort' ? [129,77.5] as const :
                    local?.obstacle==='soucheBocage' ? [153,80.5] as const :
                    local?.obstacle==='soucheMontagne' ? [130,68] as const :
                    local?.obstacle==='cuivre' ? [90,52] as const :
                    local?.obstacle==='auge' ? [91,50.5] as const :
                    local?.obstacle==='hotte' ? [75,39.5] as const :
                    local?.obstacle==='tonneauVigne' ? [87,63.5] as const :
                    local?.obstacle==='panier' ? [90,54] as const :
                    local?.obstacle==='pommes' ? [91,46.5] as const :
                    local?.obstacle==='foin' ? [92,50] as const :
                    local?.obstacle==='bottes' ? [103,53.5] as const :
                    local?.obstacle==='bac' ? [82,52] as const :
                    local?.obstacle==='bobines' ? [95,68.5] as const : [109,65.5] as const;
                // Contact widths measured on the obstacle sheets.
                const scale=Math.min(2*tree.radius*p.scale/(tour.folder==='roseaux' ? 111 : tour.sand==='jardin' || tour.sand==='regate' || tour.folder==='bocage' || tour.folder==='chevres' || tour.folder==='vendanges' || tour.folder==='rubans' ? foot : tour.folder==='rocher' ? 125 : tour.folder==='musee' ? 79 : tour.folder==='lavandes' ? 112 : tour.folder==='alpin' ? 139 : tour.folder==='pluie' ? 135 : red ? 162 : canyon ? 160 : fair ? 120 : 134),(local?.obstacle==='bacFleurs' || local?.obstacle==='tonneauPort' ? 1.99 : 2)*640/(3*rows));
                const state={visible:true};
                const image={frame:{u0:f.x/w,u1:(f.x+f.w)/w,v0:1-f.y/h,v1:1-(f.y+f.h)/h},
                    x:p.x,y:p.y,scaleX:scale,scaleY:scale,displayOriginX:tour.folder==='roseaux' ? 66.5 : tour.sand==='jardin' || tour.sand==='regate' || tour.folder==='bocage' || tour.folder==='chevres' || tour.folder==='vendanges' || tour.folder==='rubans' ? pivot : tour.folder==='rocher' ? 70.5 : tour.folder==='musee' ? 40.5 : tour.folder==='lavandes' ? 66 : tour.folder==='alpin' ? 69.5 : tour.folder==='pluie' ? 67.5 : red || canyon ? 81 : fair ? 69 : 79,displayOriginY:f.h,
                    displayWidth:f.w*scale,displayHeight:f.h*scale,tintTopLeft:0xffffff,alpha:1,
                    setVisible:(value:boolean)=>{state.visible=value;}};
                pass.settle(image as unknown as Phaser.GameObjects.Image,page,p.depth);
                if(state.visible) throw new Error('Barrel outside depth pass');
            }
        }
        pixels.fill(0);depths.fill(Infinity);seen.fill('');strength.fill(1);
        Reflect.apply(object.render,object,[renderer,{width:cols,height:rows},{
            getX:(x:number)=>(x-180)*cols/viewWidth+cols/2,getY:(_:number,y:number)=>y*rows/640,
        }]);
        if(submitted!==fades.length) ordered=false;
        return pixels.slice();
    };
    return {
        draw,depths,
        // Which painting is in front, pixel by pixel.
        owners:()=>({names:seen.slice(),alpha:strength.slice()}),
        check:()=>{
            expect(ordered).toBe(true);
            expect([program,buffer,testing,write]).toEqual([null,null,false,true]);
            expect([programs,buffers]).toEqual([1,1]);
            events.emit('losewebgl');
            programs=buffers=0;
            draw([]);
            expect([programs,buffers]).toEqual([1,1]);
            pass.destroy();
            expect([programs,buffers,events.listenerCount('losewebgl')]).toEqual([0,0,0]);
        },
    };
}

test.each([[2,68.5,-.197,40],[23,75.25,-.207,-40],[26,39.65,0,40],[28,4.75,.308,0]] as const)(
    'crossing fade on course %i at %f', (level,index,delta,angle)=>{
        const c=course(level),{draw,check}=raster(c,844,390);
        let s=station(c.track,index)+delta;
        if(level===28) {
            const post=at(c.track,station(c.track,3.65));
            for(let i=0;i<5;i++) {
                const a=at(c.track,s-.5),b=at(c.track,s+.5),p=at(c.track,s);
                const yaw=Math.atan2(b.y-a.y,b.x-a.x);
                s+=8+(post.x-p.x)*Math.cos(yaw)+(post.y-p.y)*Math.sin(yaw);
            }
        }
        const a=draw(c.frame(s-.0005,angle)),b=draw(c.frame(s+.0005,angle));
        let changed=0;
        for(const [i,p] of a.entries()) if(Math.abs(p-required(b[i]))>.9) changed++;
        console.log({level,changed});
        expect(changed).toBeLessThanOrEqual(.005*a.length);
        check();
    });

test.each([[0,17,-6.392,0],[0,95,14.12,0],[26,45,-40,0],[26,45,-40,1],[26,45,-40,2],[26,45,-40,3]] as const)(
    'an oblique arch never swaps with its neighbours on course %i at %f, angle %f part %i', (level,index,angle,part)=>{
        const c=course(level),{draw,owners}=raster(c,844,390);
        let worst=0,a:ReturnType<typeof owners>|undefined;
        // Consecutive views, so that no depth crossing falls between two.
        // At full lock sample twice as often to resolve the fast pan through a bend.
        const step=Math.abs(angle)>=40 ? .02 : .04;
        // Share the boundary frame so each adjacent pair is still compared.
        const first=part*50,last=step===.02 ? first+50 : 100;
        for(let frame=first;frame<=last;frame++) {
            const d=-2+frame*step;
            draw(c.frame(station(c.track,index)+d,angle));
            const b=owners();
            if(!a) { a=b; continue; }
            let changed=0;
            // A painting that is still fading in only counts for its opacity.
            for(const [i,name] of b.names.entries()) if(name!==a.names[i])
                changed+=Math.min(required(a.alpha[i]),required(b.alpha[i]));
            worst=Math.max(worst,changed/b.names.length);
            a=b;
        }
        expect(worst).toBeLessThanOrEqual(.03);
    },20000);

test.each([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,23,24,26,27,28,29])('all spans fade continuously on course %i',level=>{
    const c=course(level);
    const {draw,check}=raster(c,211,98);
    let peak=0;
    // Straddle the distance cutoff of every overhead span. Keep the
    // displacement subpixel, so normal camera motion cannot hide a pop.
    for(const place of c.tour.places) for(const [index,,,,range] of place.crossings) {
        const end=station(c.track,index),post=at(c.track,end),far=(range ?? (c.tour.facades ? 30 : 45))+8;
        let lo=end-far,hi=end;
        const outside=(s:number)=>{
            const p=at(c.track,s);
            return Math.hypot(p.x-post.x,p.y-post.y)>far;
        };
        while(!outside(lo) && lo>end-c.track.length) lo-=1;
        if(!outside(lo)) throw new Error('Missing crossing approach');
        for(let i=0;i<24;i++) {
            const mid=(lo+hi)/2;
            if(outside(mid)) lo=mid;
            else hi=mid;
        }
        for(let turn=-50;turn<=50;turn+=10) {
            const a=draw(c.frame(lo,turn)),b=draw(c.frame(hi,turn));
            let changed=0;
            for(let i=0;i<a.length;i++) if(Math.abs(required(a[i])-required(b[i]))>.5) changed++;
            peak=Math.max(peak,changed/a.length);
        }
    }
    console.log({level,peak});
    expect(peak).toBeLessThanOrEqual(.005);
    check();
},20000);

test.each([0,2,3,14,17,21,23,24,26,28].flatMap(level=>[0,24,48,72].map(start=>[level,start] as const)))(
    'paintings read left to right on course %i from %i',(level,start)=>{checkOrientation(level,start,start+24);},20000);
test.each([0,24,48,72])('paintings read left to right on course 29 from %i',start=>{checkOrientation(29,start,start+24);},20000);

function checkOrientation(level:number,start:number,end:number) {
    const c=course(level);
    for(const s of c.track.distances.slice(start,end)) for(let turn=-50;turn<=50;turn+=5) {
        for(const {page,plane,rail,rockDepths,vertices:v} of c.frame(s,turn)) {
            // On both rock banks U follows the race direction.
            if(rail || plane?.wall || rockDepths) continue;
            for(let j=0;j<v.length;j+=16) {
                if((required(v[j+8])-required(v[j]))*(required(v[j+10])-required(v[j+2])) < -1e-8) {
                    if(level===17) {
                        const sheet=required(c.sheets.get(page));
                        const x=required(v[j+2])*sheet.meta.size.w,y=required(v[j+3])*sheet.meta.size.h;
                        const name=Object.entries(sheet.frames).find(([, {frame:f}])=>x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h)?.[0];
                        if(name && /T[0-5]$/.test(name)) continue;
                    }
                    throw new Error(['Mirrored',plane?.site,s,turn].join(' '));
                }
            }
        }
    }
}

test.each([[390,844,4.311],[844,390,2.565]] as const)('pandas and entrance through the depth pass on course 17 at %i × %i',(cols,rows,half)=>{
    const c=course(17),view=640*cols/rows;
    for(const [name,sheet] of c.sheets) if(name.startsWith('lieu')) sheet.resident=.8;
    const pass=raster(c,cols,rows,view);
    tourCamera(view,c.tour.camera);
    // Independent screen windows around the faces (not the tower or
    // bamboo below them), and the tiled roof above the finish line.
    for(const [point,page,name,portrait,landscape] of [
        [1,'lieu1','bienvenue',[47,374,73,395,260],[238,152,262,170,155]],
        [17,'lieu2','reveil',[37,417,68,440,340],[222,163,253,186,340]],
        [32,'lieu3','roulade',[26,377,73,403,640],[214,147,260,173,610]],
        [51,'lieu4','gourmand',[42,303,105,347,1450],[249,106,291,138,760]],
        [68,'lieu5','guetteurs',[73,212,145,241,920],[290,55,339,75,430]],
        [80,'lieu6','bain',[39,364,66,383,190],[228,149,253,166,135]],
        [81,'lieu1','porte',[169,273,281,320,1650],[391,54,528,115,3100]],
    ] as const) {
        const p=required(c.track.points[point]),q=required(c.track.points[point+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const batches=tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,point),view,0,false,3*rows/640,half);
        pass.draw(batches.filter(b=>b.depth>3));
        const {names,alpha}=pass.owners(),key=meadowKey(page)+name;
        const [left,top,right,bottom,minimum]=cols===390 ? portrait : landscape;
        let visible=0;
        for(let y=top;y<bottom;y++) for(let x=left;x<right;x++) {
            const i=y*cols+x;
            if(names[i]===key && required(alpha[i])>.8) visible++;
        }
        console.log(name,cols,visible);
        expect(visible,name).toBeGreaterThanOrEqual(minimum);
    }
    pass.check();
});

function town(level=3) {
    const c=course(level);
    for(const [page,sheet] of c.sheets) if(page!=='piste') {
        sheet.resident=c.tour.resident?.obstacle==='bacFleurs' || c.tour.folder==='jardin' || c.tour.folder==='spis' ? residentScale(c.tour,page) : level===12 || level===11 ? page==='lieu1' ? 1 : .78 : level===10 ? page==='lieu1' ? 1 : page==='lieu2' || page==='lieu5' ? .86 : page==='lieu4' ? .765 : .73 : level===9 ? page==='lieu1' ? 1 : .75 : level===7 ? page==='lieu1' ? 1 : page==='lieu4' ? .95 : page==='lieu5' ? .78 : .72 : level===6 ? page==='lieu1' || page==='lieu5' ? 1 : .68 : level===4 ? page==='lieu1' ? 1 : .75 : level===1 ? page==='lieu1' ? 1 : .76 : level===8 ? page==='lieu1' ? 1 : .754 : level===27 ? page==='lieu1' ? 1 : .755 : level===21 ? page==='lieu1' || page==='lieu5' ? 1 : page==='lieu2' ? .92 : .675 : level===29 && page==='lieu5' ? .74 : level===14 || level===24 || level===29 ? .8 : required([.73,.78,.84,.69,1,.655][Number(page.slice(4))-1]);
    }
    const path='public/derapage/'+c.tour.folder+'/obstacles';
    c.sheets.set('obstacles',JSON.parse(readFileSync(path+'.json','utf8')) as Atlas);
    c.masks.set(meadowKey('obstacles'),alphaMask(path+'.webp'));
    return c;
}

test.each([3,14])('course %i limits repeated paintings in turns',level=>{
    const {track,tour,sheets}=town(level);
    for(const [cols,rows,half] of [[844,390,2.565],[390,844,4.311]] as const) {
        const view=640*cols/rows;
        tourCamera(view,tour.camera);
        for(const [i,p] of track.points.entries()) {
            const s=required(track.distances[i]),q=at(track,s+2);
            for(const turn of [-50,-25,0,25,50]) {
                const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)+turn*Math.PI/180};
                const seen=new Map<string,number>();
                for(const b of tourBatches(track,tour,sheets,camera,s,view,i*17,false,rows*3/640,half)) {
                    if(b.page==='piste' || b.arch || b.rail || b.plane?.wall) continue;
                    const sheet=required(sheets.get(b.page)),{w,h}=sheet.meta.size;
                    const x=required(b.vertices[2])*w,y=required(b.vertices[3])*h;
                    const [key]=required(Object.entries(sheet.frames).find(([, {frame:f}])=>
                        x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h));
                    const n=(seen.get(key) ?? 0)+1;
                    if(n>2) throw new Error([cols,i,turn,key].join(' '));
                    seen.set(key,n);
                }
            }
        }
    }
},20000);

test.each([3,14])('course %i keeps stalls and a second row visible after the depth pass at launch',level=>{
    const c=town(level);
    const pass=raster(c,844,390);
    tourCamera(width,c.tour.camera);
    const p=required(c.track.points[0]),q=required(c.track.points[1]);
    const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
    pass.draw(tourBatches(c.track,c.tour,c.sheets,camera,0,width,0,false,390*3/640,2.565).filter(b=>b.depth>3));
    const {names,alpha}=pass.owners();
    for(const side of [0,1]) {
        const counts=new Map<string,number>();
        for(let y=50;y<390;y++) for(let x=side*422;x<(side+1)*422;x++) {
            const i=y*844+x,key=names[i];
            if(key && required(alpha[i])>.8) counts.set(key,(counts.get(key) ?? 0)+1);
        }
        if(level===14) {
            const foreground=meadowKey('lieu1')+(side===0 ? 'the' : 'spirale');
            const middle=meadowKey('lieu1')+(side===0 ? 'canards' : 'cheval');
            const back=meadowKey('lieu4')+(side===0 ? 'menthe' : 'barbe');
            for(const key of [foreground,middle,back]) expect(counts.get(key),key).toBeGreaterThan(1000);
            continue;
        }
        const stall=meadowKey('lieu1')+(side===0 ? 'tajines' : 'poteries');
        const palm=meadowKey('lieu3')+(side===0 ? 'eventail' : 'dattier');
        const house=side===0 ? meadowKey('lieu1')+'maison13' : meadowKey('lieu2')+'maison06';
        expect(counts.get(stall),stall).toBeGreaterThan(250);
        expect(counts.get(palm),palm).toBeGreaterThan(1000);
        expect(counts.get(house),house).toBeGreaterThan(500);
    }
    pass.check();
},20000);

test.each([1,3,4,5,6,7,8,9,10,11,12,13,14,15,16,18,21,24,27,29])('course %i crowds survive depth testing in the six approaches',level=>{
    const c=town(level);
    for(const [cols,rows,half] of [[844,390,2.565],[390,844,4.311]] as const) {
        const view=640*cols/rows,pass=raster(c,cols,rows,view,true);
        tourCamera(view,c.tour.camera);
        for(const [j,i] of (c.tour.autumn ? [3,15,29,41,64,84] : c.tour.folder==='brumes' ? [2,11,23,40,64,77] : c.tour.folder==='tesselles' ? [4,15,30,41,57,76] : level===5 ? [16,31,41,49,61,75] : level===13 ? [4,19,36,47,66,91] : level===12 ? [3,15,32,51,68,91] : level===11 ? [5,26,40,53,68,82] : level===10 ? [2,17,31,47,66,78] : level===9 ? [11,22,40,49,67,85] : level===7 ? [6,24,36,45,59,81] : level===6 ? [5,25,38,46,64,82] : level===4 ? [0,18,31,44,69,91] : level===1 ? [0,19,33,44,62,77] : level===8 ? [5,18,33,51,65,77] : level===27 ? [5,18,38,51,64,81] : level===21 ? [5,22,40,51,58,77] : level===29 ? [0,18,38,52,56,86] : level===24 ? [0,17,28,45,53,80] : level===3 ? [1,16,32,46,62,82] : [1,19,35,44,60,80]).entries()) {
            const place=required(c.tour.places[j]),p=required(c.track.points[i]),q=required(c.track.points[i+1]);
            const camera={...p,shift:c.tour.autumn ? clairiereShift(i,view) : c.tour.folder==='brumes' ? brumesShift(i,view) : c.tour.folder==='tesselles' ? tessellesShift(i,view) : level===5 ? jardinShift(i,view) : level===13 ? spisShift(i,view) : level===12 ? regateShift(i,view) : level===11 ? bocageShift(i,view) : level===10 ? mountainShift(i,view) : level===9 ? vineyardShift(i,view) : level===7 ? marshShift(i,view) : 0,angle:Math.atan2(q.y-p.y,q.x-p.x)};
            for(const frame of [0,20]) {
                pass.draw(tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,i),view,frame,false,rows*3/640,half).filter(b=>b.depth>3),camera);
                const {names,alpha}=pass.owners();
                const counts=new Map<string,number>();
                for(let y=50;y<rows*.77;y++) for(let x=3;x<cols-3;x++) {
                    const k=y*cols+x,key=names[k];
                    if(key && required(alpha[k])>.8) counts.set(key,(counts.get(key) ?? 0)+1);
                }
                const groups=place.crowd.map(name=>Math.max(...[1,2].map(n=>counts.get(meadowKey(place.page)+name+String(n)) ?? 0)));
                const label=[cols,i,frame].join('/');
                console.log(label,groups.join(','));
                expect(Math.max(...groups),label).toBeGreaterThan(300);
                if(level===11) {
                    expect(groups[0],label).toBeGreaterThan(750);
                    expect(groups[1],label).toBeGreaterThan(550);
                }
                if(level===9 && [22,40,49,85].includes(i)) expect(groups[0],label).toBeGreaterThan(1100);
                if(level===27) expect(Math.max(...groups),label).toBeGreaterThan(450);
                if(level===21) expect(groups[0],label).toBeGreaterThan(cols===390 ? 600 : 750);
                if(i===16) expect(groups.filter(n=>n>250).length,label).toBeGreaterThanOrEqual(3);
                if(level===3) expect(counts.get(meadowKey('obstacles')+'roche'),label).toBeGreaterThan(500);
            }
        }
        pass.check();
    }
},20000);

test.each([3,14,24,29])('only the nearer wall covers the bottom of a barrel without an arch on course %i',level=>{
    const c=town(level);
    const barrel=meadowKey('obstacles')+(level===29 ? 'gresRouge' : level===24 ? 'bloc' : level===14 ? 'tonneau' : 'roche');
    const track={...c.track,trees:[{x:10,y:0,radius:2}]};
    const pass=raster({...c,track},360,640,360,true);
    // Depth 20, foot at 370. The wall crosses the barrel halfway up.
    setCameraHeight(10,300,10,220);
    const {frames,meta:{size:{w,h}}}=required(c.sheets.get('lieu1'));
    const f=required(frames.bord1).frame;
    const l=f.x/w,r=(f.x+f.w)/w,t=f.y/h,b=(f.y+f.h)/h;
    for(const z of [16,24]) {
        pass.draw([{page:'lieu1',depth:8,rail:true,edgeDepths:[z,z],indices:[0,1,2,0,1,2,3,0],
            vertices:[90,335,l,t,90,405,l,b,270,335,r,t,270,405,r,b]}],{x:0,y:0,angle:0});
        const {names}=pass.owners();
        // The stone is lower and the upper rope is transparent at its centre.
        expect(names[(level===29 ? 334 : level===24 ? 330 : 320)*360+180]).toBe(barrel);
        expect(names[(level===29 ? 363 : level===24 ? 367 : 355)*360+180]).toBe(z===16 ? meadowKey('lieu1')+'bord1' : barrel);
    }
    pass.check();
},20000);

const phones=[[390,844,4.311],[844,390,2.565]] as const;
test.each(phones.flatMap(phone=>[0,20].map(phase=>[...phone,phase] as const)))(
    'fair spectators and planters after depth testing at %i × %i (half %f, phase %i)',(cols,rows,half,phase)=>{
    const c=town(14),view=640*cols/rows,pass=raster(c,cols,rows,view,true);
    tourCamera(view,c.tour.camera);
    const groups=new Set(c.tour.places.flatMap(p=>p.crowd.flatMap(key=>[1,2].map(n=>meadowKey(p.page)+key+String(n)))));
    let total=0,joints=0,missing=0;
    const districts=new Set<string>();
    for(const [i,p] of c.track.points.entries()) {
        const q=required(c.track.points[(i+1)%96]),camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const batches=tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,i),view,i*17+phase,false,rows*3/640,half).filter(b=>b.depth>3);
        pass.draw(batches,camera);
        const {names}=pass.owners();
        // Join the two ends of each visible planter at their projected
        // position AND depth. A change of bank or height leaves a loose end.
        const ends=new Map<string,number>();
        for(const b of batches) {
            if(b.arch) continue;
            const {vertices:v,page}=b,{frames,meta:{size:{w,h}}}=required(c.sheets.get(page));
            const [name,{frame:f}]=required(Object.entries(frames).find(([, {frame:r}])=>{
                const x=required(v[2])*w,y=required(v[3])*h;
                return x>=r.x && x<r.x+r.w && y>=r.y && y<r.y+r.h;
            }));
            const key=meadowKey(page)+name;
            if(name.startsWith('bac')) {
                for(let j=0;j<v.length;j+=8) {
                    const x=(required(v[j])-180)*rows/640+cols/2,y=required(v[j+1])*rows/640;
                    const z=required(b.edgeDepths?.[j/8]);
                    if(x<1 || x>cols-1 || y>=rows-1) continue;
                    const joint=[x,y,z].map(n=>n.toFixed(5)).join('/');
                    ends.set(joint,(ends.get(joint) ?? 0)+1);
                }
                continue;
            }
            if(!groups.has(key)) continue;
            const mask=required(c.masks.get(meadowKey(page)));
            const sx=(required(v[8])-required(v[0]))*rows/(640*w*(required(v[10])-required(v[2])));
            const sy=(required(v[5])-required(v[1]))*rows/(640*h*(required(v[7])-required(v[3])));
            const x=(required(v[0])-180)*rows/640+cols/2+(f.x+.5-required(v[2])*w)*sx;
            const y=required(v[1])*rows/640+(f.y+.5-required(v[3])*h)*sy;
            const z=100/(b.depth-3)-1;
            expect(y+sy*(f.h-1)).toBeCloseTo((HORIZON+HEIGHT*FOCAL/z)*rows/640,4);
            // Recover the entire pose from atlas coordinates, including
            // any columns missing from the submitted mesh.
            let lost=0,seen=0;
            for(let u=Math.round(x);u<Math.round(x+sx*(f.w-1));u++) for(let r=Math.round(y);r<Math.round(y+sy*(f.h-1));r++) {
                const tx=f.x+Math.floor(.5+(u+.5-x)/sx),ty=f.y+Math.floor(.5+(r+.5-y)/sy);
                if(required(mask[ty*w+tx])<128) continue;
                const actual=u<0 || u>=cols ? 'edge' : names[r*cols+u];
                if(actual===key) seen++;
                else if(ty<f.y+f.h*.4 || !actual?.match(/(bac|bord|ouvert)/)) lost++;
            }
            expect(seen).toBeGreaterThan(0);
            total++;
            districts.add(page);
            missing+=lost;
            // A texel on an alpha boundary can round either way in Float32.
            expect(lost,[i,key].join('/')).toBeLessThanOrEqual(1);
        }
        for(const [joint,n] of ends) {
            const [x,y,z]=joint.split('/').map(Number);
            const col=Math.floor(required(x)),row=Math.floor(required(y));
            // Ignore hidden seams. The alpha mask includes clear sky above the flowers.
            for(let r=row;r<Math.min(rows,row+60);r++) {
                if(!names[r*cols+col]?.includes('bac') || Math.abs(required(pass.depths[r*cols+col])-required(z))>1) continue;
                expect(n%2,[i,joint].join('/')).toBe(0);
                joints++;
                break;
            }
        }
    }
    console.log({cols,total,joints,missing});
    pass.check();
    expect(districts.size).toBe(6);
    expect(total).toBeGreaterThan(50);
    expect(joints).toBeGreaterThan(1000);
},20000);

test.each(phones)('ivory finish survives the depth pass on the bend at %i × %i',(cols,rows,half)=>{
    const c=town(3),view=640*cols/rows,pass=raster(c,cols,rows,view,true);
    tourCamera(view,c.tour.camera);
    const key=meadowKey('lieu1')+'ivoire',checks=meadowKey('piste')+'ligne';
    let previous=1;
    const approach=[];
    for(const [i,p] of c.track.points.entries()) for(const direction of i>0 && i<=5 ? [1,-1] : [1]) {
        const q=required(c.track.points[(i+direction)%96]),camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const batches=tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,i),view,i*17,false,rows*3/640,half).filter(b=>b.depth>3);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        let banner=0,pixels=0,min:number=cols,max=0,top:number=rows,bottom=0,opacity=0;
        for(let k=0;k<names.length;k++) {
            if(names[k]===checks) banner++;
            if(names[k]!==key) continue;
            pixels++;
            min=Math.min(min,k%cols);
            max=Math.max(max,k%cols);
            top=Math.min(top,Math.floor(k/cols));
            bottom=Math.max(bottom,Math.floor(k/cols));
            opacity=Math.max(opacity,required(alpha[k]));
        }
        if(pixels) {
            expect(min).toBeGreaterThan(0);
            expect(max).toBeLessThan(cols-1);
            expect(top).toBeGreaterThan(49);
        }
        if(i===92 || (direction<0 && i===4)) expect(banner).toBeGreaterThan(500);
        if(direction<0) {
            if(i>=3) {
                expect(pixels).toBeGreaterThan(350);
                expect(opacity).toBeGreaterThan(.8);
            }
            continue;
        }
        if(i===0 || i===1 || (cols===390 && i===95)) expect(pixels).toBe(0);
        if(i>=89 && (i<95 || cols===844)) {
            expect(pixels).toBeGreaterThan(350);
            expect(max-min).toBeGreaterThan(110);
            expect(bottom-top).toBeGreaterThan(30);
            expect(opacity).toBeGreaterThan(.1);
            expect(opacity).toBeLessThanOrEqual(previous);
            if(i<=92) expect(opacity).toBe(1);
            if(i===95 || (cols===390 && i===94)) expect(opacity).toBeLessThan(.8);
            previous=opacity;
            approach.push([i,pixels,banner,min,max,top,bottom,opacity]);
        }
    }
    console.log(cols,JSON.stringify(approach));
    pass.check();
},20000);

test.each(phones)('course 29 reveals the town at the slot exit at %i × %i',(cols,rows,half)=>{
    const c=town(29),view=640*cols/rows,pass=raster(c,cols,rows,view,true);
    tourCamera(view,c.tour.camera);
    for(let i=10;i<=35;i++) {
        const p=required(c.track.points[i]),q=required(c.track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const batches=tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,i),view,0,false,rows*3/640,half);
        if(i<=33) {
            expect(batches.some(b=>b.page==='lieu3' || b.page==='lieu4'),String(i)).toBe(false);
            continue;
        }
        expect(batches.find(b=>b.plane?.site[1]==='maison')?.alpha).toBe(1);
        pass.draw(batches.filter(b=>b.depth>3),camera);
        const {names,alpha}=pass.owners(),key=meadowKey('lieu3')+'maison';
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.9).length;
        console.log({cols,i,pixels});
        expect(pixels).toBeGreaterThan(3000);
    }
    pass.check();
},20000);

test.each([1,4,5,6,7,8,9,10,11,12,13,15,16,18,21,24,27,29])('course %i keeps the painted finish in sight on approach and looking back',level=>{
    const c=town(level);
    for(const [cols,rows,half] of phones) {
        const view=640*cols/rows,pass=raster(c,cols,rows,view,true);
        tourCamera(view,c.tour.camera);
        for(const i of c.tour.resident?.obstacle==='bacFleurs' || level===1 || level===4 || level===6 || level===7 || level===5 || level===13 || level===12 || level===11 || level===10 || level===9 || level===8 ? [88,89,90,91,92,93,94,95,9] : level===27 ? [85,86,87,88,89,90,91,92,93,94,95,9] : [89,90,level===24 ? 92 : 91,8]) {
            const p=required(c.track.points[i]),q=required(c.track.points[(i+1)%c.track.points.length]);
            const camera={...p,shift:c.tour.autumn ? clairiereShift(i,view) : c.tour.folder==='brumes' ? brumesShift(i,view) : c.tour.folder==='tesselles' ? tessellesShift(i,view) : level===5 ? jardinShift(i,view) : level===13 ? spisShift(i,view) : level===12 ? regateShift(i,view) : level===11 ? bocageShift(i,view) : level===10 ? mountainShift(i,view) : level===9 ? vineyardShift(i,view) : level===7 ? marshShift(i,view) : 0,angle:Math.atan2(q.y-p.y,q.x-p.x)+(i<10 ? Math.PI : 0)};
            const batches=tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,i),view,0,false,rows*3/640,half);
            pass.draw(batches.filter(b=>b.depth>3),camera);
            const {names,alpha}=pass.owners(),key=meadowKey('lieu1')+'arrivee';
            const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.1).length;
            console.log({cols,i,pixels});
            expect(pixels,[cols,i].join(' / ')).toBeGreaterThan(150);
            if((c.tour.resident?.obstacle==='bacFleurs' || level===1 || level===4 || level===6 || level===7 || level===5 || level===13 || level===12 || level===11 || level===10 || level===9 || level===8 || level===27) && i>=88) expect(pixels).toBeGreaterThan(cols===390 ? 450 : 1000);
        }
        pass.check();
    }
},20000);

test.each([[390,844,4.311],[844,390,2.565]] as const)('course 29 rock coverage above the horizon at %i × %i',(cols,rows,half)=>{
    const c=town(29),width=640*cols/rows,pass=raster(c,cols,rows,width,true);
    tourCamera(width,c.tour.camera);
    const coverage=[];
    const rock=/^(haute|cordages|source|marches|lampes|passerelle|fente|damans|pigments|pli|coude|bec|lame|vague|entree|sortie)$/;
    const prefix=meadowKey('lieu2');
    for(let i=10;i<=33;i++) {
        const p=required(c.track.points[i]),q=required(c.track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const batches=tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,i),width,0,false,rows*3/640,half);
        pass.draw(batches.filter(b=>b.depth>3),camera);
        const {names,alpha}=pass.owners();
        // A five-unit rider, from the takeoff at 15 through the box at
        // 16 and the landing. Check the road ahead again in the hairpin.
        for(const target of [i+1,i+2,i+3,i+4]) {
            const point=required(projectPoint(required(c.track.points[target]),camera) ?? undefined);
            const cx=cols/2+(point.x-180)*rows/640,foot=point.y*rows/640;
            const size=5*point.scale*rows/640;
            for(let y=Math.floor(foot-size);y<=foot;y+=3) for(let x=Math.floor(cx-size/2);x<=cx+size/2;x+=3) {
                if(x<0 || x>=cols || y<0 || y>=rows) continue;
                const k=y*cols+x,name=names[k];
                if(name?.startsWith(prefix) && rock.test(name.slice(prefix.length)) && required(pass.depths[k])<=point.depth)
                    throw new Error([cols,i,target,x,y,name].join('/'));
            }
        }
        for(const edge of [0,cols/2]) {
            const top=names.slice(edge,edge+cols/2);
            expect(top.some(name=>name.startsWith(prefix) && rock.test(name.slice(prefix.length))),String(i)).toBe(true);
        }
        const area=cols*Math.floor(rows*212/640);
        let covered=0;
        for(let k=0;k<area;k++) {
            const name=names[k];
            if(name?.startsWith(prefix) && rock.test(name.slice(prefix.length)) && required(alpha[k])>.9) covered++;
        }
        coverage.push(Math.floor(covered*100/area));
    }
    console.log({cols,coverage});
    // Lower bounds by station, through the opening at the last bend.
    const minimum=cols===390 ?
        [71,72,72,72,72,71,71,71,73,74,76,77,79,79,79,78,77,71,58,52,60,65,64,61] :
        [94,95,95,95,95,96,97,97,97,98,98,98,98,97,91,82,71,71,74,78,81,83,81,79];
    for(const [i,value] of coverage.entries()) expect(value,String(i+10)).toBeGreaterThanOrEqual(required(minimum[i]));
    pass.check();
},20000);

test('course 27 shows the opaque mill above the last bend in both poses',()=>{
    const c=town(27);
    for(const [cols,rows,half] of phones) {
        const view=640*cols/rows,pass=raster(c,cols,rows,view,true);
        tourCamera(view,c.tour.camera);
        for(const i of [81,82,83]) for(const frame of [0,20]) {
            const p=required(c.track.points[i]),q=required(c.track.points[i+1]);
            const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
            const meshes=tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,i),view,frame,false,rows*3/640,half);
            pass.draw(meshes.filter(b=>b.depth>3),camera);
            const {names,alpha}=pass.owners(),key=meadowKey('lieu6')+'scierie';
            const count=names.filter((name,k)=>name.startsWith(key) && required(alpha[k])>.99).length;
            console.log({cols,i,frame,count});
            expect(count/(cols*rows)).toBeGreaterThan(cols===390 ? .065 : .03);
        }
        pass.check();
    }
},20000);

test.each([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,23,24,26,27,28,29].flatMap(level=>[390,844].map(cols=>[level,cols] as const)))(
    'opaque roadside paintings survive composition on course %i at width %i',(level,cols)=>{
        const c=course(level),{track,tour,sheets,masks}=c;
        const rows=1234-cols,scale=rows/640,width=cols/scale;
        tourCamera(width,tour.camera);
        const pass=raster(c,cols,rows,width);
        const seen=new Set<string>(),missing=new Set<string>();
        for(const {page} of tour.places) required(sheets.get(page)).resident=residentScale(tour,page);
        for(const [i,p] of track.points.entries()) {
            const q=required(track.points[(i+1)%track.points.length]);
            const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
            // Extrapolate straight columns here. The moving arcs are tested as triangles below.
            const batches=tourBatches(track,tour,sheets,camera,station(track,i),width,i*17,level===1 || level===6,3*scale)
                .filter(b=>b.depth>3 && b.depth<100);
            const image=pass.draw(batches);
            const columns=new Uint8Array(cols);
            for(const batch of batches) {
                const {page,plane,vertices:v}=batch;
                if(batch.alpha===0 || batch.rail || batch.arch || batch.floorDepths || batch.rockDepths || batch.edgeDepths) continue;
                const place=tour.places.find(p=>p.page===page);
                if(!place) continue;
                const sheet=required(sheets.get(page)),mask=required(masks.get(meadowKey(page)));
                const {w,h}=sheet.meta.size;
                const tx=required(v[2])*w,ty=required(v[3])*h;
                const name=plane?.site[1];
                const pose=name ? (plane.wall ? tour.gables?.[name]?.[0] ?? name : name)
                    : billboards(track,tour,place,sheet,width<640).find(({second,f})=>
                        !second && tx>=f.x && tx<f.x+f.w && ty>=f.y && ty<f.y+f.h)?.pose;
                if(!pose) continue;
                const f=required(sheet.frames[pose]).frame;
                columns.fill(0);
                // Extrapolate the entire source column from any surviving piece.
                // A nearer object can cover it but cannot leave sky in its place.
                for(let j=0;j<v.length;j+=16) {
                    const x=(required(v[j])-180)*scale+cols/2,X=(required(v[j+8])-180)*scale+cols/2;
                    const u=required(v[j+2])*w,U=required(v[j+10])*w;
                    const t=required(v[j+3])*h,T=required(v[j+7])*h;
                    if(T<=t) continue;
                    const left=plane ? required(plane.z[j/8]) : 1,right=plane ? required(plane.z[j/8+1]) : 1;
                    for(let col=Math.max(0,Math.round(x));col<Math.min(cols,Math.round(X));col++) {
                        if(columns[col]) continue;
                        const a=(col+.5-x)/(X-x),z=1/((1-a)/left+a/right);
                        if(plane && z<2) continue;
                        columns[col]=1;
                        seen.add(pose);
                        const src=Math.floor(u+(U-u)*a*z/right);
                        const y=scale*((1-a)*required(v[j+1])+a*required(v[j+9]));
                        const Y=scale*((1-a)*required(v[j+5])+a*required(v[j+13]));
                        const step=(T-t)/(Y-y);
                        const top=y+(f.y+.5-t)/step;
                        // The illuminated marquee uses the upper half of its sheet.
                        const bottom=top+(f.h-1)*(plane && batch.rockFootprint ? .5 : 1)/step;
                        for(let row=Math.max(0,Math.round(top));row<Math.min(rows,Math.round(bottom));row++) {
                            if(image[row*cols+col]) continue;
                            const k=Math.floor(t+(row+.5-y)*step)*w+src;
                            // Stay inside the solid source, clear of the filtering fringe.
                            if(mask[k]===255 && mask[k-1]===255 && mask[k+1]===255 &&
                                mask[k-w-1]===255 && mask[k-w]===255 && mask[k-w+1]===255 &&
                                mask[k+w-1]===255 && mask[k+w]===255 && mask[k+w+1]===255)
                                missing.add(pose);
                        }
                    }
                }
            }
        }
        expect(seen.size).toBeGreaterThan(0);
        if(tour.sand==='lavender') expect([...seen]).toEqual(expect.arrayContaining(['alambic','char']));
        if(tour.sand==='alpine') expect([...seen]).toEqual(expect.arrayContaining(['pompe','cabane']));
        pass.check();
        expect([...missing]).toEqual([]);
    },20000);

test.each([390,844])('course 1 keeps the waving flag and both moving arcs visible at %i',cols=>{
    const c=town(1),rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    tourCamera(view,c.tour.camera);
    for(const i of [1,61,62,63,64]) {
        const p=required(c.track.points[i]),q=required(c.track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        for(const frame of [0,21]) {
            pass.draw(tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,i),view,frame,false,
                rows*3/640,cols===390 ? 4.311 : 2.565).filter(b=>b.depth>3),camera);
            const {names,alpha}=pass.owners();
            for(const name of i===1 ? ['soleil'] : ['jet','cascade']) {
                const key=meadowKey(i===1 ? 'lieu1' : 'lieu5')+name;
                let visible=0;
                for(let k=0;k<names.length;k++) if(names[k]===key && required(alpha[k])>.8) visible++;
                console.log(cols,i,frame,name,visible);
                expect(visible,name).toBeGreaterThan(600);
            }
        }
    }
    pass.check();
});

test.each(phones)('museum avenue and both water arcs after depth testing at %i', (cols,rows,half)=>{
    const c=town(1),view=640*cols/rows,pass=raster(c,cols,rows,view,true);
    tourCamera(view,c.tour.camera);
    const walls=new Set(c.tour.places.flatMap(place=>place.left.concat(place.right)
        .filter(site=>c.tour.plans?.[site[1]]).flatMap(([,name])=>[name,required(c.tour.gables?.[name])[0]]
            .map(key=>meadowKey(place.page)+key))));
    const arcs=['jet','cascade'].map(name=>meadowKey('lieu5')+name);
    // Count each visible pixel once, including pitched roofs and returns.
    // For each fountain count only rows with surviving opaque texels.
    const coverage:number[]=[],heights:number[]=[];
    for(const i of [1,20,34,45,57,78,92,62,63,64,65]) {
        const p=required(c.track.points[i]),q=required(c.track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
        const batches=tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,i),view,0,false,rows*3/640,half);
        pass.draw(batches.filter(b=>b.depth>3),camera);
        const {names,alpha}=pass.owners();
        let pixels=0;
        const water=arcs.map(()=>new Set<number>());
        names.forEach((name,k)=>{
            if(required(alpha[k])<.8) return;
            if(walls.has(name)) pixels++;
            water[arcs.indexOf(name)]?.add(Math.floor(k/cols));
        });
        if(i>=62 && i<=65) heights.push(...water.map(lines=>lines.size));
        else coverage.push(100*pixels/(cols*rows));
    }
    pass.check();
    console.log(cols,coverage.map(n=>n.toFixed(2)),heights);
    expect.soft(coverage.reduce((a,b)=>a+b)/coverage.length).toBeGreaterThan(cols===390 ? 6 : 19);
    expect.soft(Math.min(...coverage)).toBeGreaterThan(cols===390 ? 4 : 16);
    expect(Math.min(...heights)).toBeGreaterThan(cols===390 ? 120 : 110);
},20000);

test.each([390,844])('course 6 shows the whole flight above the road and the six landmarks at %i',cols=>{
    const c=town(6),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['moulinet','vigie','coq','carpe','vol','mat'];
    for(const [j,i] of [7,27,40,48,66,84].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:ribbonShift(i,view)};
        tourCamera(view,tour.camera,ribbonHorizon(i,view));
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 3.631197 : 2.617339)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect(pixels,key).toBeGreaterThan(cols===390 ? 9000 : 2100);
        if(i!==66) continue;
        const flight=required(batches.find(b=>b.page==='lieu5' && b.depth>35));
        const v=flight.vertices;
        expect(required(v[1])).toBeGreaterThanOrEqual(cols===390 ? 111 : 82);
        expect(required(v[5])-required(v[1])).toBeCloseTo(cols===390 ? 166 : 219,5);
        expect(required(v[5])).toBeLessThan(HORIZON+29);
        expect((required(v[0])+required(v[8]))/2).toBeCloseTo(180,6);
        expect(required(v[0])).toBeGreaterThan(180-view/2);
        expect(required(v[8])).toBeLessThan(180+view/2);
        pass.draw(batches.filter(b=>b===flight || b.rail));
        expect(pixels).toBe(pass.owners().names.filter(name=>name===key).length);
    }
    pass.check();
});

// Trace every third pixel back through the same lens to the ground field.
// Count exposed pasture beyond the kerb, excluding the gravel footpath,
// water and opaque pixels of the paintings in the depth pass.
test.each([390,844])('exposed pasture over all 96 views at %i',cols=>{
    const c=town(6),{track,tour,sheets}=c,rows=1234-cols,width=640*cols/rows;
    const field=groundField(track,1024,true,tour),pass=raster(c,cols,rows,width,true);
    const shares:number[]=[];
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]),angle=Math.atan2(q.y-p.y,q.x-p.x);
        const cos=Math.cos(angle),sin=Math.sin(angle),shift=ribbonShift(i,width);
        tourCamera(width,tour.camera,ribbonHorizon(i,width));
        const camera={...p,angle,shift};
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),width,36,false,rows*3/640,cols===390 ? 3.631197 : 2.617339);
        const cover=pass.draw(batches.filter(b=>b.depth>3 && b.depth<100),camera);
        let bare=0;
        for(let y=1;y<rows;y+=3) {
            const z=HEIGHT*FOCAL/((y+.5)*640/rows-HORIZON);
            if(z<2 || z>115) continue;
            for(let x=1;x<cols;x+=3) {
                if(required(cover[y*cols+x])>.5) continue;
                const side=((x+.5-cols/2)*640/rows-shift)*z/FOCAL;
                const col=Math.floor((p.x+(z-BEHIND)*cos-side*sin-field.x)*field.size/field.extent);
                const row=Math.floor((p.y+(z-BEHIND)*sin+side*cos-field.y)*field.size/field.extent);
                if(col<0 || row<0 || col>=field.size || row>=field.size) continue;
                const d=(required(field.data[4*(row*field.size+col)])/127.5-1)*40;
                if(d<1.26 || (d>3.4 && d<5.6)) continue;
                if(d>22 && d<28 && required(field.mark[4*((row>>2)*field.markSize+(col>>2))+1])>127) continue;
                bare++;
            }
        }
        shares.push(900*bare/(cols*rows));
    }
    pass.check();
    const mean=shares.reduce((a,b)=>a+b)/96,peak=Math.max(...shares);
    console.log({cols,mean,peak,worst:shares.indexOf(peak)});
    expect.soft(mean).toBeLessThan(cols===390 ? 12 : 16);
    expect(peak).toBeLessThan(cols===390 ? 19 : 24);
},30000);

test.each([390,844])('marsh landmarks after depth testing at %i',cols=>{
    const c=town(7),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['cygne','guet','ecluse','voute','cloche','colonie'];
    for(const [j,i] of [9,27,39,51,62,84].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:marshShift(i,view)};
        tourCamera(view,tour.camera);
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect.soft(pixels,key).toBeGreaterThan(cols===390 ? 9000 : 2100);
    }
    pass.check();
});

test.each([390,844])('white swan at the start at %i',cols=>{
    const c=town(7),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    tourCamera(view,tour.camera);
    const key=meadowKey('lieu1')+'cygne';
    for(let i=0;i<=14;i++) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:marshShift(i,view)};
        pass.draw(tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100),camera);
        const {names,alpha}=pass.owners();
        let pixels=0,left=cols,right=0,top=rows,bottom=0;
        for(let k=0;k<names.length;k++) if(names[k]===key && required(alpha[k])>.99) {
            const x=k%cols,y=Math.floor(k/cols);
            left=Math.min(left,x);
            right=Math.max(right,x);
            top=Math.min(top,y);
            bottom=Math.max(bottom,y);
            pixels++;
        }
        console.log(cols,i,pixels,left,right,top,bottom);
        expect.soft(pixels).toBeGreaterThan(cols===390 ? 8500 : 4800);
        expect.soft(right-left).toBeGreaterThan(cols===390 ? 130 : 95);
        expect.soft(left).toBeGreaterThan(0);
        expect.soft(right).toBeLessThan(cols-1);
        expect.soft(top).toBeGreaterThanOrEqual(cols===390 ? 146 : 50);
        expect.soft(bottom-top).toBeGreaterThan(cols===390 ? 130 : 90);
    }
    pass.check();
});

// Trace every third pixel back through the same lens to the ground field.
// Count exposed soil beyond the kerb, excluding opaque pixels of the paintings in the depth pass.
test.each([390,844])('exposed vineyard soil over all 96 views at %i',cols=>{
    const c=town(9),{track,tour,sheets}=c,rows=1234-cols,width=640*cols/rows;
    const field=groundField(track,1024,true,tour),pass=raster(c,cols,rows,width,true);
    const shares:number[]=[];
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]),angle=Math.atan2(q.y-p.y,q.x-p.x);
        const cos=Math.cos(angle),sin=Math.sin(angle),shift=vineyardShift(i,width);
        tourCamera(width,tour.camera);
        const camera={...p,angle,shift};
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),width,36,false,rows*3/640,cols===390 ? 3.631197 : 2.617339);
        const cover=pass.draw(batches.filter(b=>b.depth>3 && b.depth<100),camera);
        let bare=0;
        for(let y=1;y<rows;y+=3) {
            const z=HEIGHT*FOCAL/((y+.5)*640/rows-HORIZON);
            if(z<2 || z>115) continue;
            for(let x=1;x<cols;x+=3) {
                if(required(cover[y*cols+x])>.5) continue;
                const side=((x+.5-cols/2)*640/rows-shift)*z/FOCAL;
                const col=Math.floor((p.x+(z-BEHIND)*cos-side*sin-field.x)*field.size/field.extent);
                const row=Math.floor((p.y+(z-BEHIND)*sin+side*cos-field.y)*field.size/field.extent);
                if(col<0 || row<0 || col>=field.size || row>=field.size) continue;
                const d=(required(field.data[4*(row*field.size+col)])/127.5-1)*40;
                if(d<1.26) continue;
                bare++;
            }
        }
        shares.push(900*bare/(cols*rows));
    }
    pass.check();
    const mean=shares.reduce((a,b)=>a+b)/96,peak=Math.max(...shares);
    console.log({cols,mean,peak,worst:shares.indexOf(peak)});
    expect.soft(mean).toBeLessThan(cols===390 ? 16 : 19);
    expect(peak).toBeLessThan(cols===390 ? 21 : 26);
},20000);

test.each([390,844])('vineyard landmarks after depth testing at %i',cols=>{
    const c=town(9),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['coq','marches','corne','grange','vis','margelle'];
    for(const [j,i] of [11,22,40,49,67,85].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:vineyardShift(i,view)};
        tourCamera(view,tour.camera);
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect.soft(pixels,key).toBeGreaterThan(cols===390 ? 9000 : 2100);
    }
    pass.check();
});

test.each([390,844])('mountain landmarks after depth testing at %i',cols=>{
    const c=town(10),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['clocher','girouette','meules','aiguille','doyen','vigie'];
    for(const [j,i] of [2,17,31,47,66,78].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:mountainShift(i,view)};
        tourCamera(view,tour.camera);
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect.soft(pixels,key).toBeGreaterThan(cols===390 ? 9000 : 2100);
    }
    pass.check();
});

test.each([390,844])('bocage landmarks after depth testing at %i',cols=>{
    const c=town(11),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['puits','trogne','pommier','vague','moulin','kiosque'];
    for(const [j,i] of [5,26,40,53,68,82].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:bocageShift(i,view)};
        tourCamera(view,tour.camera);
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect.soft(pixels,key).toBeGreaterThan(cols===390 ? 9000 : 2100);
    }
    pass.check();
});

test.each([390,844])('regate landmarks after depth testing at %i',cols=>{
    const c=town(12),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['phare','feux','chalutier','regate','carenage','gradins'];
    for(const [j,i] of [3,15,32,51,68,91].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:regateShift(i,view)};
        tourCamera(view,tour.camera);
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect.soft(pixels,key).toBeGreaterThan(cols===390 ? 9000 : 2100);
    }
    pass.check();
});

test.each([390,844])('spis landmarks after depth testing at %i',cols=>{
    const c=town(13),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['girouette','loge','spi','montre','phare','tribune'];
    for(const [j,i] of [4,19,36,47,66,91].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:spisShift(i,view)};
        tourCamera(view,tour.camera);
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect.soft(pixels,key).toBeGreaterThan(cols===390 ? 9000 : 2100);
    }
    pass.check();
});

test.each([390,844])('five separate spis clear the bend together at %i',cols=>{
    const c=town(13),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const sails=['spi','voile3','voile6','voile7','voile8'].map(name=>meadowKey('lieu3')+name);
    let moments=0;
    tourCamera(view,tour.camera);
    for(let i=32;i<=42;i++) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const eye={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:spisShift(i,view)};
        const batches=tourBatches(track,tour,sheets,eye,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,eye);
        const {names,alpha}=pass.owners();
        const counts=sails.map(()=>0);
        let first=rows,last=0;
        for(let k=0;k<names.length;k++) {
            const j=sails.indexOf(names[k] ?? '');
            if(j<0 || required(alpha[k])<.99) continue;
            counts[j]=required(counts[j])+1;
            if(j!==0) continue;
            const axis=cols===390 ? k%cols : Math.floor(k/cols);
            first=Math.min(first,axis);
            last=Math.max(last,axis);
        }
        console.log(cols,i,counts,last-first+1);
        if(Math.min(...counts)>=200 && last-first+1>=(cols===390 ? 130 : 195)) moments++;
    }
    pass.check();
    expect(moments).toBeGreaterThanOrEqual(10);
});

test.each([390,844])('brumes landmarks after depth testing at %i',cols=>{
    const c=town(16),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['fontaine','equilibre','spirale','terrasses','chute','pavillon'];
    for(const [j,i] of [2,11,23,40,64,77].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:brumesShift(i,view)};
        tourCamera(view,tour.camera);
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect.soft(pixels,key).toBeGreaterThan(cols===390 ? 9000 : 2100);
    }
    pass.check();
});

test.each([390,844])('clairiere landmarks after depth testing at %i',cols=>{
    const c=town(18),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['voute','tour','cep','vernisse','vis','roue'];
    for(const [j,i] of [3,15,29,41,64,84].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:clairiereShift(i,view)};
        tourCamera(view,tour.camera);
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect.soft(pixels,key).toBeGreaterThan(cols===390 ? 9000 : 2100);
    }
    pass.check();
});

test.each([390,844])('jardin landmarks after depth testing at %i',cols=>{
    const c=town(5),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['portail','serre','palais','escalier','grotte','paon'];
    for(const [j,i] of [16,31,41,49,61,75].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:jardinShift(i,view)};
        tourCamera(view,tour.camera,gardenHorizon(i,view));
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect.soft(pixels,key).toBeGreaterThan(cols===390 ? 9000 : 2100);
    }
    pass.check();
});

test.each([390,844])('jardin cascade fills the bend after occlusion at %i',cols=>{
    const c=town(5),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const key=meadowKey('lieu4')+'escalier';
    const spans=[];
    for(let i=42;i<=53;i++) {
        tourCamera(view,tour.camera,gardenHorizon(i,view));
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const eye={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:jardinShift(i,view)};
        const batches=tourBatches(track,tour,sheets,eye,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565);
        pass.draw(batches.filter(b=>b.depth>3 && b.depth<100),eye);
        const {names,alpha}=pass.owners();
        let first=rows,last=0;
        for(let k=0;k<names.length;k++) {
            if(names[k]!==key || required(alpha[k])<.99) continue;
            const axis=cols===390 ? k%cols : Math.floor(k/cols);
            first=Math.min(first,axis);
            last=Math.max(last,axis);
        }
        spans.push(Math.max(0,last-first+1));
    }
    pass.check();
    console.log({cols,spans});
    expect(spans.filter(n=>n>=(cols===390 ? 130 : 195)).length).toBeGreaterThanOrEqual(10);
},60000);

test.each([390,844])('tesselles landmarks after depth testing at %i',cols=>{
    const c=town(15),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const landmarks=['vague','beffroi','thon','convoyeur','vigie','halle'];
    for(const [j,i] of [4,15,30,41,57,76].entries()) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:tessellesShift(i,view)};
        tourCamera(view,tour.camera);
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565)
            .filter(b=>b.depth>3 && b.depth<100);
        pass.draw(batches,camera);
        const {names,alpha}=pass.owners();
        const key=meadowKey('lieu'+String(j+1))+required(landmarks[j]);
        const pixels=names.filter((name,k)=>name===key && required(alpha[k])>.99).length;
        console.log({cols,i,pixels});
        expect.soft(pixels,key).toBeGreaterThan(j===4 ? 350 : cols===390 ? 9000 : 2100);
    }
    pass.check();
});

test.each([390,844])('tesselles keeps three booms over the bend after occlusion at %i',cols=>{
    const c=town(15),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    const keys=['Turquoise','Corail','Citron'].map(k=>meadowKey('piste')+'bras'+k);
    const views:number[][]=[];
    tourCamera(view,tour.camera);
    for(let i=46;i<=62;i++) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const eye={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:tessellesShift(i,view)};
        const batches=tourBatches(track,tour,sheets,eye,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565);
        pass.draw(batches.filter(b=>b.depth>3 && b.depth<100),eye);
        const {names,alpha}=pass.owners();
        views.push(keys.map(key=>names.filter((name,k)=>name===key && required(alpha[k])>.99).length));
    }
    pass.check();
    console.log({cols,views});
    expect(views.slice(0,12).every(counts=>counts.every(n=>n>500))).toBe(true);
    expect(views.filter(counts=>counts.some(n=>n>3000)).length).toBeGreaterThanOrEqual(10);
},60000);

test('each district shows a complete 90 pixel animal duo after occlusion in landscape',()=>{
    const c=town(15),cols=844,rows=390,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    tourCamera(view,c.tour.camera);
    const heights=[];
    for(const [j,i] of [4,15,30,41,57,76].entries()) {
        const place=required(c.tour.places[j]);
        const key=meadowKey(place.page)+required(place.crowd[1]);
        let tallest=0;
        for(const n of [i-1,i,i+1]) {
            const p=required(c.track.points[n]),q=required(c.track.points[n+1]);
            const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
            pass.draw(tourBatches(c.track,c.tour,c.sheets,camera,station(c.track,n),view,0,false,rows*3/640,2.565)
                .filter(b=>b.depth>3),camera);
            const {names,alpha}=pass.owners();
            const lines=new Set<number>();
            names.forEach((name,k)=>{
                if((name===key+'1' || name===key+'2') && required(alpha[k])>.99) lines.add(Math.floor(k/cols));
            });
            tallest=Math.max(tallest,lines.size);
        }
        heights.push(tallest);
    }
    console.log({heights});
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(90);
    pass.check();
},30000);

test.each([390,844])('brumes animal pairs clear the foreground at %i',cols=>{
    const c=town(16),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    tourCamera(view,tour.camera);
    const pairs=['pandas','grues','roux','petits','danseurs','complices'];
    const heights=pairs.map(()=>0);
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:brumesShift(i,view)};
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565);
        pass.draw(batches.filter(b=>b.depth>3 && b.depth<100),camera);
        const {names,alpha}=pass.owners();
        const lines=pairs.map(()=>new Set<number>());
        const ids=new Map<string,Set<number>>();
        for(const [j,key] of pairs.entries()) for(const pose of [1,2])
            ids.set(meadowKey('lieu'+String(j+1))+key+String(pose),required(lines[j]));
        names.forEach((name,k)=>{
            if(required(alpha[k])>.99) ids.get(name)?.add(Math.floor(k/cols));
        });
        lines.forEach((set,j)=>{ heights[j]=Math.max(required(heights[j]),set.size); });
    }
    pass.check();
    console.log({cols,heights});
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(cols===844 ? 90 : 65);
},60000);
test.each([390,844])('clairiere animal pairs clear the foreground at %i',cols=>{
    const c=town(18),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true);
    tourCamera(view,tour.camera);
    const pairs=['blaireaux','chouettes','ecureuils','faons','herissons','canards'];
    const heights=pairs.map(()=>0);
    for(const [i,p] of track.points.entries()) {
        const q=required(track.points[(i+1)%96]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:clairiereShift(i,view)};
        const batches=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565);
        pass.draw(batches.filter(b=>b.depth>3 && b.depth<100),camera);
        const {names,alpha}=pass.owners();
        const lines=pairs.map(()=>new Set<number>());
        const ids=new Map<string,Set<number>>();
        for(const [j,key] of pairs.entries()) for(const pose of [1,2])
            ids.set(meadowKey('lieu'+String(j+1))+key+String(pose),required(lines[j]));
        names.forEach((name,k)=>{
            if(required(alpha[k])>.99) ids.get(name)?.add(Math.floor(k/cols));
        });
        lines.forEach((set,j)=>{ heights[j]=Math.max(required(heights[j]),set.size); });
    }
    pass.check();
    console.log({cols,heights});
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(cols===844 ? 90 : 65);
},60000);

test.each([390,844])('the entire glazed granary emerges and stays in frame at %i',cols=>{
    const c=town(18),{track,tour,sheets}=c;
    const rows=1234-cols,view=640*cols/rows;
    const pass=raster(c,cols,rows,view,true),isolated=raster(c,cols,rows,view);
    tourCamera(view,tour.camera);
    const key=meadowKey('lieu4')+'vernisse';
    for(const i of [40,41,42]) {
        const p=required(track.points[i]),q=required(track.points[i+1]);
        const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:clairiereShift(i,view)};
        const scene=tourBatches(track,tour,sheets,camera,station(track,i),view,36,false,rows*3/640,cols===390 ? 4.311 : 2.565);
        const sheet=required(sheets.get('lieu4')),f=required(sheet.frames.vernisse).frame;
        const granary=required(scene.find(b=>{
            if(b.page!=='lieu4' || b.depth<=3 || b.plane) return false;
            const x=required(b.vertices[2])*sheet.meta.size.w,y=required(b.vertices[3])*sheet.meta.size.h;
            return x>=f.x && x<f.x+f.w && y>=f.y && y<f.y+f.h;
        }));
        const v=granary.vertices,ys=v.filter((_,k)=>k%4===1);
        const base=Math.max(...ys),height=base-Math.min(...ys);
        for(const b of scene) if(b.fog && b.depth>granary.depth && (b.alpha ?? 1)>.5)
            expect.soft(b.vertices[1]).toBeGreaterThan(base);
        // Compare the wall below the eaves and the roof separately after
        // depth testing, including the flower tubs at their collision feet.
        const wall=(k:number)=>Math.floor(k/cols)*640/rows>base-height*.27;
        function counts(render:typeof pass) {
            const {names}=render.owners();
            let roof=0,facade=0;
            names.forEach((name,k)=>{
                if(name===key) {
                    if(wall(k)) facade++;
                    else roof++;
                }
            });
            return {roof,facade};
        }
        isolated.draw([granary]);
        const all=counts(isolated);
        pass.draw(scene.filter(b=>b.depth>3 && b.depth<100 && !b.fog),camera);
        const seen=counts(pass);
        console.log({cols,i,all,seen});
        expect.soft(seen.roof).toBeGreaterThan(all.roof*.94);
        expect.soft(seen.facade).toBeGreaterThan(all.facade*.7);
        expect.soft(seen.facade).toBeGreaterThan(cols===390 ? 10000 : 2800);
        const xs=v.filter((_,k)=>k%4===0);
        expect.soft(Math.min(...xs)).toBeGreaterThanOrEqual(180-view/2);
        expect.soft(Math.max(...xs)).toBeLessThanOrEqual(180+view/2);
    }
    pass.check();
    isolated.check();
});
