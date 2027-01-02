import { marshPaint } from './marsh-ground';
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

export function museumFragment(projectedField:string,range:number,cliff=false,ribbon=false,marsh=false,vineyard=false,mountain=false,bocage=false,regatta=false,sunset:boolean|'tesselles'|'brumes'|'clairiere'=false,garden=false) {
    const autumn=sunset==='clairiere',mist=autumn || sunset==='brumes';
    return `
uniform vec4 uRotation,uPixel;
uniform vec3 uDrift;

${mist ? mistPaint(autumn) : garden ? gardenPaint : sunset==='tesselles' ? mosaicPaint : regatta ? harbourPaint(sunset) : bocage ? springPaint : mountain ? mountainPaint : vineyard ? `vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    vec3 grain=atlas(uStone,w/2.3);
    vec3 gold=atlas(uSquare,w/16.+.18*grain.rg);
    vec3 litter=atlas(uRails,mat2(.12,.07,-.07,.12)*w+.09*gold.rg);
    vec3 gravel=atlas(uStone,w/8.+.09*grain.rg);
    vec3 earth=mix(gravel,gold,smoothstep(1.,4.,d));

    // The two axes also locate the upright vines. Let the furrows
    // bend together, keeping a clear shoulder before the first trunks.
    vec2 plot=mat2(.8,-.6,.6,.8)*w;
    float crossRow=plot.y+1.6*sin(.07*plot.x);
    float lane=abs(fract(crossRow/9.)-.5)*9.;
    vec3 leaves=atlas(uGrass,plot/7.+.06*litter.rg);
    float rank=smoothstep(8.,13.,d)*cover(1.2+leaves.g,lane,max(1.6,aa));
    float light=sin(.21*crossRow)+.48*cos(.37*plot.x);
    vec3 vine=leaves*mix(vec3(.71,.32,.49),vec3(1.,.91,.54),smoothstep(.2,1.3,light));
    vine*=.63+.68*litter.r;

    // Tint the small brush strokes olive and straw, leaving the painted
    // clusters of red and yellow leaves in their original colours.
    vec3 turf=atlas(uGrass,mat2(.19,.08,-.08,.19)*w+.045*grain.rg);
    float tufts=sin(.84*plot.y+.5*sin(plot.x))+.65*cos(1.7*plot.x);
    float meadow=smoothstep(1.7,3.8,d+tufts);
    vec3 grass=turf*mix(vec3(.56,1.01,.52),vec3(.97,1.19,.74),.47+.24*tufts);
    grass=mix(grass,leaves,smoothstep(.49,.67,leaves.r-leaves.g));
    grass=mix(grass,litter,smoothstep(.47,.68,litter.g));
    return mix(earth,mix(grass,vine,rank),meadow);
}` : marsh ? marshPaint : cliff ? shorePaint : ribbon ? pasture : `vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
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
        ${garden || regatta || bocage ? `if(aa<.45) {
            // Fold at texel centres and cancel the painted corner light.
            // Two oblique waves keep adjacent folds from forming straight rows.
            vec2 grain=abs(2.*fract(mat2(.12,.09,-.09,.12)*w)-1.);
            ${autumn ? 'vec2 jitter=grain;' : 'vec2 jitter=texture2D(uRoad,uAsphalt.xy+grain*uAsphalt.zw).rg;'}
            vec2 p=${garden || regatta ? 'mat2(.38,.23,-.23,.38)*w' : 'w*.41'}+.045*jitter+.09*sin(mat2(.83,1.31,1.57,-.72)*w);
            vec2 uv=abs(2.*fract(.5*p)-1.);
            vec3 stone=texture2D(uRoad,uAsphalt.xy+uv*uAsphalt.zw).rgb;
            stone+=${sunset==='tesselles' ? '.040*uv.x+.030*uv.y-.197' : garden ? '.012*uv.x+.055*uv.y*uv.y-.185' : regatta ? '.055*uv.x+.074*uv.y-.0645' : '.078*(uv.x+uv.y-1.)'};
            asphalt=mix(stone,uRoadMean,${autumn ? '.32+.68*' : ''}smoothstep(.035,.45,aa));
        }` : 'if(aa<.45) asphalt=mix(atlas(uAsphalt,w/2.+.16*atlas(uAsphalt,w/3.61).rg),uRoadMean,smoothstep(.035,.45,aa));'}
        ${mountain ? `if(mark.g>.5) {
            vec2 path=mark.ba*2.-1.;
            float plank=atan(path.y,path.x)/PI2;
            float cut=floor((w.x-.57*w.y)/3.2);
            float across=fract((w.x-.57*w.y)/3.2);
            if(mod(cut,2.)>0.) across=1.-across;
            asphalt=atlas(uWood,vec2(across,plank+.5));
        }
        asphalt*=mix(vec3(.58,.68,.62),vec3(1.),smoothstep(.0,.48,mark.r));` : marsh ? `vec2 path=mark.ba*2.-1.;
        if(dot(path,path)>.51) asphalt=atlas(uWood,vec2(w.y/6.,atan(path.y,path.x)/PI2));
        asphalt*=mix(vec3(.61,.7,.62),vec3(1.),smoothstep(.0,.48,mark.r));` : ''}
        color=mix(color,asphalt,road);
    }
    color=mix(color,vec3(.09,.16,.38),max(0.,mark.r*255.-128.)*(.31/127.));
    ${cliff ? `color*=mix(vec3(.61,.62,.78),vec3(1.),max(smoothstep(.0,.48,mark.r),smoothstep(3.,7.,coarse)));
    vec2 local=mat2(-uPad0.w,-uPad0.z,uPad0.z,-uPad0.w)*(w-uPad0.xy);
    if(dot(local,local)<1.) color=atlas(uBoost,.5+local*.5);` : ''}
    ${ribbon ? `vec4 pad=${autumn ? '(w.x< -72. ? uPad4 : w.x< -24. ? uPad3 : w.y<0. ? uPad0 : w.x>52. ? uPad1 : uPad2)' : mist ? '(w.y<0. ? uPad0 : w.x>65. ? uPad1 : w.x>0. ? uPad2 : uPad3)' : sunset==='tesselles' ? '(w.x<0. ? (w.y<0. ? uPad0 : uPad3) : (w.y<0. ? uPad1 : uPad2))' : garden ? 'uPad0' : (regatta ? 'w.y>0. ? uPad2 : ' : bocage ? 'w.x< -55. ? uPad2 : ' : mountain ? 'w.x< -60. ? uPad2 : ' : '')+'distance(w,uPad0.xy)<distance(w,uPad1.xy) ? uPad0 : uPad1'};
    vec2 local=mat2(-pad.w,-pad.z,pad.z,-pad.w)*(w-pad.xy);
    if(dot(local,local)<1.) color=atlas(uBoost,.5+local*.5);` : ''}
    vec2 axis=normalize(uFinish.zw),offset=w-uFinish.xy;
    float along=dot(offset,axis),across=dot(offset,vec2(-axis.y,axis.x));
    float edge=max(abs(across)-${ribbon ? '2.9' : '1.'},max(-along,along-length(uFinish.zw)));
    if(edge<aa*.5) {
        vec3 checks=atlas(uChalk,vec2(along,across)/${ribbon ? '5.8' : '6.'});
        color=mix(color,checks,cover(0.,edge,aa)*min(1.,2./aa));
    }
    // The highest visible feet sit just in front of the skyline. Keep
    // paving beneath them on both lenses, including the far side of a bend.
    ${bocage ? `// Blend distant fields into the painted hedgerows along the
    // viewing radius, keeping the full road beneath the barriers.
    depth+=smoothstep(2.,9.,coarse)*max(0.,distance(w,uCamera.xy)-depth+10.+5.*sin(.24*w.x+.31*w.y));` : ''}
    ${mist ? `// The last row of the painted sky meets an opaque bank of mist.
    float turn=uRiver.x+(screen.x-180.)*uRiver.y;
    float ridge=sin(31.*turn+uDrift.x)*1.25+sin(67.*turn)*.5;
    // Even at depth 180 the lowest foot is 15.95 rows below the horizon.
    float veil=smoothstep(0.,12.,y-214.-ridge);
    vec3 haze=atlas(uMeadow,vec2(turn,max(.62,212.*uRiver.z)+(min(y,284.)-212.)*uRiver.z));
    ${autumn ? '' : `float glow=uRiver.w;
    float gold=sin(3.14159*clamp((y-193.)/138.,0.,1.));
    ` }
    haze=mix(haze,${autumn ? 'vec3(.98,.82,.69)' : 'vec3(.76,.55,.91)'},.54*smoothstep(241.,265.,y));
    color=mix(haze,color,veil*(.68+.32*smoothstep(229.,282.,y)));
    ${autumn ? '' : `color=mix(color,vec3(1.,.79,.43),.847*gold*gold*glow*smoothstep(241.,253.,y)*(1.-road));`}
    float opacity=1.;` : `float opacity=1.-smoothstep(${garden ? '55.,97.' : bocage || mountain ? '49.,96.' : '94.,135.'},depth);`}
    ${mountain ? `if(d>1.26) {
        float bank=smoothstep(.15,.83,mark.g+.19*color.g);
        opacity*=1.-bank;
    }` : ''}
    gl_FragColor=vec4(color*opacity,opacity);
}`;
}

// Long brush strokes follow the verge. Two world-space paintings cross
// the normals so the grass stays continuous even in the tightest folds.
const pasture=`
vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    vec2 axis=mark.ba*2.-1.;
    float along=atan(axis.y,axis.x)/PI2;
    vec3 grain=atlas(uGrass,w/3.7);
    vec3 lime=atlas(uSquare,w/32.);
    vec3 grass=atlas(uGrass,mat2(.024,.012,-.012,.024)*w+.012*lime.gb);
    vec3 field=mix(grass,lime,.55*smoothstep(.27,.65,grain.g));
    vec3 hay=atlas(uRails,vec2(d/18.,along)+.14*lime.gb);
    field=mix(field,hay,.34*smoothstep(.27,.58,lime.r));
    vec3 path=atlas(uWood,vec2(d/6.,along*3.));
    float off=d+.8*grass.r+lime.b;
    field=mix(field,path,cover(1.1,abs(off-5.),aa));
    // Retain the petals in the broad strokes, including the pale daisies.
    float petals=smoothstep(.27,.55,max(grass.b,grass.r-.35*grass.g));
    field=mix(mix(field,grain,.13),grass,petals);
    field=mix(field,vec3(.54,.74,.19),.46*smoothstep(.04,.44,aa));
    float stream=mark.g*cover(3.,abs(off-25.5),aa);
    if(stream<=0.) return field;
    vec2 uv=vec2(d/8.,along);
    vec3 water=mix(atlas(uWater,uv-vec2(0.,uDrift.x)),
                   atlas(uWater,uv-vec2(0.,uDrift.y)),uDrift.z);
    return mix(field,water,stream);
}`;

// Two scales of moss-covered schist under fallen leaves. Bare gravel
// follows only the narrow, uneven lip beside the painted kerb.
const mountainPaint=`
vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    vec3 scree=atlas(uGrass,w/2.6);
    vec3 rock=atlas(uStone,w/5.2+.08*scree.rg);
    vec3 moss=atlas(uRails,mat2(.19,.084,-.084,.19)*w+.09*rock.gb);
    vec3 fern=atlas(uRails,w/11.+.18*moss.gb);
    vec3 litter=atlas(uSquare,w/4.7+.13*fern.rg);
    vec3 turf=mix(moss,fern,.48);
    vec3 grove=atlas(uRails,mat2(.046,.015,-.015,.046)*w+.085*fern.rg);
    turf=mix(turf,grove,smoothstep(.29,.64,grove.g));
    float sun=smoothstep(.23,.59,grove.g+.32*fern.r);
    turf*=mix(vec3(.94,1.12,.97),vec3(1.48,1.39,.94),sun);
    turf=mix(turf,litter,.68*smoothstep(.28,.61,fern.r+.2*rock.r));
    return mix(mix(rock,scree,.35),turf,smoothstep(1.35,2.4,d+1.2*moss.g));
}`;

// The green channel selects the local ground. Blend the two scales of
// each painting in world space to break up streaks on the inside bends.
const springPaint=`
vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    vec2 path=mark.ba*2.-1.;
    float along=atan(path.y,path.x)/PI2;
    vec3 grain=atlas(uGrass,w/2.7);
    vec3 turf=atlas(uRails,mat2(.12,.06,-.06,.12)*w+.09*grain.gb);
    vec3 field=mix(turf,grain,.42);
    vec3 stones=atlas(uStone,w/3.2+.07*grain.rg);
    field=mix(stones,field,smoothstep(1.35,2.4,d+1.1*turf.g));

    if(mark.g>.8) {
        vec2 uv=w/4.2+.013*grain.gb;
        vec3 lake=atlas(uWater,uv-vec2(0.,.04*sin(uDrift.x*PI2/.16)));
        vec3 ripples=atlas(uWater,w/1.94+.045*lake.gb);
        return mix(field,mix(lake,ripples,.35),smoothstep(.8,.96,mark.g));
    }
    if(mark.g>.4) return mix(field,atlas(uSquare,w/6.+.15*turf.gb),smoothstep(.4,.6,mark.g));
    vec3 boards=atlas(uWood,vec2(d/6.,along*2.));
    return mix(field,boards,smoothstep(.15,.24,mark.g)*cover(1.7,abs(d-5.),aa));
}`;

// Only open sections carry a quay. The coarse field uses local road
// width, so its zero follows the same turns as the collision rail.
const quayEdge=`
    float lip=d-uKerbStyle.y;
    bool quay=mark.b>.05;
    if(quay && lip<.64 || mark.g>.5) {`;
const wash='if(quay && lip<.94) sea+=.25*smoothstep(.35,.8,foam);';

// Two painted wave fields travel at different angles. The smaller
// ripples also displace the crests, keeping their edges out of phase.
const harbourPaint=(sunset:boolean)=>`
vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    ${quayEdge}
        vec3 stone=atlas(uStone,w/2.1);
        if(quay && lip<.64) return stone*(lip>.46 ? 1.2 : .91);
        vec3 paving=atlas(uGrass,mat2(.31,.18,-.18,.31)*w+.035*stone.rg);
        return mix(paving,stone,.27);
    }
    ${sunset ? `// Continue the cylindrical panorama along the same ray as the sky.
    float z=dot(w-uCamera.xy,uRotation.xy)+uLens.y;
    float x=dot(w-uCamera.xy,uRotation.zw)*uLens.x/z;
    float ray=uRiver.x+x*uRiver.z;
    float row=uView.w/z;
    float nearWater=smoothstep(29.,103.,row);
    // Stagger the short wavelets on long, gently bending swells.
    vec2 p=vec2(x*.00165+dot(uCamera.xy,uRotation.zw)*.026,row*.0076);
    p.y+=.022*sin(13.*p.x+row*.046)+.01*cos(29.*p.x-row*.023);
    float wave=mix(atlas(uWater,p+vec2(uDrift.x,0.)).r,atlas(uWater,p+vec2(uDrift.y,0.)).r,uDrift.z);
    float crest=atlas(uRails,p*vec2(2.7,1.9)+.013*wave).r;
    vec3 sky=atlas(uSquare,vec2(ray+.014*nearWater*(wave-.45),
        uRiver.y+min(row,74.)*uRiver.w-.085*nearWater*crest));
    vec3 copper=mix(vec3(.30,.105,.28),vec3(1.,.51,.29),smoothstep(.06,.68,wave));
    vec3 sea=mix(sky,copper,.44*nearWater);
    float foam=wave;
    ${wash}
    return sea+nearWater*smoothstep(1.49,1.88,crest+wave)*vec3(.57,.48,.21);` : `
    // Wrap an integral number of wave trains around the harbour.
    // The azimuth is periodic even across the negative x axis.
    float turn=atan(w.y,w.x)/PI2;
    vec2 flow=w+.54*sin(mat2(.42,.27,-.23,.56)*w);
    vec2 uv=mat2(.38,.19,-.19,.38)*flow;
    vec3 tide=mix(atlas(uWater,uv+vec2(uDrift.x,0.)),atlas(uWater,uv+vec2(uDrift.y,0.)),uDrift.z);
    vec3 swell=atlas(uSquare,mat2(.34,-.24,.24,.34)*flow+.045*tide.gb);
    vec3 surf=atlas(uRails,w/2.+.06*swell.gb);
    // Let larger rollers take over only as their texels recede.
    float r=length(w)+.95*sin(turn*PI2*14.)+.8*sin(dot(w,vec2(.31,.43)));
    vec3 rollers=atlas(uSquare,vec2(r/6.,turn*102.+.04*r)+.05*tide.gb);
    vec3 offshore=atlas(uWater,vec2(r/15.,turn*43.-.015*r)+.05*rollers.rg);
    vec3 sea=mix(tide,swell,.2+.6*swell.r);
    sea=mix(sea,rollers,.79*smoothstep(.017,.036,aa));
    sea=mix(sea,offshore,.83*smoothstep(.045,.094,aa));
    sea=mix(sea,vec3(.10,.31,.57),.47*smoothstep(.19,.62,aa));
    float foam=surf.g;
    ${wash}
    return mix(sea,surf,.35*(1.-smoothstep(1.,3.,d)));`}
}`;

const mistPaint=(autumn:boolean)=>`
uniform vec4 uChecks;
vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    vec2 p=mat2(.31,.18,-.18,.31)*w;
    ${autumn ? `vec3 straw=atlas(uSquare,p*.59);
    vec3 leaves=atlas(uChecks,p*.84+.06*straw.rg);
    vec3 bank=mix(straw,leaves,.22);
    if(mark.g<.12) return bank;
    vec3 gravel=atlas(uStone,p+.06*straw.gb);
    if(mark.g<.45) return mix(bank,gravel,.64*smoothstep(.12,.32,mark.g));
    // Furrows in the cleared strips between the three contour rows.
    float alley=smoothstep(.9,2.7,abs(mod(d,8.)-4.));
    float groove=sin(8.*d+1.3*gravel.g)*(1.-smoothstep(.07,.38,aa));
    vec3 soil=mix(gravel,leaves,.34)*vec3(.84,.72,.56)*(.94+.09*groove);
    if(mark.g<.59) return mix(bank,soil,alley);
    vec3 sand=mix(bank,leaves,(1.-smoothstep(4.,22.,d))*gravel.r);
    if(mark.g<.71) return sand;
    vec2 q=w*.14;
    vec3 tide=mix(atlas(uWater,q+vec2(uDrift.x,0.)),atlas(uWater,q+vec2(uDrift.y,0.)),uDrift.z);
    vec3 pool=mix(tide,atlas(uRails,p*.17+.05*tide.rg),.23);
    return mix(gravel,pool,smoothstep(.71,.81,mark.g));` : `vec3 moss=atlas(uGrass,p);
    vec3 path=atlas(mark.g>.45 ? uWood : uStone,p+.05*moss.gb);
    vec3 bank=mix(moss,path,smoothstep(.04,.29,mark.g));
    if(mark.g<.59) return bank;
    vec3 sand=atlas(uChecks,p+.04*path.rg);
    if(mark.g<.71) return sand;
    vec2 wave=w+.46*sin(mat2(.43,.29,-.28,.53)*w);
    vec2 q=mat2(.075,.031,-.031,.075)*wave;
    vec4 poolTile=mark.g>.93 ? uWater : uSquare;
    vec3 tide=mix(atlas(poolTile,q+vec2(uDrift.x,0.)),atlas(poolTile,q+vec2(uDrift.y,0.)),uDrift.z);
    vec3 jade=atlas(uRails,mat2(.046,-.024,.024,.046)*wave+.07*tide.gb);
    vec3 pool=mix(tide,jade,.32);
    float z=dot(w-uCamera.xy,uRotation.xy)+uLens.y;
    float turn=uRiver.x+dot(w-uCamera.xy,uRotation.zw)*uLens.x*uRiver.y/z;
    vec3 sky=atlas(uMeadow,vec2(turn+.018*(jade.g-.5),.57+.12*tide.r));
    return mix(sand,mix(pool,sky,.31),smoothstep(.71,.81,mark.g));`}
}`;


const gardenPaint=`
vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    vec3 gravel=atlas(uStone,w/2.1);
    vec3 leaves=atlas(uGrass,mat2(.31,.18,-.18,.31)*w+.04*gravel.rg);
    vec3 path=mix(gravel,atlas(uWood,w*.53+.07*leaves.gb),smoothstep(.36,.54,mark.g));
    vec3 base=mix(leaves,path,smoothstep(.04,.29,mark.g));
    if(mark.g<.59) return base;
    vec2 wave=w+.46*sin(mat2(.43,.29,-.28,.53)*w);
    vec2 uv=mat2(.075,.031,-.031,.075)*wave;
    vec3 tide=mix(atlas(uWater,uv+vec2(uDrift.x,0.)),atlas(uWater,uv+vec2(uDrift.y,0.)),uDrift.z);
    vec3 pool=atlas(uRails,mat2(.046,-.024,.024,.046)*wave+.07*tide.gb);
    vec3 stone=atlas(uSquare,w*.51);
    return mix(mix(base,stone,smoothstep(.59,.68,mark.g)),mix(tide,pool,.21),smoothstep(.69,.78,mark.g));
}`;

// Two independent paintings keep bright reflections moving across the basins.
const mosaicPaint=`
vec3 plaza(vec2 w,vec4 mark,float d,float aa) {
    ${quayEdge}
        vec3 tile=atlas(uStone,w*.54);
        if(quay && lip<.64) return tile*(lip>.46 ? 1.2 : .91);
        vec3 slab=atlas(uWood,mat2(.31,.18,-.18,.31)*w+.035*tile.rg);
        return mix(slab,tile,smoothstep(.72,.96,mark.g));
    }
    float z=dot(w-uCamera.xy,uRotation.xy)+uLens.y;
    float x=dot(w-uCamera.xy,uRotation.zw)*uLens.x/z;
    float row=uView.w/z;
    vec2 uv=vec2(.0021*x+.021*dot(uCamera.xy,uRotation.zw),.009*row);
    uv.y+=.028*sin(uv.x*12.+row*.03);
    vec3 tide=mix(atlas(uWater,uv+vec2(uDrift.x,0.)),atlas(uWater,uv+vec2(uDrift.y,0.)),uDrift.z);
    vec3 swell=atlas(uRails,uv*vec2(1.7,1.45)+.048*tide.gb);
    float nearWater=smoothstep(29.,110.,row);
    vec3 reflection=atlas(uSquare,vec2(uRiver.x+x*uRiver.z+.018*nearWater*(swell.g-.5),
        uRiver.y+min(row,54.)*uRiver.w-.16*nearWater*tide.r));
    vec3 sea=mix(reflection,mix(tide,swell,.38),.77*nearWater);
    float foam=swell.r;
    ${wash}
    return sea;
}`;
