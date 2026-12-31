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
