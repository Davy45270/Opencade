import { required } from '../../engines/derapage/access';
import type { Track, Vec } from '../../engines/derapage/track';
import { streetPlan, halfWidth, offset, station, type Site, type Tour } from './places';

export type House={a:Vec;b:Vec;corner:Vec;end:Vec;reverse:boolean;height:number;site:Site;page:string};
const streets=new WeakMap<Track,House[]>();

// The atlas aspect fixes the length along the facade. Yaw the forward
// corner towards the kerb, keeping its setback independent of the width.
export function street(t:Track,tour:Tour) {
    const existing=streets.get(t);
    if(existing) return existing;
    const houses:House[]=[];
    for(const place of tour.places) for(const side of [-1,1]) {
        for(const site of side<0 ? place.left : place.right) {
            const [index,name]=site,plan=streetPlan(tour,place.page,name);
            if(!plan) continue;
            const [setback,shift,height,yaw]=required(tour.lots?.[index]);
            const s=station(t,index),p=offset(t,s,0),n=offset(t,s,side);
            const nx=n.x-p.x,ny=n.y-p.y;
            const width=height*plan[0]/plan[1],k=yaw*Math.PI/180;
            const dx=side*ny*Math.cos(k)-nx*Math.sin(k),dy=-side*nx*Math.cos(k)-ny*Math.sin(k);
            const radius=halfWidth(t,index)+setback+width*Math.sin(k)/2;
            const x=p.x+radius*nx+side*ny*shift,y=p.y+radius*ny-side*nx*shift;
            const a={x:x-dx*width/2,y:y-dy*width/2},b={x:x+dx*width/2,y:y+dy*width/2};
            // The outer pixels are transparent around balconies and eaves.
            const corner={x:b.x-.09*width*dx,y:b.y-.09*width*dy};
            const end={x:corner.x-side*dy*.65,y:corner.y+side*dx*.65};
            houses.push({a,b,corner,end,reverse:side>0,height,site,page:place.page});
        }
    }
    // Bound each return by the empty disc around its painted corner.
    // Two such walls cannot meet even inside a tight bend.
    for(const house of houses) {
        const {corner,end}=house;
        let length=.65;
        for(const other of houses) {
            if(other===house) continue;
            const {a,b}=other,dx=b.x-a.x,dy=b.y-a.y;
            const u=Math.max(0,Math.min(1,((corner.x-a.x)*dx+(corner.y-a.y)*dy)/(dx*dx+dy*dy)));
            const d=(a.x+u*dx-corner.x)**2+(a.y+u*dy-corner.y)**2;
            if(d<=4*length*length) length=.49*Math.sqrt(d);
        }
        end.x=corner.x+(end.x-corner.x)*length/.65;
        end.y=corner.y+(end.y-corner.y)*length/.65;
    }
    streets.set(t,houses);
    return houses;
}
