import { required } from '../../engines/derapage/access';
import type { Track, Vec } from '../../engines/derapage/track';
import { offset, station, type Tour } from './places';
import { street } from './street';

// The neutral red value is 128. Below it a pale track leads up to a
// doorway, above it a short blue shadow anchors the painted frontage.
export function farmyards(track:Track,tour:Tour,mark:Uint8Array,size:number,x:number,y:number,scale:number) {
    for(let i=0;i<mark.length;i+=4) mark[i]=128;
    function strip(a:Vec,b:Vec,half:number,shade:boolean) {
        const dx=b.x-a.x,dy=b.y-a.y;
        const col=(u:number)=>Math.max(0,Math.min(size-1,Math.floor((u-x)/scale)));
        const row=(v:number)=>Math.max(0,Math.min(size-1,Math.floor((v-y)/scale)));
        const pad=half+scale;
        for(let j=row(Math.min(a.y,b.y)-pad);j<=row(Math.max(a.y,b.y)+pad);j++) {
            for(let i=col(Math.min(a.x,b.x)-pad);i<=col(Math.max(a.x,b.x)+pad);i++) {
                const u=x+(i+.5)*scale-a.x,v=y+(j+.5)*scale-a.y;
                const f=Math.max(0,Math.min(1,(u*dx+v*dy)/(dx*dx+dy*dy)));
                const weight=Math.max(0,Math.min(1,.5+(half-Math.hypot(u-dx*f,v-dy*f))/scale));
                if(!weight) continue;
                const k=4*(j*size+i),old=required(mark[k]);
                if(shade) mark[k]=Math.max(old,128+Math.round(115*weight));
                else if(old<=128) mark[k]=Math.min(old,128-Math.round(127*weight));
            }
        }
    }
    for(const {a,b,site,reverse} of street(track,tour)) {
        const s=station(track,site[0]);
        const path=offset(track,s,(reverse ? 1 : -1)*13.2);
        strip(path,{x:(a.x+b.x)/2,y:(a.y+b.y)/2},1.6,false);
        strip(a,b,1.3,true);
    }
}
// The mark stores the district and canal width in green and a continuous
// eight-segment phase in blue/alpha. Red remains available for cast shadows.
export function lavenderFragment(projectedField:string,range:number) {
    return `
uniform vec4 uRows, uWheat, uPoppies, uVines;
uniform vec3 uDrift;

vec3 verge(vec2 w,vec4 mark,float d,float aa,vec3 sand) {
    vec2 axis=mark.ba*2.-1.;
    float along=atan(axis.y,axis.x)/PI2;
    float zone=mark.g*8.,district=floor(zone+.5);
    float canal=clamp((zone-district)*10.,0.,4.);
    vec3 grass=atlas(uGrass,w/2.1);
    vec2 patch=mat2(.8,.6,-.6,.8)*w;
    vec3 leaves=atlas(uStone,patch/1.26+.2*grass.gb);
    vec3 meadow=mix(grass,leaves,.26+.36*sand.g);
    float edge=d-1.1;
    vec2 row=vec2(edge/8.4,4.*along);
    // The second fold keeps lavender across all three strips.
    vec4 paint=uRows;
    if(district!=2.) {
        if(row.x<1.) {
            if(district==1.) paint=uWheat;
            else if(district==0. || district==4.) paint=uPoppies;
            else paint=uVines;
        } else if(row.x<2.) {
            if(district==0.) paint=uVines;
            else if(district<4.) paint=uPoppies;
            else paint=uWheat;
        } else if(district==0.) paint=uWheat;
        else if(district==1. || district==4.) paint=uVines;
        else if(district>=5.) paint=uPoppies;
    }
    vec3 crop=atlas(paint,row);
    vec3 buds=atlas(paint,patch*.86+.32*crop.rg);
    crop=mix(crop,buds,.30*(1.-smoothstep(.03,.24,aa)));
    float limit=smoothstep(.72,.97,dot(axis,axis))*(1.-smoothstep(22.,27.,d));
    vec3 field=mix(meadow,crop,limit);
    float center=district==2. ? 4.55 : 3.45;
    float track=abs(d-center)+.65*(leaves.g-.45);
    field=mix(field,sand,max(1.-smoothstep(1.38,1.8,track),max(0.,1.-mark.r*1.9921875)));
    if(canal<.6) return field;
    float across=d-9.6;
    float bank=abs(across)-.5*canal+dot(vec2(grass.g,sand.g),vec2(.48,.3))-.366;
    field=mix(sand,field,smoothstep(.8,1.4,bank));
    if(bank>.22) return field;
    vec2 uv=vec2(2.*along+.07*leaves.g,across/5.+.5);
    vec3 water=mix(atlas(uWater,uv-vec2(uDrift.x,0.)),atlas(uWater,uv-vec2(uDrift.y,0.)),uDrift.z);
    vec2 ripples=vec2(.75*w.x,2.25*w.y)+.24*water.rg;
    water=mix(water,atlas(uWater,ripples),.34);
    return mix(water,field,smoothstep(-.22,.22,bank));
}
uniform vec4 uRotation,uPixel;
uniform vec2 uFadeA;
void main() {
${projectedField}    float coarse=(2.*field.r-1.)*${range.toFixed(1)},d=8.*field.g-5.5;
    float road=cover(0.,d,aa*1.5),kerb=cover(1.26,d,aa);
    vec3 color=vec3(0.);
    if(kerb<1. && road<1.) color=verge(w,mark,coarse,aa,atlas(uWood,w/1.27));
    vec2 phase=field.ba*2.-1.;
    if(kerb>0. && road<1.) {
        vec3 stripe=atlas(uStripe,vec2(clamp(d/1.26,0.,.9999),3.*atan(phase.y,phase.x)/PI2));
        color=mix(color,mix(stripe,uStripeMean,smoothstep(.3,1.,aa*uPixel.z)),kerb);
    }
    if(road>0.) {
        vec3 asphalt=uRoadMean;
        if(aa<.45 && d<aa*.75-.2) asphalt=mix(atlas(uAsphalt,w/2.),uRoadMean,smoothstep(.035,.45,aa));
        float dash=cover(-.187381,-phase.x,aa*uPixel.w);
        float line=max(cover(.12,abs(d+.82),aa),dash*cover(.1,abs(d+uKerbStyle.z-3.43),aa));
        asphalt=mix(asphalt,atlas(uChalk,w/1.62),line*(1.-smoothstep(.28,1.,aa)));
        color=mix(color,asphalt,road);
    }
    color=mix(color,vec3(.09,.16,.38),max(0.,mark.r*255.-128.)*(.31/127.));
    // The two pads lie wholly on opposite sides of the world Y axis.
    vec4 pad=w.x>0. ? uPad0 : uPad1;
    vec2 local=mat2(-pad.w,-pad.z,pad.z,-pad.w)*(w-pad.xy);
    if(dot(local,local)<1.) color=mix(atlas(uBoost,.5+local*.5),color,w.x>0. ? uFadeA.x : uFadeA.y);
    vec2 axis=normalize(uFinish.zw),offset=w-uFinish.xy;
    float along=dot(offset,axis),across=dot(offset,vec2(-axis.y,axis.x));
    float edge=max(abs(across)-1.,max(-along,along-length(uFinish.zw)));
    if(edge<aa*.5) {
        vec2 bands=clamp((1.-4.*abs(fract(vec2(along,across)+.25)-.5))/aa,-1.,1.);
        vec3 checks=mix(vec3(.12,.07,.20),vec3(1.,.96,.86),.5-.5*bands.x*bands.y);
        color=mix(color,checks,cover(0.,edge,aa)*min(1.,2./aa));
    }
    float opacity=max(1.-smoothstep(1.4,8.,coarse),smoothstep(uRiver.z,uRiver.w,y));
    gl_FragColor=vec4(color*opacity,opacity);
}`;
}
