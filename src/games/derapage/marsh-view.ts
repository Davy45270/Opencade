import type { Track } from '../../engines/derapage/track';
import { passageMesh } from './cliff-view';
import type { Atlas } from './meadow-atlas';
import { roadClearance } from './scenery';
import { required } from '../../engines/derapage/access';
import { layout, offset, station, type Site, type Tour } from './places';
import { BEHIND, FOCAL, HEIGHT, HORIZON, type Camera } from './view3d';

export function willows(track:Track,sheets:Map<string,Atlas>,camera:Camera,along:number,width:number) {
    const {vertex,face,batches}=passageMesh(sheets,camera,width);
    const start=station(track,49),end=station(track,56);
    if(along<start-80 || along>=end) return batches;
    const first=offset(track,start,-19),last=offset(track,start,19);
    const ring=(i:number,d:number)=>{
        if(i>=49) return offset(track,station(track,i),d);
        // Extending the bend itself would collapse the inner shoulder
        // into one point behind the driver.
        const p=offset(track,start,d),k=(49-i)*.32;
        return {x:p.x-k*(last.y-first.y),y:p.y+k*(last.x-first.x)};
    };
    // The transparent opening stays centred on the local normal. Both
    // roots sit beyond the rails even as the driver hugs a shoulder.
    for(const [i,name,span,ratio] of [[52,'voute',100,371/725],[56,'clairiere',110,397/725]] as const) {
        if(along>=station(track,i)) continue;
        const size=width<640 ? span : span*.72;
        const a=ring(i,-size/2),b=ring(i,size/2),h=size*ratio;
        face('lieu4',name,[vertex(a,h,0,0),vertex(a,0,0,1),vertex(b,0,1,1),vertex(b,h,1,0)],1);
    }
    if(along<start-12) return batches;
    // The camera trails the driver. Continue the canopy behind the
    // entry normal so the outer rays stay under leaves on a tight turn.
    const rise=HORIZON*BEHIND/FOCAL;
    const crown=HEIGHT+rise*(1.52+Math.max(0,start-along)*.35);
    // Stagger the trunks on both banks. Their ragged silhouettes
    // overlap the seam where the two crowns meet the side branches.
    for(const side of [-1,1]) for(const i of [49,52,55.8]) {
        const h=HEIGHT+rise;
        for(let j=0;j<3;j++) {
            const p=ring(i-j,side*(15+j)),q=ring(i-j-1.4,side*(16.5+j));
            const top=h*(.92+.08*Math.cos(i+j));
            face('lieu4','patriarche',[vertex(p,top,0,0),vertex(p,0,0,1),
                vertex(q,0,1,1),vertex(q,top,1,0)],i===49 ? .83 : .92);
        }
    }
    // The lower edge follows the painted fronds, including the little
    // shafts of light between the tips. The crown behind stays solid.
    for(const i of [48,50,52,54,55.8]) {
        const a=ring(i,-26),b=ring(i,26);
        const h=i>55 ? HEIGHT+.85*rise : crown+1;
        const low=h-(i>55 ? 1.08 : 1.45)*rise;
        face('lieu4','voute',[vertex(a,h,.16,.16),vertex(a,low,.16,.51),
            vertex(b,low,.74,.51),vertex(b,h,.74,.16)],i<54 ? .86 : 1);
    }
    for(let i=45;i<56;i++) {
        const a=ring(i,-19),b=ring(i,19),l=ring(i+1,-19),r=ring(i+1,19);
        const u=.105+.43*((i-45)%3)/3,v=u+.43/3;
        const h=i===55 ? HEIGHT+.48*rise : crown;
        // The dense inner leaves of the old willow close the roof
        // behind the hanging branches, without stretching a narrow row.
        face('lieu4','patriarche',[vertex(a,crown,.27,u),vertex(b,crown,.85,u),
            vertex(r,h,.85,v),vertex(l,h,.27,v)],.75);
        for(const [p,q] of [[a,l],[b,r]] as const) {
            // Alternate the full dense patch across adjacent panels so the
            // seam samples the same leaves from either direction.
            const from=i%2 ? .27 : .85,to=1.12-from;
            face('lieu4','patriarche',[vertex(p,crown,from,.105),vertex(p,0,from,.55),
                vertex(q,0,to,.55),vertex(q,h,to,.105)],.79);
        }
    }
    return batches;
}

// Fixed clumps shared between the six sheets. Space the gaps on each
// bank independently and reserve the complete swept width at bends.
export function reedBeds(track:Track,tour:Tour,page:string) {
    const beds=new Map<Site,{x:number;y:number;width:number;low:boolean}>();
    const groups=new Set(tour.places.flatMap(place=>place.crowd));
    const animals=[...layout(track,tour)].filter(([[,name]])=>groups.has(name));
    const plants=[
        ['lieu1','bosquet0'],['lieu1','rive1'],['lieu1','bosquet1'],['lieu1','rive0'],
        ['lieu2','touffe1'],['lieu1','touffe0'],['lieu5','touffe4'],['lieu3','touffe2'],
    ] as const;
    for(const side of [-1,1]) {
        let i=side<0 ? .8 : 1.65;
        for(let j=0;i<96;j++) {
            const k=(j*3+Math.floor(j/3)+side+1)%plants.length;
            const [sheet,name]=required(plants[k]);
            if(sheet===page && (i<48 || i>55)) {
                const width=(k<4 ? 8.6 : 6.3)+1.4*Math.cos(2.1*j);
                const lateral=side*(11.7+width*.5+.7*Math.sin(i));
                const point=offset(track,station(track,i),lateral);
                // Leave room for both poses on the lily pad.
                const clear=animals.every(([,p])=>Math.hypot(p.x-point.x,p.y-point.y)>8);
                if(clear && roadClearance(track,point)>width/2+1.65)
                    beds.set([i,name,lateral,width],{...point,width,low:true});
            }
            i+=1.72+.65*Math.sin(1.7*j+side);
        }
    }
    // The tall seed heads frame the water around the animal
    // groups. Keep them low enough to pass below the close plane.
    if(page==='lieu1') for(const [index,side] of [
        [8.6,-1],[10.9,1],[28.1,-1],[28.85,1],[40.85,1],[40.15,-1],
        [61.6,-1],[63.85,1],[85.95,1],[84.3,-1],
    ] as const) {
        const lateral=side*15.3,width=7.6;
        const point=offset(track,station(track,index),lateral);
        if(roadClearance(track,point)>width/2+1.65)
            beds.set([index,side<0 ? 'bosquet1' : 'bosquet0',lateral,width],{...point,width,low:true});
    }
    return beds;
}
