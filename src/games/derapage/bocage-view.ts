import { required } from '../../engines/derapage/access';
import type { Track } from '../../engines/derapage/track';
import { halfWidth, offset, station, type Tour } from './places';
import { roadClearance } from './scenery';
import { projectPoint, type Camera } from './view3d';
import type { Atlas } from './meadow-atlas';
import { herdPosition } from './mountain-view';

type Plant={x:number;y:number;width:number;page:string;name:string;light:number;near:boolean;pond?:boolean};
const banks=new WeakMap<Track,Plant[]>();

// Low clumps, planted banks and taller silhouettes. The number in front
// of each painting identifies the page where the original lives.
const farm=['1rive0','1touffe0','2touffe1','3rive2','4touffe3','6touffe5'];
const lane=['2rive1','2touffe1','1rive0','2bosquet3','5rive7','2bosquet2'];
const orchard=['3rive2','3touffe2','6rive8','3bosquet4','1touffe0','3bosquet5'];
const heath=['4rive3','4bosquet6','4rive5','4touffe3','4rive4','4bosquet7'];
const pool=['5rive6','5touffe4','5rive7','2touffe1','5bosquet9','1touffe0'];
const market=['6rive8','6touffe5','3touffe2','1rive0','1touffe0','3rive2'];

export function hedges(track:Track) {
    const cached=banks.get(track);
    if(cached) return cached;
    const plants:Plant[]=[];
    // Walk the length of the offset curve so outer bends stay planted.
    for(const side of [-1,1]) for(const [tier,[gap,spacing,size]] of (
        [[2.3,1.16,4.4],[5.05,2.22,6.8],[9.5,4.5,9],[17,9,15],[31,15,22]] as const).entries()) {
        const at=(i:number,d:number)=>offset(track,station(track,i),side*(halfWidth(track,i%96)+d));
        let last=at(0,gap),next=spacing*.5,j=0,previous='';
        for(let step=1;step<=96*16;step++) {
            const index=step/16,current=at(index,gap);
            const length=Math.hypot(current.x-last.x,current.y-last.y);
            last=current;
            next-=length;
            if(next>0 || !length) continue;
            const seed=++j*7.61+side*23+tier*41;
            const i=Math.max(0,index+next/(16*length))%96;
            next+=spacing*(1+.27*Math.sin(seed));
            const set=i<21 ? farm : i<31 ? lane : i<51 ? orchard : i<62 ? heath : i<79 ? pool : market;
            const close=set===lane || set===heath;
            const width=size*(1+.19*Math.sin(seed*.68))*(close && tier>=2 ? 1.22 : 1);
            const p=at(i,gap+Math.min(.24*gap,5)*Math.sin(seed*.37));
            if(roadClearance(track,p)<(tier ? width*.5+.8 : 1.65)) continue;
            if(tier===2 && !close && j%3===0 && set!==farm) continue;
            let k=(j*5+(side+1)*2+Math.floor(j/4)*2+tier)%6;
            if(previous===set[k]) k=(k+2)%6;
            const key=required(set[k]);
            previous=key;
            plants.push({...p,width:close && tier===1 ? width*1.14 : width,page:'lieu'+key.slice(0,1),name:key.slice(1),
                light:.97+.08*Math.sin(seed),near:tier<2,pond:set===pool});
        }
    }
    // Low hedgerows on the open side of the farm and orchard. The
    // further trees stand in the gaps between the planted field edges.
    for(const [i,d,key,w] of [
        [6,-34,'1bosquet1',19],[10,-43,'4rive4',29],[13,-32,'2bosquet2',20],
        [16,-41,'1rive0',27],[19,-27,'2bosquet3',14],
        [23,21,'2rive1',19],[25,26,'2bosquet3',24],[27,19,'2rive1',18],[29,24,'2bosquet2',20],
        [36,-32,'3bosquet4',19],[39,-39,'3rive2',26],[42,-33,'3bosquet5',19],
        [43,-51,'6bosquet10',26],[46,-31,'3bosquet4',21],[48,25,'3bosquet5',22],
        [52,-42,'4rive5',30],[55,-37,'4bosquet7',24],[57,-49,'4rive3',32],
        [60,-43,'4bosquet6',21],[84,35,'6bosquet11',19],
    ] as const) {
        const p=offset(track,station(track,i),d);
        if(roadClearance(track,p)>w/2+1.3) plants.push({...p,width:w,page:'lieu'+key.slice(0,1),
            name:key.slice(1),light:1,near:false});
    }
    banks.set(track,plants);
    return plants;
}

// Keep a sight line to the faces while retaining the plants behind them.
// Only shorten clumps between the camera and a nearby pair.
export function clearings(track:Track,tour:Tour,sheets:Map<string,Atlas>,camera:Camera,zoom:number) {
    const pairs=tour.places.flatMap(place=>{
        const atlas=sheets.get(place.page);
        if(!atlas) return [];
        return [...place.left,...place.right].flatMap(site=>{
            const [i,name]=site;
            if(!place.crowd.includes(name)) return [];
            const p=projectPoint(herdPosition(track,i,place.left.includes(site) ? -1 : 1),camera);
            if(!p || p.depth>34) return [];
            const frame=required(atlas.frames[name+'1']).frame;
            return [{...p,r:Math.min(3.5*p.scale,(atlas.resident ?? 1)*frame.w/zoom)}];
        });
    });
    return (x:number,y:number,w:number,h:number)=>{
        let size=1;
        for(const pair of pairs) {
            if(pair.y>=y || Math.abs(pair.x-x)>pair.r+w*.5) continue;
            const edge=Math.max((Math.abs(pair.x-x)-pair.r)*2/w,(y-pair.y)/h);
            size=Math.min(size,Math.max(.15,edge));
        }
        return size;
    };
}
