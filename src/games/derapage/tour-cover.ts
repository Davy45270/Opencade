import type { Batch } from './street-view';
import { required } from '../../engines/derapage/access';
import { opaque } from './tour-opaque';

// Walk front to back. Each screen column remembers one continuous,
// fully opaque interval. Disjoint intervals can safely be forgotten.
export function facadeCover(left:number,width:number) {
    const top=new Float64Array(Math.ceil(width)).fill(Infinity);
    const bottom=new Float64Array(top.length).fill(-Infinity);
    function record(key:string,x:number,y:number,w:number,h:number,tw:number,th:number) {
        const runs=opaque[key];
        if(!runs) return;
        // Triples are x, first and last opaque texel centres for a five
        // texel strip, inset for bilinear filtering. Join adjacent strips
        // conservatively across the fractional screen column at the seam.
        const sx=w/(tw-1),sy=h/(th-1);
        if(5*sx<1) return;
        let last=-1,high=0,low=0;
        for(let i=0;i<runs.length;i+=3) {
            const u=required(runs[i]),a=x-w/2-left+sx*u,b=a+5*sx;
            const t=y-h+sy*required(runs[i+1]),d=y-h+sy*required(runs[i+2]);
            if(u+5>=tw) continue;
            for(let j=Math.max(0,Math.floor(a));j<Math.min(top.length,Math.floor(b));j++) {
                const join=j<a;
                if(join && u!==last) continue;
                let start=join ? Math.max(t,high) : t,end=join ? Math.min(d,low) : d;
                const prev=required(top[j]),next=required(bottom[j]);
                if(start<=next && end>=prev) {
                    start=Math.min(start,prev);
                    end=Math.max(end,next);
                } else if(end-start<=next-prev) continue;
                top[j]=start;
                bottom[j]=end;
            }
            last=u+5;
            high=t;
            low=d;
        }
    }
    function hidden(x:number,right:number) {
        let start=-Infinity,end=Infinity;
        for(let j=Math.max(0,Math.floor(x-left));j<Math.min(top.length,right-left);j++) {
            start=Math.max(start,required(top[j]));
            end=Math.min(end,required(bottom[j]));
            if(start>=end) break;
        }
        return {start,end};
    }
    return {record,hidden};
}

export type ScreenBounds={left:number;right:number;top:number;foot:number;z:number};

// A group is a single cutout. Reject the whole pose if a nearer column
// crosses it. Only the low fence may cover the lower part of a group.
export function wholeGroup(group:ScreenBounds,scene:Batch[],barrels:ScreenBounds[],left:number,right:number) {
    const {left:l,right:r,top,foot,z}=group;
    if(l<left || r>right || top<0 || foot>640) return false;
    if(barrels.some(b=>b.z<z && b.right>l && b.left<r && b.top<foot && b.foot>top)) return false;
    for(const b of scene) {
        if(b.floorDepths && b.rockMap) continue;
        const depths=b.edgeDepths,v=b.vertices;
        if(!depths && b.depth<=3+100/(1+z)) continue;
        const bottom=b.rail ? top+.4*(foot-top) : foot;
        for(let i=0;i<v.length;i+=16) {
            const x=required(v[i]),X=required(v[i+8]);
            if(Math.min(x,X)>=r || Math.max(x,X)<=l) continue;
            if(Math.min(required(v[i+1]),required(v[i+9]))>=bottom || Math.max(required(v[i+5]),required(v[i+13]))<=top) continue;
            if(!depths || Math.min(required(depths[i/8]),required(depths[i/8+1]))<z) return false;
        }
    }
    return true;
}
