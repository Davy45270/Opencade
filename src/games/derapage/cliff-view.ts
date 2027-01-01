import { required } from '../../engines/derapage/access';
import type { Track, Vec } from '../../engines/derapage/track';
import { galleries } from './cliff-ground';
import type { Atlas } from './meadow-atlas';
import { offset, station } from './places';
import type { Batch } from './street-view';
import { BEHIND, FOCAL, HEIGHT, HORIZON, type Camera } from './view3d';

type Vertex={x:number;z:number;y:number;u:number;v:number};

// Clip the whole face in camera space. In particular a pair of roof
// corners can pass behind the eye while the far end is still in view.
function clip(poly:Vertex[],distance:(p:Vertex)=>number) {
    const out:Vertex[]=[];
    for(const [i,p] of poly.entries()) {
        const q=required(poly[(i+1)%poly.length]),a=distance(p),b=distance(q);
        if(a>=0) out.push(p);
        if((a<0)===(b<0)) continue;
        const t=a/(a-b);
        out.push({x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y),z:p.z+t*(q.z-p.z),
            u:p.u+t*(q.u-p.u),v:p.v+t*(q.v-p.v)});
    }
    return out;
}

// Horizontal intervals of the three openings and four solid piers,
// followed by the corresponding interval in the selected painting.
const bays=[
    [-.3,.145,'voute',0,.55],[.145,.355,'galerie',.145,.355],[.355,.39,'voute',.55,.67],
    [.39,.605,'galerie',.39,.605],[.605,.64,'voute',.67,.79],
    [.64,.85,'galerie',.64,.85],[.85,.96,'voute',.79,1],
] as const;

export function passageMesh(sheets:Map<string,Atlas>,camera:Camera,width:number) {
    const batches:Batch[]=[];
    const c=Math.cos(camera.angle),s=Math.sin(camera.angle);
    const vertex=(p:Vec,h:number,u:number,v:number)=>{
        const x=p.x-camera.x,y=p.y-camera.y;
        return {x:y*c-x*s,z:BEHIND+x*c+y*s,y:HEIGHT-h,u,v};
    };
    function face(page:string,name:string,polygon:Vertex[],light:number,reveal?:(p:Vertex)=>number) {
        const atlas=sheets.get(page),f=atlas?.frames[name]?.frame;
        if(!atlas || !f) return;
        const shift=camera.shift ?? 0;
        let poly=clip(polygon,p=>p.z-2);
        if(reveal) poly=clip(poly,reveal);
        poly=clip(poly,p=>(width*.5-shift)*p.z-FOCAL*p.x);
        poly=clip(poly,p=>(width*.5+shift)*p.z+FOCAL*p.x);
        poly=clip(poly,p=>HORIZON*p.z+FOCAL*p.y);
        poly=clip(poly,p=>(640-HORIZON)*p.z-FOCAL*p.y);
        if(poly.length<3) return;
        const {w,h}=atlas.meta.size;
        const vertices:number[]=[],indices:number[]=[],rockDepths:number[]=[];
        for(let j=1;j+1<poly.length;j+=2) {
            const i=vertices.length/4;
            for(const k of [0,j,j+2<poly.length ? j+2 : j+1,j+1]) {
                const p=required(poly[k]);
                vertices.push(180+shift+FOCAL*p.x/p.z,HORIZON+FOCAL*p.y/p.z,
                    (f.x+.5+p.u*(f.w-1))/w,(f.y+.5+p.v*(f.h-1))/h);
                rockDepths.push(p.z);
            }
            indices.push(i,i+1,i+2,0,i+1,i+2,i+3,0);
        }
        batches.push({page,vertices,indices,rockDepths,light,depth:3+100/(1+Math.min(...rockDepths))});
    }
    return {face,vertex,batches};
}

export function tunnels(track:Track,sheets:Map<string,Atlas>,camera:Camera,along:number,width:number) {
    const mesh=passageMesh(sheets,camera,width);
    const {vertex,batches}=mesh;
    let reveal:((p:Vertex)=>number)|undefined;
    function face(name:string,polygon:Vertex[],light:number) {
        mesh.face(name==='voute' ? 'piste' : 'lieu2',name,polygon,light,reveal);
    }
    // The chase camera is much higher on a narrow phone. Raise only
    // the crown, leaving the road, drivers and contact points unchanged.
    const crown=HEIGHT+Math.max(9,220*BEHIND/FOCAL);
    for(const [start,end] of galleries) {
        const approach=station(track,start)-along,exit=station(track,end)-along;
        if(approach>=53 || exit<=0) continue;
        const section=(i:number,d:number)=>offset(track,station(track,i),d);
        // Cut the portal and its interior on the same sloping plane.
        // The rock-side foot appears first, then the arch and sea wall.
        // Clipping only by height would reveal the flat roof all at once.
        reveal=undefined;
        if(approach>30) {
            const origin=vertex(section(start,0),0,0,0),axis=vertex(section(start,1),0,0,0);
            const dx=axis.x-origin.x,dz=axis.z-origin.z;
            const travel=(53-approach)/23;
            reveal=p=>{
                const across=(p.x-origin.x)*dx+(p.z-origin.z)*dz;
                const inward=(p.z-origin.z)*dx-(p.x-origin.x)*dz;
                return travel*118+across-27-.3*inward-20*(HEIGHT-p.y)/crown;
            };
        }
        // A lower lip keeps the exit framed even on the last metres.
        const lip=HEIGHT+.48*HORIZON*BEHIND/FOCAL;
        // Recess the walls behind the jambs. The hairpin needs more
        // space on the outside for the eye trailing the sea-side kerb.
        // Narrow the inside sooner to avoid folding it back on itself.
        const sea=(i:number)=>{
            const bend=end===31 ? Math.min(5,2*(i-start),2*(end-i)) : 0;
            return section(i,-16-Math.min(2,end-i)-bend);
        };
        const rock=(i:number)=>section(i,16+Math.min(2,Math.max(0,end-i-3)));
        const first=sea(start),right=rock(start);
        // A wide ray on the bend can look back along the entry tangent.
        // Reserve most texels for the part close to the eye at the threshold.
        const ring=(i:number)=>{
            if(i<start) {
                const near=i===start-1,k=near ? .4 : 1.5;
                const back=(p:Vec)=>({x:p.x-(right.y-first.y)*k,y:p.y+(right.x-first.x)*k});
                return {a:back(first),b:back(right),u:near ? .055 : 0,x:near ? -.23 : -.3};
            }
            const f=(i-start)/(end-start);
            return {a:sea(i),b:rock(i),u:.3+.7*f,x:.04+.92*f};
        };
        const entry=approach<=0 ? start-2 : start;
        let current=ring(entry);
        for(let i=entry;i<end;i++) {
            const {a,b,u,x:from}=current;
            current=ring(i+1);
            const {a:A,b:B,u:v,x:to}=current,h=i+1===end ? lip : crown;
            face('voute',[vertex(b,crown,u,0),vertex(b,0,u,1),vertex(B,0,v,1),vertex(B,h,v,0)],.49);
            face('voute',[vertex(a,crown,u,0),vertex(b,crown,u,1),vertex(B,h,v,1),vertex(A,h,v,0)],.41);
            // Carry the foot of the piers over the water to the stone verge.
            if(i>=start) {
                const l=section(i,-15),r=section(i+1,-15);
                face('voute',[vertex(a,0,u,0),vertex(l,0,u,.3),vertex(r,0,v,.3),vertex(A,0,v,0)],.52);
            }
            // Keep the painted arch rims. Between them use the full height
            // of the stone painting instead of stretching 31 resident rows.
            const point=(x:number)=>{
                const t=(x-from)/(to-from);
                return {x:a.x+t*(A.x-a.x),y:a.y+t*(A.y-a.y),height:crown+t*(h-crown)};
            };
            for(const [lo,hi,name,min,max] of bays) {
                const x=Math.max(from,lo),y=Math.min(to,hi);
                if(x>=y) continue;
                const l=point(x),r=point(y),stone=name==='voute';
                const tex=(p:number)=>min+(max-min)*(p-lo)/(hi-lo);
                const top=stone ? 0 : .32;
                face(name,[vertex(l,l.height,tex(x),top),vertex(l,0,tex(x),1),
                    vertex(r,0,tex(y),1),vertex(r,r.height,tex(y),top)],stone ? .61 : .78);
            }
        }
        if(approach<=0) continue;
        // The opening occupies columns 82..171 and starts at row 42.
        // Narrow only the outside wings next to the return road.
        const columns=[[-29,0],[-16,82],[16,171],[27,255]] as const;
        for(let j=0;j<3;j++) {
            const [x,u]=required(columns[j]),[y,v]=required(columns[j+1]);
            const a=section(start,x),b=section(start,y);
            face('porche',[vertex(a,crown*1.72,u/255,0),vertex(a,0,u/255,1),
                vertex(b,0,v/255,1),vertex(b,crown*1.72,v/255,0)],1);
        }
    }
    return batches;
}
