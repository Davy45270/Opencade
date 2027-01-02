import { clairiere } from './clairiere';
import { brumes } from './brumes';
import { tesselles } from './tesselles';
import { spis } from './spis';
import { jardin } from './jardin';
import { regate } from './regate';
import { bocage } from './bocage';
import { mountain } from './mountain';
import { vineyard } from './vineyard';
import { marsh } from './marsh';
import { ribbon } from './ribbon';
import { cliff } from './cliff';
import { museum } from './museum';
import { lavender } from './lavender';
import { alpine } from './alpine';
import { rain } from './rain';
import { gorges } from './gorges';
import { canyon } from './canyon';
import { fair } from './fair';
import { arches } from './arches';
import { park } from './park';
import { caldera } from './caldera';
import { circuits } from '../../engines/derapage/circuits';
import { presStreet } from './street-lots';
import { roadClearance } from './scenery';
import { canals } from './canals';
import { summit } from './summit';
import { docks } from './docks';
import { required } from '../../engines/derapage/access';
import { at, nearest, type Track } from '../../engines/derapage/track';

// Opaque part of the panorama below the horizon, in camera units.
export const PANORAMA_OVERLAP=30;
// resolveRail tests the kart centre at this distance beyond the asphalt.
export const URBAN_MARGIN=1.8;

// Fractional sample index, frame, offset and width in road half-widths.
export type Site = [number,string,number,number];
type Crossing = [number,string,number,number,number?]; // sample, painting, height, half span, sight distance
export interface Place {
    name:string;
    page:string;
    start:number;
    surface:'asphalt'|'stone'|'wood';
    borders:[number[],number[]];
    pitch?:[portrait:number,landscape:number];
    crossings:Crossing[];
    left:Site[];
    right:Site[];
    crowd:string[];
    animated?:string;
    crowdWidth?:number;
    petals:number;
    planter?:string;
    water?:[boolean,boolean];
    rails?:number;
    railEnd?:number;
    obstacle?:string;
}
export type Lot=[setback:number,shift:number,height:number,yaw:number];
export interface Tour {
    folder:string;
    sand?:'park'|'beach'|'fair'|'canyon'|'gorges'|'rain'|'alpine'|'lavender'|'museum'|'cliff'|'ribbon'|'marsh'|'vineyard'|'mountain'|'bocage'|'regate'|'jardin';
    gables?:Record<string,[string,number,number]>;
    decor?:string;
    plans?:Record<string,[number,number,number,number]>;
    relief?:string[];
    panels?:boolean;
    autumn?:boolean;
    streetRange?:number;
    portraitProps?:Map<Site,[page:string,pose:string]>;
    portraitLots?:Record<number,Lot>;
    lots?:Record<number,Lot>;
    facadeAtlas?:{page:string;otherScale:number};
    facades?:string[];
    landmarks?:string[];
    stretch?:Record<string,number>;
    places:Place[];
    camera?:{focal:number;portrait:number;behind:number;landscapeBehind?:number;portraitHorizon?:number};
    passage?:{portrait:number;landscape:number;span:number;approach:number;lintel?:number;posts?:number};
    beams?:Record<string,[start:number,period:number,repeats:number]>;
    frost?:boolean;
    canals?:boolean;
    flags?:[string,string];
    border?:{margin?:number;offset?:number;height:number;open?:string};
    courtyards?:{setback:number;pitch:[number,number];openings:number[];outer?:{setback:number;pitch:[number,number]}};
    resident?:{obstacle:string;bonus:string};
    hazards?:{rock:number[];lava:number[];asphalt:number[];stripe:number[]};
    coast?:{afloat?:string[];boats:string[];piers:string[];birds:string[];bank:number;feet:Record<string,[number,number]>};
    /** Large obstacle paintings, separate from the roadside props. */
    painted?:string[];
}
// Only buildings with a fixed frontage belong in the street plans.
// Creatures, statues, trees, crystals, waterfalls, geysers, rocks and other
// rounded forms face the player. Keep their anchor and size fixed in world
// units and reserve their entire swept disc outside the road in layout().
export function streetPlan(tour:Tour,page:string,name:string) {
    if(tour.relief && (tour.relief.includes(name) || tour.landmarks?.includes(name))) return undefined;
    return tour.plans?.[page+'/'+name] ?? tour.plans?.[name];
}

export function halfWidth(track:Track,index:number):number {
    return required(track.widths[Math.floor(index)])/2;
}
function meadow():Tour {
    return {folder:'pres',painted:['cerisier','feuillu','buisson','rocher','foin'],...presStreet,landmarks:['ruche','cascade','fontaine','halle','clocher','lavoir','moulin','moulinet','kiosque'],places:[
        {name:'Fête des ruches',page:'lieu1',start:0,surface:'asphalt',borders:[[3,1,2],[2,1,3]],
            crossings:[[0,'depart',2.8,2.52],[7,'pavois',1.85,1.63]],crowd:['lapins','foule'],petals:22,
            left:[[1,'pommier',1.9,1.3],[2,'lapins',1.39,.55],[4,'ruche',1.72,1.16],[5.5,'jonquilles',2.66,1.35],[6,'pommier',3.65,1.67],[7,'tulipes',1.6,.89],[8,'saule',3.2,1.78],[9,'jonquilles',2.14,1.29],[9,'foule',1.38,.54],[11,'cerisier',2,1.6],[12,'tulipes',2.6,.98],[13,'banc',1.59,.88]],
            right:[[0,'tulipes',1.6,.92],[3,'peuplier',1.72,.59],[5,'foule',1.4,.58],[5.8,'cerisier',2.95,1.68],[6,'banc',1.94,.97],[9,'saule',2,1.51],[11,'lapins',1.43,.57],[12,'jonquilles',1.71,1.08]]},
        {name:'Voûte des cerisiers',page:'lieu2',start:14,surface:'asphalt',borders:[[2,1,3],[3,1,2]],
            crossings:[14,18,22,26].map(p=>[p,'voute',2.48,2.55]),crowd:['lapins','foule'],petals:54,
            left:[[14,'cerisier',2,1.6],[14,'cascade',3.18,1.59],[15,'rose',3.89,1.95],[16,'colombes',1.68,1.06],[17,'pommier',2.99,1.63],[18,'lapins',1.41,.57],[20,'saule',2,1.57],[21,'rose',3.21,1.81],[22,'pommier',2.72,1.45],[23,'cascade',1.89,1.45],[24,'cerisier',3.48,1.93],[25,'foule',1.42,.58]],
            right:[[15,'banc',1.64,.98],[16,'foule',1.4,.56],[17,'cascade',2.93,1.41],[19,'rose',2,1.57],[21,'lapins',1.4,.58],[23,'pommier',1.93,1.34],[25,'cerisier',3.65,1.66]]},
        {name:'Marché aux fraises',page:'lieu3',start:27,surface:'stone',borders:[[3,2,1],[1,2,3]],
            crowd:['lapins','chats','herissons','roux','canetons','ours'],petals:14,
            crossings: [
                [28,'pavois',1.72,1.63],[31,'linge',2.02,1.63],[36,'lampions',1.58,1.63],
                [42.8,'enseigne',1.66,1.63],
            ],
            left: [
                [27,'lapins',1.45,0.57],[27,'futs',2.77,0.5],[27.2,'serre',2.24,1.52],
                [28.3,'ballons',1.64,0.77],[28.8,'lampe',2.42,0.43],[29,'cerisier',3.65,1.78],
                [30,'poteries',1.55,0.86],[31,'table',2.67,1.18],[31.3,'brouette',1.65,1.12],
                [33,'herissons',1.54,0.66],[33.2,'banc',2.89,1.12],[33.8,'lampe',2.76,0.46],
                [34.6,'fontaine',1.87,1.34],[34.8,'saule',3.52,1.95],[35,'jonquilles',2.76,0.95],
                [36.3,'table',2.19,1.08],[38,'glaces',1.57,0.82],[39,'pommier',3.23,1.96],
                [40,'halle',2.17,1.84],[40,'roux',1.47,0.54],[41,'futs',2.26,0.56],
                [42.3,'jus',1.68,0.94],[43.5,'brouette',2.01,1.37],[45,'clocher',1.73,0.78],
                [46,'rose',2.81,1.65],
            ],
            right: [
                [27,'chats',1.39,0.53],[27.3,'boulangerie',2.27,.97],[28.05,'fraises',1.77,0.88],
                [29.5,'tourelle',2.32,1.18],[30.4,'tulipes',1.53,0.59],[31.6,'galerie',2.28,1.12],
                [32.4,'lampe',1.85,0.45],[33,'ours',1.34,0.46],[33.25,'the',2.33,1.14],
                [33.7,'table',2.85,0.92],[34.2,'fromages',1.62,0.83],[35.4,'porche',2.48,1.14],
                [36.6,'fleuriste',1.62,.94],[37.6,'fleurs',1.45,0.69],[38.6,'oriel',2.23,1.14],
                [39.4,'tulipes',1.63,0.65],[40,'canetons',1.75,0.65],[40.8,'atelier',2.21,1.18],
                [42.35,'gateaux',1.59,0.91],[44,'banc',1.74,0.82],[44.5,'boulangerie',1.72,1.08],
                [45,'lampe',1.47,0.43],[46,'tourelle',2.05,1.18],
            ],
        },
        {name:'Pont du lavoir',page:'lieu4',start:47,surface:'wood',borders:[[3,2,1,2],[2,1,2,3]],
            crossings:[[50,'pont',2.7,2.36],[58,'pont',2.7,2.36]],crowd:['loge6','foule'],petals:8,
            left:[[46.5,'saule',1.59,1.35],[48,'loge6',1.45,.62],[57.5,'lavoir',3.68,4.52],[56,'foule',1.45,.61],[65.4,'saule',1.86,1.58]],
            right:[[49,'foule',1.45,.62],[55,'moulin',3.05,2.58],[59,'loge6',1.45,.6],[62,'rose',1.98,1.53]]},
        {name:'Jardins des tulipes',page:'lieu5',start:63,surface:'asphalt',borders:[[1,2,3],[3,2,1]],
            crossings:[[65,'pavois',1.95,1.63],[74,'pavois',1.72,1.63]],crowd:['foule','ours'],petals:26,
            left:[[64,'banc',1.7,1],[66,'ours',1.4,.57],[68,'jonquilles',1.62,1],[70,'moulinet',1.79,1.28],[71,'cerisier',3.48,1.9],[71.5,'foule',1.42,.58],[72,'tulipes',2.4,1.13],[72.8,'pommier',3.02,1.44],[73,'brouette',1.8,1.31],[74,'saule',3.62,1.89],[75,'tulipes',1.61,.91],[76,'jonquilles',2.35,1.25],[78,'foule',1.4,.56]],
            right:[[63,'tulipes',1.65,1],[65,'saule',2,1.55],[67,'foule',1.42,.58],[69,'cerisier',2,1.64],[71,'banc',2.68,.98],[72,'tulipes',1.68,1.05],[73,'jonquilles',2.3,1.23],[74,'ours',1.44,.59],[76,'pommier',1.89,1.4]]},
        {name:'Galerie des glycines',page:'lieu6',start:79,surface:'asphalt',borders:[[2,3,1],[1,3,2]],
            crossings:[80,83,86,89,92].map(p=>[p,'glycine',2.58,2.48]),crowd:['roux','foule'],petals:44,
            left:[[79,'cascade',1.95,1.56],[81,'roux',1.42,.59],[84,'tulipes',1.65,.96],[86,'rose',3.18,1.69],[86.6,'roux',1.43,.57],[87,'tulipes',1.6,.92],[88,'kiosque',2.24,1.85],[89,'cascade',3.45,1.97],[89,'foule',1.41,.55],[91,'saule',2,1.65],[94,'banc',1.66,1]],
            right:[[80,'cerisier',1.92,1.56],[82,'banc',1.65,.96],[85,'foule',1.39,.54],[87,'tulipes',1.67,.96],[88,'rose',2,1.53],[90,'brouette',1.71,1.17],[93,'roux',1.4,.55],[95,'cascade',1.95,1.55]]},
    ]};
}

// By circuit name: a tour follows its circuit through the catalogue.
const factories={'La Clairière brisée':clairiere,'La Côte des Ardennes':brumes,'Le Triangle arrondi':tesselles,'Le Grand détour':jardin,'Le Bol incliné':spis,'La Grande ellipse':regate,'Les Coudes de cuivre':bocage,'Le Ruban plié':mountain,'La Clef des champs':vineyard,'Le Vent des plaines':marsh,'Les Deux horizons':ribbon,'Le Rocher':cliff,'Autour des Invalides':museum,'Les Trois replis':lavender,'Les Sept lacets':alpine,'La Terrasse des quais':rain,'Le Petit guidon':gorges,'La Combe des échos':canyon,'L’Anneau des vents':fair,'La Cour des arches':arches,'Bambou Express':park,'La Flèche des prés':meadow,'Les Docks clairs':docks,'Les Balcons de pierre':canals,'Volcan Turbo':caldera,'La Descente en ruban':summit};
export const tours:Partial<Record<number,Tour>>={};
for(const [name,create] of Object.entries(factories)) {
    const level=circuits.findIndex(c=>c.name===name);
    let value:Tour|undefined;
    Object.defineProperty(tours,level,{get:()=>value ??= create(),enumerable:true});
}

export function obstaclePlace(tour:Tour,sheets:ReadonlyMap<string,unknown>,segment:number) {
    if(tour.sand==='mountain' && (segment<76 || segment>=89)) {
        if(segment%4===0) return {page:'lieu3',obstacle:'cuivre'};
        if(segment%4===1) return {page:'lieu4',obstacle:'auge'};
        if(segment%4===2) return {page:'lieu5',obstacle:'hotte'};
    }
    if(tour.sand==='vineyard') {
        if([1,9,23,37,53,61,72,81,91].includes(segment)) return {page:'lieu3',obstacle:'panier'};
        if([4,13,27,39,55,64,75,84,93].includes(segment)) return {page:'lieu5',obstacle:'pommes'};
        if([7,18,29,41,57,67,79,88].includes(segment)) return {page:'lieu4',obstacle:'foin'};
    }
    if(tour.sand==='ribbon') {
        if([2,9,16,23,33,43,53,61,72,80,87,94].includes(segment)) return {page:'lieu5',obstacle:'bottes'};
        if([4,13,21,28,37,48,59,67,75,83,91].includes(segment)) return {page:'lieu1',obstacle:'bac'};
        if([7,17,26,32,41,46,55,63,70,79,85].includes(segment)) return {page:'lieu4',obstacle:'bobines'};
    }
    if(tour.resident) return {page:'obstacles',obstacle:tour.resident.obstacle};
    let local:Place|undefined;
    for(const place of tour.places) {
        if(place.start>segment) break;
        local=place;
    }
    if(!local?.obstacle) return;
    if(tour.coast) return {page:'obstacles',obstacle:local.obstacle};
    if(tour.painted?.includes(local.obstacle)) return {page:'obstacles',obstacle:local.obstacle};
    if(sheets.has(local.page)) return local;
    return tour.places.find(p=>p.obstacle && sheets.has(p.page));
}

export function placePair(tour:Tour,index:number,direction=1):Place[] {
    const i=tour.places.filter(p=>p.start<=index).length-1;
    return [required(tour.places[i]),required(tour.places[(i+direction+tour.places.length)%tour.places.length])];
}
export function frames(place:Place):string[] {
    return [...new Set(['bord1','bord2','bord3',...place.crossings.map(c=>c[1]),...(place.planter ? [place.planter] : []),...(place.obstacle ? [place.obstacle] : []),
        ...place.left.concat(place.right).flatMap(([,name])=>place.crowd.includes(name) || name===place.animated ? [name+'1',name+'2'] : [name])])];
}

// Same transverse warp for the mesh and the foundations in the ground field.
export function crossingOffset(tour:Tour,t:number,portrait:boolean):number {
    return tour.passage && portrait ? tour.passage.span*(t*.38+.62*Math.max(-1,Math.min(1,t/.68))) : t;
}

export function station(track:Track,index:number) {
    if(index===track.points.length) return track.length;
    const i=Math.floor(index),u=index-i;
    return required(track.distances[i])*(1-u)+required(track.distances[i+1])*u;
}
export function offset(track:Track,s:number,side:number) {
    const p=at(track,s),a=at(track,s-.5),b=at(track,s+.5);
    const dx=b.x-a.x,dy=b.y-a.y,k=side/Math.hypot(dx,dy);
    return {x:p.x-k*dy,y:p.y+k*dx};
}

// Reserve the widest phone rail (320 CSS pixels) in both orientations.
export function verge(t:Track,tour:Tour) {
    return t.circuit.theme.urban ? URBAN_MARGIN+5.3 : tour.border?.margin ? tour.border.margin+5.3 : 1.6;
}

type Foot={x:number;y:number;lateral:number;width:number;along:number};
const layouts=new WeakMap<Track,Map<Site,Foot>>();
// These groups fit entirely below the bottom row at the near plane.
export function lowPainting(tour:Tour,[,name,,size]:Site):boolean {
    if((tour.sand==='museum' || (tour.sand==='lavender' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon') || tour.sand==='alpine') || tour.sand==='rain' || tour.sand==='canyon' || tour.sand==='gorges') return size<1.3;
    if(tour.sand==='fair') return size<1;
    if(tour.sand) return size<1.8;
    if(name==='poteau' || name==='lampe') return false;
    return tour.hazards ? size<2 : tour.frost ? size<=.78 : tour.canals ? size<=.95 : !tour.camera && size<=.36;
}

// At depth two the camera can still see a half-width of width/focal.
// Sweep both lenses around every driveable centre, including the shoulder.
export function clearance(t:Track,tour:Tour,width:number,short=false) {
    const radius=width/2;
    const margin=t.circuit.theme.urban ? URBAN_MARGIN : 3;
    if(short) return verge(t,tour)+radius+.06;
    if((tour.hazards || tour.sand) && tour.camera) {
        const {behind,landscapeBehind=10,focal}=tour.camera;
        const reach=Math.max(behind,landscapeBehind)-2;
        const halfView=640*844/390/focal;
        return Math.max(verge(t,tour)+radius,margin+Math.hypot(reach,radius+halfView))+.08;
    }
    return Math.max(verge(t,tour)+radius,margin+Math.hypot(8,radius+(tour.camera ? 4.4 : 6.4)),
        width>=15 ? margin+Math.hypot(tour.camera ? 11.6 : 8,radius+(tour.camera ? 2.54 : 3.85)) : 0)+.08;
}

export function layout(t:Track,tour:Tour) {
    const cached=layouts.get(t);
    if(cached) return cached;
    const sites=new Map<Site,Foot>();
    const occupied:Foot[]=[];
    for(const place of tour.places) for(const side of [-1,1]) for(const site of side<0 ? place.left : place.right) {
        const [index,name,start,size]=site;
        if(streetPlan(tour,place.page,name) || tour.coast?.boats.includes(name)) continue;
        const half=halfWidth(t,index),s=station(t,index);
        const people=place.crowd.includes(name),landmark=tour.landmarks?.includes(name);
        const prop=tour.facades && !landmark && !people;
        const span=size*half*(tour.sand ? 1 : (tour.facades?.includes(name) || tour.relief?.includes(name) ? 1.36 : prop ? .75 : 1));
        const width=people ? Math.min(span,place.crowdWidth ?? Infinity) :
            tour.relief?.includes(name) && lowPainting(tour,site) ? Math.min(12,span) : span;
        const edge=clearance(t,tour,width,people || lowPainting(tour,site))+(tour.coast?.birds.includes(name) ? 2 : 0);
        // A rotating painting sweeps a disc. Advance by the missing
        // clearance, stopping on this bank if another bend blocks it.
        for(const shift of landmark ? [0,-2,2,-4,4,-6,6,-8,8,-10,10] : [0]) {
            const along=s+shift;
            for(let distance=start*half;distance<=start*half+18;) {
                const p=offset(t,along,side*distance);
                const gap=roadClearance(t,p)-edge;
                if(gap<0) {
                    distance+=.01-gap;
                    continue;
                }
                const other=nearest(t,p);
                const separation=Math.abs(other.along-s);
                if(!landmark && Math.min(separation,t.length-separation)>45 && other.distance<distance*.95) break;
                // Keep separate bases in the park even where adjacent normals converge.
                if(tour.sand && occupied.some(q=>(q.x-p.x)**2+(q.y-p.y)**2 < Math.max(2.5,(width+q.width)*.105)**2)) {
                    distance+=3;
                    continue;
                }
                const foot={...p,along,lateral:side*distance/half,width};
                sites.set(site,foot);
                if(tour.sand) occupied.push(foot);
                break;
            }
            if(sites.has(site)) break;
        }
    }
    layouts.set(t,sites);
    return sites;
}

// Bake the alpha silhouettes into the ground field. Linear sampling softens
// the edges and keeps the shadows fixed to the road as the camera turns.
export function castShadows(t:Track,tour:Tour,masks:Record<string,string>,field:{
    mark:Uint8Array;markSize:number;x:number;y:number;extent:number;
}):void {
    const {mark,markSize:n,extent}=field;
    function cast(index:number,name:string,lateral:number,width:number,height:number,s=station(t,index)) {
        const mask=masks[name] ?? masks[name+'1'];
        if(!mask) return;
        const half=halfWidth(t,index),p=offset(t,s,lateral*half),q=offset(t,s,lateral*half+1);
        const dx=q.x-p.x,dy=q.y-p.y;
        const x=(p.x-field.x)*n/extent,y=(p.y-field.y)*n/extent;
        const w=width*half*n/extent,h=(tour.sand==='museum' || (tour.sand==='lavender' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon') ? Math.min(3,height*2) : height*5)*n/extent,r=w/2+2*h;
        for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(n-1,y+r);j++) {
            for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(n-1,x+r);i++) {
                const a=i+.5-x,b=j+.5-y;
                const z=(b*dx-a*dy)/h;
                const u=(a*dx+b*dy-z*h*.68)/w+.5;
                if(z<0 || z>=1 || u<0 || u>=1) continue;
                const opacity=parseInt(required(mask[(15-Math.floor(z*16))*16+Math.floor(u*16)]),16);
                const k=4*(j*n+i);
                // In the alpine riverbed red and alpha encode flow, not shade.
                if(tour.sand==='alpine' && mark[k+1]) continue;
                // Preserve the basin outline underneath the fish.
                if(tour.sand==='museum' && mark[k+1] && required(mark[k])<128) continue;
                if(tour.sand==='museum' || (tour.sand==='lavender' || tour.sand==='cliff' || tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh' || tour.sand==='ribbon')) {
                    if(opacity) mark[k]=Math.max(required(mark[k]),128+opacity*8);
                } else mark[k]=Math.max(required(mark[k]),opacity*17);
            }
        }
    }
    for(const place of tour.places) {
        for(const [index,name,h,span] of place.crossings) cast(index,name,0,2*span,h);
        for(const site of place.left.concat(place.right)) {
            const [index,name]=site,foot=layout(t,tour).get(site);
            if(!foot || tour.coast?.birds.includes(name)) continue;
            if(tour.sand==='regate' && name.startsWith('voile')) continue;
            if(tour.sand==='regate' && (name==='regate' || name==='spi')) continue;
            if(tour.sand==='regate' && name==='carenage') {
                cast(index,name,31/halfWidth(t,index),26/halfWidth(t,index),2);
                continue;
            }
            const w=foot.width/halfWidth(t,index);
            cast(index,name,foot.lateral,w,w,foot.along);
            // Extend the wooden deck beneath each box, behind the railing.
            if(tour.sand!=='jardin' && tour.sand!=='regate' && tour.sand!=='bocage' && tour.sand!=='mountain' && tour.sand!=='vineyard' && tour.sand!=='marsh' && !tour.coast && place.surface==='wood' && place.crowd.includes(name)) {
                const p=foot;
                const cx=(p.x-field.x)*n/extent-.5,cy=(p.y-field.y)*n/extent-.5;
                const radius=(w*halfWidth(t,index)/2+1)*n/extent;
                for(let j=Math.ceil(cy-radius);j<=cy+radius;j++) for(let i=Math.ceil(cx-radius);i<=cx+radius;i++) {
                    const k=4*(j*n+i);
                    mark[k+1]=255;
                    mark[k+2]=255;
                    mark[k+3]=0;
                }
            }
        }
    }
}
