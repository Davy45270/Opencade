import { required } from '../../engines/derapage/access';
import type { House } from './street';
import type { Batch } from './street-view';
import type { Atlas } from './meadow-atlas';
import type { Tour } from './places';
import { FOCAL, HEIGHT, projectPoint, type Camera } from './view3d';

// StreetPass shares the rock uniforms for the perspective footprint.
// Reversed limits distinguish these materials from a continuous rock bank.
// Painted bays for the exposed end walls on either side of the line.
// Atlas rectangle in lieu1, then inset on the gable in source pixels.
export const windowBays:Record<string,[number,number,number,number,number,number]>={
    librairie:[786,61,83,187,23,69],
    gateaux:[418,57,84,184,22,72],
    magasin:[303,60,78,188,23,68],
    ondine:[552,58,80,183,22,73],
};

export const finishes={paving:2,marquee:3};

// The skyline keeps its original crop. The strip below the bridge overlaps
// the moving water. Finish the blend before the last painted row, even when
// the physical pixel limit shortens the panorama on a tall phone.
export function riverSky(width:number,zoom:number) {
    const portrait=width<640;
    const span=Math.min(portrait ? 990 : 1510,3996/zoom);
    const top=Math.min(0,(portrait ? 242 : 310)-span*724*.69/2000);
    const tall=span*560/2000,bottom=top+tall;
    const end=bottom-2,start=Math.min(portrait ? 241 : 307,end-1);
    return {span,tall,bottom,overlap:44/2044,start,end};
}

type Corner=[number,number];
// Surveyed party walls in world coordinates. Share the corners even on
// the inside of a bend, where parallel offsets would run backwards.
const fronts:Corner[][][]=[
    [[[-114,-35],[-103,-56],[-65,-83],[-45,-87]],[[-64,-16],[-59,-30],[-47,-36],[-33,-37]]],
    [[[-45,-87],[-24,-91],[-3,-91],[18,-91],[41,-89],[65,-90],[101,-65],[115,-46]],
        [[-33,-37],[-20,-38],[-7,-38],[6,-37],[19,-36],[34,-35],[45,-33],[57,-30]]],
    [[[115,-46],[119,-13]],[]],
    [[[90,69],[74,85]],[]],
    [[[74,85],[48,95],[18,82],[0,87],[-17,76],[-32,62],[-47,56]],
        [[42,34],[34,41],[22,40],[11,34],[1,24],[-11,14]]],
    [[[-91,52],[-114,12]],[[-65,-3],[-64,-16]]],
];

export function waterfront(tour:Tour) {
    const houses:House[]=[];
    for(const [i,place] of tour.places.entries()) for(const side of [-1,1]) {
        const points=required(required(fronts[i])[side<0 ? 0 : 1]);
        let j=0;
        for(const site of side<0 ? place.left : place.right) {
            const name=site[1],plan=tour.plans?.[name];
            if(!plan) continue;
            const [x,y]=required(points[j++]),[X,Y]=required(points[j]);
            const dx=X-x,dy=Y-y;
            const fan=name==='eventail';
            const over=fan ? 0 : .055;
            const a={x:x-over*dx,y:y-over*dy},b={x:X+over*dx,y:Y+over*dy};
            const ratio=plan[1]/plan[0];
            const height=Math.hypot(dx,dy)*(1+2*over)*ratio;
            const corner={x:x+.03*dx,y:y+.03*dy};
            const gable=tour.gables?.[name];
            const length=gable ? height*gable[1]/gable[2]/Math.hypot(dx,dy) : 0;
            const end={x:corner.x-side*dy*length,y:corner.y+side*dx*length};
            houses.push({a,b,corner,end,height,site,page:place.page,reverse:side>0});
        }
    }
    return houses;
}

// Map the painted threshold and its puddle to a single fixed edge.
// Nearby shop light falls across only the outer paving.
export function pool(house:House,atlas:Atlas,camera:Camera,width:number,alpha:number):Batch|undefined {
    const {a,b,site,page,reverse}=house,fan=site[1]==='eventail';
    const f=required(atlas.frames[site[1]]).frame,{w,h}=atlas.meta.size;
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    const reach=(reverse ? -1 : 1)*4/len;
    // The puddle runs diagonally towards the drain. Keep both outer corners behind
    // the kerb, including at the most oblique view of the doors.
    const edgeX=fan ? 8 : -dy*reach,edgeY=dx*reach;
    const vertices:number[]=[],floorDepths:number[]=[];
    for(const u of [0,1]) for(const v of [0,1]) {
        const p=projectPoint({x:a.x+dx*u+edgeX*v,y:a.y+dy*u+(fan ? -16+10*u : edgeY)*v},camera);
        if(!p || p.depth<6) return;
        const t=fan ? .5+.5*v : 1-.27*v;
        vertices.push(p.x,p.y,(f.x+.5+(reverse ? 1-u : u)*(f.w-1))/w,(f.y+.5+t*(f.h-1))/h);
        floorDepths.push(p.depth);
    }
    if(vertices.every((x,j)=>j%4 || x<180-width/2) || vertices.every((x,j)=>j%4 || x>180+width/2)) return;
    const depth=Math.min(...floorDepths);
    const pixels=FOCAL/depth*Math.max(len/(f.w-1),Math.hypot(edgeX,fan ? 16 : edgeY)/(f.h-1)/(fan ? .5 : .27));
    return {page,vertices,floorDepths,indices:[0,1,2,0,1,2,3,0],depth:3+100/(1+depth),
        alpha:alpha*(fan ? .92 : .27)*Math.min(1,(depth-6)/6),rockFootprint:pixels*(HEIGHT+depth)*4,
        rockMap:[w/(f.w-1),h/(f.h-1),-(f.x+.5)/(f.w-1),-(f.y+.5)/(f.h-1)],
        rockLimits:[fan ? finishes.marquee : finishes.paving,0,Math.floor(w*(atlas.resident ?? 1)),Math.floor(h*(atlas.resident ?? 1))]};
}

export function drizzle(segment:number,reduced:boolean,width:number) {
    return reduced || (segment>=54 && segment<75) ? 0 : width<640 ? 46 : 98;
}
