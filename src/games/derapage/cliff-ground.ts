import { required } from '../../engines/derapage/access';
import type { Track } from '../../engines/derapage/track';

export const galleries=[[11,19],[24,31]] as const;

// Depth of water below the road at successive terraces. Blend the
// differences before projection so the water stays continuous in a bend.
const drops=[[0,2],[11,6],[31,14],[39,9],[52,12],[80,4],[96,2]] as const;

export function cliffMark(t:Track,headlands:{x:number;y:number;width:number}[],i:number,x:number,y:number,s:number,mark:Uint8Array,k:number) {
    const phase=s*13*2*Math.PI/t.length;
    mark[k]=galleries.some(([a,b])=>i>=a && i<b) ? 0 : 128;
    mark[k+1]=255;
    // Direction carries the paving phase. Its length carries the distance
    // to the rocky platforms, without another texture lookup.
    let magnitude=1;
    for(const p of headlands) {
        const distance=Math.hypot(p.x-x,p.y-y)-p.width*.48;
        magnitude=Math.min(magnitude,Math.max(.32,.54+distance*.09));
    }
    mark[k+2]=Math.round(127.5*(1+magnitude*Math.cos(phase)));
    mark[k+3]=Math.round(127.5*(1+magnitude*Math.sin(phase)));
    if(i<0) return;
    const a=required(t.points[i]),b=required(t.points[(i+1)%96]);
    if((b.x-a.x)*(y-a.y)>(b.y-a.y)*(x-a.x)) {
        mark[k+1]=0;
        return;
    }
    const j=drops.findIndex(([start])=>start>i);
    const [start,lo]=required(drops[j-1]),[end,hi]=required(drops[j]);
    mark[k+1]=Math.round(16*(lo+(hi-lo)*(i-start)/(end-start)));
}

export const shorePaint=`
vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    vec2 phase=mark.ba*2.-1.;
    float along=atan(phase.y,phase.x)/PI2;
    vec3 tiles=atlas(uSquare,vec2(d/16.,along));
    vec3 gravel=atlas(uWood,w/2.1);
    vec3 paving=atlas(uStone,w/21.+.04*gravel.rg);
    vec3 land=mix(tiles,paving,smoothstep(8.,16.,d));
    land=mix(land,gravel,.23);
    if(mark.g<.03 || d<3.) return land;
    // Intersect the ray with a second, lower plane. Two offset samples
    // of the painted bay exchange weight at the ends of each drift.
    vec2 water=w+(w-uCamera.xy+uRotation.xy*uLens.y)*(mark.g*16.*uLens.x/uView.w);
    vec2 uv=water/81.;
    vec3 swell=atlas(uWater,uv+vec2(uDrift.x,0.));
    vec3 sea=mix(swell,atlas(uWater,uv+vec2(uDrift.y,0.)),uDrift.z);
    sea=mix(sea,atlas(uWater,water/11.3+.16*swell.rg),.28);
    float shore=min(d-4.,(length(phase)-.54)*11.)+gravel.r;
    vec3 foam=atlas(uRails,vec2(along,clamp(shore/4.,.02,.98)));
    return mix(land,mix(foam,sea,smoothstep(3.,4.,shore)),smoothstep(0.,1.,shore));
}`;
