import { required } from '../src/engines/derapage/access';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import type { Batch } from '../src/games/derapage/street-view';

// Interpolate UV / depth and 1 / depth like the street pass. Only holes
// in the three painted arches count as intentional openings.
export function scan(pages:Map<string,Atlas>,masks:Map<string,Buffer>,faces:Batch[],cols:number,rows:number,y:number) {
    const covered=new Uint8Array(cols);
    for(const {vertices:v,indices,rockDepths,page} of faces) {
        const {w,h}=required(pages.get(page)).meta.size,mask=required(masks.get(page));
        const depths=required(rockDepths);
        for(let j=0;j<indices.length;j+=4) {
            const hits=[];
            for(let k=0;k<3;k++) {
                const a=required(indices[j+k]),b=required(indices[j+(k+1)%3]);
                const top=required(v[4*a+1]),bottom=required(v[4*b+1]);
                if((top>y)===(bottom>y)) continue;
                const t=(y-top)/(bottom-top),l=(1-t)/required(depths[a]),r=t/required(depths[b]);
                const x=required(v[4*a])*(1-t)+required(v[4*b])*t;
                hits.push({x:(x-180)*rows/640+cols/2,z:l+r,
                    u:required(v[4*a+2])*l+required(v[4*b+2])*r,
                    v:required(v[4*a+3])*l+required(v[4*b+3])*r});
            }
            if(!hits.length) continue;
            const [a,b]=hits.sort((l,r)=>l.x-r.x).map(required);
            if(!a || !b) throw new Error('Incomplete triangle');
            for(let col=Math.ceil(a.x-.5);col+.5<b.x;col++) {
                const t=(col+.5-a.x)/(b.x-a.x),z=a.z*(1-t)+b.z*t;
                const u=Math.floor(w*(a.u*(1-t)+b.u*t)/z),v=Math.floor(h*(a.v*(1-t)+b.v*t)/z);
                if(required(mask[v*w+u])>=128) covered[col]=1;
                else if(page==='lieu2' && v>=643 && v<=675 &&
                    ((u>=788 && u<=826) || (u>=850 && u<=889) || (u>=912 && u<=950))) covered[col]=2;
            }
        }
    }
    return covered;
}
