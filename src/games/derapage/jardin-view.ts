import { required } from '../../engines/derapage/access';
import type { Track } from '../../engines/derapage/track';
import { halfWidth, offset, station } from './places';
import { banks } from './jardin-blocks';
import { roadClearance } from './scenery';

// The green channel stores the material across each bank. Blend distances
// before quantising so the stone lips follow the same normals as the road.
export function gardenBand(track:Track,i:number,s:number,x:number,y:number,d:number) {
    const a=track.points[i],b=track.points[(i+1)%96];
    if(!a || !b || d>27) return 0;
    const k=2*i+Number((b.x-a.x)*(y-a.y)>(b.y-a.y)*(x-a.x));
    const [walk,width,key]=required(banks[k]),next=required(banks[(k+2)%192]);
    const t=Math.max(0,Math.min(1,(s-station(track,i))/Math.hypot(b.x-a.x,b.y-a.y)));
    const u=d-1.26-walk-t*(next[0]-walk);
    if(u<0) return 84;
    const edge=.46*(width+t*(next[1]-width));
    // A second reflecting canal runs behind the ribbons of gravel.
    if(u>edge) return u<edge+17 ? 255 : 0;
    return key==='eau' || key==='jade' ? 255 : key==='lattes' ? 140 : 84;
}

type Plant={x:number;y:number;width:number;name:string;page:string;near:boolean;light:number};
const gardens=new WeakMap<Track,Plant[]>();
const urns=['1banc','2oranger','3urne','4poisson','5arrosoirs','6etal','1lampe','3cygne','5charrette'];
export function parterres(track:Track) {
    const stored=gardens.get(track);
    if(stored) return stored;
    const plants:Plant[]=[];
    const recent=new Map<string,Plant>();
    // Alternate adjacent beds, including where both banks change district.
    function variant(id:string,p:{x:number;y:number},side:number) {
        if(!id.startsWith('brin') && !id.startsWith('ponton')) return id;
        const family=id.slice(0,-1);
        let best=id,gap=0;
        for(let j=0;j<4;j++) {
            const name=family+String((Number(id.slice(-1))+j)%4),last=recent.get(name+String(side));
            if(!last) return name;
            const distance=Math.hypot(last.x-p.x,last.y-p.y);
            if(distance>9) return name;
            if(distance>gap) { best=name; gap=distance; }
        }
        return best;
    }
    for(const [k,[walk,,key,depth,f,bed,tuft]] of banks.entries()) {
        const i=k>>1,side=k%2 ? 1 : -1;
        const add=(point:number,gap:number,width:number,id:string,near=true)=>{
            const p=offset(track,station(track,point),side*(halfWidth(track,i)+gap));
            if(roadClearance(track,p)<width*.48) return;
            const local=id.charAt(0);
            const name=Number(local) ? id.slice(1) : variant(id,p,side);
            const plant={...p,width,name,page:Number(local) ? 'lieu'+local : 'piste',
                near,light:1+.05*Math.sin(k*2+gap)};
            plants.push(plant);
            recent.set(name+String(side),plant);
        };
        const opening=[16,31,41,49,61,75].some(point=>Math.abs(i-point)<1.5);
        if(!opening || (i%2===0 && i!==50)) add(i+f,3.6,6.6,tuft);
        if(!opening || side>0) add(i+.35,6.2,11.4,'brin'+String((Number(tuft.slice(-1))+1)%4));
        if(!opening) add(i+(f+.5)%1,4.5,8.2,'brin'+String((Number(tuft.slice(-1))+2)%4));
        add(i+.1,depth,18,bed,false);
        add(i+.8,7.6,14, 'ponton'+String((Number(bed.slice(-1))+1)%4));
        if(!opening) add(i+.07,5.2,9.5,'ponton'+String((Number(bed.slice(-1))+3)%4));
        const district=(i*5+k%2*3)%6;
        add(i+.65,walk+3.6,9,String(district+1)+'touffe'+String(district));
        if(key!=='eau' && key!=='jade') add(i+.22,9,8.4,required(urns[(i*5+k%2)%urns.length]));
        if(i%2) add(i+.44,depth+4,14,String(district+1)+'rive'+String([0,1,2,3,5,8][district]),false);
    }
    // The hedge opens from the two close finials towards the dolphins.
    const hedge=[14,15,18,23,29];
    for(const side of [-1,1]) for(let j=0;j<=8;j++) {
        const i=Math.floor(j/2),gap=(required(hedge[i])+required(hedge[Math.ceil(j/2)]))/2;
        const p=offset(track,station(track,46+j/2),side*gap);
        plants.push({...p,width:6,name:j===0 ? 'rive4' : 'bord'+String(1+j%3),
            page:j===0 ? 'lieu4' : j%2 ? 'lieu2' : 'lieu5',near:false,light:1});
    }
    gardens.set(track,plants);
    return plants;
}

// Successive sections of the long cascade open along the outside bank.
// Hold the first and last sections in place on approach and departure.
export function cascade(track:Track,along:number,portrait:boolean) {
    const s=Math.max(station(track,44),Math.min(station(track,54),along));
    const progress=(s-station(track,44))/(station(track,54)-station(track,44));
    return offset(track,s+(portrait ? 10-5*progress : 4-1.6*progress),portrait ? -22 : -17.8);
}

export const jets=[[45,4],[48,6],[50,9],[52,12],[54,8],[57,5]] as const;

// Presentation clock only. The race frame stops on pause. Crossing a trigger
// again on the next lap starts a fresh rise, even after turning around.
export class FountainClock {
    private readonly starts=new Map<number,number>();
    sample(track:Track,along:number,ms:number) {
        const heights=new Map<number,number>();
        for(const [index] of jets) {
            if(along<station(track,index-2.8) || along>station(track,index+5)) {
                this.starts.delete(index);
                continue;
            }
            const start=Math.min(ms,this.starts.get(index) ?? ms);
            this.starts.set(index,start);
            const age=ms-start;
            heights.set(index,Math.max(0,Math.min(1,age/320,(1400-age)/480)));
        }
        return heights;
    }
}
