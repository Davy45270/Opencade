import { autumnEnds, canopy, fogHeight } from './clairiere-view';
import { pairPosition, mossBed, groundCover, gardenView, mistSky, mistPoint, sprays } from './brumes-view';
import { jets, parterres } from './jardin-view';
import { lifting, needsPier, port } from './tesselles-view';
import { waterAt } from './harbour';
import { balloons, waterfront } from './spis-view';
import { quayside, sailing } from './regate-view';
import { clearings, hedges } from './bocage-view';
import { chestnuts, herdPosition, understory } from './mountain-view';
import { vineRows, trellis, terracesAlong } from './vineyard-view';
import { reedBeds, willows } from './marsh-view';
import { flightPath, spinWheel } from './ribbon';
import { pastureSites } from './ribbon-view';
import { tunnels } from './cliff-view';
import { museumSky } from './museum';
import { lavenderSky } from './lavender';
import { alpineSky } from './alpine-view';
import { riverSky } from './rain-view';
import { joinMesa, sandstone } from './gorges-view';
import { canyonSky, canyonSpan, shelves } from './canyon-view';
import { calderaHills } from './caldera-hills';
import { StreetPass } from './street-gl';
import { projectStreet, type Batch } from './street-view';
import { facadeCover, wholeGroup, type ScreenBounds } from './tour-cover';
import { canalPosts } from './canals';
import { moorings } from './coast';
import type Phaser from 'phaser';
import { required } from '../../engines/derapage/access';
import { at, nearest, shortcutAt, type Track } from '../../engines/derapage/track';
import { meadowKey, residentScale, type Atlas } from './meadow-atlas';
import { PANORAMA_OVERLAP, URBAN_MARGIN, crossingOffset, halfWidth, offset, station, layout, lowPainting, type Place, type Tour } from './places';
import { BEHIND, FAR, FOCAL, HEIGHT, HORIZON, projectPoint, type Camera } from './view3d';

type Column={x:number;y:number;h:number;z?:number};
/** Intersect the two offset segments at each bend. Both neighbouring
 * strips use the very same corner, including at the lap boundary. */
function corners(t:Track,side:number,factor:number,kartHalf:number,margin?:number) {
    return t.points.map((p,i)=>{
        const a=required(t.points[(i+t.points.length-1)%t.points.length]);
        const b=required(t.points[(i+1)%t.points.length]);
        const l=Math.hypot(p.x-a.x,p.y-a.y),r=Math.hypot(b.x-p.x,b.y-p.y);
        const nx=(a.y-p.y)/l,ny=(p.x-a.x)/l;
        const x=nx+(p.y-b.y)/r,y=ny+(b.x-p.x)/r;
        // resolveRail tests the centre. The visible contact is one half
        // silhouette farther out. Split width steps at the shared corner.
        const half=halfWidth(t,i);
        const radius=margin!==undefined ?
            (half+halfWidth(t,(i+t.points.length-1)%t.points.length))/2+margin+kartHalf : factor*half;
        const k=side*radius/(x*nx+y*ny);
        return {x:p.x+x*k,y:p.y+y*k};
    });
}

function alignRail(track:Track,point:{x:number;y:number},margin:number,kartHalf:number) {
    for(let step=0;step<24;step++) {
        const edge=nearest(track,point);
        const radius=halfWidth(track,edge.index)+margin+kartHalf;
        if(Math.abs(radius-edge.distance)<.005) break;
        const ratio=radius/edge.distance;
        point.x=edge.x+(point.x-edge.x)*ratio;
        point.y=edge.y+(point.y-edge.y)*ratio;
    }
}

type Sample={x:number;y:number;s:number;u:number;joint:boolean;opening?:boolean;rise?:number;post?:boolean;rope?:number};
type LandingPoint={x:number;y:number;dx:number;dy:number;reach?:number};
type Strip={
    period:number;side:number;page:string;name:string;columns:Sample[];
    rise?:number;gate?:boolean;radius?:number;landing?:LandingPoint[];endCap?:boolean;
};
const LANDING_WIDTH=8;
const POST_HEIGHT=3.05;
const KNOT_HEIGHT=POST_HEIGHT*.82;

// The nearest segment changes at different stations on opposite banks.
// Split there once, when caching the mesh, sharing the exact same endpoint.
function splitStrips(track:Track,strip:Strip,out:Strip[],margin:number,kartHalf:number,open='herbe') {
    const wallAt=(point:Sample)=>required(track.walls[nearest(track,point).index]);
    let first=required(strip.columns[0]),wall=wallAt(first),run=[first];
    function flush() {
        const span=required(run.at(-1)).u-first.u;
        if(span<1e-8) return;
        const start=first.u;
        for(const p of run) p.u=(p.u-start)/span;
        out.push(wall ? {...strip,columns:run} : {...strip,page:'piste',name:open,columns:run});
    }
    for(const next of strip.columns.slice(1)) {
        const state=wallAt(next);
        if(state!==wall) {
            const a=required(run.at(-1)),b=next;
            const prev=nearest(track,a),after=nearest(track,b);
            const radius=strip.side*(halfWidth(track,wall ? prev.index : after.index)+margin+kartHalf);
            const corner=required(track.points[after.index]);
            // Inside a bend the boundary is the bisector of the two edges.
            // Outside, both segments own the circular cap. nearest breaks
            // that tie by index until the higher segment's perpendicular.
            const inside=strip.side*(prev.nx*after.ny-prev.ny*after.nx)>0;
            const cap=prev.index>after.index ? prev : after;
            const dot=1+prev.nx*after.nx+prev.ny*after.ny;
            let x=corner.x+radius*(inside ? (prev.nx+after.nx)/dot : cap.nx);
            let y=corner.y+radius*(inside ? (prev.ny+after.ny)/dot : cap.ny);
            if(after.index-prev.index>1 && track.circuit.name==='Les Trois replis') {
                const fold=innerCorner(track,margin+kartHalf);
                x=fold.x; y=fold.y;
            }
            if(after.index-prev.index>1 && track.circuit.name==='Le Petit guidon') {
                const fold=switchback(track,margin+kartHalf);
                x=fold.x; y=fold.y;
            }
            if((track.circuit.name==='Le Ruban plié' && after.index-prev.index>1) ||
                (track.circuit.name==='Le Triangle arrondi' && Math.abs(after.index-prev.index)>1)) {
                // Both normals fold inside the dairy turn. Find the change
                // of collision state on the surviving chord itself.
                let lo=0,hi=1;
                for(let j=0;j<40;j++) {
                    const mid=(lo+hi)/2;
                    x=a.x+mid*(b.x-a.x);
                    y=a.y+mid*(b.y-a.y);
                    if(wallAt({...a,x,y})===wall) lo=mid;
                    else hi=mid;
                }
            }
            const dx=b.x-a.x,dy=b.y-a.y;
            const f=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)));
            const joint={x,y,...(a.rise!==undefined && b.rise!==undefined ? {rise:a.rise+f*(b.rise-a.rise)} : {}),s:a.s+(b.s-a.s)*f,u:a.u+(b.u-a.u)*f,joint:true};
            // Avoid nearly radial slivers at width steps. At the exact
            // boundary use the fence side of the floating-point tie.
            const fence=wall ? prev : after;
            const sign=wall ? -1 : 1;
            for(let step=1e-12;!wallAt(joint) && step<1e-5;step*=10) {
                joint.x=x+sign*step*fence.ny;
                joint.y=y-sign*step*fence.nx;
            }
            const near=(p:Sample)=>Math.abs((p.x-x)*cap.ny-(p.y-y)*cap.nx)<.08;
            if(joint.u-a.u<1e-9 || (run.length>1 && near(a))) run.pop();
            run.push({...joint});
            flush();
            first=joint;
            run=[first];
            wall=state;
            if(next.u-joint.u<1e-9 || (next!==strip.columns.at(-1) && near(next))) continue;
        }
        run.push(next);
    }
    flush();
}

// Two distant sections meet on the inside of this turn. Intersect
// the incoming and outgoing offsets on the closed side of the tie.
function switchback(track:Track,margin:number) {
    const a=required(track.points[45]),b=required(track.points[46]);
    const d=Math.hypot(b.x-a.x,b.y-a.y),dx=(b.x-a.x)/d,dy=(b.y-a.y)/d;
    let owner=49,tip=a;
    for(let i=0;i<3;i++) {
        const radius=halfWidth(track,owner)+margin;
        const sample=(t:number)=>({x:a.x+dx*t-dy*radius,y:a.y+dy*t+dx*radius});
        let lo=-4,hi=6;
        for(let j=0;j<45;j++) {
            const mid=(lo+hi)/2;
            if(nearest(track,sample(mid)).index>=48) hi=mid;
            else lo=mid;
        }
        tip=sample(hi);
        owner=nearest(track,tip).index;
    }
    return tip;
}

// The orchard hairpin closes against the incoming open verge. Follow
// the last fenced segment back to the point where it loses ownership.
function innerCorner(track:Track,margin:number) {
    const a=required(track.points[53]),b=required(track.points[54]);
    const dx=b.x-a.x,dy=b.y-a.y,r=(halfWidth(track,53)+margin)/Math.hypot(dx,dy);
    const sample=(u:number)=>({x:a.x+dx*u-dy*r,y:a.y+dy*u+dx*r});
    let lo=-2,hi=1;
    for(let i=0;i<42;i++) {
        const mid=(lo+hi)/2;
        if(nearest(track,sample(mid)).index<53) lo=mid;
        else hi=mid;
    }
    return sample(hi);
}

export function ribbons(track:Track,tour:Tour,kartHalf=2,portrait=false) {
    const strips:Strip[]=[];
    const margin=track.circuit.theme.urban ? URBAN_MARGIN : tour.border?.margin;
    for(const side of [-1,1]) {
        const points=corners(track,side,tour.border?.offset ?? 1.108,kartHalf,margin);
        if(tour.folder==='tesselles' && side===1 && kartHalf>3) {
            // At the finish the inner normals reverse. Sample the chord
            // across the turn before snapping it to the collision envelope.
            const a=required(points[94]),b=required(points[2]);
            for(let j=1;j<4;j++) points[(94+j)%96]={x:a.x+(b.x-a.x)*j/4,y:a.y+(b.y-a.y)*j/4};
        }
        if(tour.sand==='lavender' && side===1) {
            const tip=innerCorner(track,kartHalf+3);
            for(let j=47;j<54;j++) {
                const p=required(points[j<50 ? 46 : 54]),t=Math.abs(j-50)/4;
                points[j]={x:tip.x+(p.x-tip.x)*t,y:tip.y+(p.y-tip.y)*t};
            }
        }
        if(tour.sand==='gorges' && side===1) {
            // The inner offset reverses at the switchback. Span the loop
            // once and project its samples onto the two surviving banks.
            const a=required(points[44]),b=required(points[51]),tip=switchback(track,kartHalf+3);
            for(let j=1;j<7;j++) {
                const p=j<4 ? a : b,t=j<4 ? j/3.5 : (7-j)/3.5;
                points[44+j]={x:p.x+(tip.x-p.x)*t,y:p.y+(tip.y-p.y)*t};
            }
        }
        for(const [i,place] of tour.places.entries()) {
            const end=tour.places[i+1]?.start ?? points.length;
            const order=required(place.borders[side<0 ? 0 : 1]);
            const lengths=[0];
            for(let j=place.start;j<end;j++) {
                const a=required(points[j]),b=required(points[(j+1)%points.length]);
                lengths.push(required(lengths[lengths.length-1])+Math.hypot(b.x-a.x,b.y-a.y));
            }
            // Fit whole periods on each bank. A different pitch and order
            // keep the two sides out of phase without cutting a tile.
            const length=required(lengths[lengths.length-1]);
            const pitch=place.pitch?.[portrait ? 0 : 1] ?? (tour.sand ? (side<0 ? 11 : 12) : side<0 ? 9 : 11);
            const count=Math.max(1,Math.round(length/pitch));
            const period=length/count;
            for(let k=0;k<count;k++) {
                const columns=[];
                const start=k*period,stop=(k+1)*period;
                for(let j=place.start;j<end;j++) {
                    const lo=required(lengths[j-place.start]),hi=required(lengths[j-place.start+1]);
                    const from=Math.max(start,lo),to=Math.min(stop,hi);
                    if(to-from<1e-8) continue;
                    const a=required(points[j]),b=required(points[(j+1)%points.length]);
                    const n=Math.ceil((to-from)/.56);
                    for(let m:number=columns.length ? 1 : 0;m<=n;m++) {
                        const d=from+(to-from)*m/n,f=(d-lo)/(hi-lo);
                        const point=(tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='cliff') && f>1-1e-10 ? {x:b.x,y:b.y} :
                            {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
                        if(margin!==undefined) {
                            // Round the outside of bends against the same finite
                            // segments used by resolveRail, once per cached mesh.
                            // The inside of a hairpin can overlap several
                            // segments. Follow their outer envelope.
                            alignRail(track,point,margin,kartHalf);
                            if(tour.sand==='museum' || tour.sand==='lavender' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon') {
                                // On the outside of a joint, projection onto either
                                // segment can round to the same vertex. Move off
                                // the tie before fitting the width a second time.
                                const edge=nearest(track,point);
                                if(Math.abs(edge.distance-halfWidth(track,edge.index)-margin-kartHalf)>.005) {
                                    point.x+=edge.ny*.0001;
                                    point.y-=edge.nx*.0001;
                                    alignRail(track,point,margin,kartHalf);
                                }
                            }
                        }
                        const column={...point,s:station(track,j+f),joint:m===n,u:(d-start)/period};
                        if(tour.sand==='bocage') {
                            const i=j+f;
                            const rise=i<45 ? 2.9 : i<48 ? 2.9+1.1*(i-45) : i<50 ? 6.2-.6*(i-48) :
                                i<53 ? 5-4.25*(i-50)/3 : i<=57 ? .75 : 2.9;
                            columns.push({...column,rise});
                        } else columns.push(column);
                    }
                }
                const strip={period,side,page:place.page,name:'bord'+String(order[k%order.length]),columns};
                if((tour.frost || tour.border?.open) && margin!==undefined) splitStrips(track,strip,strips,margin,kartHalf,tour.border?.open);
                else strips.push(strip);
            }
        }
    }
    if((tour.sand==='museum' || tour.sand==='lavender' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon' || tour.sand==='alpine') || tour.sand==='rain' || tour.sand==='canyon' || tour.sand==='gorges') for(const [i,strip] of strips.entries()) {
        if(strip.page==='piste') continue;
        const neighbour=(d:number)=>strips[(i+d+strips.length)%strips.length];
        if(neighbour(-1)?.page==='piste') strip.name='boutG';
        else if(neighbour(1)?.page==='piste') strip.name='boutD';
    }
    // Keep the remaining solid railing on either end of the shortcut.
    if(tour.sand) for(const strip of strips) for(const point of strip.columns) {
        const fork=shortcutAt(track,point);
        if(fork && fork.distance<fork.width+.3) point.opening=true;
    }
    if(tour.sand==='regate' || (tour.autumn || tour.folder==='brumes')) {
        // Survey each continuous open bank once, across panel joints.
        const posts:Sample[]=[];
        let span:Sample[]=[];
        const finish=()=>{
            if(!span.length) return;
            const first=required(span[0]),last=required(span.at(-1));
            first.post=true;
            posts.push(first);
            let start=0;
            for(let j=1;j<span.length;j++) {
                const end=required(span[j]),a=required(span[start]);
                if(j<span.length-1 && (Math.hypot(end.x-a.x,end.y-a.y)<9 ||
                    Math.hypot(end.x-last.x,end.y-last.y)<8)) continue;
                if((tour.autumn && j===span.length-1) || posts.every(p=>Math.hypot(p.x-end.x,p.y-end.y)>=8)) {
                    end.post=true;
                    posts.push(end);
                } else if(j<span.length-1) continue;
                // Both copies of a panel joint use the same height.
                const distance=(q:Sample)=>q.s-a.s+(q.s<a.s-1e-6 ? track.length : 0);
                const length=distance(end);
                for(let k=start;k<=j;k++) {
                    const u=length>0 ? distance(required(span[k]))/length : 0;
                    required(span[k]).rope=KNOT_HEIGHT-3.4*u*(1-u);
                }
                start=j;
            }
            span=[];
        };
        // A bank can straddle the lap seam. Begin at a closed panel so
        // both ends of a run meet masonry, even inside the final hairpin.
        for(const side of [-1,1]) {
            const bank=strips.filter(strip=>strip.side===side);
            // At a folded finish the opening can be traced twice: the
            // first short chord runs back to the very same wall joint.
            const head=required(bank[0]),end=required(head.columns.at(-1));
            if(head.name===tour.border?.open && head.columns.length===2 && bank.slice(1).some(other=>{
                const q=required(other.columns.at(-1));
                return other.name===head.name && Math.hypot(q.x-end.x,q.y-end.y)<1e-6;
            })) {
                bank.shift();
                strips.splice(strips.indexOf(head),1);
            }
            const start=bank.findIndex(strip=>strip.name!==tour.border?.open);
            for(const strip of [...bank.slice(start),...bank.slice(0,start)]) {
                if(strip.name!==tour.border?.open) {
                    finish();
                    continue;
                }
                span.push(...strip.columns);
                strip.landing=strip.columns.map(p=>{
                    const e=nearest(track,p);
                    const dx=(e.x-p.x)/e.distance,dy=(e.y-p.y)/e.distance;
                    return {x:p.x-dx,y:p.y-dy,dx,dy,reach:tour.folder==='tesselles' ? 2 : 2.92};
                });
            }
            finish();
        }
    }
    return strips;
}
// Keep only geometry and normalized texture coordinates, never a texture.
// Both poses of an animated crowd occupy exactly the same world rectangle.
function cuts(atlas:Atlas,name:string,small:boolean,rows:boolean) {
    const {frame:f,boxes,anchor=.5}=required(atlas.frames[name]),{w,h}=atlas.meta.size;
    // Keep the outside contour but group neighbouring runs on small props.
    // The alpha channel still cuts out the holes between them.
    // Row-packed masks can restart to the left of the previous run.
    // Extending only its right edge would drop the start of the new row.
    const groups:[number,number,number,number][]=[];
    for(const [x,y,r,d] of boxes ?? [[0,0,f.w,f.h] as const]) {
        const last=groups.at(-1);
        if(last && !rows && x>=last[0] && r-last[0]<=f.w/(small ? 10 : 20)) {
            last[1]=Math.min(y,last[1]);
            last[2]=Math.max(r,last[2]);
            last[3]=Math.max(d,last[3]);
        } else groups.push([x,y,r,d]);
    }
    return groups.map(([a,b,c,d])=>({
        l:a/f.w-anchor,r:c/f.w-anchor,t:b/f.h-1,b:d/f.h-1,
        u:(f.x+.5+a*(f.w-1)/f.w)/w,v:(f.y+.5+b*(f.h-1)/f.h)/h,
        U:(f.x+.5+c*(f.w-1)/f.w)/w,V:(f.y+.5+d*(f.h-1)/f.h)/h,
    }));
}
function paintings(track:Track,tour:Tour,place:Place,atlas:Atlas,portrait:boolean) {
    const swaps=portrait ? tour.portraitProps : undefined;
    const sites=layout(track,tour),boats=moorings(track);
    const list=[],masks=new Map<string,ReturnType<typeof cuts>>();
    function runs(name:string,width:number) {
        const small=width<15,key=small ? name+'-small' : name;
        let mask=masks.get(key);
        if(!mask) masks.set(key,mask=cuts(atlas,name,small,tour.sand==='gorges' && place.page==='lieu2'));
        return mask;
    }
    // A replacement borrows paint from a resident sheet, keeping the
    // original foot and swept disc. Group by the sheet actually drawn.
    const props=place.left.concat(place.right).filter(site=>!swaps?.has(site));
    if(swaps) for(const [site,[page]] of swaps) if(page===place.page) props.push(site);
    const pasture=tour.sand==='vineyard' ? vineRows(track,tour,place.page) : tour.sand==='ribbon' ? pastureSites(track,tour,place.page) :
        tour.sand==='marsh' ? reedBeds(track,tour,place.page) : undefined;
    if(pasture) props.push(...pasture.keys());
    const hills=!portrait && tour.folder==='caldeira' ? calderaHills(track,tour).get(place.page) : undefined;
    if(hills) props.push(...hills.keys());
    // Several old outcrops converge on the same foot in tight bends.
    const rocks:{name:string;x:number;y:number}[]=[];
    for(const site of props) {
        const index=site[0],name=swaps?.get(site)?.[1] ?? site[1];
        const boat=boats?.get(site),foot=sites.get(site);
        // The narrow lens looks further down the inlet. Anchor the
        // swan beyond the near reeds for the entire portrait approach.
        const swan=portrait && tour.sand==='marsh' && name==='cygne' && foot ?
            {...foot,...offset(track,station(track,20.8),-51)} : undefined;
        const rooster=tour.sand==='vineyard' && name==='coq' && foot ?
            {...foot,...offset(track,station(track,portrait ? 15.4 : 14),portrait ? -31 : -38),width:portrait ? 32 : foot.width} : undefined;
        // The cats need a little more setback to show over the stone parapet.
        const troupe=tour.sand==='vineyard' && foot && place.crowd.includes(name) && !name.startsWith('anons') ?
            {...foot,...offset(track,foot.along,Math.sign(foot.lateral)*(halfWidth(track,index)+(name==='chats' ? 9.5 : 7.6)))} : undefined;
        const hollow=tour.sand==='mountain' && !portrait && name==='doyen' && foot ?
            {...foot,...offset(track,station(track,67),28),width:38} : undefined;
        const herd=(tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' && index<76) && foot && place.crowd.includes(name) ?
            {...foot,...((tour.autumn || tour.folder==='brumes') && name===place.crowd[0] ? pairPosition : herdPosition)(track,index,foot.lateral)} : undefined;
        const landmark=tour.sand==='bocage' && !portrait && foot && tour.landmarks?.includes(name) ?
            {...foot,...offset(track,foot.along,Math.sign(foot.lateral)*Math.max(31,Math.abs(foot.lateral)*halfWidth(track,index)*.8)),width:26} : undefined;
        const slipway=tour.sand==='regate' && name==='carenage' && foot ?
            {...foot,...offset(track,station(track,72),31),width:portrait ? 26 : 34} : undefined;
        const guests=(tour.folder==='tesselles' || (tour.autumn || tour.folder==='brumes')) && name.endsWith('B') && foot && place.crowd.includes(name) ?
            {...foot,...offset(track,foot.along,(place.left.includes(site) ? -1 : 1)*(halfWidth(track,index)+10.5))} : undefined;
        const world=guests ?? slipway ?? landmark ?? herd ?? hollow ?? troupe ?? boat ?? rooster ?? swan ?? foot ?? hills?.get(site) ?? pasture?.get(site);
        if(!world) continue;
        if(hills && foot && tour.relief?.includes(name)) {
            if(rocks.some(p=>p.name===name && Math.hypot(p.x-world.x,p.y-world.y)<4)) continue;
            rocks.push({name,x:world.x,y:world.y});
        }
        const people=place.crowd.includes(name),animated=people || name===place.animated,pose=animated ? name+'1' : name;
        if(!atlas.frames[pose]) continue;
        const f=atlas.frames[pose].frame;
        const mirror=tour.sand && /T[0-5]$/.test(name) && Math.floor(index*10)%2===0;
        const stretch=tour.sand ? 1 : hills?.has(site) && !tour.relief?.includes(name) ? 1 : tour.stretch?.[name] ?? (tour.facades && tour.landmarks?.includes(name) ? 1.65 :
            tour.facades?.includes(name) ? 1.06 : 1);
        const grass=((tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh') && !!pasture?.has(site)) || tour.sand==='ribbon' && (name.startsWith('touffe') || name==='avoine' || name==='prairieVerte');
        const low=pasture?.get(site)?.low ?? ( tour.sand==='museum' && name==='jet' ? false : boat ? name!=='barge' && world.width<7 : !hills?.has(site) && lowPainting(tour,site));
        // The small volcanic outcrops must pass below the bottom row at depth two.
        const lowHeight=((tour.sand==='museum' || tour.sand==='lavender' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon' || tour.sand==='alpine') || tour.sand==='rain' || tour.sand==='canyon' || tour.sand==='gorges') && !portrait ? 6.1 : tour.sand ? (portrait ? 16 : tour.sand==='beach' ? 6.2 : 6.7) : tour.relief?.includes(name) || swaps?.has(site) ? 15.8 : tour.hazards ? 11 : 6;
        const cap=people && (tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon') ? (portrait ? 10 : 6.1) : people && tour.sand==='museum' ? (portrait ? 8.6 : 6.1) : people && ((tour.sand==='lavender' || tour.sand==='cliff') || tour.sand==='alpine') ? (portrait ? 7.8 : 6) : people ? (tour.sand==='canyon' || tour.sand==='gorges' ? 5.95 : tour.canals ? 4 : tour.facades ? 4.8 : 6) :
            name==='lampe' && tour.sand!=='rain' ? ((tour.sand==='museum' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon') && !portrait ? 6.1 : 8) : low && tour.camera ? lowHeight/stretch : Infinity;
        const ridge=tour.sand==='gorges' && (name==='crete' || name.startsWith('dune') || name==='gres');
        const size=tour.sand==='regate' && name==='carenage' ? (portrait ? 1 : .4) : tour.sand==='bocage' && tour.landmarks?.includes(name) ? 1 : tour.sand==='marsh' && (name==='barque' || name==='plate' || name==='ponton') ? 1.38 :
            (tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh') && people ? 1.94 : tour.sand==='marsh' && name==='cygne' ? 1 :
            tour.sand==='ribbon' && people ? 1.65 : tour.sand==='museum' && tour.landmarks?.includes(name) ?
            (name==='jet' || name==='cascade' || portrait ? 1 : .35) :
            (tour.sand==='lavender' || tour.sand==='cliff') && people ? 1.24 : (tour.sand==='lavender' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon') && tour.landmarks?.includes(name) ? (portrait ? 1 : .35) :
            tour.sand==='alpine' && people ? 1.32 : tour.sand==='alpine' && name===place.animated ? 1 :
            tour.sand==='alpine' && tour.landmarks?.includes(name) ? (portrait ? 1.09 : .45) : ridge ? 1 : tour.sand && !portrait && !low && tour.landmarks?.includes(name) ? .45 :
            tour.sand==='gorges' && !portrait && !low && !people ? .85 : 1;
        let width=Math.min(size*world.width*(name==='gondole' ? .92 : 1),cap*f.w/f.h);
        // Fit the painted resolution on both reference screens once,
        // along every straight section of the centre line.
        // The town crowds use the same per-frame uniform cap as the
        // stalls. A remote hairpin must not shrink them for the whole lap.
        const pixels=(tour.sand==='museum' || tour.sand==='lavender' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon' || tour.sand==='alpine') || tour.sand==='rain' || tour.sand==='gorges' || tour.sand==='canyon' || tour.sand==='fair' || tour.sand==='beach' || (tour.sand && !people) ? Infinity : people ? 89*f.w/f.h : tour.landmarks?.includes(name) ? Infinity : 2*(f.w-1)/stretch;
        if(Number.isFinite(pixels)) for(const [j,a] of track.points.entries()) {
            const b=required(track.points[(j+1)%track.points.length]);
            const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
            const side=Math.abs((world.y-a.y)*dx-(world.x-a.x)*dy)/len;
            const distance=((world.x-a.x)*dx+(world.y-a.y)*dy)/len;
            for(const portrait of [true,false]) {
                const focal=portrait ? 390*(tour.camera?.portrait ?? .26) : (tour.camera?.focal ?? 238)*390/640;
                const z=distance+(portrait ? tour.camera?.behind ?? 10 : tour.camera?.landscapeBehind ?? 10);
                const depth=Math.max(2,z-len,(side-width/2)*2*focal/(portrait ? 390 : 844));
                if(depth<=z) {
                    // A narrower billboard exits by the side earlier. Solve
                    // width*focal = pixels*depth at that contact.
                    const limit=Math.max(pixels*Math.max(2,z-len)/focal,2*side*pixels/((portrait ? 390 : 844)+pixels));
                    width=Math.min(width,limit);
                }
            }
        }

        list.push({world,f,index,pose,boat,grass,width,height:width*f.h/f.w*stretch,
            lift:tour.coast?.birds.includes(name) ? 36 : tour.hazards && people ? tour.border?.height ?? 0 : 0,
            first:mirror ? runs(pose,width).map(box=>({...box,l:-box.r,r:-box.l,u:box.U,U:box.u})) : runs(pose,width),mirror,second:animated ? runs(name+'2',width) : undefined});
    }
    return list;
}
const pages=new WeakMap<Track,WeakMap<Atlas,ReturnType<typeof paintings>>>();
const portraitPages=new WeakMap<Track,WeakMap<Atlas,ReturnType<typeof paintings>>>();
export function billboards(track:Track,tour:Tour,place:Place,atlas:Atlas,portrait=false) {
    const bank=portrait && (tour.sand || tour.portraitProps || tour.folder==='caldeira') ? portraitPages : pages;
    let cache=bank.get(track);
    if(!cache) bank.set(track,cache=new WeakMap());
    let list=cache.get(atlas);
    if(!list) cache.set(atlas,list=paintings(track,tour,place,atlas,portrait));
    return list;
}

const cached=new WeakMap<Track,{half:number;portrait:boolean;strips:ReturnType<typeof ribbons>}>();
/** Outer foot of an arch turned towards the camera, at most ARCH_TURN away from its true line across the road.
 * Any further, in a tight bend, a foot would slide onto the tarmac. */
export const ARCH_TURN=.5;
/** Share of the skew taken away: the rest lets two arches cross in depth column by column, never at once. */
export const ARCH_FACING=.85;
export function facingPost(origin:{x:number;y:number},planted:{x:number;y:number},angle:number) {
    const dx=planted.x-origin.x,dy=planted.y-origin.y;
    // Angle left between the painting's line and the camera's own horizontal.
    let skew=Math.atan2(dy,dx)-angle-Math.PI/2;
    skew-=Math.PI*Math.round(skew/Math.PI);
    const turn=-Math.max(-ARCH_TURN,Math.min(ARCH_TURN,ARCH_FACING*skew)),c=Math.cos(turn),s=Math.sin(turn);
    return {x:origin.x+(dx*c-dy*s)/c,y:origin.y+(dx*s+dy*c)/c};
}
// Lay the landing flat behind the step. Split each board at its projected
// corners so the depth pass can keep its vertical pairs of vertices.
function landing(ends:LandingPoint[],camera:Camera,b:Batch,sheet:Atlas,left:number,right:number,zoom:number,material='bois',shift=0) {
    const f=required(sheet.frames[material]).frame,{w,h}=sheet.meta.size;
    const depth:number[]=[];
    b.floorDepths=depth;
    const cos=Math.cos(camera.angle),sin=Math.sin(camera.angle);
    const near=HEIGHT*FOCAL/(640-HORIZON);
    function corner(p:LandingPoint,d:number) {
        const x=p.x+p.dx*d-camera.x,y=p.y+p.dy*d-camera.y;
        const z=BEHIND+x*cos+y*sin;
        return {x:(y*cos-x*sin)*FOCAL+shift*z,z};
    }
    type Vertex={x:number;z:number;u:number;v:number};
    function mix(a:Vertex,c:Vertex,t:number) {
        return {x:a.x+(c.x-a.x)*t,z:a.z+(c.z-a.z)*t,u:a.u+(c.u-a.u)*t,v:a.v+(c.v-a.v)*t};
    }
    function tile(points:Vertex[]) {
        if(points.every(p=>p.z<near) || points.every(p=>p.x<(left-180)*p.z) || points.every(p=>p.x>(right-180)*p.z)) return;
        const polygon=[];
        let last=required(points.at(-1));
        for(const p of points) {
            if((p.z>=near)!==(last.z>=near)) polygon.push(mix(last,p,(near-last.z)/(p.z-last.z)));
            if(p.z>=near) polygon.push(p);
            last=p;
        }
        const xs=polygon.map(p=>180+p.x/p.z);
        const cuts=xs.slice().sort((a,c)=>a-c);
        for(let i=1;i<cuts.length;i++) {
            const l=Math.max(left,required(cuts[i-1])),r=Math.min(right,required(cuts[i]));
            if(r-l<1e-7) continue;
            const pairs=[];
            for(const [j,a] of polygon.entries()) {
                const k=(j+1)%polygon.length,c=required(polygon[k]);
                const x=required(xs[j]),X=required(xs[k]);
                if(Math.min(x,X)>l || Math.max(x,X)<r) continue;
                const at=(s:number)=>mix(a,c,(s-x)*a.z/((X-s)*c.z+(s-x)*a.z));
                pairs.push([at(l),at(r)] as const);
            }
            if(pairs.length!==2) continue;
            pairs.sort(([a,c],[d,e])=>d.z+e.z-a.z-c.z);
            const n=b.vertices.length/4;
            for(const side of [0,1] as const) for(const pair of pairs) {
                const {z,u,v}=pair[side];
                b.vertices.push(side ? r : l,HORIZON+HEIGHT*FOCAL/z,(f.x+.5+u*(f.w-1))/w,(f.y+.5+v*(f.h-1))/h);
                depth.push(z);
            }
            b.indices.push(n,n+1,n+2,0,n+1,n+2,n+3,0);
        }
    }
    // At the lower corners of the viewport a unit of ground has
    // its greatest projected length. Keep both tile axes below double.
    const distance=ends[0]?.reach===undefined ? near : Math.max(near,
        Math.min(...ends.flatMap(p=>[corner(p,0).z,corner(p,p.reach ?? 0).z])));
    const pixels=zoom*Math.hypot(FOCAL,right-180,640-HORIZON)/distance;
    const size=Math.min(ends[0]?.reach===undefined ? 4 : 9,1.98*(f.w-1)/pixels);
    const across=Math.min(9,1.98*(f.h-1)/pixels);
    const apron=ends[0]?.reach ?? LANDING_WIDTH;
    const rows=material==='ligne' || material==='grille' ? Math.ceil(Math.max(...ends.map(p=>p.reach ?? 0))/across) : Math.ceil((ends[0]?.reach===undefined ? apron : material==='galets' ? 7 : 28)/(ends[0]?.reach===undefined ? size : across));
    for(let i=1;i<ends.length;i++) {
        const a=required(ends[i-1]),c=required(ends[i]);
        const l=corner(a,0),r=corner(c,0),L=corner(a,a.reach ?? apron),R=corner(c,c.reach ?? apron);
        if(Math.max(l.z,r.z,L.z,R.z)<near || [l,r,L,R].every(p=>p.x<(left-180)*p.z) ||
            [l,r,L,R].every(p=>p.x>(right-180)*p.z)) continue;
        const count=Math.ceil(Math.max(Math.hypot((l.x-r.x)/FOCAL,l.z-r.z),Math.hypot((L.x-R.x)/FOCAL,L.z-R.z))/size);
        for(let row=0;row<rows;row++) for(let j=0;j<count;j++) {
            const point=(u:number,v:number)=>{
                const t=(row+v)/rows;
                const s=(j+u)/count;
                const x=(l.x*(1-t)+L.x*t)*(1-s)+(r.x*(1-t)+R.x*t)*s;
                const z=(l.z*(1-t)+L.z*t)*(1-s)+(r.z*(1-t)+R.z*t)*s;
                return {x,z,u,v};
            };
            tile([point(0,0),point(1,0),point(1,1),point(0,1)]);
        }
    }
}

export function tourBatches(track:Track,tour:Tour,sheets:Map<string,Atlas>,camera:Camera,along:number,width:number,frame:number,reduced:boolean,zoom=1,kartHalf=2,hudBottom=width<640 ? 40 : 82,jetLevels?:ReadonlyMap<number,number>) {
    const left=180-width/2,right=left+width;
    const perspective=Boolean(tour.plans || tour.courtyards);
    const batches:Batch[]=[];
    // The narrower lens keeps more of the verges visible at wheel height.
    const scale=Math.max(1,Math.min(1.69,700/width));
    function batch(page:string,depth:number) {
        const b:Batch={page,vertices:[],indices:[],depth};
        batches.push(b);
        return b;
    }
    function painter(b:Batch,name:string) {
        const data=required(sheets.get(b.page)),{w,h}=data.meta.size;
        const {frame:f,boxes,top:profile}=required(data.frames[name]);
        function quad(a:Column,c:Column,u:number,v:number,top=0,bottom=1,textureTop=top,textureBottom=bottom) {
            if(Math.max(a.x,c.x)<left || Math.min(a.x,c.x)>right ||
                Math.min(a.y-a.h*(1-top),c.y-c.h*(1-top))>640 || Math.max(a.y-a.h*(1-bottom),c.y-c.h*(1-bottom))<0) return;
            const i=b.vertices.length/4;
            const x=(f.x+.5+u*(f.w-1))/w,r=(f.x+.5+v*(f.w-1))/w;
            const y=(f.y+.5)/h,span=(f.h-1)/h,t=y+span*textureTop,d=y+span*textureBottom;
            b.vertices.push(a.x,a.y-a.h*(1-top),x,t,a.x,a.y-a.h*(1-bottom),x,d,
                c.x,c.y-c.h*(1-top),r,t,c.x,c.y-c.h*(1-bottom),r,d);
            b.indices.push(i,i+1,i+2,0,i+1,i+2,i+3,0);
            // An oblique arch crosses the depth of its neighbours column by
            // column, never all at once at the depth of its centre.
            if(a.z!==undefined && c.z!==undefined) (b.edgeDepths ??= []).push(a.z,c.z);
        }
        // The atlas stores only the occupied vertical runs of each slice.
        function cut(column:(u:number)=>Column|null,lintel?:number) {
            const start=.55,end=.77;
            const post=tour.canals && canalPosts[name];
            // Keep the same number of lattice sections across each post.
            const repeats=(u:number)=>Math.ceil(Math.max(0,(column(u)?.h ?? 0)/required(lintel)-1)/(2*(end-start)));
            const steel=name==='signal' && lintel!==undefined;
            const leftPost=steel ? repeats(.06) : 0,rightPost=steel ? repeats(.94) : 0;
            // Adjacent slices share their edges. Project each arch column
            // only once even when the alpha mask splits it into several runs.
            const projected=lintel===undefined ? undefined : new Array<Column|null>(f.w+1);
            for(const [x,y,r,bottom] of boxes ?? [[0,0,f.w,f.h]]) {
                // Keep the finials and the hanging fabric between them.
                const d=post && (x<40 || r>f.w-40) ? Math.min(31,bottom) : bottom;
                if(d<=y) continue;
                const u=x/f.w,v=r/f.w;
                const a=projected ? projected[x] ??= column(u) : column(u);
                const c=projected ? projected[r] ??= column(v) : column(v);
                if(!a || !c) continue;
                if(lintel===undefined) {
                    quad(a,c,u,v,y/f.h,d/f.h);
                    continue;
                }
                // Keep one continuous crossbeam. Only the posts below
                // the beam extend as the camera passes underneath it.
                const split=.45;
                function upper(p:Column):Column {
                    const h=Math.min(p.h,required(lintel));
                    const y=p.y-(p.h-h);
                    return {...p,y,h};
                }
                function lower(p:Column,q:Column):Column {
                    return {...p,h:q.h+(p.y-q.y)/(1-split)};
                }
                const l=upper(a),rgt=upper(c);
                if(y<f.h*split) quad(l,rgt,u,v,y/f.h,Math.min(split,d/f.h));
                if(d<=f.h*split) continue;
                const extra=u<.5 ? leftPost : rightPost;
                if(!extra) {
                    quad(lower(a,l),lower(c,rgt),u,v,Math.max(split,y/f.h),d/f.h);
                    continue;
                }
                // Extend the steel lattice, keeping the stone footing and
                // the joints at their original resolution. Mirror alternate
                // lengths so the struts meet even on an oblique approach.
                if(y<f.h*start) quad(l,rgt,u,v,Math.max(split,y/f.h),Math.min(start,d/f.h));
                if(d>f.h*end) quad({...a,h:l.h},{...c,h:rgt.h},u,v,Math.max(end,y/f.h),d/f.h);
                if(d<=f.h*start || y>=f.h*end) continue;
                const count=1+2*extra;
                function section(p:Column,q:Column,i:number) {
                    const h=(p.h-q.h+q.h*(end-start))/(count*(end-start));
                    return {...p,y:q.y-q.h*(1-start)+h*(1-start+i*(end-start)),h};
                }
                for(let i=0;i<count;i++) {
                    const from=Math.max(start,y/f.h),to=Math.min(end,d/f.h);
                    quad(section(a,l,i),section(c,rgt,i),u,v,i%2 ? start+end-to : from,i%2 ? start+end-from : to,
                        i%2 ? to : from,i%2 ? from : to);
                }
            }
            if(post && lintel!==undefined) {
                const [sample,x,y,w,h,radius,bands]=post;
                const shaft=painter(b,sample);
                for(const center of [21,f.w-21]) {
                    const a=column((center-radius)/f.w),c=column((center+radius)/f.w);
                    if(!a || !c) continue;
                    // Match the capped lintel height even on a skewed span.
                    for(const p of [a,c]) p.h-=Math.min(p.h,lintel)*30/f.h;
                    quad(a,c,8/f.w,34/f.w,.96,1,23/f.h,30/f.h);
                    shaft.quad(a,c,x/shaft.f.w,(x+w)/shaft.f.w,0,.96,y/shaft.f.h,(y+h)/shaft.f.h);
                    for(const band of bands) quad(a,c,8/f.w,34/f.w,band,band+.022,23/f.h,30/f.h);
                }
            }
        }
        function edge(a:Column,c:Column,u:number,v:number) {
            let top=1;
            if(profile) for(let j=Math.floor(u*(f.w-1));j<=Math.ceil(v*(f.w-1));j++) {
                top=Math.min(top,(profile[j] ?? 0)/f.h);
            }
            const before=b.vertices.length;
            quad(a,c,u,v,profile ? top : 0);
            if(tour.plans && b.vertices.length>before) {
                b.rail=true;
                (b.edgeDepths ??= []).push(HEIGHT*FOCAL/(a.y-HORIZON),HEIGHT*FOCAL/(c.y-HORIZON));
            }
        }
        if(!tour.courtyards && !canyon) return {quad,cut,edge,f};
        // A whole repeat may cross several segments of a bend. Allocate
        // enough texels to the steepest end of each perspective interval,
        // then fit an integer number of repeats between the two joints.
        const kept=data.resident ?? 1;
        const trim=(fair || red || alpine) && b.page!=='piste';
        const material=trim ? (red || alpine ? data.frames['socle'+String(Number(b.page.slice(4))-1)]?.frame : data.frames.bord2?.frame) : sheets.get('piste')?.frames.herbe?.frame;
        const materialScale=trim ? Math.min(Math.floor(w*kept)/w,Math.floor(h*kept)/h) : 1;
        const cap=tour.sand==='jardin' || tour.sand==='regate' ? 1.77 : 1.995;
        const maxWidth=cap*(f.w-1)*Math.floor(w*kept)/(w*zoom);
        const maxHeight=cap*(f.h-1)*Math.floor(h*kept)/(h*zoom);
        let length=0;
        const spans:{a:Column;c:Column;start:number;end:number}[]=[];
        function repeatEdge(a:Column,c:Column,u:number,v:number) {
            const start=length;
            const ratio=perspective ? Math.max((a.y-HORIZON)/(c.y-HORIZON),(c.y-HORIZON)/(a.y-HORIZON)) : 1;
            const limit=Math.max(a.h,c.h)>maxHeight && material ? Math.min(maxWidth,(material.w-1)*cap*materialScale/zoom) : maxWidth;
            // Both the crown and the foot can run obliquely across the screen.
            const dy=Math.max(Math.abs(c.y-a.y),Math.abs((c.y-c.h)-(a.y-a.h)));
            length+=Math.max(v-u,Math.hypot(c.x-a.x,dy)*ratio/limit);
            spans.push({a,c,start,end:length});
        }
        // Preserve the silhouette at the top and the physical contact below.
        // Where the complete fence would be too tall, continue to the ground
        // with paving in town, or the opaque painted band below the bulbs
        // at the fair. The boardwalk texture stays on the ground.
        let base:Batch|undefined;
        function foundation(a:Column,c:Column,start:number,end:number) {
            const {w,h}=(trim ? data : required(sheets.get('piste'))).meta.size;
            const f=required(material);
            if(!base) {
                base=batch(trim ? b.page : 'piste',b.depth);
                base.rail=true;
                base.alpha=b.alpha;
                base.light=trim ? .68 : .76;
            }
            const texture=(f.h-1)*cap*materialScale/zoom;
            const band=texture*(trim ? .72 : 1);
            const rows=Math.ceil(Math.max(a.h,c.h)/band);

            for(let j=0;j<rows;j++) {
                const i=base.vertices.length/4;
                for(const [p,u] of [[a,start],[c,end]] as const) {
                    const y=p.y-j*band,height=Math.max(0,Math.min(band,p.h-j*band));
                    const x=(f.x+.5+u*(f.w-1))/w;
                    base.vertices.push(p.x,y-height,x,(f.y+.5+(f.h-1)*(1-height/texture))/h,
                        p.x,y,x,(f.y+f.h-.5)/h);
                }
                base.indices.push(i,i+1,i+2,0,i+1,i+2,i+3,0);
                if(perspective) (base.edgeDepths ??= []).push(HEIGHT*FOCAL/(a.y-HORIZON),HEIGHT*FOCAL/(c.y-HORIZON));
            }
        }
        function finish(endCap=false) {
            if(!length) return;
            // Keep a narrow painted panel on the return instead of
            // squeezing a complete garland into the thickness of the box.
            const crop=endCap && length<1;
            const factor=crop ? 1 : Math.ceil(length-1e-10)/length;
            const inset=crop ? (1-length)/2 : 0;
            for(const {a,c,start,end} of spans) {
                if(Math.max(a.x,c.x)<left || Math.min(a.x,c.x)>right) continue;
                const from=inset+start*factor,to=inset+end*factor;
                const column=(u:number)=>{
                    const t=(u-from)/(to-from);
                    const r=perspective ? t*(a.y-HORIZON)/((1-t)*(c.y-HORIZON)+t*(a.y-HORIZON)) : t;
                    return {x:a.x+r*(c.x-a.x),y:a.y+r*(c.y-a.y),h:a.h+r*(c.h-a.h)};
                };
                for(let j=Math.floor(from);j<to;j++) {
                    const lo=Math.max(from,j),hi=Math.min(to,j+1);
                    if(hi-lo<1e-10) continue;
                    const l=column(lo),r=column(hi);
                    const z=HEIGHT*FOCAL/(l.y-HORIZON),Z=HEIGHT*FOCAL/(r.y-HORIZON);
                    if(Math.max(l.h,r.h)>maxHeight) {
                        const left={...l,h:Math.max(0,l.h-maxHeight)},right={...r,h:Math.max(0,r.h-maxHeight)};
                        if(Math.min(l.y-left.h,r.y-right.h)<640) foundation(left,right,lo-j,hi-j);
                        l.y-=left.h;
                        r.y-=right.h;
                        l.h=Math.min(maxHeight,l.h);
                        r.h=Math.min(maxHeight,r.h);
                    }
                    let top=1;
                    if(profile) for(let k=Math.floor((lo-j)*(f.w-1));k<=Math.ceil((hi-j)*(f.w-1));k++) {
                        top=Math.min(top,(profile[k] ?? 0)/f.h);
                    }
                    const before=b.vertices.length;
                    quad(l,r,lo-j,hi-j,profile ? top : 0);
                    if(b.vertices.length>before) {
                        b.rail=true;
                        if(perspective) (b.edgeDepths ??= []).push(z,Z);
                    }
                }
            }
        }
        return {quad,cut,edge:repeatEdge,finish,f};
    }
    // The canyon fills the frame behind the ground shader (depth .5).
    const garden=tour.sand==='jardin',mist=(tour.autumn || tour.folder==='brumes');
    const pointOnLap=mist ? mistPoint(track,along) : 0;
    const sunset=tour.folder==='spis',mosaic=tour.folder==='tesselles';
    const regatta=tour.sand==='regate',bocage=tour.sand==='bocage',mountain=tour.sand==='mountain',vineyard=garden || regatta || bocage || mountain || tour.sand==='vineyard',marsh=tour.sand==='marsh',museum=tour.sand==='museum',lavender=tour.sand==='lavender',cliff=tour.sand==='cliff',ribbon=tour.sand==='ribbon',terraces=museum || lavender || cliff || vineyard || marsh || ribbon,alpine=terraces || tour.sand==='alpine',wet=tour.sand==='rain',red=tour.sand==='gorges',canyon=alpine || wet || red || tour.sand==='canyon';
    const sky=batch('piste',canyon ? .1 : 1.5);
    const portrait=width<640;
    const shore=tour.sand==='beach',fair=tour.sand==='fair';
    const background=shore && along>=station(track,39) && along<station(track,94) ?
        along<station(track,56) ? 'jardin' : 'large' : '';
    const skyName=portrait && !red && !alpine ? 'ciel'+background : (background || 'panorama');
    const skyPaint=painter(sky,skyName);
    const gorge=mist ? mistSky(width,zoom) : museum || cliff || vineyard || marsh || ribbon ? museumSky(width,zoom) : lavender ? lavenderSky(width,zoom) : alpine ? alpineSky(track,along,width,zoom) : wet ? riverSky(width,zoom) : canyon ? canyonSky(width,zoom,red) : undefined;
    const viewSpan=fair ? portrait ? 910 : 980 : Math.max(width,portrait ? 296 : 1200);
    const span=gorge?.span ?? Math.min(2*(skyPaint.f.w-1)/zoom,viewSpan);
    // Two widths per turn against the steering. The pier wraps directly so
    // the wheel never meets its reflection. Other skies meet at mirrored edges.
    const turn=(camera.angle/(2*Math.PI)%1+1)%1;
    // A heading always looks at the same clouds, even across a lap.
    const phase=alpine ? -.095 : red ? .1 : fair ? .19 : 0;
    const start=180-span/2-(turn*(alpine ? 1 : 2)+phase)*span;
    const bottom=regatta ? 309 : bocage || mountain ? Math.min(required(gorge).tall,335) : vineyard || ribbon || marsh ? Math.min(required(gorge).tall,HORIZON+(portrait ? 56 : 80)) : gorge?.bottom ?? HORIZON+PANORAMA_OVERLAP;
    // Keep the proportions of the painting: a wide view crops the top of its sky.
    const waterline=mist ? Math.max(.62,HORIZON/required(gorge).tall)+(bottom-HORIZON)/required(gorge).tall : regatta ? Math.min(1,(309-HORIZON)/required(gorge).tall+.77) : vineyard ? Math.max(bottom/required(gorge).tall,portrait ? .82 : .68) : fair && !portrait ? .805 : 1;
    const tall=gorge?.tall ?? span*skyPaint.f.h/skyPaint.f.w,high=Math.min(bottom,tall*waterline);
    const cropped=waterline-high/tall,gap=bottom-high;
    const copies=fair || canyon ? Math.ceil(width/(2*span))+1 : 1;
    // Cross-fade just the joining cliffs, never reverse the river or clouds.
    const joins:ReturnType<typeof painter>[]=[];
    // Map each ray onto the cylindrical painting. Split exactly at the
    // wrap so interpolation never crosses the whole texture in one triangle.
    if(museum || cliff || vineyard || marsh || ribbon) {
        const heading=turn+(tour.autumn ? .279 : mist ? .671 : garden || sunset || mosaic ? .41 : regatta || bocage || mountain ? .033 : vineyard ? .46 : cliff || marsh || ribbon ? .15 : .545);
        // Beyond the lens's resolution limit continue at the tangent,
        // keeping two physical pixels per painted texel even at the edges.
        const limit=Math.sqrt(Math.max(0,span*FOCAL/(2*Math.PI)-FOCAL*FOCAL));
        const ray=(x:number)=>{
            const dx=x-180-(camera.shift ?? 0),inner=Math.max(-limit,Math.min(limit,dx));
            if(garden) return heading+dx/span;
            if(vineyard) return heading+dx*Math.max(1/span,Math.atan(width/(2*FOCAL))/(Math.PI*width));
            return heading+Math.atan(inner/FOCAL)/(2*Math.PI)+(dx-inner)/span;
        };
        for(let l=left;l<right;) {
            const r=Math.min((cliff || vineyard || marsh || ribbon) && l<180 ? 180 : right,l+12),u=ray(l),v=ray(r),cycle=Math.floor(u);
            const panel=(a:number,b:number,s:number,t:number)=>{
                skyPaint.quad({x:a,y:bottom,h:high},{x:b,y:bottom,h:high},s,t,0,1,cropped,mist || vineyard ? waterline : 1);
            };
            if(v>cycle+1) {
                const x=l+(r-l)*(cycle+1-u)/(v-u);
                panel(l,x,u-cycle,1);
                panel(x,r,0,v-cycle-1);
            } else panel(l,r,u-cycle,v-cycle);
            l=r;
        }
    }
    else for(let i=-copies;i<=3+copies;i++) {
        const x=start+span*i;
        if(x>180+width/2 || x+span<180-width/2) continue;
        if(gorge) {
            const panel=(paint:ReturnType<typeof painter>,l:number,r:number,u:number,v:number)=>{
                paint.quad({x:l,y:bottom,h:high},{x:r,y:bottom,h:high},u,v,0,1,cropped,waterline);
                if(!alpine && !wet && bottom<640) paint.quad({x:l,y:640,h:640-bottom},{x:r,y:640,h:640-bottom},u,v,0,1,1,1-(640-bottom)/tall);
            };
            const {overlap}=gorge;
            panel(skyPaint,x,x+span,0,1-overlap);
            if(!overlap) continue;
            const seam=span*overlap/(1-overlap);
            if(x+seam<left) continue;
            if(red) {
                batches.push(...joinMesa(required(sheets.get('piste')),skyName,x,span,cropped,bottom,tall,overlap));
                continue;
            }
            const steps=24;
            for(let j=0;j<steps;j++) {
                if(!joins[j]) {
                    const layer=batch('piste',.11);
                    layer.alpha=1-(j+.5)/steps;
                    joins[j]=painter(layer,skyName);
                }
                panel(required(joins[j]),x+seam*j/steps,x+seam*(j+1)/steps,
                    1-overlap+overlap*j/steps,1-overlap+overlap*(j+1)/steps);
            }
            continue;
        }
        const u=!fair && i%2 ? 1 : 0,v=1-u;
        skyPaint.quad({x,y:bottom,h:high},{x:x+span,y:bottom,h:high},u,v,0,1,cropped,waterline);
        const band=fair ? .07*tall : gap;
        for(let y=gap,j=0;y>.01;y-=band,j++) {
            const h=Math.min(band,y),base=j%2 ? band/tall : 0;
            skyPaint.quad({x,y,h},{x:x+span,y,h},u,v,0,1,j%2 ? base-h/tall : h/tall,base);
        }
    }
    if(mountain && along>station(track,57) && along<station(track,95)) {
        // The panorama includes the same river at the foot of the valley.
        // Follow its lower slopes into the cut, blending the first rows
        // over the skyline. Keep one stream on the open side of the bend.
        const bearing=turn-.649-Math.round(turn-.649);
        const pan=Math.max(-.035,Math.min(.035,bearing*.24));
        const size=Math.min(426,1.98*(required(sheets.get('piste')?.frames.ravin).frame.w-1)/zoom);
        const end=portrait ? Math.min(640,bottom+.71*size) : bottom;
        if(portrait) {
            // The foreground painting has its own transparent upper bank.
            const gorge=painter(batch('piste',.2),'ravin');
            const x=left-(.036+pan)*size;
            for(let l=x,i=0;l<right;l+=size,i++) {
                const u=i%2;
                gorge.quad({x:l,y:end,h:size},{x:l+size,y:end,h:size},u,1-u);
            }
        }
        const startY=end-(portrait ? 54 : 40);
        const valleyWidth=Math.min(1.98*(skyPaint.f.w-1)/zoom,width*(portrait ? 3 : 1.48));
        const valleyHeight=1.98*(skyPaint.f.h-1)/zoom;
        // A foreground cliff hides the stream as it passes under the deck.
        const origin=left+Math.min(0,(portrait ? 0 : width*.16)-valleyWidth*((portrait ? .615 : .575)+pan));
        const panel=(a:number,b:number,alpha:number)=>{
            const layer=batch('piste',.2);
            if(alpha<1) layer.alpha=alpha;
            const valley=painter(layer,skyName);
            for(let x=origin;x<right;x+=valleyWidth) {
                const l=Math.max(x,left),r=Math.min(x+valleyWidth,right);
                valley.quad({x:l,y:b,h:b-a},{x:r,y:b,h:b-a},(l-x)/valleyWidth,(r-x)/valleyWidth,
                    0,1,1-(640-a)/valleyHeight,1-(640-b)/valleyHeight);
            }
        };
        const step=(end-startY)/16;
        for(let i=0;i<16;i++) panel(startY+step*i,startY+step*(i+1),(i+.5)/16);
        if(end<640) panel(end,640,1);
    }
    // Keep the tops still. A scalloped lower contour meets its compressed
    // reflection, with broken arcs of light on the two outer ripples.
    function pondEdge(layer:Batch,name:string,x:number,y:number,w:number,h:number) {
        const leaves=painter(layer,name);
        const mirror=regatta && !sunset && !mosaic ? undefined : batch(layer.page,layer.depth);
        if(mirror) { mirror.alpha=.34; mirror.waterEffect=true; }
        const reflected=mirror && painter(mirror,name);
        const foot=(u:number)=>regatta ?
            y+h*(-.035-.26*(u-.5)**2+.017*Math.sin(19*u)+.009*Math.cos(27*u)) :
            y+h*(.01-.44*(u-.5)**2+.03*Math.sin(23*u)+.014*Math.cos(37*u));
        const column=(u:number)=>({x:x+w*(u-.5),y:foot(u),h:foot(u)-y+h});
        const reflection=(c:Column)=>({...c,y:c.y+.1*h,h:.1*h});
        const steps=w*zoom>70 ? 14 : 6;
        for(let j=0;j<steps;j++) {
            const u=j/steps,v=(j+1)/steps,l=column(u),r=column(v);
            leaves.quad(l,r,u,v);
            reflected?.quad(reflection(l),reflection(r),u,v,0,1,.965,.52);
        }
        if(!mosaic && w*zoom<(sunset ? 34 : 80)) return;
        const rings=batch('piste',layer.depth+.0001);
        rings.alpha=sunset ? .72 : .52;
        rings.waterEffect=true;
        const glint=painter(rings,'ligne');
        for(const radius of [.46,.55]) {
            const point=(angle:number)=>({x:x+w*radius*Math.cos(angle),y:y+h*(.19*radius*Math.sin(angle)-.008),h:(sunset ? .017 : .011)*h});
            for(let j=0;j<16;j++) {
                if(j===5 || j===6 || j===12 || (radius>.5 && j>8)) continue;
                glint.quad(point(Math.PI*j/16),point(Math.PI*(j+1)/16),0,1);
            }
        }
    }
    function pontoon(depth:number,x:number,y:number,width:number) {
        const shelf=batch('piste',3+100/(1.04+depth));
        const boards=painter(shelf,'lattes'),piles=painter(shelf,'galets');
        const span=1.1*width,count=Math.ceil(span*zoom/(1.85*(boards.f.w-1)));
        const h=Math.min(.16*span,1.8*(boards.f.h-1)/zoom);
        shelf.light=.83;
        for(let i=0;i<count;i++) {
            const l=x-span/2+i*span/count,r=l+span/count;
            const top={y:y+.49*h,h:.61*h};
            boards.quad({...top,x:l},{...top,x:r},0,1);
            const base={y:y+.94*h,h:.46*h};
            piles.quad({...base,x:l+.09*(r-l)},{...base,x:r-.09*(r-l)},0,1);
        }
    }
    const petals=batch('piste',1.9);
    const half=track.circuit.theme.urban || tour.border?.margin ? kartHalf : 2;
    let geometry=cached.get(track);
    if(geometry?.half!==half || geometry.portrait!==portrait) {
        const strips=ribbons(track,tour,half,portrait);
        if(!terraces && (alpine || wet || fair || red)) for(const strip of strips) {
            if(!alpine && !wet && !red && strip.name!==tour.border?.open) continue;
            strip.landing=strip.columns.filter((p,i)=>!i || p.joint).map(p=>{
                const e=nearest(track,p);
                const dx=(p.x-e.x)/e.distance,dy=(p.y-e.y)/e.distance;
                if(alpine) {
                    const creek=p.s<station(track,28) || (p.s>=station(track,44) && p.s<station(track,76)) ? 1 : -1;
                    const width=strip.side===creek ? 4 : 25+4*Math.sin(p.s*.23);
                    let reach=0;
                    while(reach<width) {
                        const other=nearest(track,{x:p.x+(reach+1)*dx,y:p.y+(reach+1)*dy});
                        if(other.distance<required(track.widths[other.index])/2+4) break;
                        reach++;
                    }
                    return {x:p.x,y:p.y,dx,dy,reach};
                }
                if(wet) {
                    // A continuous stone coping behind the ironwork.
                    // Keep the outside edge clear of the neighbouring bend.
                    let reach=7;
                    for(let r=1;r<=7;r++) {
                        const other=nearest(track,{x:p.x+r*dx,y:p.y+r*dy});
                        if(other.distance<required(track.widths[other.index])/2+2) { reach=r-1; break; }
                    }
                    return {x:p.x,y:p.y,dx,dy,reach};
                }
                if(!red) return {x:p.x,y:p.y,dx,dy};
                // Paint the shoulder up to the barrier. Stop the far edge
                // short of any neighbouring stretch of asphalt.
                const inset=Math.min(portrait ? 4.3 : 2.7,Math.max(0,e.distance-required(track.widths[e.index])/2-2));
                const x=p.x-dx*inset,y=p.y-dy*inset;
                let reach=28;
                for(let r=2;r<=28;r+=2) {
                    const edge=nearest(track,{x:x+r*dx,y:y+r*dy});
                    if(edge.distance<required(track.widths[edge.index])/2+2) { reach=r-2; break; }
                }
                return {x,y,dx,dy,reach};
            });
        }
        // Separate the footpath from the courtyard walls. Their openings
        // frame the painted landmarks and stay fixed when the phone turns.
        if(tour.courtyards) {
            const {setback,pitch,openings,outer}=tour.courtyards;
            const courtyards={...tour,places:tour.places.map(place=>({...place,pitch}))};
            if(outer) {
                const fence={...courtyards,border:{...required(tour.border),open:undefined},places:tour.places.map(place=>({...place,pitch:outer.pitch}))};
                for(const wall of ribbons(track,fence,outer.setback,portrait)) {
                    wall.gate=true;
                    wall.rise=portrait ? 11 : 5.15;
                    strips.push(wall);
                }
            }
            const spectators=new Map<number,number[]>();
            if(fair) for(const side of [-1,1]) {
                spectators.set(side,tour.places.flatMap(p=>(side<0 ? p.left : p.right)
                    .filter(([,key])=>p.crowd.includes(key)).map(([i])=>station(track,i))));
            }
            const banks=ribbons(track,courtyards,fair ? half+setback : setback,portrait);
            for(const [index,wall] of banks.entries()) {
                const s=required(wall.columns[Math.floor(wall.columns.length/2)]).s;
                if(wall.side<0 && openings.some(i=>Math.abs(s-station(track,i))<11)) continue;
                if(fair) {
                    if(wall.page==='piste') continue;
                    const place=required(tour.places.find(p=>p.page===wall.page));
                    wall.name=required(place.planter);
                    // Ease the whole garland down towards the spectators. Sample
                    // across district boundaries, including the lap seam.
                    const groups=required(spectators.get(wall.side));
                    for(const point of wall.columns) {
                        let distance=track.length;
                        for(const group of groups) {
                            const d=Math.abs(point.s-group);
                            distance=Math.min(distance,d,track.length-d);
                        }
                        const t=Math.max(0,Math.min(1,(distance-2)/12));
                        point.rise=(portrait ? 3.75 : 3.3)+(portrait ? 5.35 : 1.35)*t*t*(3-2*t);
                    }
                    // Turn the painted face around both ends and close the back.
                    const back=wall.columns.map(point=>{
                        const e=nearest(track,point),d=.45/e.distance;
                        return {...point,x:point.x+d*(point.x-e.x),y:point.y+d*(point.y-e.y)};
                    });
                    strips.push({...wall,columns:back});
                    for(const dir of [-1,1]) {
                        const other=banks[index+dir];
                        if(other?.side===wall.side && other.page!=='piste') continue;
                        const i=dir<0 ? 0 : -1;
                        const front=required(wall.columns.at(i));
                        strips.push({...wall,endCap:true,columns:[
                            {...front,u:0},{...required(back.at(i)),u:.45/wall.period,joint:true},
                        ]});
                    }
                }
                strips.push(wall);
            }
        }
        // Bound each complete strip once, including its landing. Reject
        // strips outside the horizontal field before projecting columns.
        if(tour.courtyards) for(const strip of strips) {
            const mid=required(strip.columns[Math.floor(strip.columns.length/2)]);
            strip.radius=Math.max(...strip.columns.map(p=>Math.hypot(p.x-mid.x,p.y-mid.y)))+(strip.landing ? LANDING_WIDTH : 0);
        }
        geometry={half,portrait,strips};
        cached.set(track,geometry);
    }
    const {strips}=geometry;
    if(sheets.size<2) return batches;
    if(mosaic) {
        // Collision planters stand on independent piles out in the basin.
        for(const tree of track.trees) {
            const p=projectPoint(tree,camera);
            if(!p || p.y>665 || Math.abs(p.x-180)>width/2+tree.radius*p.scale*1.25) continue;
            if(needsPier(track,tree,camera.angle,tree.radius*2)) {
                pontoon(p.depth,p.x,p.y,Math.min(2.2*tree.radius*p.scale,235/zoom));
            }
        }
        for(const crane of lifting(track,camera,reduced ? 0 : frame/60)) {
            const layer=batch('piste',3+100/(1+crane.depth));
            const paint=painter(layer,crane.name);
            const column=(u:number)=>crane.column(u,paint.f.w,paint.f.h,zoom);
            paint.cut(column);
            if(!crane.arm) {
                // Add complete trellis sections between the base and pivot.
                const a=column(0),b=column(1);
                pontoon(crane.depth,(a.x+b.x)/2,a.y,Math.abs(b.x-a.x));
                const gap=crane.lift-a.h*.96;
                if(gap>0) {
                    const count=Math.ceil(gap/(.32*a.h));
                    for(let j=0;j<count;j++) {
                        const y=a.y-a.h*.96-j*gap/count,h=gap/count;
                        paint.quad({...a,y,h},{...b,y,h},0,1,0,1,.25,.57);
                    }
                }
            }
        }
        for(const index of [29,31,33]) for(const side of [-1,1]) {
            const p=projectPoint(offset(track,station(track,index),side*14.5),camera);
            if(!p || p.depth>70) continue;
            const time=(frame*1000/60+index*215)%1400;
            const rise=reduced ? 1 : Math.min(1,time/320,(1400-time)/480);
            const layer=batch('piste',3+100/(1+p.depth));
            const paint=painter(layer,'embruns');
            const h=Math.min((index-25)*p.scale,1.9*(paint.f.h-1)/zoom);
            const w=h*paint.f.w/paint.f.h;
            paint.quad({x:p.x-w/2,y:p.y,h},{x:p.x+w/2,y:p.y,h},0,1,1-rise);
        }
    }
    if(garden && !tour.autumn && !reduced) for(const [index,height] of mist ? sprays : jets) {
        const rise=jetLevels?.get(index) ?? 0;
        if(!rise) continue;
        for(const side of [-1,1]) {
            const p=projectPoint(offset(track,station(track,index),14.5*side),camera);
            if(!p) continue;
            const layer=batch('piste',3+100/(1+p.depth));
            const paint=painter(layer,'embruns');
            const h=Math.min(height*p.scale,1.96*(paint.f.h-1)/zoom);
            const radius=h*paint.f.w/paint.f.h/2;
            paint.quad({x:p.x-radius,y:p.y,h},{x:p.x+radius,y:p.y,h},0,1,1-rise);
        }
    }
    const seen=alpine ? new Set<string>() : undefined;
    let market=false;
    if(tour.autumn) {
        // Project both ends at the same world height. The depth at each
        // new column is reciprocal in screen space, just as on the wall.
        type Foot=NonNullable<ReturnType<typeof projectPoint>>;
        const columns=(l:Foot,r:Foot,height:number)=>(u:number)=>{
            const scale=l.scale+u*(r.scale-l.scale);
            return {x:l.x+u*(r.x-l.x),y:l.y+u*(r.y-l.y),h:height*scale,z:FOCAL/scale};
        };
        const panels=(l:Foot,r:Foot,pixels:number)=>Math.ceil(
            Math.hypot(r.x-l.x,r.y-l.y)*zoom*Math.max(l.depth/r.depth,r.depth/l.depth)/pixels);
        const verge=batch('piste',4);
        verge.vegetation=true;
        const leaves=painter(verge,'massif2');
        const bank=batch('piste',4);
        bank.vegetation=true;
        const reeds=painter(bank,'massif0'),stones=painter(bank,'massif3');
        // Five kinds of tree, so that no two neighbours share a painting.
        const trees=([['lieu1','arbre0'],['lieu4','arbre6'],['lieu3','arbre4'],['lieu2','arbre1'],['lieu6','arbre8']] as const)
            .filter(([page])=>sheets.has(page)).map(([page,name])=>{
                const grove=batch(page,4);
                grove.vegetation=true; grove.warm=true;
                // Pages kept smaller in memory allow less enlargement.
                return {tree:painter(grove,name),grain:1.85*residentScale(tour,page)};
            });
        // A solid end to each trellis or bank at its collision diameter.
        // Set the orchard wall one radius behind the tub.
        const orchard=sheets.has('lieu4') ? batch('lieu4',4) : undefined;
        if(orchard) { orchard.vegetation=true; orchard.warm=true; }
        const ends=batch('piste',4);
        ends.vegetation=true;
        const shoots=painter(ends,'massif1');
        for(const end of autumnEnds(track)) {
            const l=projectPoint(end.a,camera),r=projectPoint(end.b,camera);
            if(!l || !r || Math.min(l.depth,r.depth)>78) continue;
            const paint=end.tub ? orchard && painter(orchard,'bord1') :
                end.index>=73 ? stones : end.index>=39 && end.index<63 ? leaves : shoots;
            if(!paint) continue;
            const height=Math.min(end.tub ? 3 : 2*end.radius,1.7*(paint.f.h-1)/(zoom*Math.max(l.scale,r.scale)));
            const start=end.tub ? 0 : .46+.29*Math.sin(end.index*2);
            const span=end.tub ? 1 : .24;
            const parts=panels(l,r,span*1.6*(paint.f.w-1));
            const column=columns(l,r,height);
            for(let j=0;j<parts;j++) paint.quad(column(j/parts),column((j+1)/parts),start,start+span);
        }
        for(const side of [-1,1]) {
            const visible=canopy(left,width);
            const base=corners(track,side,1,0,0),unit=corners(track,side,1,0,1);
            // The two faces of a hedge share the same bends. In the clos
            // the outer rows spread apart towards the centre of the parcel.
            const stakes=base.map((p,i)=>{
                const q=required(unit[i]);
                const fan=i>=12 && i<=22 ? 1+.23*Math.sin(Math.PI*(i-12)/10) : 1;
                return {x:p.x,y:p.y,dx:(q.x-p.x)*fan,dy:(q.y-p.y)*fan};
            });
            for(const [rank,gap] of [1.65,3.8,6.6,10,14,19,25,32,41,52,66,82].entries()) {
                const layer=batch('piste',4);
                layer.vegetation=true;
                layer.light=.94+.17*Math.cos(rank*2.7+side*.4);
                const vines=painter(layer,'massif1');
                for(const back of (portrait && gap<=25 || gap<=3.8) ? [0,1] : [0]) {
                    const d=gap+back*Math.min(.44*gap,.11*gap+.72);
                    const row=stakes.map((p,i)=>Math.abs((i-pointOnLap+144)%96-48)>24 ? null :
                        projectPoint({x:p.x+p.dx*d,y:p.y+p.dy*d},camera));
                    for(const [i,l] of row.entries()) {
                        const r=row[(i+1)%row.length];
                        if(!l || !r || Math.min(l.depth,r.depth)>111 || Math.min(l.y,r.y)>880) continue;
                        const stake=required(stakes[i]);
                        if(Math.abs((i-pointOnLap+144)%96-48)>23) continue;
                        if((camera.x-stake.x)*stake.dx+(camera.y-stake.y)*stake.dy>gap) continue;
                        const clearing=i>=39 && i<63,stream=i>=73;
                        const apron=side<0 && i<46;
                        if(clearing && trees.length && (apron ? gap>=41 : gap>=19 || gap===10)) {
                            // The wood bends away around the courtyard.
                            if(back || (apron ? gap!==(i<43 ? 41 : 82) : gap!==10 && gap!==19 && gap!==41)) continue;
                            const {tree,grain}=required(trees[(2*i+(gap>=41 ? 2 : Number(gap>=19))+(side<0 ? 4 : 0))%trees.length]);
                            const size=Math.min(((apron ? 19 : 14)+3*Math.sin(i+rank))*(portrait ? (apron || i<48 ? 1.45 : 1.6) : 1)*l.scale,grain*(tree.f.w-1)/zoom);
                            const h=size*tree.f.h/tree.f.w;
                            if(!visible({x:l.x-size/2,y:l.y,h},{x:l.x+size/2,y:l.y,h})) continue;
                            const flip=(i+rank)&1;
                            tree.quad({x:l.x-size/2,y:l.y,h,z:l.depth},{x:l.x+size/2,y:l.y,h,z:l.depth},flip,1-flip);
                            continue;
                        }
                        if(Math.max(l.x,r.x)<left || Math.min(l.x,r.x)>right) continue;
                        // A break in the reeds on both banks opens onto the millpond.
                        if(stream && side>0 && i>=84 && i<86 && gap<3) continue;
                        if(stream && side<0 && i>=83 && i<85 && gap<4) continue;
                        if(stream && side>0 && d>5 && d<11) continue;
                        const shore=stream && gap<23;
                        const paint=shore ? (rank%2 ? reeds : stones) : clearing ? leaves : vines;
                        const height=(clearing ? (apron && i>=41 ? 2 : 5.2) : shore ? 4.6 : i>=63 && !stream ? 6 : 4.2)+.7*Math.sin(i*.85+gap*side);
                        // The higher portrait camera sees both faces of the trellis.
                        const rise=portrait ? 2.8*(1+Math.min(1.65,gap/29)) : 1.08*(1+Math.min(1,gap/45));
                        const limit=1.97*(paint.f.h-1)/(zoom*Math.max(l.scale,r.scale));
                        const column=columns(l,r,Math.min(height*rise,limit));
                        if(!visible(column(0),column(1))) continue;
                        const repeats=panels(l,r,1.65*(paint.f.w-1));
                        for(let n=0;n<repeats;n++) {
                            const flip=(n+i+rank+back)&1;
                            paint.quad(column(n/repeats),column((n+1)/repeats),flip,1-flip);
                        }
                    }
                }
            }
        }
    }
    if(garden || regatta || mountain || bocage) {
        if(mountain) batches.push(...chestnuts(track,sheets,camera,along,width,zoom));
        const clearing=bocage ? clearings(track,tour,sheets,camera,zoom) : undefined;

        const flowers=new Set<string>();
        for(const plant of mist ? gardenView(track,tour,camera,width) : garden ? parterres(track) : mosaic ? port(track,camera,width) : sunset ? waterfront(track,camera,width) : regatta ? quayside(track) : bocage ? hedges(track) : understory(track,tour)) {
            if(mosaic && plant.name.startsWith('brin')) {
                if(flowers.has(plant.name)) continue;
                flowers.add(plant.name);
            }
            const atlas=sheets.get(plant.page);
            if(!atlas) continue;
            const p=projectPoint(plant,camera);
            if(!p || p.depth>125 || Math.abs(p.x-180)>width/2+plant.width*p.scale*.5) continue;
            const range=portrait ? 40 : 20.5;
            const detail=mist && !plant.near ? Math.min(1,(75-p.depth)/30) : garden ? Math.min(1,((plant.near ? (portrait ? 44 : 24) : 43)-p.depth)/8) : regatta ? Math.min(1,((plant.near ? 33 : 68)-p.depth)/12) : bocage ? Math.min(1,((plant.near ? (portrait ? 40 : 23.5) : portrait ? 68 : 54)-p.depth)/11) : plant.near ? Math.min(1,(range-p.depth)/10) : 1;
            if(detail<=0) continue;
            const layer=batch(plant.page,3+100/(1+p.depth));
            layer.light=plant.light;
            if(tour.autumn) layer.vegetation=true;
            if(mist && (plant.name==='herbe' || groundCover(plant.name))) {
                mossBed(layer,atlas,plant,p,detail,zoom);
                if(plant.name==='herbe') continue;
                const turf=painter(layer,plant.name);
                const w=detail*Math.min((plant.near ? 1 : 1.08)*plant.width*p.scale,1.95*(turf.f.w-1)/zoom);
                const h=Math.min(w*((plant.near ? .67 : .36)+.11*Math.sin(plant.x)),1.95*(turf.f.h-1)/zoom);
                const flip=plant.light<1;
                turf.quad({x:p.x-w/2,y:p.y,h},{x:p.x+w/2,y:p.y,h},flip ? 1 : 0,flip ? 0 : 1);
                continue;
            }
            const paint=painter(layer,plant.name);
            // Reserve the extra detail on the pasture and chestnut pages
            // for the herds. Cut around the transparent tops of the rocks.
            const ratio=atlas.resident ?? residentScale(tour,plant.page);
            const pond=(bocage || regatta) && 'pond' in plant && plant.pond;
            const pixels=(mosaic && pond ? 1.65 : sunset && pond ? 1.82 : garden ? 1.91 : regatta ? 1.87 : 1.99)*(garden || mosaic || plant.page==='lieu1' ? ratio : Math.min(.82,ratio))/zoom;
            const rock=mist && plant.name.startsWith('massif');
            const spread=rock ? (tour.autumn ? portrait ? 1.1 : 1.21 : 1.13)+.14*Math.sin(plant.x+plant.y) : mist ? 1.24 : 1;
            const full=detail*Math.min(spread*plant.width*p.scale,pixels*(paint.f.w-1),
                garden || mosaic ? pixels*(paint.f.h-1)*paint.f.w/paint.f.h : Infinity);
            const w=clearing ? full*clearing(p.x,p.y,full,full*paint.f.h/paint.f.w) : full;
            const h=w*paint.f.h/paint.f.w;
            if(w>0 && pond) {
                const jet=mosaic && plant.name==='embruns';
                const rise=jet && !reduced ? .78+.21*Math.sin(frame/38+plant.x) : 1;
                pondEdge(layer,plant.name,p.x,p.y,w,h*rise);
                if(mosaic && plant.name.startsWith('ponton')) {
                    const key='brin'+plant.name.slice(-1);
                    if(flowers.has(key)) continue;
                    flowers.add(key);
                    const bud=painter(layer,key);
                    const size=Math.min(.44*w,1.8*(bud.f.w-1)/zoom);
                    const top={y:p.y-.46*h,h:size*bud.f.h/bud.f.w};
                    bud.quad({...top,x:p.x-size/2},{...top,x:p.x+size/2},0,1);
                }
                continue;
            }
            if(garden && plant.name.startsWith('bord')) {
                // Use only the leaves between the pillars of the hedge.
                const span=w*.7;
                paint.quad({x:p.x-span/2,y:p.y,h:h*.4},{x:p.x+span/2,y:p.y,h:h*.4},
                    .25,.95,0,1,.32,.72);
                continue;
            }
            if(bocage && plant.name==='rive8') {
                paint.quad({x:p.x-w/2,y:p.y,h},{x:p.x+w/2,y:p.y,h},0,1);
                continue;
            }
            if(mist) {
                if(tour.autumn && plant.page!=='piste') seen?.add(plant.name);
                const flip=rock && plant.light<1;
                const rise=rock ? tour.autumn ? Math.min((Math.min(1.54,.92+(p.y-240)/70)+.25*Math.sin(plant.x))*h,pixels*(paint.f.h-1)) : h*(.78+.21*Math.sin(plant.x)) : h;
                paint.quad({x:p.x-w/2,y:p.y,h:rise},{x:p.x+w/2,y:p.y,h:rise},flip ? 1 : 0,flip ? 0 : 1);
                continue;
            }
            if(mosaic) {
                if(plant.name==='stand' || plant.name==='etal') market=true;
                if(needsPier(track,plant,camera.angle,w/p.scale)) pontoon(p.depth,p.x,p.y,w);
                paint.quad({x:p.x-w/2,y:p.y,h},{x:p.x+w/2,y:p.y,h},0,1);
                continue;
            }
            for(const [x,y,X,Y] of atlas.frames[plant.name]?.boxes ?? []) {
                const u=x/paint.f.w,v=X/paint.f.w;
                paint.quad({x:p.x+w*(u-.5),y:p.y,h},{x:p.x+w*(v-.5),y:p.y,h},u,v,y/paint.f.h,Y/paint.f.h);
            }
        }
    }
    if(mountain) {
        // Cut beams from the deck painting. Its six individual boards have
        // their own grain, edge shadow and nail heads. Rotate the whole
        // board for the uprights and braces so the grain follows the load.
        const pier=(point:{x:number;y:number},name:string,span:number)=>{
            if(!sheets.has('lieu6')) return;
            const p=projectPoint(point,camera);
            if(!p || p.depth>100) return;
            const depth=.3+.1/(1+p.depth);
            // Even the longest cap fits one 199-texel plank at full zoom.
            const w=Math.min(span*p.scale,376/zoom);
            if(p.x+w/2<left || p.x-w/2>right || p.y-.09*w>640) return;
            const wood=batch('piste',depth);
            const sheet=required(sheets.get('piste')),atlas=sheet.meta.size;
            const board=required(sheet.frames.lattes).frame;
            const beam=(x:number,y:number,X:number,Y:number,row:number)=>{
                const dx=X-x,dy=Y-y,length=Math.hypot(dx,dy);
                const radius=.066;
                const count=Math.ceil(length*w*zoom/380);
                for(let i=0;i<count;i++) {
                    const u=i/count,v=(i+1)/count;
                    const first=wood.vertices.length/4;
                    for(const t of [u,v]) for(const sign of [-1,1]) {
                        const side=sign*radius/length;
                        const tx=board.x+.5+(t===u ? 0 : board.w-1);
                        const ty=board.y+.5+(row+(sign+1)/2)*(board.h-1)/6;
                        wood.vertices.push(p.x+w*(x+t*dx-side*dy),p.y+w*(y+t*dy+side*dx),tx/atlas.w,ty/atlas.h);
                    }
                    wood.indices.push(first,first+1,first+2,0,first+1,first+2,first+3,0);
                }
            };
            const rock=painter(batch('piste',depth-.0001),'ouvert');
            const base=(y:number,r:number)=>{
                const h=2*r*w*rock.f.h/rock.f.w;
                rock.quad({x:p.x-r*w,y:p.y+y*w+h,h},{x:p.x+r*w,y:p.y+y*w+h,h},0,1);
            };
            if(name==='pile0' || name==='pile3') {
                base(.96,.43);
                base(.39,.39);
                base(.015,.31);
                beam(-.35,.61,.35,.61,4);
                beam(-.39,1.22,.39,1.22,5);
            } else {
                base(1.28,.41);
                for(const y of [.12,.78]) {
                    beam(-.29,y,.29,y+.66,2);
                    beam(.29,y,-.29,y+.66,4);
                }
                for(const side of [-.29,.29]) beam(side,.04,side,1.49,1);
                beam(-.38,.78,.38,.78,3);
                beam(-.4,1.44,.4,1.44,5);
            }
            beam(-.4,.105,.4,.105,0);
            beam(-.5,0,.5,0,3);
        };
        for(const [site,foot] of layout(track,tour)) {
            if(site[1]==='vigie') pier(foot,'pile0',portrait ? 29 : 14);
            if(site[1]==='blanches') pier(foot,'pile1',10);
            if(site[1]==='blanchesB') pier(foot,'pile2',10);
        }
        for(const tree of track.trees) {
            const i=nearest(track,tree).index;
            if(i>=76 && i<89) pier(tree,'pile3',tree.radius*3);
        }
    } else if(vineyard && !garden && !regatta && !bocage) {
        batches.push(...trellis(track,sheets,camera,along,width,zoom));
        for(const row of terracesAlong(track,tour)) {
            const p=projectPoint(row,camera);
            if(!p || p.depth>124 || Math.abs(p.x-180)>width/2+.6*row.width*p.scale) continue;
            const {page,wall,plant}=row;
            let foot=p.y;
            if(page && wall && sheets.has(page)) {
                const stone=painter(batch(page,3+100/(1+p.depth)),wall);
                const w=Math.min(row.width*p.scale,1.48*(stone.f.w-1)/zoom);
                const h=w*stone.f.h/stone.f.w;
                stone.quad({x:p.x-w/2,y:p.y,h},{x:p.x+w/2,y:p.y,h},0,1);
                foot-=.62*h;
            }
            const foliage=batch('piste',3+100/(1.04+p.depth));
            foliage.light=row.light;
            const vine=painter(foliage,plant);
            const size=Math.min(row.width*p.scale*(plant==='cep' ? 1.18 : .74),2*(vine.f.w-1)/zoom);
            const high=size*vine.f.h/vine.f.w;
            vine.quad({x:p.x-size/2,y:foot,h:high},{x:p.x+size/2,y:foot,h:high},0,1);
        }
    }
    if(marsh) batches.push(...willows(track,sheets,camera,along,width));
    if(tour.sand==='cliff') batches.push(...tunnels(track,sheets,camera,along,width));
    const inFlight=ribbon && along>=station(track,64) && along<=station(track,72);
    if(ribbon && sheets.has('lieu5')) {
        const end=track.distances.findIndex(s=>s>along);
        const i=end<0 ? track.points.length-1 : Math.max(0,end-1);
        const point=i+(along-station(track,i))/(station(track,i+1)-station(track,i));
        const top=Math.max(hudBottom+1,portrait ? 112 : 84);
        const bob=reduced ? 0 : 3*(1-Math.cos(frame*.07));
        const f=required(required(sheets.get('lieu5')).frames.vol).frame;
        const maxHeight=Math.max(0,Math.min((portrait ? 278 : 303)-top,2*(f.h-1)/zoom,width*.94*f.h/f.w));
        const {x,w,h}=flightPath(point,width,top,maxHeight);
        if(h>0) {
            const paint=painter(batch('lieu5',3+100/3.1),'vol');
            const y=h+top+bob;
            paint.quad({x:x-w/2,y,h},{x:x+w/2,y,h},0,1);
        }
        // The small delta in the lower left of the painting flies alone
        // over the fields. Its two pennants end at the bottom of the sheet.
        for(const centre of [8,28,44,86]) {
            const t=(point-centre)/8;
            if(Math.abs(t)>=1) continue;
            const size=Math.min(115,236/zoom,width*.33)*(1-t*t)**2;
            const x=180+width*t*.31,y=top+60+bob;
            const paint=painter(batch('lieu5',34),'vol');
            const h=size*53/121;
            // The swallow above touches row 284 beyond column 39.
            const l=x-size/2,r=x+size/2,m=l+size*38/121;
            paint.quad({x:l,y,h},{x:m,y,h},0,38/509,0,1,283/336,1);
            paint.quad({x:m,y,h},{x:r,y,h},38/509,121/509,2/53,1,285/336,1);
        }
    }
    if(ribbon && sheets.has('lieu4')) {
        for(const [name,index,distance,size,drop] of [
            ['corniche',49,24,13,4],['pont',53,33,26,7],['piton',60,26,19,0],['cascade',56,38,24,8],
        ] as const) {
            const p=projectPoint(offset(track,station(track,index),-distance),camera);
            if(!p || p.depth>96) continue;
            const paint=painter(batch('lieu4',3+100/(1+p.depth)),name);
            const w=Math.min(size*p.scale,1.34*(paint.f.w-1)/zoom);
            const h=w*paint.f.h/paint.f.w,y=p.y+drop*p.scale;
            paint.quad({x:p.x-w/2,y,h},{x:p.x+w/2,y,h},0,1);
        }
    }
    const slot=red && sheets.get('lieu2');
    if(slot) batches.push(...sandstone(track,camera,width,along,slot,zoom));
    if(canyon && !wet && !red && !alpine) batches.push(...shelves(track,tour,sheets,camera,width,zoom));
    // The slot hides the town until the last turn. Cull the far side
    // of the loop too, where the desert runs back beside the mine.
    const reveal=red ? Math.max(0,Math.min(1,(along-station(track,33))/4,
        (station(track,62)-along)/15)) : 1;
    const crowds=new Map<Batch,ScreenBounds>();
    const camp=new Set<Batch>();
    const cover=facadeCover(left,width);
    const layers:{depth:number;draw:()=>void}[]=[];
    for(const place of tour.places) {
        const page=place.page,atlas=sheets.get(page);
        if(!atlas) continue;
        for(const item of billboards(track,tour,place,atlas,portrait)) {
            // Keep the principal animated pair together in the clearing.
            if(mist && item.second && item.pose!==required(place.crowd[0])+'1') continue;
            let exposure=1;
            if(mist && (item.pose==='chute' || item.pose==='equilibre')) {
                // Both rocks sit inside the loop. The other bank sees their backs.
                const gap=Math.abs(along-station(track,item.index));
                exposure=Math.min(1,Math.max(0,(142-Math.min(gap,track.length-gap))/42));
                if(!exposure) continue;
            }
            if(garden && !mist && !item.second && !tour.landmarks?.includes(item.pose) && !item.pose.startsWith('buis')) continue;
            if(mosaic && market && item.pose==='rive1') continue;
            if(mosaic && !item.second && !tour.landmarks?.includes(item.pose) && !item.pose.startsWith('pin') && !item.pose.startsWith('rive')) continue;
            if(sunset && !item.second && !tour.landmarks?.includes(item.pose) && !item.pose.startsWith('voile') && !item.pose.startsWith('rive')) continue;
            if(inFlight && portrait && item.pose==='moulin') continue;
            const sail=sunset ? balloons(track,item.pose,reduced ? 0 : frame,portrait,along) : regatta && !mosaic ? sailing(track,item.pose,reduced ? 0 : frame,portrait,reduced ? undefined : along) : undefined;
            const falls=garden && item.pose==='escalier';
            const subject=sail ?? item.world;
            const dx=subject.x-camera.x,dy=subject.y-camera.y;
            const distance=dx*dx+dy*dy;
            if(!vineyard && !marsh && !ribbon && alpine && !item.second && !tour.landmarks?.includes(item.pose) && distance>=55**2) continue;
            const distant=(garden || regatta) && (sail || tour.landmarks?.includes(item.pose));
            if(!distant && distance>=(marsh && item.pose==='cygne' ? 140 : 100)**2) continue;
            // Keep the high jets out of the return street across the square.
            const fountain=museum && (item.pose==='cascade' || item.pose==='jet');
            const approach=fountain ? Math.abs(along-station(track,item.index)) : 0;
            const range=item.pose==='jet' ? 70 : 60;
            if(fountain && approach>range) continue;
            const p=projectPoint(subject,camera);
            if(!p) continue;
            // Beside the kart a painting stops growing at twice its own pixels in
            // memory on this very screen, whatever line the driver takes.
            const ratio=atlas.resident ?? 1,{w:sw,h:sh}=atlas.meta.size;
            const launch=sunset && page==='lieu3' && sail;
            const pixels=(mist ? 1.98 : launch ? 1.985 : falls ? 1.89 : garden ? 1.85 : regatta ? 1.88 : 2)*(fair || canyon ? Math.min(Math.floor(sw*ratio)/sw,Math.floor(sh*ratio)/sh) : ratio)/zoom;
            const mill=alpine && item.pose==='scierie1';
            const clearance=mist && item.second ? (p.y-111)/(item.height*p.scale) : mill || (terraces && tour.landmarks?.includes(item.pose)) ? (p.y-(item.pose==='vernisse' ? (portrait ? 86 : 42) : portrait ? 111 : falls ? 0 : terraces ? 82 : 48))/(item.height*p.scale) : 1;
            // The right-hand pedestal faces the previous bend. Let its arc
            // open up only on entering the square. Both feet stay fixed.
            let framing=sail ? sail.width/item.width : regatta && !portrait && tour.landmarks?.includes(item.pose) ? 1.25 : bocage && item.pose==='kiosque' ? 1.2 : mountain && item.pose==='girouette' ? 1.24 : 1;
            if(fountain) {
                const spray=item.pose==='jet' ? 1.15 : Math.min(1.21,35/Math.max(1,approach));
                framing=Math.max(1,Math.min(spray,p.depth/20));
            } else if(mill && portrait) framing=Math.max(1,Math.min(1.46,p.depth/50));
            else if(vineyard && !portrait && item.pose==='corne') framing=Math.min(1.25,Math.max(1,p.depth/35));
            else if(marsh && item.pose==='cygne') {
                // Magnify the distant silhouette. Return to the reserved
                // footprint before the near plane can touch either wing.
                framing=Math.min(portrait ? 2.13 : 1.25,Math.max(1,p.depth/39));
                if(portrait) framing=Math.min(framing,Math.max(.72,2*(p.x-left-7)/(item.width*p.scale)));
            }
            // Contract opaque silhouettes towards the far plane, retaining their foot.
            const growth=distant ? Math.min(1,(FAR-p.depth)/90) : 1;
            if(garden && !mist && !portrait && tour.landmarks?.includes(item.pose)) framing=1.38;
            // Keep the near-plane silhouette within the low verge profile.
            // Full-size portraits begin at eight metres, before the kart.
            if((mosaic || mist) && item.second && item.pose.endsWith('B1')) {
                framing=1+(12/item.height-1)*Math.min(1,(p.depth-2)/6);
            }
            if(mosaic && tour.landmarks?.includes(item.pose)) framing=item.pose==='vigie' ? .4 : item.pose==='convoyeur' ? (portrait ? 1.38 : 1.45) : 1;
            if(mist && !portrait && item.pose==='pavillon') framing=1.6;
            if(tour.autumn && item.pose==='vernisse') framing=portrait ? 2.81 : 3.18;
            if(falls) framing=(portrait ? 90 : 140)/item.width;
            if(mist && item.second) framing=tour.autumn ? 2.65 : 2.1;
            const close=exposure*growth*Math.min(framing,sail ? (p.y-(launch ? 16 : portrait ? 115 : 86))/(item.height*p.scale) : clearance,pixels*(item.f.w-1)/(item.width*p.scale),pixels*(item.f.h-1)/(item.height*p.scale));
            const w=item.width*p.scale*close;
            // Offset feet can leave more than half of a silhouette in view.
            // Its individual runs below know the exact anchor of this pose.
            const reach=canyon ? w : w/2;
            if(p.x+reach<left || p.x-reach>right) continue;
            const terrace=tour.autumn && item.pose==='vernisse' ? (portrait ? 1.78 : 3.38)*p.scale*growth : 0;
            const h=item.height*p.scale*close,y=p.y-(item.lift+(sail?.rise ?? 0))*p.scale-terrace;
            if(terrace>0) {
                const base=batch(page,3+100/(1.05+p.depth));
                const stone=painter(base,'socle3');
                const across=Math.ceil(.76*w/(pixels*(stone.f.w-1)));
                const down=Math.ceil((terrace+.09*h)/(pixels*(stone.f.h-1)));
                for(let j=0;j<down;j++) {
                    const high=(terrace+.09*h)/down;
                    const at=(k:number)=>({x:p.x+.76*w*(k/across-.5),y:p.y-j*high,h:high});
                    for(let k=0;k<across;k++) stone.quad(at(k),at(k+1),0,1);
                }
            }
            if(y-h>640 || y<0) continue;
            if(marsh && item.grass && (item.pose==='bosquet0' || item.pose==='bosquet1')) {
                // Break the straight cut at the foot of the reeds with
                // a smaller clump in front, rooted just below the stems.
                const flowers=batch(page,3+100/(.96+p.depth));
                const paint=painter(flowers,'touffe0');
                const span=Math.min(.57*w,(paint.f.w-1)*pixels/2);
                const high=span*.58,foot=y+.32*high;
                paint.quad({x:p.x-span,y:foot,h:high},{x:p.x+span,y:foot,h:high},0,1);
            }
            if(mosaic && needsPier(track,subject,camera.angle,w/p.scale)) {
                pontoon(p.depth,p.x,y,w);
            } else if(sunset && item.second && waterAt(track,subject)) {
                const shelf=batch('piste',3+100/(1.06+p.depth));
                const paint=painter(shelf,'ponton'+String(tour.places.indexOf(place)%4));
                const span=Math.min(w*1.6,6*p.scale,1.85*(paint.f.w-1)/zoom);
                const high=span*paint.f.h/paint.f.w,foot=y+.8*high;
                paint.quad({x:p.x-span/2,y:foot,h:high},{x:p.x+span/2,y:foot,h:high},0,1);
            } else if(regatta && !sunset && !mosaic && item.second && place.left.some(site=>site[0]===item.index)) {
                const shelf=batch(page,3+100/(1.06+p.depth));
                const key=required(['rive0','rive1','rive2','rive3','rive5','rive8'][tour.places.indexOf(place)]);
                const f=required(atlas.frames[key]).frame;
                const span=Math.min(w*1.7,pixels*(f.w-1)*.92);
                pondEdge(shelf,key,p.x,y+.52*h,span,span*f.h/f.w);
            }
            if(marsh && item.second) {
                // A shelf of lilies or rushes supports the little group.
                // Keep the feet just forward of the plants in the depth pass.
                const shelf=batch(page,3+100/(1.06+p.depth));
                const paint=painter(shelf,'touffe'+String(tour.places.indexOf(place)));
                const span=Math.min(.79*w,(paint.f.w-1)*pixels/2);
                const high=span*.72,foot=y+.32*high;
                paint.quad({x:p.x-span,y:foot,h:high},{x:p.x+span,y:foot,h:high},0,1);
            }
            if(tour.sand==='cliff' && place.left.some(site=>site[0]===item.index) && !['barques','flottille','voilier','recif','ecume'].includes(item.pose)) {
                const base=batch('piste',3+100/(1.06+p.depth));
                const paint=painter(base,page==='lieu1' ? 'quai' : page==='lieu5' ? 'jardin' : 'calcaire');
                const span=Math.min(w*(tour.landmarks?.includes(item.pose) ? 1.16 : .72),(paint.f.w-1)/zoom),high=Math.min(span*.46,2*(paint.f.h-1)/zoom);
                const foot=y+high*.78;
                paint.quad({x:p.x-span,y:foot,h:high},{x:p.x+span,y:foot,h:high},0,1);
                if(distance>80**2) base.alpha=(100-Math.sqrt(distance))/20;
            }
            const layer=batch(page,3+100/(1+p.depth));
            if(tour.autumn && /^(arbre|rive|touffe|cep)/.test(item.pose)) layer.vegetation=true;
            if(launch && !reduced) {
                const sun=Math.max(0,Math.min(1,(along-station(track,33.5))/6));
                layer.warm=true;
                layer.light=.51+.57*sun*sun*(3-2*sun);
            }
            if(regatta && (item.pose==='gradins' || sunset && (item.pose==='tribune' || item.pose==='phare'))) {
                // A short apron of granite below the painted landing.
                const apron=batch(page,3+100/(1.04+p.depth));
                const key=item.pose==='phare' ? 'rive7' : 'rive8';
                const f=required(atlas.frames[key]).frame;
                const span=Math.min(w*1.14,pixels*(f.w-1)*.92);
                pondEdge(apron,key,p.x,y+.12*h,span,span*f.h/f.w);
            }
            if(sunset && (item.pose==='rive7' || item.pose==='rive8')) continue;
            if(regatta && !mosaic && item.pose.startsWith('rive') && (sunset ? waterAt(track,subject) : place.left.some(site=>site[0]===item.index))) {
                pondEdge(layer,item.pose,p.x,y,w*.94,h*.94);
                continue;
            }
            if(bocage && page==='lieu5' && ['rive6','rive7','touffe4','bosquet8','bosquet9'].includes(item.pose)) {
                pondEdge(layer,item.pose,p.x,y,w,h);
                continue;
            }
            if(ribbon && (item.pose==='moulinet' || item.pose==='signal1') && !reduced) {
                spinWheel(layer,atlas,p.x,y,w,frame,item.pose);
                continue;
            }
            if(!vineyard && !marsh && !ribbon && alpine && !item.second && !tour.landmarks?.includes(item.pose) && distance>46**2) layer.alpha=(55-Math.sqrt(distance))/9;
            if(red && page==='lieu3' && item.index>=76) camp.add(layer);
            if((wet || red || fair) && item.second) crowds.set(layer,{left:p.x-w/2,right:p.x+w/2,top:y-h,foot:y,z:p.depth});
            if(terraces && tour.landmarks?.includes(item.pose)) {
                if(!vineyard && !marsh && !ribbon && distance>90**2) layer.alpha=(100-Math.sqrt(distance))/10;
            } else if(!vineyard && !marsh && !ribbon && !mill && distance>80**2 && !(red && page==='lieu2')) layer.alpha=(100-Math.sqrt(distance))/20;
            // Run a highlight down the steps without displacing any edge
            // of the painted foam or the silhouettes of the dolphins.
            const foam=falls && !reduced ? Array.from({length:5},(_,i)=>{
                const band=batch(page,layer.depth);
                band.light=1+.12*Math.sin(i*Math.PI*.4-frame*.19);
                return band;
            }) : undefined;
            if(mist && item.pose==='pavillon') layer.sun=pointOnLap;
            const {vertices}=layer;
            if(fountain && approach>range-19) layer.alpha=(layer.alpha ?? 1)*(range-approach)/19;
            const flag=ribbon && (item.grass || ['mat','carpe','lessive','manche','signal0','signal2','signal3','signal4','signal5'].includes(item.pose)) || museum && ['soleil','hampe','etendard','drapeau','duo'].includes(item.pose);
            // Adjacent strips share their displaced edge. The fish, pole
            // socket and feet never move, including on the alternate pose.
            const wave=(row:number)=>{
                const t=1+(row-y)/h;
                const end=ribbon ? 1 : fountain ? .5 : .72;
                if(reduced || t<=.09 || t>=end) return 0;
                const weight=Math.sin(Math.PI*(t-.09)/(end-.09));
                return w*weight*(fountain ? .026 : .048)*Math.sin(23*t-frame*(fountain ? .16 : .085)+item.index);
            };
            const runs=item.second && Math.floor((reduced && alpine ? 0 : frame)/20+item.index*1.7)%2 ? item.second : item.first;
            layers.push({depth:p.depth,draw:()=>{
                if(!item.grass && seen?.has(item.pose)) return;
                for(const box of runs) {
                    const l=p.x+box.l*w,r=p.x+box.r*w;
                    if(l>right || r<left) continue;
                    const swimming=bocage && item.pose==='canetons1';
                    const foot=swimming ? y+h*.19 : y;
                    const t=foot+box.t*h,b=foot+box.b*h;
                    if(b<0 || t>640) continue;
                    const {start,end}=cover.hidden(l,r);
                    const band=foam && box.t>-.75 ? foam[Math.round(-box.t*16)%5] : undefined;
                    const target=band ?? layer;
                    function slice(a:number,d:number) {
                        if(swimming) d=Math.min(d,y);
                        if(a>=d || a>640 || d<0) return;
                        // The laundry and windsock each occupy one rectangle.
                        // Subdivide it so the cloth can bow between fixed ends.
                        if(ribbon && flag && !reduced && d-a>h/8) {
                            const mid=(a+d)/2;
                            slice(a,mid);
                            slice(mid,d);
                            return;
                        }
                        const i=target.vertices.length/4,k=(box.V-box.v)/(b-t);
                        const v=box.v+(a-t)*k,V=box.v+(d-t)*k;
                        const top=fountain || flag ? wave(a) : 0,bottom=fountain || flag ? wave(d) : 0;
                        target.vertices.push(l+top,a,box.u,v,l+bottom,d,box.u,V,r+top,a,box.U,v,r+bottom,d,box.U,V);
                        target.indices.push(i,i+1,i+2,0,i+1,i+2,i+3,0);
                    }
                    if(start>=end || start>=b || end<=t) slice(t,b);
                    else {
                        slice(t,start);
                        slice(end,b);
                    }
                }
                if(sail && !reduced) {
                    // Pitch the bow about the keel. Preserve each vertical
                    // source column across the cut-out rectangles.
                    for(let k=0;k<vertices.length;k+=4)
                        vertices[k+1]=required(vertices[k+1])+sail.roll*(required(vertices[k])-p.x);
                }
                if(vertices.length) seen?.add(item.pose);
                if(!layer.alpha && !item.mirror && !item.second) cover.record(tour.folder+'/'+page+item.pose,p.x,y,w,h,item.f.w,item.f.h);
            }});
            if(bocage && item.pose==='canetons1') {
                const reflection=batch(page,3+100/(1+p.depth));
                reflection.alpha=.31;
                const paint=painter(reflection,!reduced && Math.floor(frame/20+item.index*1.7)%2 ? 'canetons2' : item.pose);
                const drift=reduced ? 0 : .04*w*Math.sin(frame*.08);
                for(let j=0;j<4;j++) {
                    const x=p.x+(j%2 ? drift : -drift),foot=y+h*.045*j;
                    paint.quad({x:x-w/2,y:foot,h:-.034*h},{x:x+w/2,y:foot,h:-.034*h},0,1,0,1,.81-j*.18,.67-j*.18);
                }
            }
            if(item.boat || (wet && ['aube','genette','lune','loutre','ambre','suie','kiosque','vigie'].includes(item.pose))) {
                const mirror=batch(page,2);
                mirror.alpha=.32*(layer.alpha ?? 1);
                const y=p.y;
                painter(mirror,item.pose).quad({x:p.x-w/2,y,h:-h*.29},{x:p.x+w/2,y,h:-h*.29},0,1,1,.65);
            }
        }
        const spanSight=tour.facades ? 30 : 45;
        for(const [index,name,height,span,range=spanSight] of place.crossings) {
            if(inFlight && name==='epis') continue;
            const s=station(track,index);
            const origin=at(track,s),center=projectPoint(origin,camera);
            if(!center) continue;
            const distance=Math.hypot(origin.x-camera.x,origin.y-camera.y);
            const planted=offset(track,s,span*halfWidth(track,index));
            // A flat painting seen askew leans like a falling wall. Turn it to
            // face the lens; both feet slide along the edges of the road.
            const post=facingPost(origin,planted,camera.angle);
            // Off the road, a post fills half the screen long before the middle
            // of its arch gets close: the whole arch fades with that post. One
            // standing well outside the picture counts as if it were farther.
            const cos=Math.cos(camera.angle),sin=Math.sin(camera.angle);
            // The painted pillar reaches this far inside its outer foot.
            const pillar=Math.hypot(post.x-origin.x,post.y-origin.y)*.5;
            const close=Math.min(...[-1,1].map(side=>{
                const x=origin.x+side*(post.x-origin.x)-camera.x,y=origin.y+side*(post.y-origin.y)-camera.y;
                const depth=x*cos+y*sin+BEHIND;
                const outside=Math.abs(y*cos-x*sin)-width/2*Math.max(2,depth)/FOCAL;
                return depth+2*Math.max(0,outside-pillar);
            }));
            const alpineFinish=alpine && name==='arrivee';
            const alpha=alpineFinish ? Math.min(1,(range+8-distance)/8,(center.depth-BEHIND)/4) :
                Math.min(1,(range+8-distance)/8,(center.depth-BEHIND-1)/4,(close-BEHIND+1)/4);
            if(alpha<=0) continue;
            // Keep the posts planted and carry the lintel above the camera
            // as it crosses the kart, instead of dropping a visible arch.
            const passage=tour.passage;
            const approach=Math.max(0,Math.min(1,((passage && portrait ? passage.approach : 16)-center.depth)/9));
            const rise=passage ? (portrait ? passage.portrait : passage.landscape) : span<2 && portrait ? 17 : 13;
            const lift=(passage ? 1.6 : .5)*approach**2;
            const garland=tour.frost && (name==='houx' || name==='lampions');
            const clearance=height*rise*scale*(1+lift);
            // The mini-map ends at 106 CSS pixels, the counter row at 50.
            const belowMap=(tour.canals || passage?.posts) && portrait;
            const reserve=passage?.posts ? Math.max(hudBottom,portrait ? 111 : 82) : belowMap ? hudBottom*111/50 : garland ? hudBottom : 0;
            // Fade the nearest span before it stacks up against the next.
            if(!alpineFinish && belowMap && center.depth<=16) continue;
            const b=batch(place.page,3+100/(1+center.depth));
            b.arch=true;
            if(alpha<1 && (mist || bocage || !(vineyard || marsh || ribbon) || distance<=range)) b.alpha=alpha;
            if(!alpineFinish && belowMap && center.depth<21) b.alpha=passage?.posts ? alpha*Math.min(1,(center.depth-16)/1.5) : alpha*(center.depth-16)/5;
            if(canyon) {
                canyonSpan(track,camera,index,name,atlas,b,left,right,reserve,zoom,red,wet,alpine,terraces,museum || cliff || vineyard || marsh || ribbon,cliff || vineyard || marsh || ribbon,vineyard || marsh || ribbon,reduced || vineyard || marsh ? 0 : frame,marsh || vineyard,vineyard,bocage,regatta || garden,sunset,garden,mosaic);
                continue;
            }
            if(tour.sand && passage?.posts) {
                // Use the full painting. The separate little lintels have
                // too few texels even several segments before the crossing.
                const gate=name==='porte',doors=name==='portes';
                // On the last bend the near post must clear the verge while
                // the entire span still fits the narrow lens.
                const radius=shore && index===0 ? 18.2 : doors ? 25 : gate ? span*halfWidth(track,index) : fair && !portrait ? 18.5 : passage.posts;
                const finish=index===0 && (shore || fair);
                const end=finish ? track.finishLine.a : offset(track,s,radius);
                // Read the finish painting from either approach, on the same line.
                const direction=finish ? Math.sign((end.y-origin.y)*cos-(end.x-origin.x)*sin)*radius/halfWidth(track,0) : 1;
                const dx=(end.x-origin.x)*direction,dy=(end.y-origin.y)*direction;
                const beam=painter(b,name),f=beam.f;
                // On the two sharp bends extend only a repeatable central
                // motif. Leave each post, footing and finial intact.
                const leaves=name==='feuilles';
                const [start,period,repeat]=tour.beams?.[name] ??
                    (gate ? [141,28,10] as const : [155,93,leaves ? (portrait ? 1 : 3) : 0] as const);
                const spanPixels=f.w-1+repeat*period;
                // Repeat complete carved panels between the capital and the
                // base. The awning stays above the walls on the final bend.
                const panels=finish && shore ? (portrait ? 6 : 4) : 0;
                const panelStart=80,panelHeight=67;
                const heightPixels=f.h-1+panels*panelHeight;
                const high=2*radius*heightPixels/spanPixels;
                const column=(u:number)=>{
                    const p=projectPoint({x:origin.x+(2*u-1)*dx,y:origin.y+(2*u-1)*dy},camera);
                    return p ? {...p,h:high*p.scale,z:p.depth} : null;
                };
                const a=column(0),c=column(1);
                if(!a || !c || c.x<=a.x) continue;
                // The closest end bounds both perspective derivatives.
                const near=Math.min(a.z,c.z),far=Math.max(a.z,c.z);
                const pixels=Math.max(Math.max(a.h,c.h)/heightPixels,(c.x-a.x)*far/near/spanPixels);
                const resident=atlas.resident ?? .8;
                const {w,h}=atlas.meta.size;
                const ratio=pixels*zoom/(shore || fair ? Math.min(Math.floor(w*resident)/w,Math.floor(h*resident)/h) : resident);
                const top=Math.min(a.y-a.h,c.y-c.h);
                const approachFade=finish && shore ? Math.min(1,(distance-1)/13) : 1;
                const fade=Math.min(approachFade,(2-ratio)*3,(top-(shore || fair ? reserve : 0))/30,(a.x-left)/24,(right-c.x)/24);
                if(fade<=0) continue;
                b.alpha=(b.alpha ?? 1)*fade;
                // Below the garland the centre of the frame is empty.
                // Keep a single continuous quad for each whole shaft.
                const split=fair ? .18 : doors ? 115/(f.h-1) : gate ? .5 : .25;
                const postWidth=fair ? 68 : doors ? 119 : gate ? 141 : Math.ceil(.165*f.w);
                const strip=(x:number,u:number,v:number,top=0,bottom=split)=>{
                    const l=column(x/spanPixels),r=column((x+v-u)/spanPixels);
                    if(!l || !r) return;
                    const first=u/(f.w-1),end=v/(f.w-1);
                    if(!panels) {
                        beam.quad(l,r,first,end,top,bottom);
                        return;
                    }
                    const part=(from:number,to:number,shift:number)=>{
                        beam.quad(l,r,first,end,(from+shift)/heightPixels,(to+shift)/heightPixels,
                            from/(f.h-1),to/(f.h-1));
                    };
                    if(!top) part(0,split*(f.h-1),0);
                    else {
                        part(split*(f.h-1),panelStart,0);
                        for(let i=0;i<panels;i++) part(panelStart,panelStart+panelHeight,i*panelHeight);
                        part(panelStart,f.h-1,panels*panelHeight);
                    }
                };
                const last=f.w-1;
                if(repeat) {
                    strip(0,0,start);
                    for(let i=0;i<=repeat;i++) strip(start+period*i,start,start+period);
                    strip(start+period*(repeat+1),start+period,last);
                } else strip(0,0,last);
                strip(0,0,postWidth,split,1);
                strip(spanPixels-postWidth,last-postWidth,last,split,1);
                if(panels) {
                    // Hang two rows of finish checks from the ivory awning.
                    // Keep the square weave and the same fade as the posts.
                    const checks=batch('piste',b.depth);
                    checks.arch=true;
                    checks.alpha=b.alpha;
                    const cloth=painter(checks,'ligne');
                    const tile=300,top=38/heightPixels;
                    for(let i=0;i<3;i++) {
                        const l=column(.5+(i-1.5)*tile/spanPixels),r=column(.5+(i-.5)*tile/spanPixels);
                        if(l && r) cloth.quad(l,r,0,1,top,top+tile/(4*heightPixels),0,.25);
                    }
                }
                continue;
            }
            if(passage?.posts) {
                // Both supports and the beam use the same world cross-section.
                // Tile the shaft from the ground up and crop the final repeat.
                const beam=painter(b,name+'Haut'),radius=passage.posts;
                const end=offset(track,s,radius);
                const dx=end.x-origin.x,dy=end.y-origin.y;
                // Project each half independently so that a post behind the
                // camera cannot take the visible half of the garland with it.
                const eyeX=origin.x-camera.x+BEHIND*Math.cos(camera.angle);
                const eyeY=origin.y-camera.y+BEHIND*Math.sin(camera.angle);
                const nearestDepth=center.depth-Math.abs(dx*Math.cos(camera.angle)+dy*Math.sin(camera.angle));
                for(const side of [-1,1]) {
                    const right=side*(eyeX*dy-eyeY*dx)>0;
                    const column=(u:number)=>{
                        const t=side*(right ? u : 1-u);
                        const p=projectPoint({x:origin.x+t*dx,y:origin.y+t*dy},camera);
                        if(!p) return null;
                        const h=radius*p.scale*beam.f.h/beam.f.w;
                        // Let the beam clear the top before its painted rows exceed double size.
                        const riseOffscreen=portrait ? Math.max(0,10-p.depth)/6 : Math.max(0,11-nearestDepth)*.8;
                        const top=Math.max(reserve,p.y-clearance*p.scale)-riseOffscreen*h;
                        return {...p,y:top+h,h,base:p.y,top,z:p.depth};
                    };
                    beam.cut(column);
                    const p=column(right ? 1 : 0);
                    if(!p) continue;
                    const shaft=batch(place.page,3+100/(1+p.depth));
                    shaft.alpha=b.alpha;
                    const post=painter(shaft,'pilier'+name);
                    const r=.32*p.scale,pitch=2*r*post.f.h/post.f.w;
                    for(let y=p.base;y>p.top;y-=pitch*.91) {
                        const h=Math.min(pitch,y-p.top);
                        post.quad({x:p.x-r,y,h},{x:p.x+r,y,h},0,1,0,1,1-h/pitch,1);
                    }
                }
                continue;
            }
            // From a neighbouring bend the eye can be behind the arch.
            // Read the rear painting from its left post, including its cutouts.
            const dx=origin.x-camera.x+BEHIND*Math.cos(camera.angle);
            const dy=origin.y-camera.y+BEHIND*Math.sin(camera.angle);
            const facing=dx*(post.y-origin.y)<dy*(post.x-origin.x) ? -1 : 1;
            const paint=painter(b,name);
            paint.cut(u=>{
                // Keep the posts slim when the portrait lens widens the span.
                const t=2*u-1;
                const across=facing*crossingOffset(tour,t,portrait);
                const p=projectPoint({x:origin.x+across*(post.x-origin.x),y:origin.y+across*(post.y-origin.y)},camera);
                if(!p) return null;
                // Keep the feet planted while the crossbeam reaches the HUD.
                const h=clearance*p.scale;
                return {x:p.x,y:p.y,h:reserve ? Math.max(0,Math.min(h,p.y-reserve)) : h,z:tour.plans && p.depth};
            },passage ? paint.f.h*(passage.lintel ?? 1)*
                (garland ? 1.28 : 1)/zoom : undefined);
        }
    }

    // Back-to-front submission order stays intact, including ties.
    for(const layer of layers.reverse().sort((a,b)=>a.depth-b.depth)) layer.draw();

    // The shortcut runs through the spray. Use the complete painted
    // outcrop, fading before contact so the far bank remains readable.
    if(tour.sand==='park' && track.circuit.shortcut) {
        const {from,to,width:lane}=track.circuit.shortcut;
        const a=required(track.points[from]),b=required(track.points[to]);
        const p=projectPoint({x:(a.x+b.x)/2,y:(a.y+b.y)/2},camera);
        const page='lieu6',atlas=sheets.get(page);
        if(p && atlas && p.depth>BEHIND && p.depth<90) {
            const spray=batch(page,3+100/(1+p.depth));
            const paint=painter(spray,'cascade'),{w,h}=paint.f;
            // The stream occupies the middle of the foliage and rocks.
            const size=Math.min(lane*4.5*p.scale,1.995*(w-1)*(atlas.resident ?? 1)/zoom);
            const col={y:p.y,h:size*h/w};
            // Preserve the blue water against the road until the kart
            // reaches the spray. Clear the view two units before contact.
            const fade=Math.min(1,Math.max(0,(p.depth-BEHIND-2)/4));
            spray.alpha=fade*fade*(3-2*fade);
            spray.curtain=true;
            paint.cut(u=>({...col,x:p.x+size*(u-.5)}));
        }
    }

    if(tour.plans) {
        const buildings=projectStreet(track,tour,sheets,camera,width,zoom,along);
        if(tour.sand==='cliff') for(const building of buildings) {
            const face=building.plane;
            if(!face || !tour.places.some(p=>p.left.includes(face.site))) continue;
            const base=batch('piste',building.depth);
            base.alpha=building.alpha;
            const paint=painter(base,building.page==='lieu1' ? 'quai' : building.page==='lieu5' ? 'jardin' : 'calcaire');
            const column=(i:number)=>{
                const z=required(face.z[i/8]),h=Math.min(10*FOCAL/z,2*(paint.f.h-1)/zoom);
                return {x:required(building.vertices[i]),y:HORIZON+HEIGHT*FOCAL/z+.78*h,h,z:z+.04};
            };
            for(let i=0;i<building.vertices.length;i+=16) paint.quad(column(i),column(i+8),0,1);
        }
        batches.push(...buildings);
    }
    const height=(tour.border?.height ?? 4.35)*(tour.frost || tour.hazards ? 1 : scale);
    const cosView=Math.cos(camera.angle),sinView=Math.sin(camera.angle);
    const slope=width/(2*FOCAL),normal=Math.hypot(1,slope);
    for(const strip of strips) {
        const page=strip.page;
        if(!sheets.has(page)) continue;
        const mid=required(strip.columns[Math.floor(strip.columns.length/2)]);
        const dx=mid.x-camera.x,dy=mid.y-camera.y;
        if(strip.radius!==undefined) {
            const z=BEHIND+dx*cosView+dy*sinView;
            if(z+strip.radius<2 || Math.abs(dy*cosView-dx*sinView)>slope*z+strip.radius*normal) continue;
        }
        const distance=Math.hypot(dx,dy);
        if(distance>=100) continue;
        // Retract the outer fence in complete panels as the kart leaves the
        // promenade. Include both ends even on a long bend.
        let lift=1;
        if(strip.gate) {
            let closest=Infinity;
            for(const p of strip.columns) closest=Math.min(closest,Math.hypot(p.x-camera.x,p.y-camera.y));
            lift=Math.min(1,(closest-9)/10);
            if(lift<=0) continue;
        }
        const centre=projectPoint(mid,camera);
        const b=batch(page,3+100/(1+(centre?.depth ?? 3)));
        if(!vineyard && !marsh && !ribbon && distance>80) b.alpha=(100-distance)/20;
        if(lift<1) b.alpha=lift;
        const paint=painter(b,strip.name);
        const borderHeight=canyon ? height/scale : strip.gate ? required(strip.rise)*lift : strip.rise ?? (tour.courtyards ? strip.period*paint.f.h/paint.f.w : height);
        const slab=strip.name===tour.border?.open;
        if(!regatta && !mist && strip.landing && distance<(alpine || wet || red ? 88 : 50)) {
            // Ground is behind every upright cutout. Its four vertex
            // depths, not the sorting key, drive the depth test.
            const deck=batch('piste',3+100/(1+FAR));
            deck.rail=true;
            deck.light=red ? 1 : .78;
            if(distance>(alpine || wet || red ? 78 : 40)) deck.alpha=((alpine || wet || red ? 88 : 50)-distance)/10;
            if(red) deck.alpha=(deck.alpha ?? 1)*.68;
            if(wet) deck.alpha=(deck.alpha ?? 1)*.86;
            if(alpine) {
                deck.alpha=(deck.alpha ?? 1)*.52;
                deck.light=1;
            }
            const material=vineyard || marsh || ribbon ? 'galets' : alpine ? 'grille' : wet ? 'galets' : !red ? 'bois' : mid.s<station(track,36) || mid.s>station(track,94) ? 'herbe' :
                mid.s<station(track,57) ? 'bois' : 'gravier';
            if(material==='gravier') deck.light=.82;
            landing(strip.landing,camera,deck,required(sheets.get('piste')),left,right,zoom,material);
        }
        if((regatta || mist) && slab) {
            // The ground shader fills the apron. Give the raised coping
            // a shaded face and a narrow sunlit upper arris.
            b.rail=true;
            b.light=.56;
            const coping=painter(b,'galets');
            const layer=(name:string,light:number,bias=0)=>{
                const part=batch('piste',b.depth+bias);
                part.rail=name==='galets';
                part.light=light;
                return painter(part,name);
            };
            const rim=layer('galets',1.22);
            const core=layer(mist ? 'lattes' : 'ligne',mist ? .68 : .31);
            const strand=layer(mist && !tour.autumn ? 'bordSable' : 'ligne',tour.autumn ? .68 : mist ? 1.15 : .83);
            const shadow=batch('piste',b.depth);
            shadow.alpha=.36;
            shadow.light=.12;
            shadow.rail=true;

            const iron=layer(strip.name,1,.001);
            const half=tour.autumn ? 1 : mosaic ? .49 : sunset ? .5 : .48;
            const height=(scale:number)=>Math.min(POST_HEIGHT*scale,1.93*(iron.f.h-1)/zoom);
            const rise=.45;
            const sheet=required(sheets.get('piste'));
            const ends=required(strip.landing);
            const edge=(distance:number)=>ends.map(q=>{
                const d=Math.min(distance,required(q.reach));
                return projectPoint({x:q.x+d*q.dx,y:q.y+d*q.dy},camera);
            });
            const outer=edge(0),crest=edge(1),inner=edge(2.16);
            // The coping slopes away from the iron foot on both sides.
            // Each of its four corners has its own depth, as on a roof.
            const slope=batch('piste',b.depth);
            slope.rockDepths=[];
            slope.light=.95;
            const stone=required(sheet.frames.galets).frame;
            const bevel=(j:number,base:typeof crest,top:number)=>{
                const a=crest[j-1],c=crest[j],l=base[j-1],r=base[j];
                if(!a || !c || !l || !r) return;
                const f=stone;
                const v=slope.vertices,n=v.length/4;
                for(const q of [a,l,c,r]) {
                    const high=q===a || q===c;
                    const u=(f.x+.5+(q===a || q===l ? 0 : f.w-1))/sheet.meta.size.w;
                    const t=(f.y+.5+(high ? 0 : f.h-1))/sheet.meta.size.h;
                    v.push(q.x,q.y-q.scale*(high ? rise : top),u,t);
                    required(slope.rockDepths).push(q.depth);
                }
                slope.indices.push(n,n+1,n+2,0,n+1,n+2,n+3,0);
            };
            // The rope casts a shorter curve on the upper surface.
            const trace=ends.map((q,j)=>{
                const d=2.16+.42*required(required(strip.columns[j]).rope);
                return {...q,x:q.x+d*q.dx,y:q.y+d*q.dy,reach:.16};
            });
            if(!tour.autumn) landing(trace,camera,shadow,sheet,left,right,zoom,'ligne',camera.shift);
            let prev:ReturnType<typeof projectPoint>=null;
            for(const [j,point] of strip.columns.entries()) {
                const p=projectPoint(point,camera);
                if(p && prev) {
                    const a=prev;
                    const knot=(scale:number,sample:Sample)=>rise*scale+height(scale)*required(sample.rope)/POST_HEIGHT;
                    const previous=required(strip.columns[j-1]);
                    const y=a.y-knot(a.scale,previous),Y=p.y-knot(p.scale,point);
                    // Keep the twist fixed in world space as the camera approaches.
                    const count=Math.max(1,Math.round(Math.hypot(point.x-previous.x,point.y-previous.y)/(mist ? 1.3 : .26)));
                    const column=(u:number,top:number,size:number,bias=0)=>{
                        const scale=a.scale+u*(p.scale-a.scale);
                        const base=y+u*(Y-y);
                        return {x:a.x+u*(p.x-a.x),y:base+(size-top)*scale,z:FOCAL/scale-bias,h:size*scale};
                    };
                    // A second course of masonry projects towards the road.
                    const ledge=(brush:typeof rim,base:typeof crest,h:number,top:number)=>{
                        const l=base[j-1],r=base[j];
                        if(!l || !r) return;
                        const length=Math.hypot(r.x-l.x,r.y-l.y)+top*Math.abs(l.scale-r.scale);
                        const n=Math.max(1,Math.ceil(length*zoom*Math.max(l.depth/r.depth,r.depth/l.depth)/(1.6*(brush.f.w-1))));
                        const side=(u:number)=>{
                            const scale=l.scale+u*(r.scale-l.scale);
                            return {x:l.x+u*(r.x-l.x),y:l.y+u*(r.y-l.y)-(top-h)*scale,z:FOCAL/scale,h:h*scale};
                        };
                        for(let i=0;i<n;i++) brush.quad(side(i/n),side((i+1)/n),0,1);
                    };
                    ledge(coping,crest,rise,rise);
                    bevel(j,outer,.26);
                    bevel(j,inner,.04);
                    ledge(coping,outer,.26,.26);
                    ledge(rim,outer,.08,.28);
                    if(!tour.autumn) for(let k=0;k<count;k++) {
                        const l=k/count,r=(k+1)/count;
                        if(mist) {
                            core.quad(column(l,.26,.52),column(r,.26,.52),0,1);
                            strand.quad(column(l,.18,.11,.006),column(r,.18,.11,.006),0,1);
                            continue;
                        }
                        core.quad(column(l,.17,.34),column(r,.17,.34),0,1);
                        // A diagonal turn of pale hemp over a continuous dark core.
                        strand.quad(column(l,.17,.16,.006),column(l+.72*(r-l),-.01,.16,.006),0,1);
                    }
                }
                prev=p;
                if(!point.post || !p || (tour.autumn && (point.s<station(track,12) || point.s>=station(track,22)))) continue;
                const h=height(p.scale);
                const r=Math.min(.96*p.scale,.95*half*(iron.f.w-1)/zoom);
                const col={y:p.y-rise*p.scale,h,z:p.depth-.012};
                iron.quad({...col,x:p.x-r},{...col,x:p.x+r},0,half);
            }
            continue;
        }
        if((garden || bocage || mountain) && slab) {
            b.rail=true;
            for(let j=1;j<strip.columns.length;j++) {
                const a=required(strip.columns[j-1]),c=required(strip.columns[j]);
                const foot=projectPoint({x:(a.x+c.x)/2,y:(a.y+c.y)/2},camera);
                if(!foot) continue;
                const h=.45*foot.scale,r=h*paint.f.w/(2*paint.f.h);
                const col={y:foot.y,h,z:foot.depth};
                paint.quad({...col,x:foot.x-r},{...col,x:foot.x+r},0,1);
            }
            continue;
        }
        const tiles=slab && fair ? Math.max(1,Math.round(borderHeight/.45)) : 1;
        const open=strip.name==='herbe';
        // Borrow just the striped shaft and snowy foot from the red pole.
        if(open && centre &&
            required(strip.columns.at(-1)).s-required(strip.columns[0]).s>5) {
            const post=painter(b,'rouge'),r=.16*centre.scale;
            const col={y:centre.y,h:1.35*centre.scale};
            post.quad({...col,x:centre.x-r},{...col,x:centre.x+r},.14,.25,0,1,.43,1);
            if(tour.plans && b.vertices.length) {
                b.rail=true;
                b.edgeDepths=[centre.depth,centre.depth];
            }
        }
        let last:Column|undefined,prev=0;
        for(const point of strip.columns) {
            const p=projectPoint(point,camera);
            if(point.opening) {
                last=undefined;
                continue;
            }
            const col=p ? {x:p.x,y:p.y,h:slab ? (fair || canyon ? .45 : tour.sand ? 3.8 : 8.5)*p.scale : (open ? .34+.09*Math.sin(point.s*1.7) : point.rise ?? borderHeight)*p.scale} : undefined;
            // Merge short, nearly affine spans in the distance. Never
            // skip a bend, tile boundary or the end of the visible strip.
            if(last && col && !point.joint && Math.abs(col.y-last.y)<1.2 &&
                Math.abs(col.x-last.x)<9) continue;
            const u=point.u*tiles;
            if(last && col) {
                // Refine only the foreground. With a perspective projection
                // the world midpoint is weighted by the two endpoint depths.
                if(Math.abs(col.y-last.y)>5) {
                    const t=last.h/(last.h+col.h);
                    const middle={x:last.x+(col.x-last.x)*t,y:last.y+(col.y-last.y)*t,h:2*t*col.h};
                    const midU=(prev+u)/2;
                    paint.edge(last,middle,prev,midU);
                    paint.edge(middle,col,midU,u);
                } else paint.edge(last,col,prev,u);
            }
            last=col;
            prev=u;
        }
        paint.finish?.(strip.endCap);
    }
    // Put the flags above every roadside object, below the player and verdict.
    if(tour.flags) for(const [n,gate] of track.slalom.entries()) {
        // Horizontal derivative of the perspective projection along the
        // gate. Foreshorten smoothly when the two poles line up.
        const cos=Math.cos(camera.angle),sin=Math.sin(camera.angle);
        const dx=gate.x-camera.x,dy=gate.y-camera.y;
        const depth=dx*cos+dy*sin+BEHIND;
        const slope=(gate.ny*(dx+BEHIND*cos)-gate.nx*(dy+BEHIND*sin))/Math.max(2,depth);
        const facing=Math.max(-1,Math.min(1,4*slope));
        // Both poles of a gate share its colour, red then blue. The painted red
        // pole stands on the left of its sheet, the blue one on the right.
        const drawn=n%2,name=required(tour.flags[drawn]);
        const f=required(sheets.get('piste')?.frames[name]).frame;
        for(const i of [0,1]) {
            const d=(2*i-1)*gate.half;
            const p=projectPoint({x:gate.x+gate.nx*d,y:gate.y+gate.ny*d},camera);
            if(!p) continue;
            const close=Math.min(1,2*(f.h-1)/(zoom*9*p.scale));
            const h=Math.max(52,9*p.scale*close),w=3.4*p.scale*close;
            const column=(u:number)=>({x:p.x+facing*((i===drawn ? u : 1-u)-(i ? .82 : .18))*w,y:p.y,h});
            const a=column(0),b=column(1);
            if(Math.max(a.x,b.x)<left || Math.min(a.x,b.x)>right || p.y-h>640) continue;
            const paint=painter(batch('piste',182-p.depth/200),name);
            // A distant pole occupies just a few pixels. Avoid submitting
            // dozens of subpixel slices for its transparent outline.
            if(w<64) paint.quad(a,b,0,1);
            else paint.cut(column);
        }
    }
    const count=reduced || mist || garden && (along<station(track,42) || along>station(track,59)) ? 0 : bocage && along>=station(track,39) && along<station(track,56) ? 48 : tour.places.filter(p=>station(track,p.start)<=along).pop()?.petals ?? 0;
    if(count) {
        if(garden || regatta) petals.alpha=.39;
        const paint=painter(petals,garden || regatta ? 'embruns' : 'petale');
        for(let i=0;i<count;i++) {
            const t=(frame/470+i*.381966)%1;
            const x=left+width*((i*.75488)%1)+8*Math.sin(i+6*t);
            const y=640*t,w=2+i%5,h=w*.48;
            if(garden || regatta) {
                const spray=(frame/85+i*.381966)%1;
                const x=left+width*(.015+.105*((i*.75488)%1))+10*spray;
                const y=520-115*Math.sin(Math.PI*spray)+51*Math.sin(i);
                const size=(14+i%4*4)*Math.sin(Math.PI*spray);
                const drop=garden ? size*paint.f.h/paint.f.w : size*.73;
                paint.quad({x,y,h:drop},{x:x+size,y,h:drop},0,1);
                continue;
            }
            if(bocage) {
                const u=i%8/8,v=Math.floor(i/8)/6;
                const drift=left+width*((1+i*.75488+.32*t+8*Math.sin(i+6*t)/width)%1);
                paint.quad({x:drift,y,h:w},{x:drift+w,y:y+Math.sin(i+t*14),h:w},u,u+.125,0,1,v,v+1/6);
                continue;
            }
            if(vineyard) {
                const drift=x+26*Math.sin(i+13*t),size=w*(.6+Math.abs(Math.cos(i+21*t)));
                paint.quad({x:drift,y,h:w},{x:drift+size,y:y+3*Math.sin(i+t*14),h:w},0,1);
                continue;
            }
            paint.quad({x,y,h},{x:x+w,y:y+Math.cos(i+t*6),h},0,1);
        }
    }
    if(tour.autumn) {
        const height=fogHeight(pointOnLap);
        if(height>0) {
            // Three staggered shelves of painted cloud. Their feet stay
            // below the skyline while the front curls fall into the valley.
            // Keep both near layers in front of the projecting gable
            // of the tool shed, including between stations 38 and 39.
            for(const [j,z] of [5,92,3.5].entries()) {
                const fog=batch('piste',3+100/(1+z));
                fog.fog=true;
                const bottom=j===0 ? 319 : j===1 ? 264 : 307;
                const fall=Math.min(1,Math.max(0,(height-.57)/.15));
                fog.alpha=Math.min(.999,height*1.24)*(j===1 ? 1 : fall);
                const span=j===0 ? 8+fall*258 : height*(j===1 ? 186 : 163)*(j===1 ? 1 : fall);
                // The rear clouds have no pigment above this part of the crest.
                const crop=j===0 ? 0 : .3;
                const top=bottom-span*(1-crop);
                const start=.23*j+pointOnLap*(.028+.01*j);
                const end=start+(portrait ? 1.05 : 2.7)+.27*j;
                fog.vertices.push(left,top,start,crop,left,bottom,start,1,right,top,end,crop,right,bottom,end,1);
                fog.indices.push(0,1,2,0,1,2,3,0);
            }
        }
    }
    if(red) for(const b of batches) {
        if(b.page==='piste' || (b.rail && b.page!=='lieu3' && b.page!=='lieu4')) continue;
        const city=(b.page==='lieu3' || b.page==='lieu4') && !camp.has(b);
        const opacity=city ? reveal : b.page==='lieu2' ? Math.min(1,(station(track,40)-along)/16) :
            b.page==='lieu1' ? Math.max((station(track,18)-along)/16,(along-station(track,81))/25) :
            (along-station(track,46))/24;
        if(opacity<=0) b.indices.length=0;
        else if(opacity<1) b.alpha=(b.alpha ?? 1)*opacity;
    }
    const drawn=batches.filter(b=>b.indices.length);
    if(!crowds.size) return drawn;
    // The barrel sprites join the depth pass later. Reserve their whole
    // mirrored frame (139 × 133, 120 texels across the ground contact).
    const barrels:ScreenBounds[]=[];
    for(const tree of track.trees) {
        const p=projectPoint(tree,camera);
        if(!p) continue;
        const scale=Math.min(tree.radius*p.scale/(wet ? 67.5 : red ? 81 : 60),2/zoom);
        const radius=wet ? 67.5 : red ? 81 : 70;
        barrels.push({left:p.x-radius*scale,right:p.x+radius*scale,top:p.y-(wet ? 162 : red ? 99 : 133)*scale,foot:p.y,z:p.depth});
    }
    return drawn.filter(b=>{
        const group=crowds.get(b);
        return !group || wholeGroup(group,drawn,barrels,left,right);
    });
}

export class TourView {
    private street?:StreetPass;
    private meshes:Phaser.GameObjects.Mesh2D[]=[];
    private arch=Infinity;
    constructor(private scene:Phaser.Scene,private tour?:Tour) {}
    /** A roadside painting beyond the nearest arch joins the scenery's own
     * depth order, so the posts and the garlands pass in front of it. */
    settle(image:Phaser.GameObjects.Image,page:string,z:number):void {
        // The barrels share the depth buffer with the town walls even
        // when there is no crossing between the camera and the barrel.
        if(z<=this.arch && !((this.tour?.sand==='jardin' || this.tour?.sand==='regate' || this.tour?.sand==='bocage' || this.tour?.sand==='mountain' || this.tour?.sand==='vineyard' || this.tour?.sand==='marsh' || this.tour?.sand==='ribbon') && page.startsWith('lieu')) && !((this.tour?.sand==='museum' || this.tour?.sand==='lavender' || this.tour?.sand==='cliff' || this.tour?.sand==='jardin' || this.tour?.sand==='regate' || this.tour?.sand==='bocage' || this.tour?.sand==='mountain' || this.tour?.sand==='vineyard' || this.tour?.sand==='marsh' || this.tour?.sand==='ribbon' || this.tour?.sand==='alpine' || this.tour?.sand==='rain' || this.tour?.courtyards || this.tour?.sand==='canyon' || this.tour?.sand==='gorges') && page==='obstacles')) return;
        const depth=3+100/(1+z);
        if(!this.street || !this.planted) { image.setDepth(depth); return; }
        const {u0,v0,u1,v1}=image.frame;
        const l=image.x-image.displayOriginX*image.scaleX,t=image.y-image.displayOriginY*image.scaleY;
        const r=l+image.displayWidth,b=t+image.displayHeight;
        // Phaser measures frames up from the bottom, the street down from the top.
        const top=1-v0,foot=1-v1;
        const [u,U]=image.flipX ? [u1,u0] : [u0,u1];
        const tint=image.tintTopLeft;
        const light=((tint>>16&255)+(tint>>8&255)+(tint&255))/765;
        this.street.add({page,vertices:[l,t,u,top,l,b,u,foot,r,t,U,top,r,b,U,foot],indices:[0,1,2,0,1,2,3,0],depth,alpha:image.alpha,light});
        image.setVisible(false);
    }
    private planted=false;
    draw(batches:Batch[]):void {
        this.arch=Math.min(Infinity,...batches.filter(b=>b.arch && b.indices.length).map(b=>100/(b.depth-3)-1));
        // Flags and petals have their own foreground depth in Phaser.
        const inStreet=(b:Batch)=>b.depth>3 && b.depth<100;
        this.planted=batches.some(b=>b.plane || b.edgeDepths);
        if(this.planted) {
            this.street ??= new StreetPass(this.scene);
            this.street.draw(batches.filter(inStreet));
            batches=batches.filter(b=>!inStreet(b));
        } else this.street?.draw([]);
        for(const [i,b] of batches.entries()) {
            const key=meadowKey(b.page);
            const mesh=this.meshes[i] ??= this.scene.add.mesh2d(0,0,key,[],[],true);
            mesh.setTexture(key).setOrigin(0,0).setVisible(true).setDepth(b.depth);
            if(b.alpha!==undefined || mesh.alpha<1) mesh.setAlpha(b.alpha ?? 1);
            mesh.vertices=b.vertices;
            mesh.indicesOrdered=b.indices;
            mesh.useOrderedIndices=true;
        }
        for(let i=batches.length;i<this.meshes.length;i++) this.meshes[i]?.setVisible(false);
    }
    destroy():void {
        this.street?.destroy();
        for(const mesh of this.meshes) mesh.destroy();
        this.meshes=[];
    }
}
