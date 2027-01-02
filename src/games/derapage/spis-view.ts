import { inlet, bankMap, waterAt } from './harbour';
import { required } from '../../engines/derapage/access';
import { projectPoint, type Camera } from './view3d';
import { roadClearance } from './scenery';
import type { Track } from '../../engines/derapage/track';
import { offset, station } from './places';

// During the launch the five boats run abreast along the outside of
// the bend. The starts and ends of their runs are fixed in the basin.
const launch:Record<string,[number,number,number]>={
    spi:[6,19,23],voile3:[21,58,14],voile6:[29,21,14],voile8:[41,9,16],voile7:[53,0,20],
};

const fleet:Record<string,[number,number,number]>={
    voile0:[6,40,16],voile1:[19,37,17],voile2:[49,53,17],voile4:[68,38,18],voile5:[89,38,18],
};

export function balloons(track:Track,name:string,frame:number,portrait:boolean,along:number) {
    const run=launch[name];
    if(run) {
        const [lead,beam,width]=run;
        const s=Math.max(station(track,32),Math.min(station(track,42),along));
        const a=offset(track,s-2,0),b=offset(track,s+2,0),p=offset(track,s,0);
        const angle=Math.atan2(b.y-a.y,b.x-a.x),c=Math.cos(angle),sn=Math.sin(angle);
        const phase=frame/82+lead;
        const side=(portrait && name==='voile3' ? 50 : beam)+.35*Math.sin(phase);
        return {x:p.x+c*lead+sn*side,y:p.y+sn*lead-c*side,width,
            roll:.012*Math.sin(phase),rise:.24*Math.cos(phase)};
    }
    const boat=fleet[name];
    if(!boat) return;
    const [index,distance,width]=boat,phase=frame/82+index;
    const side=name==='voile1' || name==='voile4' ? 1 : -1;
    return {...offset(track,station(track,index),side*distance+.35*Math.sin(phase)),
        width:width*(portrait ? 1 : .65),roll:.032*Math.sin(phase),rise:.24*Math.cos(phase)};
}

const goods=['1amarre','3flotteurs','1casiers','4tonneaux','5bacs','5rouleaux','3etal','2lampe',
    '6fleurs','2touffe1','1touffe0','4touffe3','3touffe2','5touffe4','6touffe5'];
type Mooring={x:number;y:number;width:number;name:string;page:string;near:boolean;light:number;pond?:boolean};
const shores=new WeakMap<Track,{field:ReturnType<typeof bankMap>;items:Mooring[]}>();

function moorings(track:Track) {
    const field=bankMap(track),cached=shores.get(track);
    if(cached && cached.field===field) return cached.items;
    const items:Mooring[]=[];
    for(const [tier,[gap,spacing,size]] of ([[11,3.8,4.7],[15,5,6.6],[21,7,9],[29,10,12]] as const).entries()) {
        for(let s=tier,j=0;s<track.length;j++) {
            const seed=j*7.61+23*tier;
            const i=track.distances.findIndex(d=>d>s)-1;
            const point=offset(track,s,(inlet(i) ? -1 : 1)*(gap+.08*gap*Math.sin(seed)));
            s+=spacing*(1+.31*Math.cos(seed*.41));
            const width=size*(1+.22*Math.cos(seed));
            if(waterAt(track,point) || roadClearance(track,point)<width*.48) continue;
            const key=required(goods[(j*7+tier*5)%goods.length]);
            items.push({...point,width,name:key.slice(1),page:'lieu'+key.charAt(0),
                near:tier<2,light:.97+.07*Math.sin(seed)});
        }
    }
    // Flowered boulders on the water side, staggered away from the quays.
    for(let i=0;i<96;i++) {
        const point=offset(track,station(track,i),(inlet(i) ? 1 : -1)*(14.8+1.6*Math.sin(i*1.72)));
        const district=[14,31,44,56,87,96].findIndex(end=>i<end);
        const flowers=i%3===1;
        items.push({...point,width:9+1.6*Math.cos(i),near:true,light:1,pond:waterAt(track,point) ?? true,
            name:flowers ? 'touffe'+String(district) : 'brin'+String((i+district)%4),
            page:flowers ? 'lieu'+String(district+1) : 'piste'});
    }
    shores.set(track,{field,items});
    return items;
}

// Keep one visible copy of each painted prop across the four rows.
export function waterfront(track:Track,camera:Camera,width:number) {
    const visible=new Map<string,Mooring>(),depths=new Map<string,number>();
    for(const item of moorings(track)) {
        const p=projectPoint(item,camera);
        if(!p || p.y>680 || Math.abs(p.x-180)>width/2+item.width*p.scale*.28 || p.depth>(item.near ? 31 : 66)) continue;
        if(p.depth>=(depths.get(item.name) ?? Infinity)) continue;
        visible.set(item.name,item);
        depths.set(item.name,p.depth);
    }
    return visible.values();
}
