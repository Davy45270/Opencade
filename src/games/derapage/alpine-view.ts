import type { Track } from '../../engines/derapage/track';
import { street } from './street';
import { layout, station, type Tour } from './places';

// Frame more of the valley at each pass. Only the short approaches to
// district boundaries change the elevation of the view, never its bearing.
export function alpineSky(track:Track,along:number,width:number,zoom:number) {
    const overlap=0,portrait=width<640;
    const span=Math.min(portrait ? 960 : 1580,1.99*1843/zoom);
    const tall=span*723/1843;
    let climb=0;
    for(const end of [19,29,45,61,77,96]) {
        const t=Math.max(0,Math.min(1,1+(along-station(track,end))/(end===96 ? 40 : 16)));
        climb+=(end===96 ? -5 : 1)*t*t*(3-2*t);
    }
    const bottom=Math.min(tall,(portrait ? 365 : 540));
    const lip=bottom-(5-climb)*(portrait ? 8 : 10);
    return {span,tall,bottom,overlap,lip};
}

// Centre line and half-width of the mill stream. It passes under the
// carriageway at the four changes of bank. The bed stays continuous even
// where the closest road segment switches at the inside of a bend.
const stream=[
    [-76,-23,4],[-68,-24,4.5],[-52,-17,4],[-30,-25,5],[-4,-38,4],
    [13,-36,4],[25,-39,6],[40,-33,5],[54,-36,3],[65,-56,3],
    [72,-61,3],[91,-45,3],[101,-25,3],[101,-6,3],[96,5,3],[79,22,3],
    [59,19,3],[50,24,3],[50,39,3],[43,43,2.6],[33,40,3],[12,34,2.5],[-14,35,2.5],
    [-24,37,2.5],[-40,18,3],[-48,22,4],[-64,42,4],[-83,47,6],[-105,40,6],
    [-119,40,4],[-121,23,5],[-118,6,6],[-117,-15,6],[-110,-41,5],[-103,-48,4],[-76,-23,4],
] as const;

export function paintStream(mark:Uint8Array,size:number,x0:number,y0:number,step:number) {
    for(let i=1;i<mark.length;i+=4) mark[i]=0;
    // The intake and the tailrace meet the main bed on opposite sides of the wheel.
    const race=[[-105,40,6],[-125,33,4],[-139,26,4],[-142,25,4],[-126,13,3],[-118,6,6]] as const;
    for(const bed of [stream,race]) {
        let distance=0;
        for(const [i,[x,y,r]] of bed.entries()) {
            const next=bed[i+1];
            if(!next) break;
            const [X,Y,R]=next,dx=X-x,dy=Y-y;
            const length=Math.hypot(dx,dy);
            distance+=length;
            const low=(a:number,b:number)=>Math.max(0,Math.floor((Math.min(a,b)-11)/step));
            const high=(a:number,b:number)=>Math.min(size,Math.ceil((Math.max(a,b)+11)/step));
            for(let j=low(y-y0,Y-y0);j<high(y-y0,Y-y0);j++) for(let k=low(x-x0,X-x0);k<high(x-x0,X-x0);k++) {
                const u=x0+(k+.5)*step-x,v=y0+(j+.5)*step-y;
                const t=Math.max(0,Math.min(1,(u*dx+v*dy)/(dx*dx+dy*dy)));
                const bank=.42+r+(R-r)*t-Math.hypot(u-t*dx,v-t*dy);
                const index=(j*size+k)*4+1;
                const edge=Math.min(255,Math.round((bank+5)*25.5));
                if(edge<=(mark[index] ?? 0)) continue;
                mark[index]=edge;
                // Phase in R,A interpolates across the wrap. Its radius carries
                // the signed cross-stream coordinate, independent of the road.
                const along=distance-(1-t)*length;
                const angle=2*Math.PI*(along/23+.09*Math.sin(along*.29));
                const offset=(v*dx-u*dy)/(length*(r+(R-r)*t));
                const radius=79+47*Math.max(-1,Math.min(1,offset));
                mark[index-1]=Math.round(128+radius*Math.cos(angle));
                mark[index+2]=Math.round(128+radius*Math.sin(angle));
            }
        }
    }
}

// Keep the painted turf under the buildings and animals when the far
// shoulder fades into the valley. Blue is unused on this asphalt loop.
export function plantBanks(track:Track,tour:Tour,mark:Uint8Array,size:number,x0:number,y0:number,step:number) {
    function plant(p:{x:number;y:number},radius:number) {
        const x=(p.x-x0)/step-.5,y=(p.y-y0)/step-.5,reach=(radius+7)/step;
        for(let j=Math.max(0,Math.ceil(y-reach));j<=Math.min(size-1,y+reach);j++) {
            for(let i=Math.max(0,Math.ceil(x-reach));i<=Math.min(size-1,x+reach);i++) {
                const k=4*(j*size+i)+2;
                const fade=(radius+7-step*Math.hypot(i-x,j-y))/7;
                mark[k]=Math.max(mark[k] ?? 0,Math.min(255,Math.round(255*fade)));
            }
        }
    }
    for(const {a,b,corner,end} of street(track,tour)) {
        for(const p of [a,b,corner,end]) plant(p,10);
    }
    for(const foot of layout(track,tour).values()) plant(foot,Math.min(18,foot.width*.55));
}
