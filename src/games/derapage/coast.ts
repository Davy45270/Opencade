import { street } from './street';
import type { Track, Vec } from '../../engines/derapage/track';
import { required } from '../../engines/derapage/access';
import { roadClearance } from './scenery';
import { layout, clearance, crossingOffset, halfWidth, offset, station, type Tour, type Site } from './places';

type Berths=Map<Site,Vec & {width:number}>;
const berths=new WeakMap<Track,Berths>();

// Reuse the road field's closest segment and distance. Green encodes
// signed distance to the waterline, alpha selects the trackside rails.
export function paintCoast(t:Track,tour:Tour,mark:Uint8Array,n:number,x:number,y:number,extent:number,
    owner:Int16Array,distance:Float32Array,size:number):void {
    const unit=extent/n,coast=required(tour.coast);
    const sections=t.points.map((a,i)=>{
        const b=required(t.points[(i+1)%t.points.length]);
        const place=required(tour.places.filter(p=>p.start<=i).pop());
        const rails=i<(place.railEnd ?? t.points.length) ? place.rails : 0;
        return {a,dx:b.x-a.x,dy:b.y-a.y,place,rails,bank:(coast.bank-1)*halfWidth(t,i)};
    });
    for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
        const cell=Math.min(size-1,j*4+2)*size+Math.min(size-1,i*4+2);
        const segment=sections[owner[cell] ?? -1];
        const k=4*(j*n+i);
        mark[k+1]=255;
        mark[k+3]=0;
        if(!segment) continue;
        const {a,dx,dy,place,bank,rails}=segment;
        const side=(y+(j+.5)*unit-a.y)*dx-(x+(i+.5)*unit-a.x)*dy<0 ? -1 : 1;
        if(rails===side) mark[k+3]=255;
        if(!place.water?.[side<0 ? 0 : 1]) mark[k+1]=0;
        else {
            mark[k+1]=Math.max(0,Math.min(255,Math.round(128+(required(distance[cell])-(rails===side ? 13 : bank))*31)));
        }
    }

    // Only visit the neighbourhood of each pier or collision disc.
    function apron(p:Vec,radius:number) {
        const cx=(p.x-x)/unit-.5,cy=(p.y-y)/unit-.5,r=(radius+4.2)/unit;
        for(let j=Math.max(0,Math.ceil(cy-r));j<=Math.min(n-1,cy+r);j++) {
            for(let i=Math.max(0,Math.ceil(cx-r));i<=Math.min(n-1,cx+r);i++) {
                const k=4*(j*n+i)+1;
                const d=Math.hypot(i-cx,j-cy)*unit-radius;
                mark[k]=Math.max(0,Math.min(required(mark[k]),Math.round(128+d*31)));
            }
        }
    }
    for(const tree of t.trees) apron(tree,tree.radius+1.6);
    if(tour.plans) for(const {a,b,end,site} of street(t,tour)) {
        if(coast.afloat?.includes(site[1])) continue;
        const steps=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/unit);
        for(let i=0;i<=steps;i++) apron({x:a.x+(b.x-a.x)*i/steps,y:a.y+(b.y-a.y)*i/steps},1.15*unit);
        apron(end,1.15*unit);
    }
    for(const place of tour.places) for(const side of [-1,1]) {
        if(!place.water?.[side<0 ? 0 : 1]) continue;
        for(const site of side<0 ? place.left : place.right) {
            const foot=layout(t,tour).get(site);
            if(foot && !coast.birds.includes(site[1])) apron(foot,coast.piers.includes(site[1]) ? foot.width*.52 : place.crowd.includes(site[1]) ? .32 : 1.05);
        }
    }
    // Cover the painted base, including all four ground samples around
    // each pixel. Both lenses share this field and the same moorings.
    for(const place of tour.places) for(const [index,name,,span] of place.crossings) {
        const [inner,outer]=required(coast.feet[name]);
        const s=station(t,index),radius=span*halfWidth(t,index);
        for(const portrait of [false,true]) for(const side of [-1,1]) {
            const a=crossingOffset(tour,inner,portrait)*radius,b=crossingOffset(tour,outer,portrait)*radius;
            const steps=Math.ceil((b-a)/unit*3);
            for(let i=0;i<=steps;i++) apron(offset(t,s,side*(a+(b-a)*i/steps)),1.43*unit);
        }
    }
    berths.set(t,findBerths(t,tour,mark,n,x,y,extent));
}

// Summed land area lets us fit a rotating billboard and its reflection
// inside a wet area, including the texels touched by bilinear filtering.
function findBerths(t:Track,tour:Tour,mark:Uint8Array,n:number,x:number,y:number,extent:number):Berths {
    const boats:Berths=new Map(),unit=extent/n;
    const stride=n+1,land=new Int32Array(stride*stride);
    function area(i:number,j:number):number { return required(land[j*stride+i]); }
    for(let j=0;j<n;j++) {
        let row=0;
        for(let i=0;i<n;i++) {
            if(required(mark[4*(j*n+i)+1])<145) row++;
            land[(j+1)*stride+i+1]=row+area(i+1,j);
        }
    }
    function dry(i:number,j:number,rx:number,ry:number) {
        return area(i+rx+1,j+ry+1)-area(i-rx,j+ry+1)-area(i+rx+1,j-ry)+area(i-rx,j-ry)>0;
    }
    const sites:{site:Site;target:Vec}[]=[];
    for(const place of tour.places) for(const side of [-1,1]) {
        for(const site of side<0 ? place.left : place.right) {
            const [index,name,lateral]=site;
            if(tour.coast?.boats.includes(name)) {
                sites.push({site,target:offset(t,station(t,index),side*lateral*halfWidth(t,index))});
            }
        }
    }
    // Reserve the largest hulls first. A tight bend can leave almost
    // no water between two quays, even before the obstacles are placed.
    for(const {site,target} of sites.sort((a,b)=>b.site[3]-a.site[3])) {
        const width=site[3]*halfWidth(t,site[0]);
        const cx=Math.round((target.x-x)/unit),cy=Math.round((target.y-y)/unit);
        let best=Infinity;
        const occupied=[...boats.values()];
        for(let r=Math.ceil(width/(2*unit)+.5);r>=3;r--) {
            const span=Math.min(width,(2*r-1)*unit);
            const penalty=(width-span)*(tour.landmarks?.includes(site[1]) ? 1.8 : 1.4);
            if(penalty>=best) break;
            // A circular footprint fits the turning barge in the narrow basin.
            // Test its chords, including a half texel on either side.
            const chords=tour.landmarks?.includes(site[1]) ? Array.from({length:2*r+1},(_,k)=>{
                const dy=Math.max(0,Math.abs(k-r)-.5);
                return Math.ceil(Math.sqrt((r-.5)**2-dy**2)+.5);
            }) : undefined;
            const reach=Math.min(n,Math.ceil(Math.min(60,best-penalty)/unit));
            for(let j=Math.max(r,cy-reach);j<=Math.min(n-1-r,cy+reach);j++) {
                for(let i=Math.max(r,cx-reach);i<=Math.min(n-1-r,cx+reach);i++) {
                    if(dry(i,j,r,r) && (!chords || dry(i,j,0,0) || chords.some((dx,k)=>dry(i,j+k-r,dx,0)))) continue;
                    const p={x:x+(i+.5)*unit,y:y+(j+.5)*unit,width:span};
                    const score=penalty+Math.hypot(p.x-target.x,p.y-target.y);
                    if(score-penalty>60 || score>=best || occupied.some(b=>Math.hypot(p.x-b.x,p.y-b.y)<(b.width+span)/2)) continue;
                    if(roadClearance(t,p)<=clearance(t,tour,span,site[1]!=='barge' && span<7)) continue;
                    boats.set(site,p);
                    best=score;
                }
            }
        }
    }
    return boats;
}
export function moorings(t:Track):Berths|undefined {
    return berths.get(t);
}
/** A restart keeps the painted coast but creates a new Track. */
export function keepMoorings(from:Track,to:Track):void {
    const boats=berths.get(from);
    if(boats) berths.set(to,boats);
}
