import type { Atlas } from './meadow-atlas';
import { required } from '../../engines/derapage/access';
import type { Track } from '../../engines/derapage/track';
import { station } from './places';
import type { Batch } from './street-view';
import { BEHIND, FOCAL, HEIGHT, HORIZON, type Camera } from './view3d';

// The ledges share their endpoints, including the moving arris on the
// inside of the hairpin. The opening at 17–23 needs room to leave the road.
type Foot=readonly [number,number];
const outer:Foot[]=[[-31,-49],[-7,-52],[16,-68],[42,-62],[67,-49],[81,-22],[65.5,0]];
const inner:Foot[]=[[-31,-17],[-7,-17],[15,-28],[36,-28.3],[29,-4]];
const profile=[0,.12,.55,.88,.31,0,.16,.68,.94,.87,.29,.15,.62,.94,1,.4,.15,.26,.7,.62,.14,.12,.75,.88,.43,0,.24,.8,.41,.26,.64,.92,.3];
function relief(height:number) {
    const i=Math.floor(height/2),t=height/2-i,u=t*t*(3-2*t);
    return .74*((profile[i] ?? 0)*(1-u)+(profile[i+1] ?? 0)*u);
}

export function sandstone(track:Track,camera:Camera,width:number,along:number,sheet:Atlas,zoom:number) {
    const alpha=Math.min(1,(along-station(track,3))/16,(station(track,34)-along)/4);
    const result:Batch[]=[];
    if(alpha<=0) return result;
    const cos=Math.cos(camera.angle),sin=Math.sin(camera.angle);
    const {w,h}=sheet.meta.size;
    const corner=inner[3],portrait=width<640;
    const slope=width/(2*FOCAL);
    // Upper bound on the screen derivative of perspective division, before
    // dividing by fragment depth. Include the two bottom corners.
    const projection=zoom*Math.hypot(FOCAL,width/2,Math.max(HORIZON,640-HORIZON));
    const scale=sheet.resident ?? 1;
    const pixels=Math.min(Math.floor(w*scale)/w,Math.floor(h*scale)/h);
    function face(name:string,a:Foot,b:Foot,base:number,height:number,start=0,end=1,taper=false,origin=a[0]+a[1]) {
        const f=required(sheet.frames[name]).frame;
        const depths:number[]=[];
        const vertices:number[]=[],indices:number[]=[];
        const point=(p:Foot,y:number)=>{
            const d=p===corner ? relief(y) : 0;
            // A projecting cornice keeps the inside bank in sight on the
            // approach to the bend, well above the jump and the riders.
            const lip=p===corner || p===inner[4] ? Math.min(1,Math.max(0,(y-15.04)/21)) : 0;
            const x=p[0]-camera.x-1.85*d+8*lip,r=p[1]-camera.y+1.38*d-3*lip;
            return {x:r*cos-x*sin,z:BEHIND+x*cos+r*sin};
        };
        const steps=a===corner || b===corner || taper ? Math.ceil(height) : 1;
        const row=(i:number)=>{
            const v=i/steps,y=base+height*(1-v);
            const l=point(a,y),r=point(b,y);
            return {v,y,l,r};
        };
        let top=row(0);
        for(let i=1;i<=steps;i++) {
            const bottom=row(i);
            let lo=0,hi=1;
            // Keep the near-plane crossing and trim at the field edges
            // in camera space, before dividing by depth.
            function clip(l:number,r:number) {
                if(l<0 && r<0) hi=-1;
                else if(l<0) lo=Math.max(lo,l/(l-r));
                else if(r<0) hi=Math.min(hi,l/(l-r));
            }
            const {l,r}=top;
            clip(l.z-2,r.z-2);
            clip(bottom.l.z-2,bottom.r.z-2);
            if(steps===1) {
                clip(slope*l.z+l.x,slope*r.z+r.x);
                clip(slope*l.z-l.x,slope*r.z-r.x);
            }
            // Reject complete off-screen rows on the profiled strips too.
            if(steps>1 && [l,r,bottom.l,bottom.r].every(p=>p.x>slope*p.z)) hi=-1;
            if(steps>1 && [l,r,bottom.l,bottom.r].every(p=>p.x< -slope*p.z)) hi=-1;
            const k=vertices.length/4;
            if(hi>lo) {
                for(const edge of [lo,hi]) for(const q of [top,bottom]) {
                    const t=taper ? Math.max(lo,edge*(1-(.59+.23*relief(q.y))*(1-q.v))) : edge;
                    const z=q.l.z*(1-t)+q.r.z*t,x=q.l.x*(1-t)+q.r.x*t;
                    const u=start+t*(end-start);
                    vertices.push(180+x*FOCAL/z,HORIZON+(HEIGHT-q.y)*FOCAL/z,
                        (f.x+.5+u*(f.w-1))/w,(f.y+.5+q.v*(f.h-1))/h);
                    // Keep the overlapping crown behind the ledge. A common
                    // factor preserves perspective interpolation within the face.
                    depths.push(base ? z*1.001 : z);
                }
                indices.push(k,k+1,k+2,0,k+1,k+2,k+3,0);
            }
            top=bottom;
        }
        if(!indices.length) return;
        // Bound both texture axes in world units. The profiled corner moves
        // by at most 1.69 per vertical unit, including the overhang.
        const shaped=a===corner || b===corner || a===inner[4];
        const across=(Math.hypot(b[0]-a[0],b[1]-a[1])+(shaped ? 8.55 : 0))/((end-start)*(f.w-1));
        const rise=height*(shaped ? 1.97 : 1)/(f.h-1);
        const footprint=projection*Math.max(across,rise)/pixels;
        // Unroll each bank in metres. Both rows use the same abscissa at
        // the corner, independent of atlas packing and camera clipping.
        const span=Math.hypot(b[0]-a[0],b[1]-a[1]);
        const dx=span/((end-start)*(f.w-1)),dy=height/(f.h-1);
        const rockMap:[number,number,number,number]=[w*dx,-h*dy,
            origin-(f.x+.5+start*(f.w-1))*dx,base+height+(f.y+.5)*dy];
        const rockLimits:[number,number,number,number]=[origin,origin+span,Math.floor(w*scale),Math.floor(h*scale)];
        result.push({rockLimits,rockMap,rockFootprint:footprint,page:'lieu2',vertices,indices,rockDepths:depths,alpha,
            depth:3+100/(1+Math.max(...depths))});
    }
    function bank(points:Foot[],names:string[],phase:number) {
        // The foot paintings include the first four metres of this band.
        // Match their horizontal phase even under the wider landscape lens.
        let origin=phase*191;
        for(const [i,name] of names.entries()) {
            const a=required(points[i]),b=required(points[i+1]);
            const next=phase+Math.hypot(b[0]-a[0],b[1]-a[1])/191;
            face('haute',a,b,10.9,portrait ? 64.3 : 38.7,phase,next,false,origin);
            face(name,a,b,0,15.04,0,1,false,origin);
            origin=next*191;
            phase=next;
        }
        // Turn the cut back away from the carriageway. The two sloping
        // crests still frame the road as it swings towards the town.
        const last=required(points.at(-1)),outerBank=points===outer;
        const tip:Foot=outerBank ? [63.5,23] : [29,23];
        face('haute',last,tip,0,portrait ? 75.2 : 49.6,outerBank ? phase : .03,outerBank ? phase+.12 : .17,true,origin);
    }
    bank(outer,['cordages','source','marches','lampes','passerelle','fente'],0);
    bank(inner,['damans','pigments','pli','coude'],.46);
    face('entree',[-46,-68],required(outer[0]),0,15.04);
    face('sortie',[63.5,23],[82.5,38],0,15.04);
    face('bec',[10,-63.5],[18.7,-64.5],0,8.93);
    face('lame',[77.6,-26],[77.6,-17.26],0,8.93);
    face('vague',[10.5,-27.8],[19,-29.65],0,8.93);
    return result;
}

// A narrow cut along the natural slope, a much wider dissolve in the
// clouds. The last part of the old panel includes the whole caravan.
// Each band covers only its own interval, with shared corners at the joins.
export function joinMesa(sheet:Atlas,name:string,x:number,span:number,top:number,bottom:number,tall:number,overlap:number) {
    const {w,h}=sheet.meta.size,f=required(sheet.frames[name]).frame;
    const seam=span*overlap/(1-overlap);
    const rows=[[top,.51,.48],[.35,.43,.42],[.46,.57,.42],[.53,.71,.28],
        [.554,.81,.11],[.57,.67,.045],[.59,.48,.034],[.61,.39,.042],[.65,.23,.034],
        [.68,.17,.035],[.71,.19,.04],[.74,.34,.06],[.77,.62,.06],[.83,.56,.4],[1,.50,.49]] as const;
    const steps=20;
    return Array.from({length:steps+1},(_,j)=>{
        const vertices:number[]=[],indices:number[]=[];
        let previous;
        for(const [v,center,blur] of rows) {
            if(v<top) continue;
            const y=bottom-(1-v)*tall;
            const edge=(k:number)=>{
                const t=k<0 ? 0 : center+blur*(2*k/steps-1);
                const u=1-overlap+overlap*t;
                return [x+seam*t,y,(f.x+.5+u*(f.w-1))/w,(f.y+.5+v*(f.h-1))/h];
            };
            const l=edge(j-1),r=edge(j);
            if(previous && y>previous.y) {
                const k=vertices.length/4;
                vertices.push(...previous.l,...l,...previous.r,...r);
                indices.push(k,k+1,k+2,0,k+1,k+2,k+3,0);
            }
            previous={y,l,r};
        }
        return {page:'piste',depth:.11,alpha:j ? 1-(j-.5)/steps : 1,vertices,indices};
    });
}
