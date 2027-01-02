import { required } from '../../engines/derapage/access';
import { nearest, type Track, type Vec } from '../../engines/derapage/track';
import { halfWidth, offset, station } from './places';
import { banks } from './clairiere-blocks';
import { roadClearance } from './scenery';

type Plant=Vec & {name:string;width:number;page:string;near:boolean;light:number};
const cache=new WeakMap<Track,Plant[]>();

// Station, signed distance beyond the kerb, width, painting. Leave the
// orchard apron and the inside of the bend below the mill unobstructed.
const groups=[
    [1.4,5,9,'massif2'],[5.6,-4,6,'lampe'],[8.3,6,12,'massif2'],
    [13.7,-5,9,'touffe1'],[18.4,5,7,'touffe1'],
    [24.5,-4,10,'rive6'],[33.6,6,11,'rive6'],
    [49.3,6,12,'massif2'],[54.8,-5,9,'touffe3'],[59.6,5,14,'massif2'],
    [63.6,5,12,'rive7'],[64.3,4,8,'caisses'],[65.1,5,12,'rive4'],
    [69.2,-6,9,'rive7'],[69.9,-4,7,'caisses'],
    [74.6,-6,12,'massif3'],[78.4,3,8,'rive8'],[81.5,-5,10,'massif3'],
    [83.7,-3.1,10,'rive8'],
    [87.6,-4,10,'rive8'],[90.3,3,9,'massif3'],[94.8,-6,12,'massif3'],
] as const;
export function autumnGroves(track:Track) {
    const saved=cache.get(track);
    if(saved) return saved;
    const plants:Plant[]=[];
    for(const [index,gap,width,name] of groups) {
        const i=Math.floor(index);
        const district=[12,22,40,63,73,96].findIndex(end=>i<end);
        const p=offset(track,station(track,index),Math.sign(gap)*halfWidth(track,i)+gap);
        if(roadClearance(track,p)<2.4) continue;
        plants.push({...p,name,width,page:name.startsWith('massif') ? 'piste' : 'lieu'+String(district+1),
            near:true,light:1+.08*Math.sin(index)});
    }
    cache.set(track,plants);
    return plants;
}

export function autumnBand(track:Track,i:number,s:number,x:number,y:number,d:number) {
    const a=track.points[i],b=track.points[(i+1)%96];
    if(!a || !b) return 0;
    const right=(b.x-a.x)*(y-a.y)>(b.y-a.y)*(x-a.x);
    const [walk]=required(banks[2*i+Number(right)]);
    if(i>=73) {
        const shore=5.15+.5*Math.sin(s*.19);
        if(!right && i>=83 && i<86 && d>2.6 && d<7.6) return 255;
        if(right && d>shore && d<9.05+.6*Math.sin(s*.13)+(i>=84 && i<87 ? 1.75 : 0)) return 255;
        return d<walk+2 ? 84 : 0;
    }
    if(i>=39 && i<63) return 165;
    if(i>=22 && i<39) return 140;
    return d<walk+1 && i<22 ? 84 : 0;
}

// The fog rises from the vines, then drops below the eaves in two
// stations. Move the bank itself rather than changing scene opacity.
const fogKeys=[[32,0],[37,.85],[39,.98],[40,.57],[41,.07],[42,0]] as const;
export function fogHeight(point:number) {
    for(let i=1;i<fogKeys.length;i++) {
        const [start,a]=required(fogKeys[i-1]),[end,b]=required(fogKeys[i]);
        if(point>=start && point<=end) return a+(b-a)*(point-start)/(end-start);
    }
    return 0;
}

// The orchard wall follows its collision anchor when a new seed moves it.
export function orchardTub(track:Track) {
    return track.trees[Math.floor(track.trees.length/2)];
}

// Front-to-back skyline of the planting. Ignore the open tips of the
// foliage when rejecting panels already buried in the preceding hedge.
export function canopy(left:number,width:number) {
    const n=Math.ceil(width/4),sky=new Float32Array(n).fill(640),ground=new Float32Array(n);
    return (a:Vec & {h:number},b:Vec & {h:number})=>{
        const lo=Math.max(0,Math.floor((Math.min(a.x,b.x)-left)/4));
        const hi=Math.min(n,Math.ceil((Math.max(a.x,b.x)-left)/4));
        let visible=0,area=0;
        for(let i=lo;i<hi;i++) {
            const t=Math.max(0,Math.min(1,(left+4*i+2-a.x)/(b.x-a.x)));
            const y=a.y+t*(b.y-a.y),h=a.h+t*(b.h-a.h);
            const top=y-h,bottom=Math.min(640,y);
            const first=required(sky[i]),last=required(ground[i]);
            const size=Math.max(0,bottom-top);
            area+=size;
            visible+=size-Math.max(0,Math.min(bottom,last)-Math.max(top,first));
        }
        if(visible<.42*area || !area) return false;
        for(let i=lo;i<hi;i++) {
            const t=Math.max(0,Math.min(1,(left+4*i+2-a.x)/(b.x-a.x)));
            const y=a.y+t*(b.y-a.y),h=a.h+t*(b.h-a.h);
            const top=y-.82*h;
            if(y>=required(sky[i]) && top<=required(ground[i])) {
                sky[i]=Math.min(required(sky[i]),top);
                ground[i]=Math.max(required(ground[i]),y);
            } else if(y-top>required(ground[i])-required(sky[i])) {
                sky[i]=top;
                ground[i]=y;
            }
        }
        return true;
    };
}

const ends=new WeakMap<Track,ReturnType<typeof plantedEnds>>();
function plantedEnds(track:Track) {
    return track.trees.map(p=>{
        const edge=nearest(track,p),tub=p===orchardTub(track);
        const dx=(p.x-edge.x)/edge.distance,dy=(p.y-edge.y)/edge.distance;
        const radius=tub ? 5 : p.radius;
        const centre=tub ? {x:p.x+dx*p.radius,y:p.y+dy*p.radius} : p;
        return {tub,index:edge.index,radius,
            a:{x:centre.x-dy*radius,y:centre.y+dx*radius},
            b:{x:centre.x+dy*radius,y:centre.y-dx*radius}};
    });
}
export function autumnEnds(track:Track) {
    let list=ends.get(track);
    if(!list) ends.set(track,list=plantedEnds(track));
    return list;
}
