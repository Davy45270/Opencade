import { shorePaint } from './cliff-ground';
// Station, half length, distance from the kerb, half width and lobes.
// The lower half of red holds the planted beds. Shadows use the upper half.
const beds=[
    [6,3,14,4,4],[13,2,18,6,6],[24,4,16,6,5],[31,2,13,3,4],
    [39,3,17,7,6],[47,5,16,6,4],[54,2,15,4,5],[58,2,19,6,4],
    [74,1.5,16,4,4],
] as const;

export function planting(point:number,d:number) {
    if(d<9 || d>37) return 128;
    if(point>=76 && point<95 && d>12 && d<35) return 0;
    for(const [centre,length,offset,width,lobes] of beds) {
        const x=(point-centre)/length,y=(d-offset)/width;
        if(Math.abs(x)>1 || Math.abs(y)>1) continue;
        const radius=Math.hypot(x,y)+.18*Math.cos(lobes*Math.atan2(y,x));
        if(radius<.81) return radius<.23 || radius>.57 ? 48 : 86;
    }
    return 128;
}

export function museumFragment(projectedField:string,range:number,cliff=false) {
    return `
uniform vec4 uRotation,uPixel;
uniform vec3 uDrift;

${cliff ? shorePaint : `vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    vec2 axis=mark.ba*2.-1.;
    float along=atan(axis.y,axis.x)/PI2;
    vec2 uv=vec2(d/16.,along);
    vec3 tiles=atlas(uSquare,uv);
    vec3 stone=atlas(uWood,w/1.26);
    // Break up the long rows as the road normals converge. The outer
    // walk uses the larger painted slabs in world space across lot lines.
    vec3 walk=atlas(uGrass,mat2(.032,.021,-.021,.032)*w+.035*stone.rg);
    float edge=smoothstep(12.,20.,d)+1.-smoothstep(.72,.96,dot(axis,axis));
    vec3 base=mix(tiles,walk,min(edge,1.));
    vec3 grain=atlas(uSquare,mat2(.64,.52,-.52,.64)*w+.04*stone.rg);
    base=mix(base,mix(grain,stone,.28),.25*(1.-smoothstep(.04,.3,aa)));
    if(mark.r<.5 && mark.g==0.) {
        vec3 leaves=atlas(uStone,w/17.+.14*walk.rg);
        float stripe=sin(dot(w,vec2(.52,.28)));
        vec3 lawn=mix(vec3(.48,.65,.22),leaves,.26)+.035*stripe;
        vec3 border=mix(leaves*.72,vec3(.85,.34,.19)*walk, smoothstep(.21,.32,mark.r));
        base=mix(base,mix(lawn,border,smoothstep(.04,.17,mark.r)),1.-smoothstep(.36,.5,mark.r));
    }
    // The fountain bowls interrupt the outside edge of each long pool.
    float rim=mark.g*(1.-smoothstep(.31,.5,mark.r));
    base=mix(base,vec3(.98,.84,.59),rim);
    float basin=mark.g*max(cover(3.,abs(d-10.),aa),1.-smoothstep(.19,.28,mark.r));
    if(basin<=0.) return base;
    vec2 flow=mix(vec2((d-7.)/6.,along),w/15.,rim);
    vec3 water=mix(atlas(uWater,flow-vec2(0.,uDrift.x)),
                   atlas(uWater,flow-vec2(0.,uDrift.y)),uDrift.z);
    water=mix(water,atlas(uWater,w*.76+.23*water.rg),.25);
    return mix(base,water,basin);
}`}

void main() {
${projectedField}    float coarse=(2.*field.r-1.)*${range.toFixed(1)},d=8.*field.g-5.5;
    float road=cover(0.,d,aa*1.5),kerb=cover(1.26,d,aa);
    vec3 color=vec3(0.);
    if(kerb<1. && road<1.) color=plaza(w,mark,coarse,aa);
    vec2 phase=field.ba*2.-1.;
    if(kerb>0. && road<1.) {
        vec3 stripe=atlas(uStripe,vec2(clamp(d/1.26,0.,.9999),3.*atan(phase.y,phase.x)/PI2));
        color=mix(color,mix(stripe,uStripeMean,smoothstep(.3,1.,aa*uPixel.z)),kerb);
    }
    if(road>0.) {
        vec3 asphalt=uRoadMean;
        if(aa<.45) asphalt=mix(atlas(uAsphalt,w/2.+.16*atlas(uAsphalt,w/3.61).rg),uRoadMean,smoothstep(.035,.45,aa));
        color=mix(color,asphalt,road);
    }
    color=mix(color,vec3(.09,.16,.38),max(0.,mark.r*255.-128.)*(.31/127.));
    ${cliff ? `color*=mix(vec3(.61,.62,.78),vec3(1.),max(smoothstep(.0,.48,mark.r),smoothstep(3.,7.,coarse)));
    vec2 local=mat2(-uPad0.w,-uPad0.z,uPad0.z,-uPad0.w)*(w-uPad0.xy);
    if(dot(local,local)<1.) color=atlas(uBoost,.5+local*.5);` : ''}
    vec2 axis=normalize(uFinish.zw),offset=w-uFinish.xy;
    float along=dot(offset,axis),across=dot(offset,vec2(-axis.y,axis.x));
    float edge=max(abs(across)-1.,max(-along,along-length(uFinish.zw)));
    if(edge<aa*.5) {
        vec3 checks=atlas(uChalk,vec2(along,across)/6.);
        color=mix(color,checks,cover(0.,edge,aa)*min(1.,2./aa));
    }
    // The highest visible feet sit just in front of the skyline. Keep
    // paving beneath them on both lenses, including the far side of a bend.
    float opacity=1.-smoothstep(94.,135.,depth);
    gl_FragColor=vec4(color*opacity,opacity);
}`;
}
