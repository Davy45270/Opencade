import { required } from '../../engines/derapage/access';
import { onShortcut, kartFootprint, type Track, type Vec } from '../../engines/derapage/track';

/** Shared miter at each joint, including the seam of a lap. */
export function railEdge(t:Track,i:number,side:number,offset:number):Vec {
    const a=kartFootprint(t,(i+95)%96,'ramp'), b=kartFootprint(t,i,'ramp');
    const r=side*(required(t.widths[i])/2+(t.circuit.theme.urban ? 1.8 : 3)+offset)/(1+a.nx*b.nx+a.ny*b.ny);
    return {x:b.a.x+(a.nx+b.nx)*r,y:b.a.y+(a.ny+b.ny)*r};
}

const between=(ends:Vec[],u:number):Vec=>{
    const a=required(ends[0]), b=required(ends[1]);
    return u===0 ? a : u===1 ? b : {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u};
};
const STEPS=128;
/** The parts of a rail outside the shortcut: karts still hit the wall there, so it must be drawn. */
function standing(t:Track,ends:Vec[]):[number,number][] {
    if(!t.circuit.shortcut) return [[0,1]];
    const parts:[number,number][]=[];
    let from:number|null=null;
    for(let i=0;i<=STEPS;i++) {
        const open=onShortcut(t,between(ends,i/STEPS));
        if(!open) from??=i/STEPS;
        if(from!==null && (open || i===STEPS)) {
            const to=open ? (i-1)/STEPS : 1;
            if(to>from) parts.push([from,to]);
            from=null;
        }
    }
    return parts;
}

type Rail = { inside:Vec[]; outside:Vec[]; shadow:Vec[]; color:number };
const rails=new WeakMap<Track,Rail[]>();
export function railSections(t:Track):Rail[] {
    const cached=rails.get(t);
    if(cached) return cached;
    const sections:Rail[]=[];
    for(const [i,wall] of t.walls.entries()) {
        if(!wall) continue;
        for(const side of [-1,1]) {
            const pair=(d:number)=>[railEdge(t,i,side,d),railEdge(t,(i+1)%96,side,d)];
            const inside=pair(0), outside=pair(.42), near=pair(-.45), far=pair(.9);
            for(const [from,to] of standing(t,inside)) {
                const cut=(ends:Vec[])=>[between(ends,from),between(ends,to)];
                sections.push({inside:cut(inside),outside:cut(outside),shadow:[...cut(near),...cut(far).reverse()],
                    color:i%3 ? t.circuit.theme.decor : t.circuit.theme.border});
            }
        }
    }
    rails.set(t,sections);
    return sections;
}
