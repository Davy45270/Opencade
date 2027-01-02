import type { Track } from '../../engines/derapage/track';
import { passageMesh } from './cliff-view';
import type { Atlas } from './meadow-atlas';
import { roadClearance } from './scenery';
import { halfWidth, layout, offset, station, type Tour } from './places';
import { BEHIND, FOCAL, HORIZON, type Camera } from './view3d';

// The two painted bows face the road normal. Between them the camera
// passes under the two great crowns before the gorge opens.
export function chestnuts(track:Track,sheets:Map<string,Atlas>,camera:Camera,along:number,width:number,zoom:number) {
    const {vertex,face,batches}=passageMesh(sheets,camera,width);
    const start=station(track,67),end=station(track,71);
    if(along>=end+BEHIND || along<start-80) return batches;
    const ring=(i:number,d:number)=>offset(track,station(track,i),d);
    for(const [i,name,span,ratio] of [[67,'voute',102,326/1000],[71,'clairiere',114,246/762]] as const) {
        const s=station(track,i);
        if(along>=s+BEHIND) continue;
        const size=width<640 ? span : i===67 ? 48 : 56;
        const frame=sheets.get('lieu5')?.frames[name];
        if(!frame) continue;
        const {w,h}=frame.frame;
        const approach=Math.max(0,Math.min(1,(along-s+10)/12));
        const rise=approach*approach*(width<640 ? 64 : 21)+(i===67 && width<640 ? 18*approach : 0);
        const point=(u:number,v:number)=>vertex(ring(i,size*(u-.5)),size*ratio*(1-v)+rise*Math.min(1,2*(1-v)),u,v);
        for(const [x,y,X,Y] of frame.boxes ?? []) {
            face('lieu5',name,[point(x/w,y/h),point(x/w,Y/h),
                point(X/w,Y/h),point(X/w,y/h)],1);
        }
    }
    // As the trailing camera enters, the hanging branches pass overhead.
    // Sample the intact lower silhouette of the leaves, with the dense
    // middle of the foliage extending beyond the upper edge of the lens.
    const t=Math.max(0,Math.min(1,(along-start+6)/6,(end+6-along)/6));
    if(!t) return batches;
    const run=along-start,scale=Math.min(1.59/zoom,1.08);
    const centre=offset(track,along,0);
    const side=(camera.y-centre.y)*Math.cos(camera.angle)-(camera.x-centre.x)*Math.sin(camera.angle);
    const cover=t*t*(3-2*t);
    // Each bough hides the cut above the next. Vary the part of the crown
    // and overlap neighbouring clusters, retaining their handedness.
    const rows=Math.ceil(65/(25*scale))+1;
    for(let row=0;row<rows;row++) {
        const z=BEHIND+row*1.5;
        const period=(300+25*Math.sin(row*1.6))*scale;
        const drift=period*(.37*row+.17*Math.sin(run*.17+camera.angle+row));
        const slide=(camera.shift ?? 0)+drift-side*FOCAL/z;
        const reach=Math.ceil((width/2+Math.abs(slide))/period)+1;
        const leaf=(x:number,u:number,v:number,y:number)=>({
            x:(x-(camera.shift ?? 0))*z/FOCAL,y:(326*scale*v-y-HORIZON)*z/FOCAL,z,u,v,
        });
        for(let j=-reach;j<=reach;j++) {
            const x=slide+j*period;
            const l=x-period*.56,r=x+period*.56;
            if(l>width/2 || r< -width/2) continue;
            const u=.5+.032*Math.sin(2.4*j+row),du=period*.56/(1000*scale);
            const y=scale*(158-cover*(117+row*25+2*Math.sin(j+row)));
            face('lieu5','voute',[leaf(l,u-du,0,y),leaf(l,u-du,.46,y),
                leaf(r,u+du,.46,y),leaf(r,u+du,0,y)],1-row*.022);
        }
    }
    return batches;
}

type Grove={x:number;y:number;width:number;page:string;name:string;light:number;near?:boolean};
const woods=new WeakMap<Track,Grove[]>();

// Keep the animals in a clearing just beyond the kerb. The bridge
// groups retain their original anchors on the stone piers.
export function herdPosition(track:Track,index:number,side:number) {
    return offset(track,station(track,index),Math.sign(side)*(halfWidth(track,index)+3.6));
}

// Low heather along the open shoulders. Beyond the buildings the taller
// outcrops and coppices break the horizon at different distances.
export function understory(track:Track,tour:Tour) {
    const cached=woods.get(track);
    if(cached) return cached;
    const plants:Grove[]=[];
    const sites=[...layout(track,tour).values()];
    // Leave the gorge open. The inner clumps follow the actual edge
    // of the track, including the folds where successive normals cross.
    const herds=tour.places.flatMap(place=>[...place.left,...place.right]
        .filter(site=>place.crowd.includes(site[1]))
        .map(([i,,lateral])=>herdPosition(track,i,lateral)));
    for(const side of [-1,1]) for(const [tier,[gap,spacing,size]] of (
        [[2.55,1.42,3.55],[5.45,2.77,5.2],[9.1,4.35,8]] as const).entries()) {
        // Sample by distance along the bank, not the centre line. Outside
        // bends fan out several metres in a fraction of a track segment.
        let previous=offset(track,0,side*(halfWidth(track,0)+gap));
        let next=spacing*.5,j=0;
        for(let step=1;step<=96*16;step++) {
            const index=step/16;
            const current=offset(track,station(track,index),side*(halfWidth(track,index%96)+gap));
            const length=Math.hypot(current.x-previous.x,current.y-previous.y);
            previous=current;
            next-=length;
            if(next>0 || !length) continue;
            j++;
            const seed=j*7.61+side*23+tier*41;
            const i=Math.max(0,index+next/(16*length))%96;
            next+=spacing*(1+.18*Math.sin(seed));
            if(i>75.6 && i<89) continue;
            const pasture=i>=11 && i<31,ramp=i>=39 && i<56;
            const width=size*(1+.19*Math.sin(seed*.68));
            const drift=.32*Math.sin(seed*.37);
            const p=offset(track,station(track,i),side*(halfWidth(track,i)+gap+drift));
            if(roadClearance(track,p)<(tier ? width/2+1.1 : 1.82)) continue;
            const group=herds.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<3.4);
            const rock=(j*5+(side+1)*2+Math.floor(j/5)+tier)%12;
            let id=Math.floor(rock/2),name='rive'+String(rock);
            if(!tier && (j%4===0 || j%7===1)) {
                id=(j+side+6)%6;
                name='touffe'+String(id);
                if(i>=56 && i<76 && j%2) {id=4;name='hotte';}
                else if(i>=31 && i<39 && j%3===0) {id=2;name='panier';}
                else if(pasture && j%4===0) {id=0;name='charrette';}
                else if(ramp && j%4===0) {id=3;name='signal3';}
            } else if(tier===1 && pasture && j%3===1) {
                id=1;
                name='touffe1';
            } else if(tier===1 && ramp && j%5===1) {
                id=3;
                name='auge';
            }
            // Keep scattered outcrops visible between the close banks and the trees.
            const outcrop=tier===2 && side<0 && (pasture || ramp) && j%2===0;
            plants.push({...p,width:group ? width*.38 : width,page:'lieu'+String(id+1),name,light:.97+.09*Math.sin(seed),near:!outcrop});
        }
    }
    for(const side of [-1,1]) for(const [tier,[count,dist,base]] of (
        [[60,23,7],[47,31,14],[37,53,24],[29,79,36]] as const).entries()) {
        for(let j=0;j<count;j++) {
            const seed=side*17+j*9.3+tier*31;
            const i=(j+.5+.39*Math.sin(seed))*96/count;
            if(i>74 && i<90) continue;
            const sheet=(j+2*tier+side+6)%6;
            const w=base*(1+.23*Math.cos(seed*.64));
            const p=offset(track,station(track,i),side*(dist+Math.sin(seed*.39)*dist*.15));
            if(roadClearance(track,p)<w/2+(tier ? 10 : 7)) continue;
            if(sites.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<.36*(w+q.width))) continue;
            if(plants.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<.29*(w+q.width))) continue;
            const name=tier===0 ? 'touffe'+String(sheet) :
                (tier===1 || j%3===0 ? 'rive' : 'bosquet')+String(2*sheet+(j+tier)%2);
            plants.push({...p,width:w,page:'lieu'+String(sheet+1),name,light:.93+.1*Math.sin(seed)});
        }
    }
    woods.set(track,plants);
    return plants;
}
