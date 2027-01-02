import { required } from '../../engines/derapage/access';
import type { Track } from '../../engines/derapage/track';
import { halfWidth, offset, station } from './places';
import { roadClearance } from './scenery';

type Cargo={page:string;name:string;x:number;y:number;width:number;light:number;near:boolean;pond:boolean};
const quays=new WeakMap<Track,Cargo[]>();
const gear=['1amarre','3flotteurs','1casiers','4tonneaux','5bacs','5rouleaux'];
const rocks=['1rive0','3rive2','4rive3','2rive1','4rive4','5rive5'];
const flowers=['6fleurs','2touffe1','1touffe0','4touffe3','3touffe2','5touffe4'];

export function quayside(track:Track) {
    const cached=quays.get(track);
    if(cached) return cached;
    const cargo:Cargo[]=[];
    for(const [tier,[gap,spacing,size]] of ([[2.55,3.7,3.4],[5.8,4.3,4.7],[10.5,6.1,7],[18,9,10]] as const).entries()) {
        for(let s=tier,j=0;s<track.length;j++) {
            const seed=j*7.61+23*tier;
            const i=track.distances.findIndex(d=>d>s)-1;
            const width=size*(1+.21*Math.cos(seed));
            const point=offset(track,s,halfWidth(track,i)+gap+.21*gap*Math.sin(seed));
            s+=spacing*(1+.36*Math.cos(seed*.41));
            if(roadClearance(track,point)<width*.45) continue;
            const set=(j+tier)%3===0 || (tier>1 && j%2) ? flowers : gear;
            const key=required(set[(j*5+tier*2+Math.floor(j/6)*3)%6]);
            const name=key.slice(1);
            if(cargo.some(q=>q.name===name && Math.hypot(point.x-q.x,point.y-q.y)<.8*(width+q.width))) continue;
            cargo.push({...point,width,page:'lieu'+key.charAt(0),name,near:tier<2,light:.97+.07*Math.sin(seed),pond:false});
        }
    }
    // A few separate reefs leave the long channels open to the yachts.
    for(const [j,i] of [1,6,9,13,18,24,28,30,37,43,47,50,54,58,63,66,73,79,85,89,94].entries()) {
        const key=required(rocks[j%6]);
        const point=offset(track,station(track,i),-17-2*Math.cos(i));
        cargo.push({...point,width:10+2*Math.sin(i),page:'lieu'+key.charAt(0),name:key.slice(1),light:1,near:false,pond:true});
    }
    quays.set(track,cargo);
    return cargo;
}

// Keep the flanking boats beyond the front rank, then carry them
// down the straight while the leaders fall behind the camera.
const fleet:Record<string,[number,number,number]>={
    voile3:[51,40,25],voile6:[53,52,30],voile8:[58,42,34],voile7:[61,33,28],
    voile0:[10,47,16],voile1:[22,50,17],voile2:[40,45,17],voile4:[76,43,18],voile5:[87,38,18],
};
export function sailing(track:Track,name:string,frame:number,portrait:boolean,driver?:number) {
    const course=fleet[name];
    const main=name==='regate';
    if(!main && !course) return;
    const [index,distance,width]=course ?? [55,42,55];
    const phase=frame/95+index;
    // Advance with the race. Reset the formation only on the far
    // side of the loop, outside the visible range of this group.
    const start=station(track,index),half=track.length/2;
    const run=driver===undefined ? 0 : (driver-start+track.length+half)%track.length-half+20;
    const along=start+Math.max(-15,Math.min(15,run*(main ? .36 : .29)));
    return {...offset(track,along,-distance+.4*Math.sin(phase)),width:width*(portrait ? 1 : main ? .72 : .85),
        roll:.024*Math.sin(phase),rise:.28*Math.cos(phase)};
}
