import { required } from '../../engines/derapage/access';
import type { Track, Vec } from '../../engines/derapage/track';
import { BEHIND, FAR, FOCAL, HEIGHT, HORIZON, projectPoint, type Camera } from './view3d';
import { offset, station, halfWidth } from './places';
import { banks } from './tesselles-blocks';
import { bankMap, waterAt } from './harbour';
import { roadClearance } from './scenery';

const cranes=[
    [58,-19,'Turquoise',17,15.584,60,32,0],
    [59,16,'Corail',13,11.942,51,39,2.1],
    [62,-20,'Citron',16,14.667,66,46,4.2],
] as const;

export function lifting(track:Track,eye:Camera,seconds:number) {
    const cos=Math.cos(eye.angle),sin=Math.sin(eye.angle);
    return cranes.flatMap(([i,side,colour,base,pivot,span,period,phase])=>{
        const a=required(track.points[i]),b=required(track.points[i+1]);
        const angle=Math.atan2(b.y-a.y,b.x-a.x);
        const x=a.x-eye.x-side*Math.sin(angle),y=a.y-eye.y+side*Math.cos(angle);
        const depth=BEHIND+x*cos+y*sin,lateral=y*cos-x*sin;
        if(depth<=2 || depth>=FAR) return [];
        const swing=angle-eye.angle+.227*Math.sin(2*Math.PI*seconds/period+phase);
        const flip=side>0 ? -1 : 1;
        const growth=Math.min(1,(FAR-depth)/90);
        // The pivot is projected just once. Use a local tangent plane for
        // the lattice so a boom crossing the near plane cannot fold over.
        const scale=FOCAL/depth,foot=HORIZON+HEIGHT*scale;
        const centre=180+(eye.shift ?? 0)+lateral*scale;
        const climb=Math.max(0,1-depth/(HEIGHT>20 ? 26 : 15));
        const lift=pivot*growth*scale+climb*climb*foot;
        const direction=(.4+.6*Math.cos(swing)),slope=.21*Math.sin(swing);
        return [false,true].map(arm=>{
            const name=(arm ? 'bras' : 'pied')+colour;
            const column=(u:number,w:number,h:number,zoom:number)=>{
                const size=Math.min((arm ? span : base)*growth*scale,1.89*(w-1)/zoom);
                const across=(u-(arm ? .21 : .5))*size*flip;
                const height=size*h/w;
                return {x:centre+across*direction,
                    y:arm ? foot-lift+.02*height+across*slope : foot,h:height,z:depth};
            };
            return {name,column,depth,lift,arm};
        });
    });
}

// Sample the entire visible contact line, including both outer edges.
export function needsPier(track:Track,p:Vec,angle:number,width:number) {
    const dx=-Math.sin(angle),dy=Math.cos(angle);
    const steps=Math.ceil(width/.5);
    for(let i=0;i<=steps;i++) {
        const d=width*(i/steps-.5);
        if(waterAt(track,{x:p.x+d*dx,y:p.y+d*dy})) return true;
    }
    return false;
}

const cargo=['1banc','2stand','3urne','3bouee','4chariot','5fleurs','5caisses','6etal','1lampe'];
type Prop={x:number;y:number;width:number;name:string;page:string;near:boolean;light:number;pond:boolean};
const ports=new WeakMap<Track,{field:ReturnType<typeof bankMap>;items:Prop[]}>();
function stock(track:Track) {
    const field=bankMap(track),cached=ports.get(track);
    if(cached && cached.field===field) return cached.items;
    const items:Prop[]=[];
    for(const [j,[walk,band,,plant,shift,pontoon,depth]] of banks.entries()) {
        const i=j>>1,side=j%2 ? 1 : -1;
        const edge=halfWidth(track,i);
        for(let tier=0;tier<5;tier++) {
            const s=station(track,i)+shift+tier*1.52;
            const gap=tier===0 ? 2.5 : tier===1 ? walk+.35*band : tier===2 ? depth-4 : tier===3 ? depth+9 : depth+30;
            const p=offset(track,s,side*(edge+gap));
            const width=tier===0 ? 6 : tier===1 ? 8 : tier===2 ? 13 : tier===3 ? 21 : 27;
            if(roadClearance(track,p)<width*.39) continue;
            const pond=waterAt(track,p) ?? tier>=2;
            if(pond!==(tier>=2)) continue;
            const key=required(cargo[(i*5+tier*3+j)%cargo.length]);
            const flower=tier===0 && i%2===0;
            const name=tier===4 ? 'chalutier'+String(i%2) :
                tier===3 ? (i%3 ? 'chalutier'+String((i>>1)%2) : 'embruns') :
                tier===2 ? (i%4 ? i%5 ? pontoon : 'balise' : 'embruns') :
                flower ? 'touffe'+String((i/2+j)%6) : tier===0 ? plant : key.slice(1);
            const page=flower ? 'lieu'+String((i/2+j)%6+1) : tier===1 ? 'lieu'+key.charAt(0) : 'piste';
            items.push({...p,width:name==='embruns' ? width*.68 : name==='balise' ? 5 : width,name,page,near:tier<2,light:1,pond});
        }
    }
    ports.set(track,{field,items});
    return items;
}

export function port(track:Track,camera:Camera,width:number) {
    const visible=new Map<string,Prop>(),depths=new Map<string,number>();
    for(const item of stock(track)) {
        const p=projectPoint(item,camera);
        if(!p || p.y>700 || Math.abs(p.x-180)>width/2+item.width*p.scale*.45 || p.depth>(item.near ? 33 : 68)) continue;
        const key=item.name==='stand' || item.name==='etal' ? 'stall' :
            item.name+(item.pond && !item.name.startsWith('ponton') ? (p.x<180 ? 'L' : 'R') : '');
        if(p.depth>=(depths.get(key) ?? Infinity)) continue;
        visible.set(key,item);
        depths.set(key,p.depth);
    }
    return visible.values();
}
