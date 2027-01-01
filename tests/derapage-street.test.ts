import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import type Phaser from 'phaser';
import { afterEach, expect, test } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { at } from '../src/engines/derapage/track';
import { groundField } from '../src/games/derapage/ground3d';
import { meadowKey, type Atlas } from '../src/games/derapage/meadow-atlas';
import { station, tours } from '../src/games/derapage/places';
import { StreetPass } from '../src/games/derapage/street-gl';
import { TourView, tourBatches } from '../src/games/derapage/tour-view';
import { projectPoint, setCameraHeight, tourCamera, type Camera } from '../src/games/derapage/view3d';
import { alphaMask } from './derapage-alpha';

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
                for(let i=Math.max(0,Math.round(Math.min(x,X)));i<Math.min(cols,Math.round(Math.max(x,X)));i++) {
                    const u=(i+.5-x)/(X-x),z=1/((1-u)/a+u/b);
                    if(z<2 || !Number.isFinite(z)) continue;
                    const t=u*z/b,tx=Math.floor(w*(v(2)*(1-t)+v(16)*t));
                    const y=v(1)*(1-u)+v(15)*u,Y=v(8)*(1-u)+v(22)*u;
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
            const {frames,meta:{size:{w,h}}}=required(sheets.get('obstacles'));
            const f=required(frames.roche).frame;
            for(const tree of track.trees) {
                const p=projectPoint(tree,camera);
                if(!p) continue;
                // The painted contact spans pixels 12 to 146.
                const scale=Math.min(2*tree.radius*p.scale/134,2*640/(3*rows));
                const state={visible:true};
                const image={frame:{u0:f.x/w,u1:(f.x+f.w)/w,v0:1-f.y/h,v1:1-(f.y+f.h)/h},
                    x:p.x,y:p.y,scaleX:scale,scaleY:scale,displayOriginX:79,displayOriginY:f.h,
                    displayWidth:f.w*scale,displayHeight:f.h*scale,tintTopLeft:0xffffff,alpha:1,
                    setVisible:(value:boolean)=>{state.visible=value;}};
                pass.settle(image as unknown as Phaser.GameObjects.Image,'obstacles',p.depth);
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
        draw,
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

test.each([[0,17,-6.392],[0,95,14.12],[26,45,-40]] as const)(
    'an oblique arch never swaps with its neighbours on course %i at %f', (level,index,angle)=>{
        const c=course(level),{draw,owners}=raster(c,844,390);
        let worst=0,a:ReturnType<typeof owners>|undefined;
        // Consecutive views, so that no depth crossing falls between two.
        // At full lock sample twice as often to resolve the fast pan through a bend.
        const step=Math.abs(angle)>=40 ? .02 : .04;
        for(let d=-2;d<=2;d+=step) {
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
    },120000);

test.each([0,2,3,17,23,26,28])('all spans fade continuously on course %i',level=>{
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
},120000);

test.each([0,2,3,17,23,26,28])('paintings read left to right on course %i',level=>{
    const c=course(level);
    for(const s of c.track.distances.slice(0,c.track.points.length)) for(let turn=-50;turn<=50;turn+=5) {
        for(const {page,plane,rail,vertices:v} of c.frame(s,turn)) {
            if(rail || plane?.wall) continue;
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
},120000);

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

function town() {
    const c=course(3);
    for(const [page,sheet] of c.sheets) if(page!=='piste') {
        sheet.resident=required([.73,.78,.84,.69,1,.655][Number(page.slice(4))-1]);
    }
    const path='public/derapage/arches/obstacles';
    c.sheets.set('obstacles',JSON.parse(readFileSync(path+'.json','utf8')) as Atlas);
    c.masks.set(meadowKey('obstacles'),alphaMask(path+'.webp'));
    return c;
}

test('course 3 limits repeated paintings in turns',()=>{
    const {track,tour,sheets}=town();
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
},30000);

test('course 3 keeps stalls and a second row visible after the depth pass at launch',()=>{
    const c=town();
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
        const stall=meadowKey('lieu1')+(side===0 ? 'tajines' : 'poteries');
        const palm=meadowKey('lieu3')+(side===0 ? 'eventail' : 'dattier');
        const house=side===0 ? meadowKey('lieu1')+'maison13' : meadowKey('lieu2')+'maison06';
        expect(counts.get(stall),stall).toBeGreaterThan(250);
        expect(counts.get(palm),palm).toBeGreaterThan(1000);
        expect(counts.get(house),house).toBeGreaterThan(500);
    }
    pass.check();
});

test('town crowds survive depth testing in the six approaches',()=>{
    const c=town();
    for(const [cols,rows,half] of [[844,390,2.565],[390,844,4.311]] as const) {
        const view=640*cols/rows,pass=raster(c,cols,rows,view,true);
        tourCamera(view,c.tour.camera);
        for(const [j,i] of [1,16,32,46,62,82].entries()) {
            const place=required(c.tour.places[j]),p=required(c.track.points[i]),q=required(c.track.points[i+1]);
            const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x)};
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
                if(i===16) expect(groups.filter(n=>n>250).length,label).toBeGreaterThanOrEqual(3);
                expect(counts.get(meadowKey('obstacles')+'roche'),label).toBeGreaterThan(500);
            }
        }
        pass.check();
    }
});

test('only the nearer wall covers the bottom of a town barrel without an arch',()=>{
    const c=town();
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
        expect(names[320*360+180]).toBe(meadowKey('obstacles')+'roche');
        expect(names[355*360+180]).toBe(z===16 ? meadowKey('lieu1')+'bord1' : meadowKey('obstacles')+'roche');
    }
    pass.check();
});
