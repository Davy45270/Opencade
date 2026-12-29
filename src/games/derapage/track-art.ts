import type Phaser from 'phaser';
import { required } from '../../engines/derapage/access';
import { onShortcut, kartFootprint, type Track, type Vec } from '../../engines/derapage/track';
import { clipNear } from './ground3d';

type Graphics=Phaser.GameObjects.Graphics;
type Fill=(points:Vec[],color:number,alpha?:number)=>void;

/** Within these narrow hazard strips only the two neighbours compete for nearest segment.
 * Their equal-distance lines bisect the turns. Clip the ink as well as the base. */
export function hazardClip(t:Track,i:number,points:Vec[]):Vec[] {
    const f=kartFootprint(t,i,'ramp');
    for(const side of [-1,1]) {
        const adjacent=kartFootprint(t,(i+side+96)%96,'ramp');
        const origin=side<0 ? f.a : f.b;
        points=clipNear(points,q=>side*((q.y-origin.y)*(f.nx+adjacent.nx)-(q.x-origin.x)*(f.ny+adjacent.ny)),0);
    }
    return points;
}

export function paintSurface(t:Track,i:number,kind:'ramp'|'leaves'|'lava'|'gap',fill:Fill):void {
    const f=kartFootprint(t,i,kind);
    const point=(u:number,v:number)=>({
        x:f.a.x+u*(f.b.x-f.a.x)+v*f.nx*f.half,
        y:f.a.y+u*(f.b.y-f.a.y)+v*f.ny*f.half,
    });
    const ink=(points:Vec[],color:number)=>{ fill(kind==='leaves' || kind==='lava' ? hazardClip(t,i,points) : points,color); };
    const band=(u:number,end:number,color:number,v=-1,w=1)=>{ ink([point(u,v),point(end,v),point(end,w),point(u,w)],color); };
    if(kind==='gap') {
        band(0,1,0x211b2b);
        band(0,.045,0xff6146);
        band(.95,1,0xff6146);
    } else if(kind==='ramp') {
        const wood=Boolean(t.circuit.gap);
        band(0,1,wood ? 0x482733 : 0x73371e);
        for(let j=0;j<7;j++) {
            const u=j/7;
            band(u,u+.13,wood ? (j%2 ? 0xb26537 : 0xc07b43) : (j%2 ? 0xc56b38 : 0xd78142));
            band(u,u+.018,0xffc478);
            for(let k=0;k<8;k++) {
                const v=-.96+k*.24+.05*Math.sin(i+j*7+k);
                band(u+.055,u+.065,wood ? 0x854020 : 0xa45533,v,v+.08+.06*Math.cos(j+k));
            }
        }
        // The volcanic jump starts at 80%, dirt jumps at the leading edge.
        const lip=wood ? .8 : 0;
        band(lip,lip+.095,0x422239);
        band(lip,lip+.055,0xfffcde);
        for(const v of [-.6,0,.6]) ink([point(.32,v-.22),point(.65,v),point(.32,v+.22),point(.47,v)],0xffeaa0);
    } else if(kind==='leaves') {
        band(0,1,0xeeb83b);
        for(let j=0;j<12;j++) {
            const u=(j+.5)/12,v=Math.sin(j*8+i)*.65;
            ink([point(u-.04,v),point(u,v-.12),point(u+.04,v+.08),point(u,v+.12)],j%2 ? 0xf87726 : 0xa83821);
        }
    } else {
        band(0,1,0xb92f22);
        for(const u of [.25,.65]) ink([point(u,-.8),point(u+.22,0),point(u,.8),point(u+.12,0)],0xffcd38);
    }
}

export function paintedPole(g:Graphics,p:Vec & {scale:number},color:number,direction:number):void {
    const {x,y,scale:s}=p;
    const stroke=(dx:number,from:number,to:number,w:number,c:number)=>{
        g.lineStyle(Math.max(1,w*s),c);
        g.lineBetween(x+dx*s,y-from*s,x+dx*s,y-to*s);
    };
    stroke(0,0,7,.82,0x332037);
    stroke(0,0,7,.62,color);
    for(const h of [1,3,5]) stroke(0,h,h+.52,.62,0xfff4cd);
    stroke(-.17,.1,6.9,.09,0xffffff);
    const flag=(u:number,h:number)=>({x:x+direction*u*s,y:y-h*s});
    g.fillStyle(0x302341);
    g.fillPoints([flag(0,7),flag(2.1,6),flag(0,5)],true);
    g.fillStyle(0xffed91);
    g.fillPoints([flag(.18,6.7),flag(1.65,6),flag(.18,5.3)],true);
}

/** Shared miter at each joint, including the seam of a lap. */
export function railEdge(t:Track,i:number,side:number,offset:number):Vec {
    const a=kartFootprint(t,(i+95)%96,'ramp'), b=kartFootprint(t,i,'ramp');
    const r=side*(required(t.widths[i])/2+(t.circuit.theme.urban ? 1.8 : 3)+offset)/(1+a.nx*b.nx+a.ny*b.ny);
    return {x:b.a.x+(a.nx+b.nx)*r,y:b.a.y+(a.ny+b.ny)*r};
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
            const inside=pair(0);
            if(inside.some(p=>onShortcut(t,p))) continue;
            sections.push({inside,outside:pair(.42),shadow:[...pair(-.45),...pair(.9).reverse()],
                color:i%3 ? t.circuit.theme.decor : t.circuit.theme.border});
        }
    }
    rails.set(t,sections);
    return sections;
}
