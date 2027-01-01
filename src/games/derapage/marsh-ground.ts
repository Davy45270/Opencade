import type { Track } from '../../engines/derapage/track';
import { layout, type Tour } from './places';
import { street } from './street';

// Keep each root ball local. Joining every foot to the centreline
// fills the inlets between neighbouring buildings.
export function marshBanks(track:Track,tour:Tour,mark:Uint8Array,n:number,left:number,top:number,step:number) {
    function plant(x:number,y:number,r:number) {
        const a=(x-left)/step-.5,b=(y-top)/step-.5,reach=(r+2)/step;
        for(let j=Math.max(0,Math.ceil(b-reach));j<=Math.min(n-1,b+reach);j++) {
            for(let i=Math.max(0,Math.ceil(a-reach));i<=Math.min(n-1,a+reach);i++) {
                const k=4*(j*n+i)+1;
                const d=r+2-Math.hypot(i-a,j-b)*step;
                mark[k]=Math.max(mark[k] ?? 0,Math.min(255,d*80));
            }
        }
    }
    for(const [[,name],p] of layout(track,tour)) {
        if(['cygne','barque','plate','ponton'].includes(name)) continue;
        plant(p.x,p.y,Math.min(4,p.width*.26+1));
    }
    for(const {a,b,end} of street(track,tour)) {
        for(const q of [a,end]) {
            const steps=Math.ceil(Math.hypot(q.x-b.x,q.y-b.y)/2);
            for(let i=0;i<=steps;i++) plant(b.x+(q.x-b.x)*i/steps,b.y+(q.y-b.y)*i/steps,1.9);
        }
    }
    for(const tree of track.trees) plant(tree.x,tree.y,tree.radius+1.4);
}

export const marshPaint=`
vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    vec2 uv=mat2(.007,.16,-.062,.018)*w;
    vec3 tide=mix(atlas(uWater,uv+vec2(uDrift.x,0.)),atlas(uWater,uv+vec2(uDrift.y,0.)),uDrift.z);
    vec3 gold=atlas(uSquare,w/vec2(41.,73.)+.06*tide.rg);
    vec3 jade=atlas(uRails,w/91.+.055*tide.rg);
    vec3 pool=mix(tide,gold,.12+.46*jade.r);
    pool=mix(pool,jade,.27);
    // Warm flecks on the crests. Dissolve them at grazing angles.
    float flash=smoothstep(.57,.84,tide.r)*smoothstep(.38,.82,gold.r);
    pool+=vec3(.39,.25,.07)*flash*(1.-smoothstep(.08,.38,aa));
    // Two scales of still vegetation break up the shore independently
    // of the moving ripples. Leave a local apron under a recovering kart.
    vec3 reeds=atlas(uGrass,mat2(.035,.12,-.073,.025)*w+.04*jade.gb);
    vec3 mud=atlas(uStone,mat2(.103,.061,-.061,.103)*w+.14*reeds.rg);
    float apron=uKerbStyle.w-.56*distance(w,uCamera.xy);
    float lip=max(apron,2.47+.85*(reeds.g-mud.b));
    vec2 axis=mark.ba*2.-1.;
    float fence=1.-smoothstep(.085,.17,dot(axis,axis));
    lip=mix(lip,max(lip,uKerbStyle.y+.35),fence);
    float rim=max(mark.g+.36*(reeds.g-mud.b),cover(lip,d,max(.45,aa)));
    vec3 turf=mix(mud,reeds,.38+.39*jade.g)*vec3(.69,1.14,.66);
    vec3 bank=mix(mud,turf,smoothstep(1.35,1.9,d));
    vec3 planks=atlas(uWood,vec2(d/4.,atan(axis.y,axis.x)/PI2));
    bank=mix(bank,planks,fence*smoothstep(1.75,2.1,d));
    pool=mix(pool,reeds,.82*(1.-smoothstep(2.,8.,d)));
    vec3 mist=vec3(1.,.86,.51);
    float veil=smoothstep(.35,.76,jade.g)*(.14+.24*smoothstep(18.,76.,distance(w,uCamera.xy)));
    return mix(mix(pool,mist,veil),bank,smoothstep(.36,.79,rim));
}`;
