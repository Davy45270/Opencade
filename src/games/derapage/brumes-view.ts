import { required } from '../../engines/derapage/access';
import type { Track, Vec } from '../../engines/derapage/track';
import { projectPoint, type Camera } from './view3d';
import type { Batch } from './street-view';
import type { Atlas } from './meadow-atlas';
import { street } from './street';
import { layout, type Tour, halfWidth, offset, station } from './places';
import { autumnGroves } from './clairiere-view';
import { banks } from './brumes-blocks';
import { roadClearance } from './scenery';

export const sprays=[[56,4],[60,6],[65,8]] as const;

type Plant={x:number;y:number;width:number;name:string;page:string;near:boolean;light:number};
// Alternate small accents with continuous ground cover. Each colour drawing
// is used at most once in view, even across a district boundary.
const accents=[
    ['bambou0','bambou5','ilot1','brin0','ilot4','ilot5'],
    ['brin1','ilot1','ilot4','ilot6','brin0'],
    ['brin0','ilot4','ilot1'],
    ['brin2','ilot0','ilot2','ilot3','ilot5','ilot6','ilot7','brin3'],
    ['fleurs','ilot1','brin3','ilot0','ilot7','brin0'],
    ['bambou2','pilierbleu','brin0','ilot1','ilot4','ilot5'],
] as const;
export function pairPosition(track:Track,index:number,side:number) {
    return offset(track,station(track,index),Math.sign(side)*(halfWidth(track,index)+5.9));
}

// The long beds have two ends and a middle. Vary their rhythm along
// each bank independently of the isolated flowers in the foreground.
const borders=[
    ['mousse','canne','mousse','canne'],
    ['iris','mousse','iris','iris'],
    ['oyat','mousse','oyat','oyat'],
    ['azalee','oyat','azalee','azalee'],
    ['fougere','canne','fougere','fougere'],
    ['canne','mousse','canne','canne'],
] as const;

const cache=new WeakMap<Track,Plant[]>();

export function groves(track:Track) {
    const saved=cache.get(track);
    if(saved) return saved;
    const plants:Plant[]=[];
    const used=new Map<string,Plant[]>();
    for(const [k,[,,,tuft,f,,depth]] of banks.entries()) {
        const i=k>>1,side=k%2 ? 1 : -1;
        const district=[7,21,33,54,76,96].findIndex(end=>i<end);
        const palette=required(accents[district]);
        const sand=district===2;
        const add=(point:number,gap:number,width:number,name:string,near=true)=>{
            const p=offset(track,station(track,point),side*(halfWidth(track,i)+gap));
            if(roadClearance(track,p)<width*.48) return;
            const group=used.get(name) ?? [];
            if(group.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<=3.5)) return;
            const page=/^(bambou|pilier|fleurs)/.test(name) ? 'lieu'+String(district+1) : 'piste';
            const plant={...p,width,name,page,near,light:1+.08*Math.sin(k*2+gap)};
            plants.push(plant);
            group.push(plant);
            used.set(name,group);
        };
        // One outcrop on alternating banks, with a much smaller satellite.
        const outcrop=(district===1 || district===4) && k%5===1;
        if(outcrop) {
            add(i+.38,4.6,9,'massif0');
            add(i+.69,2.6,3.7,'massif3');
        }
        const clear=[2,11,23,40,64,77].some(v=>Math.abs(v-i)<1.5);
        const seed=k+Number(tuft.slice(-1));
        for(let j=0;j<5;j++) {
            const name=required(palette[(seed+j)%palette.length]);
            const tall=name.startsWith('bambou') || name.startsWith('pilier');
            if(tall && side<0) continue;
            const gap=tall ? 5.2 : sand ? 5+j : 2.6+j*1.6;
            add(i+(f+j*.37)%1,gap,tall ? name==='pilierbleu' ? 3.9 : 9.6 : Math.min(10,gap*1.9),name);
        }
        const border=required(borders[district]);
        const cover=(row:number)=>required(border[(seed+row)%4])+String((Math.floor(f*10)+row+i)%2);
        const base=sand ? 4.5 : 0;
        add(i+.1,base+depth,14,cover(0),false);
        add(i+.8,base+7.6,13,cover(1));
        if(!outcrop) add(i+.07,base+5.2,9,cover(2));
        if(!outcrop && !sand && k%3!==1) add(i+.5,2.8,4.6,cover(3));
        if(!outcrop && !sand && k%3!==2) add(i+f,3.9,6.6,cover(5));
        add(i+.59,base+11,16,cover(3),false);
        if(!outcrop && !clear && !sand && k%3===1) add(i+.4,6.6,12,cover(6));
        if(!clear && !outcrop && !sand) add(i+.87,4.8,8.4,cover(7));
    }
    cache.set(track,plants);
    return plants;
}

export function groundCover(name:string) {
    return /^(mousse|oyat|azalee|canne|iris|fougere)/.test(name);
}

// Anchor the moss in the same depth plane as the flowers. Sample a
// continuous patch of turf in screen space, including the curved ends.
export function mossBed(layer:Batch,atlas:Atlas,plant:Vec & {width:number;near?:boolean},p:{x:number;y:number;scale:number},detail:number,zoom:number) {
    const key='herbe';
    const f=required(atlas.frames[key]).frame,{w,h}=atlas.meta.size;
    const span=detail*Math.min(plant.width*(plant.near ? 1.08 : 1.18)*p.scale,1.88*(f.w-1)/zoom);
    const rise=span*((plant.near ? .335 : .25)+.07*Math.sin(plant.y));
    const column=(u:number)=>{
        const arc=Math.sin(Math.PI*u)**.52;
        const bottom=rise*(.61*arc-.19);
        const top=bottom-rise*arc*(.83+.14*Math.sin(plant.x+u*12));
        const x=p.x+span*(u-.5),s=(f.x+.5+u*(f.w-1))/w;
        for(const y of [top,bottom]) layer.vertices.push(x,p.y+y,s,(f.y+.5+(.5+y/span)*(f.h-1))/h);
    };
    for(let j=0;j<8;j++) {
        const i=layer.vertices.length/4;
        column(j/8);
        column((j+1)/8);
        layer.indices.push(i,i+1,i+2,0,i+1,i+2,i+3,0);
    }
}

// Choose one foreground example of each drawing. The rest of the
// planting plan still defines the low banks, including behind the camera.
export function gardenView(track:Track,tour:Tour,camera:Camera,width:number) {
    const pairs=[];
    for(const [site,p] of layout(track,tour)) {
        if(!tour.places.some(group=>group.crowd[0]===site[1])) continue;
        const eye=projectPoint(pairPosition(track,site[0],p.lateral),camera);
        if(eye && eye.depth<40) pairs.push(eye);
    }
    const banksInView:Plant[]=[];
    const chosen=new Map<string,{plant:Plant;score:number}>();
    for(const plant of tour.autumn ? autumnGroves(track) : groves(track)) {
        const p=projectPoint(plant,camera);
        if(!p || p.depth>(plant.near ? width<640 ? 40 : 22 : 69)) continue;
        const r=plant.width*p.scale/2;
        if(p.y>640+r || Math.abs(p.x-180)>width/2+r) continue;
        if((!tour.autumn || p.y<(width<640 ? 445 : 422)) && pairs.some(q=>p.depth<q.depth && p.y-q.y<r*.88 && Math.abs(q.x-p.x)<q.scale*4.5+r*.88)) continue;
        const bed=groundCover(plant.name);
        if(tour.autumn ? !plant.near : (bed && p.y<365) || plant.name.startsWith('massif')) {
            banksInView.push(plant);
            continue;
        }

        // The foreground keeps one flowering clump per drawing. The
        // lower ground cover on the bamboo banks stays continuous.
        const target=tour.autumn ? 609 : plant.page!=='piste' ? 413 : bed ? 475 : 522;
        const score=Math.abs(p.y-target)+.13*Math.abs(p.x-180)+
            (tour.autumn ? 3*Math.max(0,Math.abs(p.x-180)+r*.45-width/2) : 0);
        const previous=chosen.get(plant.name);
        if(!previous || score<previous.score) {
            if(bed && previous) banksInView.push({...previous.plant,name:'herbe'});
            chosen.set(plant.name,{plant,score});
        } else if(bed) banksInView.push({...plant,name:'herbe'});
    }
    return banksInView.concat(Array.from(chosen.values(),v=>v.plant));
}

export function mistBand(track:Track,i:number,s:number,x:number,y:number,d:number) {
    const a=track.points[i],b=track.points[(i+1)%96];
    if(!a || !b) return 255;
    const pool=i<7 || i>=54 && i<76 ? 255 : 220;
    if(d>27) return pool;
    const k=2*i+Number((b.x-a.x)*(y-a.y)>(b.y-a.y)*(x-a.x));
    const [walk,width,key]=required(banks[k]),next=required(banks[(k+2)%192]);
    const t=Math.max(0,Math.min(1,(s-station(track,i))/Math.hypot(b.x-a.x,b.y-a.y)));
    if(i>=21 && i<33 && d+halfWidth(track,i)<21) return 165;
    if(d<4.2) return i>=33 && i<54 ? 140 : 84;
    if(d>7.5 && (key==='galets' || key==='bordSable')) return pool;
    const u=d-2.2-walk-t*(next[0]-walk);
    if(u<0) return 84;
    const edge=width+t*(next[1]-width);
    if(u>edge) return pool;
    return key==='eau' || key==='jade' ? pool : key==='lattes' ? 140 : 84;
}

export function mistPoint(track:Track,along:number) {
    const next=track.distances.findIndex(s=>s>along);
    if(next<1) return 0;
    const a=required(track.distances[next-1]);
    return next-1+(along-a)/(required(track.distances[next])-a);
}

export function mistSky(width:number,zoom:number) {
    const span=Math.min(1.986*2043/zoom,Math.max(900,width/(width<640 ? .255 : .59)));
    const tall=span*723/2043;
    return {span,tall,bottom:Math.min(tall,300),overlap:0};
}

// Bake the feet into the material map once, including the two layouts
// of the timber terraces. Keep the whole perimeter of each return dry.
export function dryFeet(track:Track,tour:Tour,mark:Uint8Array,n:number,x0:number,y0:number,step:number) {
    function island(p:Vec,r:number) {
        // Beyond the texture, GL samples its outermost row.
        const x=Math.max(0,Math.min(n-1,(p.x-x0)/step-.5));
        const y=Math.max(0,Math.min(n-1,(p.y-y0)/step-.5)),a=r/step+1;
        for(let j=Math.max(0,Math.ceil(y-a));j<=Math.min(n-1,y+a);j++) {
            for(let i=Math.max(0,Math.ceil(x-a));i<=Math.min(n-1,x+a);i++) {
                const k=4*(j*n+i)+1;
                if(required(mark[k])>180 && (i-x)**2+(j-y)**2<=a*a) mark[k]=84;
            }
        }
    }
    for(const portrait of [true,false]) for(const {a,b,corner,end} of street(track,tour,portrait)) {
        const dx=end.x-corner.x,dy=end.y-corner.y;
        const steps=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/2),rows=Math.ceil(Math.hypot(dx,dy)/2);
        for(let i=0;i<=steps;i++) for(let j=0;j<=rows;j++) {
            island({x:a.x+(b.x-a.x)*i/steps+dx*j/rows,y:a.y+(b.y-a.y)*i/steps+dy*j/rows},2);
        }
    }
    for(const [site,p] of layout(track,tour)) {
        const [i,name]=site;
        const place=tour.places.find(group=>group.crowd.includes(name));
        if(place && name===place.crowd[0]) island(pairPosition(track,i,p.lateral),3);
        else if(place) island(offset(track,p.along,Math.sign(p.lateral)*(halfWidth(track,i)+(name.endsWith('B') ? 10.5 : 3.6))),2);
        else island(p,Math.min(7,Math.max(2,p.width*.29)));
    }
    for(const tree of track.trees) island(tree,tree.radius);
    for(const plant of tour.autumn ? autumnGroves(track) : groves(track)) island(plant,tour.autumn ? (plant.near ? 1.65 : 1.99) : plant.near ? .75 : .48);
}
