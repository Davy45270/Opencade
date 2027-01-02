import type Phaser from 'phaser';
import { meadowScenery } from './scenery';
import { street } from './street';
import { required } from '../../engines/derapage/access';
import { at, type Vec, type Track } from '../../engines/derapage/track';
import type { Atlas } from './meadow-atlas';
import { offset, station, layout, type Tour } from './places';
import type { Batch } from './street-view';
import { HORIZON, projectPoint, type Camera } from './view3d';

// The approach curls back against the north post. Skew the entrance
// downstream to leave the adjacent bend outside both feet.
function axis(track:Track,index:number) {
    const s=station(track,index),origin=at(track,s);
    const end=index ? offset(track,s,1) : track.finishLine.a;
    const angle=Math.atan2(end.y-origin.y,end.x-origin.x)-(index===54 && track.circuit.name==='La Combe des échos' ? .38 : index===45 ? -.33 : 0);
    return (d:number)=>({x:origin.x+d*Math.cos(angle),y:origin.y+d*Math.sin(angle)});
}

// Project each occupied rectangle on the same transverse plane. The two
// posts and the hanging rope share a fade, even on an oblique approach.
export function canyonSpan(track:Track,camera:Camera,index:number,name:string,atlas:Atlas,
    batch:Batch,left:number,right:number,reserve:number,zoom:number,red=false,wet=false,alpine=false,lavender=false,museum=false,cliff=false,ribbon=false,frame=0,marsh=false,vineyard=false,spring=false,harbour=false,sunset=false,garden=false,mosaic=false) {
    const point=axis(track,index);
    const a=point(0),b=point(1);
    const sign=Math.sign((b.y-a.y)*Math.cos(camera.angle)-(b.x-a.x)*Math.sin(camera.angle));
    const column=(d:number)=>projectPoint(mosaic && name!=='arrivee' ?
        {x:a.x-d*Math.sin(camera.angle),y:a.y+d*Math.cos(camera.angle)} : point(d*sign),camera);
    const {w,h}=atlas.meta.size,scale=atlas.resident ?? .8;
    const pixels=zoom/Math.min(Math.floor(w*scale)/w,Math.floor(h*scale)/h);
    let fade=batch.alpha ?? 1;
    function panel(key:string,centre:number,base:number,size:number,vertical:boolean) {
        const {frame:f,boxes}=required(atlas.frames[key]);
        // Extend the middle festoon in complete repeats. Do not scale
        // the timbers or move the ends of the painted feet independently.
        const lengths=mosaic ? 3 : harbour ? 4 : track.circuit.name==='Le Ruban plié' ? (key==='feuilles' ? 8 : 4) : key==='frondes' ? 4 : 2;
        const unit=vertical ? size/f.h : size/(ribbon ? f.w+lengths*Math.floor(f.w*.45) : f.w);
        const period=ribbon ? Math.floor(f.w*.45) : wet || alpine ? 0 : key==='portail' ? 48 : key==='arrivee' ? 72 : 0;
        const repeats=ribbon ? lengths : key==='arrivee' ? (red ? 11 : 6) : period ? Math.ceil(((index===54 ? 37 : 33)/unit-.30*f.w)/period) : 0;
        const extra=repeats*period,full=f.w+extra;
        const width=unit*full,height=unit*f.h;
        const l=column(centre-width/2),r=column(centre+width/2);
        if(!l || !r || l.x>=r.x) { fade=0; return; }
        // In portrait the driver looks down from much higher. Insert
        // complete shaft sections below the flags to put the cable in the sky.
        const shafts=ribbon && (portrait || mosaic) ? Math.round(((mosaic ? portrait ? 39 : 16 : 36)-height)/(24*unit)) : 0;
        const high=base+height+shafts*24*unit;
        const peak=high+(ribbon ? .016*height : 0);
        const top=Math.min(l.y-peak*l.scale,r.y-peak*r.scale);
        const ratio=Math.max(l.depth/r.depth,r.depth/l.depth);
        // On a tight bend the foot of the near pillar advances faster
        // vertically than horizontally. Bound both axes of its texture.
        const tilt=mosaic ? Math.max(Math.abs(l.y-r.y),Math.abs(l.y-r.y-peak*(l.scale-r.scale))) : 0;
        const stretch=pixels*Math.max((ribbon ? 1.016 : 1)*height*Math.max(l.scale,r.scale)/(f.h-1),(mosaic ? Math.hypot(r.x-l.x,tilt) : r.x-l.x)*ratio/full*f.w/(f.w-1));
        fade=Math.min(fade,(2-stretch)*3,(top-reserve)/15,(l.x-left)/12,(right-r.x)/12);
        if(fade<=0) return;
        for(const [x,y,X,Y] of boxes ?? [[0,0,f.w,f.h] as const]) {
            for(let row=y>96 ? shafts : 0;row<=(y>=96 ? shafts : 0);row++) {
                if(!period) emit(x,X,0,row);
                else {
                    const mid=(f.w-period)/2;
                    emit(x,Math.min(mid,X),0,row);
                    for(let j=0;j<=repeats;j++) emit(Math.max(x,mid),Math.min(X,mid+period),j*period,row);
                    emit(Math.max(x,mid+period),X,extra,row);
                }
            }
            function emit(a:number,b:number,shift:number,row:number) {
                if(b<=a) return;
                if(ribbon && b-a>16) {
                    const mid=(a+b)/2;
                    emit(a,mid,shift,row);
                    emit(mid,b,shift,row);
                    return;
                }
                const i=batch.vertices.length/4;
                for(const texel of [a,b]) {
                    const p=required(column(centre+(texel+shift-full/2)*unit) ?? undefined);
                    const gust=ribbon ? .016*Math.sin(Math.PI*(texel+shift)/full)*Math.sin(frame*.12+(texel+shift)*.04) : 0;
                    for(const v of [y/f.h,Y/f.h]) batch.vertices.push(p.x,p.y-(high-row*24*unit-height*(v+gust*(1-v)))*p.scale,
                        (f.x+.5+texel/f.w*(f.w-1))/w,(f.y+.5+v*(f.h-1))/h);
                    (batch.edgeDepths ??= []).push(p.depth);
                }
                batch.indices.push(i,i+1,i+2,0,i+1,i+2,i+3,0);
            }
        }
    }
    const portrait=right-left<640;
    // The full festoon has almost three times the resolution of the
    // separate lintel. Its transparent centre is removed by the atlas cuts.
    if((ribbon && name!=='arrivee') || (cliff && name==='pavillons')) {
        // Keep the entire painted cable between its own posts. In the
        // harbour a detached sliver used to run across the waterline.
        panel(name,0,0,garden ? 38 : mosaic || sunset ? 36 : harbour ? 34 : ribbon ? 47 : 45,false);
    } else if(lavender && name!=='arrivee') {
        // The quay carries flags on cables. At the hairpin the inner
        // bank folds behind the preceding wall, leaving no room for posts.
        if(!cliff || (name!=='nacre' && name!=='poissons')) {
            for(const d of [-20,20]) panel('pilier'+name,d,0,8.2,true);
        }
        for(const x of [-16,-8,0,8,16]) panel(name+'Haut',x,7.6,8,false);
    } else if(alpine && name==='arrivee') {
        // Keep the posts fixed clear of both shoulders. Extend only the
        // checked bunting and the straight wood below the two brackets.
        const {frame:f}=required(atlas.frames[name]);
        const span=garden ? 40 : museum ? 38.15 : lavender ? 38.8 : 37.6,period=harbour ? 108 : spring ? 78 : marsh ? 32 : cliff ? 28 : museum ? 56 : lavender ? 62 : 150,repeats=harbour ? 14 : spring ? 28 : vineyard ? 40 : marsh ? 31 : ribbon ? 36 : cliff ? 52 : museum ? 16 : lavender ? 13 : 5,extra=repeats*period,full=f.w+extra,unit=span/full;
        const beam=harbour ? 235 : spring ? 122 : ribbon ? 68 : lavender ? 88 : 106,shaft=cliff ? 8 : 14,sections=harbour ? 28 : spring || ribbon ? 39 : cliff ? 54 : museum ? 20 : lavender ? 14 : 18,extension=sections*shaft;
        const l=column(-span/2),r=column(span/2);
        if(!l || !r || l.x>=r.x) { batch.indices.length=0; return; }
        const high=(f.h+extension)*unit;
        const top=Math.min(l.y-high*l.scale,r.y-high*r.scale);
        const stretch=pixels*Math.max(unit*Math.max(l.scale,r.scale)*f.h/(f.h-1),
            (r.x-l.x)/full*Math.max(l.depth/r.depth,r.depth/l.depth)*f.w/(f.w-1));
        // The last turn points past one jamb. Intersect the checked
        // beam with the two edge rays before applying the pixel cap.
        const cut=(x:number)=>{
            const a=(x-l.x)*l.depth,b=(r.x-x)*r.depth;
            return full*a/(a+b);
        };
        const first=cliff && l.x<left ? cut(left) : 0;
        const last=cliff && r.x>right ? cut(right) : full;
        fade=cliff ? Math.min(fade,(top-reserve)/15) :
            Math.min(fade,(2-stretch)*6,(top-reserve)/15,(l.x-left)/8,(right-r.x)/8);
        const gradient=(r.x-l.x)*l.depth*r.depth/full;
        function piece(x:number,X:number,y:number,Y:number,dx:number,dy:number) {
            x=Math.max(x,first-dx);
            X=Math.min(X,last-dx);
            if(X-x<.001) return;
            const i=batch.vertices.length/4;
            for(const u of [x,X]) {
                const p=required(column((u+dx-full/2)*unit) ?? undefined);
                for(const v of [y,Y]) batch.vertices.push(p.x,p.y-(high-(v+dy)*unit)*p.scale,
                    (f.x+.5+u*(f.w-1)/f.w)/w,(f.y+.5+v*(f.h-1)/f.h)/h);
                if(cliff) {
                    const v=batch.vertices;
                    v[v.length-4]=v[v.length-8]=Math.max(left,Math.min(right,p.x));
                    const scale=Math.max(unit*p.scale*f.h/(f.h-1),gradient/(p.depth*p.depth)*f.w/(f.w-1));
                    fade=Math.min(fade,(2-scale*pixels)*6);
                }
                (batch.edgeDepths ??= []).push(p.depth);
            }
            batch.indices.push(i,i+1,i+2,0,i+1,i+2,i+3,0);
        }
        if(fade>0) {
            const mid=(f.w-period)/2;
            piece(0,mid,0,beam,0,0);
            for(let j=0;j<=repeats;j++) {
                piece(mid,mid+period,0,harbour ? 226 : spring ? 96 : ribbon ? 68 : lavender ? 88 : 82,j*period,0);
                if(harbour) piece(mid,mid+period,144,189,j*period,45);
                else if(spring) piece(mid,mid+period,24,90,j*period,66);
                else if(marsh) {
                    for(const shift of [24,48]) piece(mid,mid+period,25,49,j*period,shift);
                } else if(ribbon) piece(mid,mid+period,25,45,j*period,20);
                else if(cliff) piece(mid,mid+period,32,58,j*period,26);
            }
            piece(mid+period,f.w,0,beam,extra,0);
            const post=harbour ? 170 : spring ? 175 : 76;
            for(const x of [0,f.w-post]) {
                const dx=x ? extra : 0;
                for(let j=0;j<sections;j++) piece(x,x+post,beam,beam+shaft,dx,j*shaft);
                piece(x,x+post,beam,f.h,dx,extension);
            }
        }
    } else if(alpine) panel(name,0,0,name==='branches' ? (right-left<640 ? 38 : 36) : 42,false);
    else if(wet) panel(name,0,0,name==='arrivee' ? 35.6 : 39,false);
    else if(name==='portail') panel(name,0,0,portrait ? 29 : 18,false);
    else if(name==='arrivee') panel(name,0,0,red ? 13 : portrait ? 20 : 18,false);
    else {
        for(const d of [-20,20]) panel('pilier'+name,d,0,red ? 11.6 : 16.25,true);
        for(const x of [-15,-5,5,15]) panel(name+'Haut',x,red ? 10.6 : 14.7,10,false);
    }
    if(fade<=0 || (ribbon && fade<1 && batch.depth<5 && !spring)) batch.indices.length=0;
    else batch.alpha=fade;
}

// These shelves live behind the ground pass. The road masks their tops
// on the near bank, while the far bank exposes the full depth of the rock.
export function shelves(track:Track,tour:Tour,sheets:Map<string,Atlas>,camera:Camera,width:number,zoom:number) {
    const layers:Batch[]=[];
    const land=(point:Vec,span:number,index:number)=>{
        const p=projectPoint(point,camera);
        if(!p || p.y>665 || p.depth>112) return;
        const page='lieu'+String(index+1),data=sheets.get(page);
        if(!data) return;
        const f=required(data.frames['socle'+String(index)]).frame,{w,h}=data.meta.size;
        const scale=Math.min(p.scale*span/f.w,1.98*(data.resident ?? 1)/zoom);
        const size=f.w*scale;
        if(Math.abs(p.x-180)>(size+width)/2) return;
        const height=f.h*scale,top=p.y-height*.13;
        const vertices:number[]=[];
        for(const x of [0,1]) for(const y of [0,1]) vertices.push(p.x+(x-.5)*size,top+y*height,
            (f.x+.5+x*(f.w-1))/w,(f.y+.5+y*(f.h-1))/h);
        layers.push({page,vertices,indices:[0,1,2,0,1,2,3,0],depth:.15+.4/(1+p.depth),
            alpha:Math.min(1,(112-p.depth)/16)});
    };
    for(const [i,p] of track.trees.entries()) land(p,p.radius*5+4,i%6);
    for(const sign of meadowScenery(track)) if(sign.kind==='sign') land(sign,13,2);
    for(const [i,place] of tour.places.entries()) {
        for(const site of place.left.concat(place.right)) {
            const foot=layout(track,tour).get(site);
            if(foot) land(foot,Math.max(11,foot.width*1.35),i);
        }
        for(const [index,name] of place.crossings) for(const side of [-1,1]) {
            land(axis(track,index)(side*(index===54 ? 24 : name==='arrivee' ? 22 : 20)),15,index===54 ? 2 : i);
        }
    }
    for(const house of street(track,tour,width<640)) {
        const {a,b}=house;
        land({x:(a.x+b.x)/2,y:(a.y+b.y)/2},1.6*Math.hypot(a.x-b.x,a.y-b.y),Number(house.page.slice(4))-1);
    }
    return layers;
}

// Reserve the rightmost strip for a dissolve over the next copy. The
// source is the same 2044 by 724 painting in both orientations.

export function canyonSky(width:number,zoom:number,red=false) {
    const overlap=red ? .073 : .04;
    const span=Math.min(width<640 ? 1020 : 1920,1.99*2043*(1-overlap)/zoom);
    const tall=span*723/(2043*(1-overlap));
    if(red) return {span,tall,overlap,top:HORIZON-.74*tall,bottom:HORIZON+.26*tall};
    return {span,tall,overlap,top:HORIZON-.26*tall,bottom:HORIZON+.74*tall};
}

export function canyonAir(air:Phaser.GameObjects.Graphics,left:number,width:number,zoom:number) {
    const {top,bottom}=canyonSky(width,zoom);
    // Continue the blue above the clouds without repeating a thin strip.
    if(top>0) air.fillGradientStyle(0x0738ba,0x0738ba,0x0861ee,0x0861ee).fillRect(left,0,width,top+1);
    air.fillGradientStyle(0x0861ee,0x0861ee,0x0861ee,0x0861ee,1,1,0,0).fillRect(left,top,width,38);
    if(bottom<640) air.fillGradientStyle(0x312c71,0x312c71,0x312c71,0x312c71,0,0,.92,.92)
        .fillRect(left,bottom-40,width,680-bottom);
}
