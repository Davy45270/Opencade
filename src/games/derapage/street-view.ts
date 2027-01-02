import { finishes, pool, windowBays } from './rain-view';
import { required } from '../../engines/derapage/access';
import type { Track, Vec } from '../../engines/derapage/track';
import type { Atlas } from './meadow-atlas';
import { station, streetPlan, type Site, type Tour } from './places';
import { street } from './street';
import { opaque } from './tour-opaque';
import { BEHIND, FOCAL, HEIGHT, HORIZON, type Camera } from './view3d';

export type Batch={page:string;vertices:number[];indices:number[];depth:number;alpha?:number;
    roofSite?:Site;
    edgeDepths?:number[];
    floorDepths?:number[];
    waterEffect?:boolean;
    sun?:number;
    fog?:boolean;
    vegetation?:boolean;
    rail?:boolean;
    curtain?:boolean;
    /** Depth of each corner on a sloped face (rock, tunnel or roof). */
    rockDepths?:number[];
    /** Conservative texel footprint times depth for devices without derivatives. */
    rockFootprint?:number;
    /** Atlas UV to bank metres, then bank interval and resident dimensions. */
    rockLimits?:[number,number,number,number];
    rockMap?:[number,number,number,number];
    arch?:boolean;
    light?:number;
    warm?:boolean;
    plane?:{z:number[];wall:boolean;site:Site}};

// Bound groups of adjacent alpha runs once per frame. The same UV
// intervals clip both visible pieces of a partially hidden roof.
const contours=new WeakMap<Atlas['frames'][string],[number,number,number,number][]>();
function contour(frame:Atlas['frames'][string]) {
    const cached=contours.get(frame);
    if(cached) return cached;
    const {w,h}=frame.frame;
    const bands:[number,number,number,number][]=[];
    for(const [x,y,r,d] of frame.boxes ?? [[0,0,w,h] as const]) {
        const last=bands.at(-1);
        if(last && r/w-last[0]<=.105) {
            last[1]=Math.min(last[1],y/h);
            last[2]=r/w;
            last[3]=Math.max(last[3],d/h);
        } else bands.push([x/w,y/h,r/w,d/h]);
    }
    contours.set(frame,bands);
    return bands;
}

export function projectStreet(track:Track,tour:Tour,sheets:Map<string,Atlas>,camera:Camera,width:number,zoom=1,along?:number) {
    const cos=Math.cos(camera.angle),sin=Math.sin(camera.angle),left=180-width/2;
    function project(p:Vec) {
        const dx=p.x-camera.x,dy=p.y-camera.y;
        const z=BEHIND+dx*cos+dy*sin;
        return {x:(dy*cos-dx*sin)*FOCAL+(camera.shift ?? 0)*z,z};
    }
    const wet=tour.sand==='rain';
    const faces=[];
    const batches:Batch[]=[];
    const shared=tour.facadeAtlas?.page;
    for(const house of street(track,tour,width<640)) {
        const range=tour.streetRange;
        if((tour.autumn || tour.folder==='brumes') && along!==undefined) {
            // Opposite bends can be closer across the water than along the road.
            const gap=Math.abs(station(track,house.site[0])-along);
            if(Math.min(gap,track.length-gap)>110) continue;
        }
        let alpha=1;
        if(range) {
            const x=(house.a.x+house.b.x)*.5-camera.x,y=(house.a.y+house.b.y)*.5-camera.y;
            const distance=x*x+y*y;
            if(distance>=range*range) continue;
            if(tour.sand!=='jardin' && tour.sand!=='regate' && tour.sand!=='bocage' && tour.sand!=='mountain' && tour.sand!=='vineyard' && tour.sand!=='marsh' && tour.sand!=='ribbon' && distance>(range-12)**2) alpha=(range-Math.sqrt(distance))/12;
        }
        const page=shared && tour.facades?.includes(house.site[1]) && sheets.has(shared) ? shared : house.page;
        const atlas=sheets.get(page);
        if(!atlas) continue;
        const a=project(house.a),b=project(house.b);
        if(tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon') {
            // The ridge joins the peaks of both returns. Give each corner
            // its own depth so the tile rows stay fixed through a turn.
            const gable=required(tour.gables?.[house.site[1]]);
            const roof=required(atlas.frames[gable[0].replace('flanc','toit')]).frame;
            const {corner,end,height}=house;
            const dx=house.b.x+house.a.x-2*corner.x,dy=house.b.y+house.a.y-2*corner.y;
            for(const side of [-1,1]) {
                const vertices:number[]=[],depths:number[]=[];
                for(const u of [0,1]) for(const v of [0,1]) {
                    const d=.5+side*.5*v;
                    const p=project({x:corner.x+u*dx+d*(end.x-corner.x),y:corner.y+u*dy+d*(end.y-corner.y)});
                    depths.push(p.z);
                    vertices.push(180+p.x/p.z,HORIZON+FOCAL*(HEIGHT-height*(1-.46*v))/p.z,
                        (roof.x+.5+u*(roof.w-1))/atlas.meta.size.w,(roof.y+.5+v*(roof.h-1))/atlas.meta.size.h);
                }
                const z=Math.min(...depths);
                if(z<2 || [-1,1].some(sign=>depths.every((_,j)=>sign*(required(vertices[4*j])-180)>width/2))) continue;
                if(tour.sand==='jardin' || tour.sand==='regate') {
                    // Lay courses of slates at a fixed world pitch. Interpolate
                    // in homogeneous space to keep both eaves on the gables.
                    const mosaic=tour.folder==='tesselles' || (tour.autumn || tour.folder==='brumes');
                    const across=mosaic ? 15 : width<640 ? 6 : 10,down=mosaic ? 12 : width<640 ? 5 : 8;
                    if(depths.every((_,j)=>required(vertices[4*j+1])<0)) continue;
                    const panels:Batch={page,vertices:[],indices:[],rockDepths:[],depth:3+100/(1+z)};
                    const point=(i:number,j:number)=>{
                        const u=i/across,v=j/down,d=.5+side*.5*v;
                        const p=project({x:corner.x+u*dx+d*(end.x-corner.x),y:corner.y+u*dy+d*(end.y-corner.y)});
                        return {x:180+p.x/p.z,y:HORIZON+FOCAL*(HEIGHT-height*(1-.46*v))/p.z,z:p.z};
                    };
                    let start=Array.from({length:down+1},(_,j)=>point(0,j));
                    for(let i=1;i<=across;i++) {
                        const next=Array.from({length:down+1},(_,j)=>point(i,j));
                        for(let j=0;j<down;j++) {
                            const quad=[required(start[j]),required(start[j+1]),required(next[j]),required(next[j+1])];
                            if(quad.every(p=>p.x<left) || quad.every(p=>p.x>left+width) ||
                                quad.every(p=>p.y<0) || quad.every(p=>p.y>640)) continue;
                            const n=panels.vertices.length/4;
                            for(const [k,p] of quad.entries()) {
                                panels.vertices.push(p.x,p.y,required(vertices[k*4+2]),required(vertices[k*4+3]));
                                panels.rockDepths?.push(p.z);
                            }
                            panels.indices.push(n,n+1,n+2,0,n+1,n+2,n+3,0);
                        }
                        start=next;
                    }
                    if(panels.indices.length) {
                        if((tour.autumn || tour.folder==='brumes')) panels.roofSite=house.site;
                        batches.push(panels);
                    }
                    continue;
                }
                batches.push({page,vertices,rockDepths:depths,indices:[0,1,2,0,1,2,3,0],depth:3+100/(1+z)});
            }
        }
        // Signed projected width before division works even across the near
        // plane. Only a solid building has a painted rear elevation.
        const rear=a.x*b.z>b.x*a.z;
        if(tour.panels && rear) continue;
        if(wet) {
            if(rear!==house.reverse) continue;
            const reflection=pool(house,atlas,camera,width,alpha);
            if(reflection) batches.push(reflection);
        }
        for(const wall of [false,true]) {
            let l=rear ? b : a,r=rear ? a : b;
            if(wall) {
                if((wet && house.site[1]==='eventail') || tour.panels || tour.landmarks?.includes(house.site[1])) continue;
                l=project(house.corner);
                r=project(house.end);
                if(wet || (tour.sand==='museum' || (tour.sand==='lavender' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon') || tour.sand==='alpine')) {
                    // On the way out the other end of the block faces us.
                    // Translate both ends of the return along the frontage.
                    if((l.x*r.z>r.x*l.z)===(wet ? house.reverse : !rear)) {
                        const dx=house.b.x+house.a.x-2*house.corner.x;
                        const dy=house.b.y+house.a.y-2*house.corner.y;
                        l=project({x:house.corner.x+dx,y:house.corner.y+dy});
                        r=project({x:house.end.x+dx,y:house.end.y+dy});
                    }
                    if(l.x*r.z>r.x*l.z) [l,r]=[r,l];
                }
            }
            if(Math.max(l.z,r.z)<2 || Math.min(l.x-l.z*width/2,r.x-r.z*width/2)>0 ||
                Math.max(l.x+l.z*width/2,r.x+r.z*width/2)<0) continue;
            let from=0,to=1;
            for(const sign of [-1,1]) {
                const a=l.z*width/2+sign*l.x,b=r.z*width/2+sign*r.x;
                if(a<0) from=Math.max(from,a/(a-b));
                if(b<0) to=Math.min(to,a/(a-b));
            }
            const near=l.z+(r.z-l.z)*from,far=l.z+(r.z-l.z)*to;
            // Fade the last visible sliver before the depth clip at z=2.
            if(tour.panels) alpha*=Math.min(1,(Math.max(near,far)-2)/3);
            if(from<to && Math.max(near,far)>=2) faces.push({l,r,alpha,wall,atlas,page,house,from,to,depth:(near+far)/2});
        }
    }

    const upper=new Float32Array(Math.ceil(width)).fill(Infinity),lower=new Float32Array(upper.length);
    const far=new Float32Array(upper.length);
    for(const {l,r,alpha,wall,atlas,page,house,from:first,to:lastU,depth} of faces.sort((a,b)=>a.depth-b.depth)) {
        const {site,height}=house,name=site[1],plan=required(streetPlan(tour,house.page,name));
        const gable=wall && tour.gables?.[name],solid=wall && !gable;
        const f=required(atlas.frames[gable ? gable[0] : name]).frame,{w,h}=atlas.meta.size;
        // A short return uses the first columns of the shared gable.
        const columns=gable && tour.sand==='gorges' ? gable[1] : f.w;
        const high=FOCAL*(HEIGHT-(solid ? height*.77 : height)),low=FOCAL*HEIGHT;
        const plane={z:[] as number[],wall,site};
        const batch:Batch={page,vertices:[],indices:[],depth:3+100/(1+Math.max(2,depth)),plane};
        // A masonry quay follows each visible wall, including the return.
        // Clip it with the wall, then repeat the stone at a screen-safe pitch.
        const pier=tour.folder==='tesselles' && sheets.get('piste');
        if(pier) {
            const stone=required(pier.frames.galets).frame,size=pier.meta.size;
            const plinth:Batch={page:'piste',vertices:[],indices:[],edgeDepths:[],depth:batch.depth};
            const point=(u:number)=>{
                const z=l.z+u*(r.z-l.z);
                return {x:180+(l.x+u*(r.x-l.x))/z,y:HORIZON+low/z,z};
            };
            const lay=(u:number,v:number)=>{
                const a=point(u),b=point(v);
                if(Math.max(a.z,b.z)<2 || Math.min(a.y,b.y)>650) return;
                const span=Math.hypot(a.x-b.x,a.y-b.y)*zoom*Math.max(a.z/b.z,b.z/a.z);
                if((Math.min(a.z,b.z)<2 || span>1.65*(stone.w-1)) && v-u>1e-6) {
                    lay(u,(u+v)/2);
                    lay((u+v)/2,v);
                    return;
                }
                const n=plinth.vertices.length/4;
                for(const [j,p] of [a,b].entries()) {
                    const x=(stone.x+.5+j*(stone.w-1))/size.w;
                    const top=p.y-.4*FOCAL/p.z;
                    plinth.vertices.push(p.x,top,x,(stone.y+.5)/size.h,
                        p.x,top+Math.min(2.2*FOCAL/p.z,1.8*(stone.h-1)/zoom),x,(stone.y+stone.h-.5)/size.h);
                }
                plinth.edgeDepths?.push(a.z,b.z);
                plinth.indices.push(n,n+1,n+2,0,n+1,n+2,n+3,0);
            };
            lay(first,lastU);
            if(plinth.indices.length) batches.push(plinth);
        }
        const fan=wet && name==='eventail';
        const rows=(f.h-1)*(fan ? .5 : 1);
        if(fan) {
            const kept=atlas.resident ?? 1;
            const unit=height/rows;
            batch.rockMap=[w/(f.w-1),h/(f.h-1),-(f.x+.5)/(f.w-1),-(f.y+.5)/(f.h-1)];
            batch.rockLimits=[finishes.marquee,0,Math.floor(w*kept),Math.floor(h*kept)];
            batch.rockFootprint=unit*zoom*(FOCAL+width+640)/kept;
            if(alpha<1) batch.alpha=alpha;
        } else if(tour.sand==='beach' || tour.sand==='canyon' || tour.sand==='gorges') {
            // The nearer end bounds magnification across the clipped wall.
            const z=Math.min(l.z+(r.z-l.z)*first,l.z+(r.z-l.z)*lastU);
            const kept=atlas.resident ?? 1;
            const resolution=Math.min(Math.floor(h*kept)/h,Math.floor(w*kept)/w);
            const vertical=height*FOCAL/(f.h-1);
            const horizontal=Math.abs(r.x*l.z-l.x*r.z)/((columns-1)*z);
            const pixels=Math.max(vertical,horizontal)*zoom/(resolution*z);
            if(pixels>=2) continue;
            batch.alpha=alpha*Math.min(1,(2-pixels)*3);
        } else if(alpha<1) batch.alpha=alpha;
        // Coordinates along a vertical edge share one W. Keep both W's
        // through rasterisation, including edges behind the near plane.
        function point(u:number) {
            const z=l.z+(r.z-l.z)*u;
            return {x:180+(l.x+(r.x-l.x)*u)/z,z};
        }
        const bands=wet || (tour.sand==='museum' || (tour.sand==='lavender' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon') || tour.sand==='alpine') || wall || (!tour.panels && f.w<.7*f.h) ? undefined : contour(required(atlas.frames[name]));
        function quad(a:number,b:number,top=0,bottom=1) {
            if(a>b) [a,b]=[b,a];
            if(!bands) {
                emit(a,b,top,bottom);
                return;
            }
            for(const [l,t,r,d] of bands) {
                if(r<=a || l>=b) continue;
                emit(Math.max(l,a),Math.min(r,b),Math.max(t,top),Math.min(d,bottom));
            }
        }
        function emit(a:number,b:number,top:number,bottom:number) {
            if(top>=bottom) return;
            const i=batch.vertices.length/4;
            for(const u of [a,b]) {
                const {x,z}=point(u);
                const tx=(f.x+.5+(solid ? plan[2] : u*(columns-1)))/w;
                const y=f.y+.5+(solid ? plan[3] : 0);
                for(const v of [top,bottom]) {
                    batch.vertices.push(x,HORIZON+(high+(low-high)*v)/z,tx,(y+(solid ? 0 : v*rows))/h);
                }
                plane.z.push(z);
            }
            batch.indices.push(i,i+1,i+2,0,i+1,i+2,i+3,0);
        }
        const a=point(first),b=point(lastU);
        if(Math.min(a.z,b.z)<2) quad(first,lastU);
        else {
            const x=a.x-left,X=b.x-left;
            const start=Math.max(0,Math.min(x,X)),stop=Math.min(width,Math.max(x,X));
            // Reciprocal depth is affine across a projected face.
            const base=1/a.z,slope=(1/b.z-base)/(X-x);
            const inverse=(j:number)=>base+(j-x)*slope;
            const u=(j:number)=>first+(lastU-first)*(j-x)/(X-x)/b.z/inverse(j);
            let from=start,top=1,bottom=0;
            function submit(to:number) {
                if(to>from) {
                    const a=u(from),b=u(to);
                    if(top>=bottom) quad(a,b);
                    else {
                        quad(a,b,0,top);
                        quad(a,b,bottom,1);
                    }
                }
                from=to;
            }
            for(let j=Math.floor(start);j<stop;j++) {
                const a=inverse(Math.max(j,start)),b=inverse(Math.min(j+1,stop));
                let t=1,d=0;
                if(required(far[j])*Math.max(a,b)<1 && required(upper[j])<640) {
                    const y=required(upper[j])-HORIZON,Y=required(lower[j])-HORIZON;
                    t=Math.max(0,Math.min(1,(Math.max(y/a,y/b)-high)/(low-high)));
                    d=Y>=640-HORIZON ? 1 : Math.max(0,Math.min(1,(Math.min(Y/a,Y/b)-high)/(low-high)));
                }
                if(j<=start || Math.abs(t-top)+Math.abs(d-bottom)>.032) {
                    submit(j);
                    from=Math.max(start,j);
                    top=t;bottom=d;
                } else {
                    top=Math.max(t,top);
                    bottom=Math.min(d,bottom);
                }
            }
            submit(stop);
            // Opaque intervals are indexed by the original site, not the shared texture.
            const runs=opaque[tour.folder+'/'+house.page+name];
            if(runs && !wall && (batch.alpha ?? 1)===1) {
                let last=-2,prevTop=Infinity,prevBottom=0,prevEnd=-Infinity;
                for(let i=0;i<runs.length;i+=3) {
                    const col=required(runs[i]);
                    const a=Math.max(first,col/(f.w-1)),b=Math.min(lastU,(col+5)/(f.w-1));
                    if(a>=b) continue;
                    const p=point(a),q=point(b);
                    const t=high+height*FOCAL*required(runs[i+1])/(f.h-1);
                    const d=high+height*FOCAL*required(runs[i+2])/(f.h-1);
                    const lo=p.x-left,hi=q.x-left;
                    const y=HORIZON+Math.max(t/p.z,t/q.z),Y=HORIZON+Math.min(d/p.z,d/q.z);
                    if(Math.abs(prevEnd-lo)>1e-6) last=Math.ceil(lo);
                    for(let j=Math.max(0,last);j+1<=hi && j<upper.length;j++) {
                        const t0=j<lo ? Math.max(prevTop,y) : y,d0=j<lo ? Math.min(prevBottom,Y) : Y;
                        if(t0<=required(lower[j]) && d0>=required(upper[j])) {
                            if(t0<required(upper[j]) || d0>required(lower[j])) {
                                upper[j]=Math.min(t0,required(upper[j]));lower[j]=Math.max(d0,required(lower[j]));
                                far[j]=Math.max(required(far[j]),1/Math.min(inverse(j),inverse(j+1)));
                            }
                        } else if(d0-t0>required(lower[j])-required(upper[j])) {
                            upper[j]=t0;lower[j]=d0;far[j]=1/Math.min(inverse(j),inverse(j+1));
                        }
                    }
                    if(Math.floor(hi)>Math.floor(lo)) {
                        last=Math.floor(hi);prevTop=y;prevBottom=Y;
                    } else {
                        prevTop=Math.max(prevTop,y);prevBottom=Math.min(prevBottom,Y);
                    }
                    prevEnd=hi;
                }
            }
        }
        const bay=wall && wet && windowBays[name];
        if(bay) {
            const [x,y,wide,tall,inset,top]=bay;
            const start=Math.max(first,inset/f.w),end=Math.min(lastU,(inset+wide)/f.w);
            if(start<end) {
                // Place the painted window frame slightly proud of the wall.
                // Keep the entire roof and both corner stones underneath it.
                const i=batch.vertices.length/4;
                for(const u of [start,end]) {
                    const p=point(u);
                    const tx=(x+.5+(u*f.w-inset)*(wide-1)/wide)/w;
                    for(const v of [0,1]) {
                        batch.vertices.push(p.x,HORIZON+(high+(low-high)*(top+tall*v)/f.h)/p.z,
                            tx,(y+.5+v*(tall-1))/h);
                    }
                    plane.z.push(p.z*.999);
                }
                batch.indices.push(i,i+1,i+2,0,i+1,i+2,i+3,0);
            }
        }
        if(batch.indices.length) batches.push(batch);
    }
    if((tour.autumn || tour.folder==='brumes')) return separateHouses(batches,left,width);
    return batches;
}

// Around the hairpin the normals of several lots converge. Reserve the
// complete projected span, including both eaves, before drawing any part
// of a house. Depth testing alone would weave intersecting walls together.
function separateHouses(batches:Batch[],left:number,width:number) {
    type Projection={lo:number;hi:number;front:number;parts:Batch[]};
    const groups=new Map<Site,Projection>();
    for(const b of batches) {
        const site=required(b.plane?.site ?? b.roofSite);
        const group=groups.get(site) ?? {lo:Infinity,hi:-Infinity,front:0,parts:[]};
        for(let i=0;i<b.vertices.length;i+=4) {
            const x=required(b.vertices[i]);
            group.lo=Math.min(group.lo,Math.max(left,x));
            group.hi=Math.max(group.hi,Math.min(left+width,x));
        }
        if(b.plane) group.front=Math.max(group.front,b.depth);
        group.parts.push(b);
        groups.set(site,group);
    }
    const visible:Projection[]=[];
    for(const group of [...groups.values()].sort((a,b)=>b.front-a.front)) {
        if(!group.front || visible.some(other=>other.lo<group.hi && group.lo<other.hi)) continue;
        visible.push(group);
    }
    return visible.flatMap(group=>group.parts);
}
