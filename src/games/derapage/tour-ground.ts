import { museumFragment } from './museum-ground';
import { lavenderFragment } from './lavender-ground';
import type { Tour } from './places';
import type { Track, Vec } from '../../engines/derapage/track';

// Continue the stripe under the fence across the largest half-width step.
export const SNOW_KERB_OVERLAP=.75;

function smooth(a:number,b:number,x:number):number {
    const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
    return t*t*(3-2*t);
}

// The river opens into the distance only from the bridge. Compute both
// camera-dependent weights once for the frame, including the return straight.
export function riverView([x=0,y=0,dx=0,dy=0]:number[],camera:Vec):number[] {
    const length=Math.hypot(dx,dy);
    if(!length) return [0,0,0,0];
    const along=((camera.x-x)*dx+(camera.y-y)*dy)/length;
    const across=Math.abs((camera.y-y)*dx-(camera.x-x)*dy)/length;
    return [length,1/length,smooth(0,15,Math.min(along,length-along))*(1-smooth(18,34,across)),1-smooth(36,58,across)];
}

// Only the six-place renderer uses this field layout. The panorama covers
// the sky and all depths beyond 99 units, including the old haze transition.
export function tourFragment(pads:string[],padFunction:string,projection:string,range:number,relief:number,coast=false,frost=false,canals=false,zones:{kind:string}[]=[],park:boolean|Tour['sand']=false,sunset:boolean|'tesselles'|'brumes'|'clairiere'=false):string {
    const lavender=park==='lavender';
    const alpine=park==='alpine';
    const wet=park==='rain';
    const red=park==='gorges';
    const canyon=park==='canyon';
    const hazards=zones.length>0;
    const uniforms=hazards ? `uniform vec4 uLava, uGap, uRamp, uDeck;
uniform vec3 uRockMean, uLavaMean;
${zones.map(({kind},i)=>kind==='lava' ? '' : 'uniform vec4 uAxis'+String(i)+', uSize'+String(i)+';').join('\n')}
` : '';
    // Resolve the launch before shading the road. The gap takes precedence
    // over the ramp where their inner corners overlap.
    const launch=zones.map(({kind},index)=>{
        if(kind==='lava') return '';
        const i=String(index);
        return `        {
            vec4 axis=uAxis${i}, size=uSize${i};
            vec2 delta=w-axis.xy;
            float x=dot(delta,axis.zw), y=dot(delta,vec2(axis.w,-axis.z));
            if(y>=0. && y<size.y && abs(x)<size.z) {
                vec4 tile=${kind==='gap' ? 'uGap' : 'uRamp'};
                float u=.5+.5*x/size.x;
                ${kind==='gap' ? 'if(abs(x)>=size.x) { tile=uDeck; u=(abs(x)-size.x)/(size.z-size.x); }' : ''}
                gl_FragColor=vec4(texture2D(uRoad,tile.xy+tile.zw*vec2(u,1.-y/size.y)).rgb,1.);
                return;
            }
        }
`;
    }).reverse().join('');
    const surfaces=hazards ? `    if(field.r<.12549) {
        vec2 tile=clamp(mark.gb*3.-1.,0.,1.);
        if(aa>=.6) { gl_FragColor=vec4(uLavaMean,1.); return; }
        vec3 lava=texture2D(uRoad,uLava.xy+tile*uLava.zw).rgb;
        gl_FragColor=vec4(mix(lava,uLavaMean,smoothstep(.08,.6,aa)),1.);
        return;
    }
    if(mark.a>.75) {
${launch}    }
` : '';
    const disk=hazards && pads.length ? `    vec4 disk=vec4(0.);
    if(mark.a>.25 && mark.a<.75) {
        vec4 pad=${pads.map((name,i)=>i===pads.length-1 ? name : 'mark.b<'+((i+.5)*32/255).toFixed(4)+' ? '+name+' : ').join('')};
        vec2 delta=w-pad.xy;
        vec2 local=vec2(dot(delta,vec2(-pad.w,pad.z)),-dot(delta,pad.zw));
        if(dot(local,local)<1.) {
            vec2 offset=pad.xy-uCamera.xy;
            float fade=smoothstep(0.,.4,(length(offset)-1.2)*length(pad.zw)-1.);
            disk.a=1.-fade*smoothstep(1.,3.,-dot(offset,uCamera.zw));
            if(disk.a>0.) disk.rgb=texture2D(uRoad,uBoost.xy+(.5+local*.5)*uBoost.zw).rgb;
            if(disk.a>=1.) { gl_FragColor=disk; return; }
        }
    }
` : '';
    // Each pickup is disjoint from its partner. Only the nearer disc
    // can cover this fragment, so one sample suffices for each pair.
    const pairs=pads.filter((_,i)=>i%2===0).map((a,i)=>{
        const b=pads[2*i+1];
        return b ? 'dot(w-'+a+'.xy,w-'+a+'.xy)<dot(w-'+b+'.xy,w-'+b+'.xy) ? '+a+' : '+b : a;
    });
    // The seven discs are disjoint in these world-space bands. Select a
    // single pad before sampling, including the two on the return straight.
    const boosts=wet && pads.length===5 ? `vec4 pad=w.y< -30. ? (w.x< -6. ? uPad0 : w.x<46. ? uPad1 : uPad2) :
        w.x< -50. ? uPad4 : uPad3;
    color=padColor(color,w,pad);` : red && pads.length===7 ? `vec4 pad=w.x < -60. ? (w.y>0. ? uPad5 : uPad6) :
        w.y>20. ? (w.x>10. ? uPad3 : uPad4) :
        w.x>20. ? uPad2 : w.x < -20. ? uPad0 : uPad1;
    color=padColor(color,w,pad);` : disk ? 'if(disk.a>0.) color=mix(color,disk.rgb,disk.a);' :
        (canyon || red ? pairs : pads).map(name=>'color = padColor(color,w,'+name+');').join('\n    ');
    const verge=alpine ? `    // Mix differently oriented patches of the two painted meadows.
    vec2 patch=mat2(.81,.63,-.63,.81)*w;
    vec3 turf=atlas(uGrass,w/2.+.16*sand.rg);
    vec3 flowers=atlas(uStone,patch/1.5+.18*turf.gb);
    vec3 grass=mix(turf,flowers,.12+.68*mark.a);
    float bank=mark.g*10.-5.+1.7*(flowers.g-.55)+.9*(sand.g-.4);
    if(bank< -1.6) return grass;
    vec3 bed=mix(grass,sand,smoothstep(-1.6,-.15,bank));
    if(bank< -.55) return bed;
    vec2 channel=mark.ra-128./255.;
    float across=(length(channel)*255.-79.)/47.;
    float along=atan(channel.y,channel.x)/PI2;
    // Keep the rocks in the source pinned. Crossfade two short drifts
    // of the painted white water so the reset is never visible.
    vec2 uv=vec2(.5+.32*across,along);
    vec3 pool=atlas(uWater,uv);
    vec3 current=mix(atlas(uWater,uv-vec2(0.,uDrift.x)),
                     atlas(uWater,uv-vec2(0.,uDrift.y)),uDrift.z);
    // The full painting controls the distribution of foam and stone.
    // Two differently oriented crops supply the fine brushwork.
    vec3 guide=mix(pool,current,.85*smoothstep(.04,.31,pool.g-pool.r));
    vec2 grain=patch*.85+vec2(.17*grass.g,.12*sand.b);
    vec3 riffles=atlas(uWater,vec2(.31+.36*fract(grain.x*2.6),grain.y));
    vec3 eddies=atlas(uWater,vec2(.29+.45*fract(w.x*1.77+.3*flowers.r),w.y*.91));
    vec3 wet=mix(riffles,eddies,smoothstep(.3,.7,sand.g));
    vec3 water=mix(sand,wet,smoothstep(-.05,.17,guide.g-guide.r));
    // Resolve the strokes into the local paint colour at grazing angles.
    water=mix(guide,water,.37-.26*smoothstep(.012,.065,aa));
    return mix(bed,water,smoothstep(-.55,.65,bank));` : wet ? `    if(d<2.1) return atlas(uStone,w/1.3);
    vec3 tiles=atlas(uGrass,w/9.);
    // The painted ripples run across the view. Carry the lights with the
    // heading, and the short waves with distance along the viewing ray.
    float ripple=.0025*sin(w.x*2.+w.y);
    vec2 river=vec2(outTexCoord.x*uRiver.x+uRiver.y+ripple,(1.-outTexCoord.y)*1.6+.15-depth*.002);
    vec3 water=atlas(uWater,river);
    float bank=smoothstep(12.,14.,d)*mark.g;
    vec3 quay=mix(tiles,sand,smoothstep(5.,7.,d)*(1.-smoothstep(.06,.32,aa)));
    return mix(quay,water,bank);` : red ? `    vec3 base=mix(mirrored(uGrass,w/15.),sand,mark.g);
    base=mix(base,mirrored(uStone,w/1.3),mark.b);
    // The short axis has only 80 texel intervals. Size the grain for
    // both axes at the nearest visible corner of the wider lens.
    vec4 patchTile=mark.b>mark.g ? uMeadow : uSquare;
    vec3 grain=mirrored(patchTile,w/vec2(1.2,.58));
    base=mix(base,grain,mark.a*.76*mark.g*smoothstep(2.,6.,d)+(.38+.45*mark.a)*mark.b);
    return mix(base,mirrored(mark.b>.5 ? uSquare : uGrass,w/1.3),(.55-.18*mark.b)*(1.-smoothstep(.025,.12,aa))*(1.-mark.g));` : canyon ? '    return mix(sand,mirrored(uGrass,w/8.),smoothstep(6.,9.,d));' : park==='fair' ? '    return mix(sand,mirrored(uGrass,w/9.),smoothstep(8.,10.,d));' : park==='beach' ? '    return mix(mirrored(uGrass,w/9.),sand,mark.g);' : park ? `    vec3 grove=mirrored(uGrass,w/9.)*(.92+.16*mark.a);
    return mix(sand,grove,smoothstep(5.,7.,d));` : hazards ? '    if(aa>=1.) return uRockMean;\n    return mix(mirrored(uGrass,w/9.),uRockMean,smoothstep(.12,1.,aa));' : frost ? `    vec3 snow=mix(mirrored(uGrass,w/6.),mirrored(uMeadow,w/17.),.55);
    return snow*(1.+(mark.g*2.-1.)*RELIEF+.09*(mark.a-.5));` : coast ? `    float water=(mark.g-.502)*8.22;
    float wet=smoothstep(-aa,aa,water);
    vec3 tiles=mix(mirrored(uGrass,w/9.),vec3(.69,.48,.36),.32*smoothstep(.12,.95,aa));
    if(mark.a>.01 && d>5. && d<13.) {
        vec4 rail=texture2D(uRoad,uRails.xy+vec2((d-5.)/8.,fract(atan(phaseY,phaseX)*2./PI2))*uRails.zw);
        tiles=mix(tiles,rail.rgb,rail.a*mark.a);
    }
    if(water < -aa) return tiles;
    vec3 waves=${canals ? 'mirrored(uWater,w/14.)' : 'mix(mirrored(uWater,w/14.),vec3(.025,.61,.65),.74*smoothstep(.08,.58,aa))'};
    waves*=.64+.36*smoothstep(.15,1.4,water);
    return mix(tiles,waves,wet);` : `    float channel=0.;
    vec3 river=vec3(0.);
    if(uRiver.w>0.) {
        vec2 axis=uBridge.zw*uRiver.y, delta=w-uBridge.xy;
        float along=dot(delta,axis), across=dot(delta,vec2(-axis.y,axis.x));
        float bank=min(along,uRiver.x-along);
        float narrow=smoothstep(-3.,2.,bank)*(1.-smoothstep(18.,24.,abs(across)));
        float openWater=smoothstep(-3.,2.,bank+1.65*max(0.,abs(across)-20.));
        float wood=smoothstep(.86,.99,mark.b);
        channel=mix(narrow,openWater,uRiver.z)*uRiver.w*(1.-wood*smoothstep(.35,.8,mark.a));
        if(channel>0.) {
            float deck=wood*smoothstep(.61,.74,mark.g);
            if(deck<1.) {
                river=mirrored(uWater,vec2(across,along)/18.);
                river=mix(river,vec3(.035,.61,.63),.82*smoothstep(.035,.26,aa));
            }
            if(deck>0.) river=mix(river,mirrored(uWood,w/7.),deck);
            if(channel>=1.) return river;
        }
    }
    float square=special*(1.-bridge);
    vec3 ground=vec3(0.);
    if(square<1.) {
        vec2 patch=vec2(w.x+.41*w.y,w.y-.41*w.x);
        vec3 flowers=atlas(uMeadow,vec2(.055+.3*abs(2.*fract(patch.x/94.)-1.),
            .82+.135*abs(2.*fract(patch.y/45.)-1.)));
        ground=mix(atlas(uGrass,w/2.4)+uLift.y,flowers,.19+.56*smoothstep(14.,54.,depth));
        ground*=1.+(mark.g*2.-1.)*RELIEF;
        ground*=1.+.14*(mark.a-1.)*smoothstep(1.6,4.,d);
    }
    if(square>0.) {
        vec2 tile=vec2(dot(w,vec2(.8,.6))/4.5,dot(w,vec2(-.6,.8))/12.);
        vec3 paving=mix(mirrored(uSquare,tile),vec3(.69,.49,.35),.78*smoothstep(.04,.32,aa));
        ground=mix(ground,paving,square);
    }
    return mix(ground,river,channel);`;
    const marks=alpine || wet || red || canyon || coast || hazards ? 'texture2D(uMark,uv)' : 'mix(texture2D(uMark,uv),vec4(0.,.5,0.,1.),smoothstep(20.,38.,d))';
    const bank=park ? 'sand' : coast ? 'phase.x,phase.y' : 'special,bridge';
    const mixAmount=coast ? 'special*(.88-.53*smoothstep(.085,1.,aa))' : '.51*special*(1.-smoothstep(.12,1.,aa))';
    // Extend the paving to the urban rail while keeping lane markings
    // and tile pitch anchored to the original centre line.
    const lines=wet ? `        line=max(line,dash*cover(.1,abs(lateral-3.43),aa));
        asphalt=mix(asphalt,atlas(uChalk,w/4.),line);
` : hazards ? `        line=max(line,dash*cover(.115,abs(lateral-3.43),aa))*(1.-smoothstep(.28,1.,aa));
        if(line<1. && aa<.45 && grain>0.) asphalt=mix(mirrored(uAsphalt,w/5.),uRoadMean,smoothstep(.035,.45,aa));
        if(line>0.) asphalt=mix(asphalt,atlas(uChalk,w/4.),line);
` : coast || frost || park ? `        line=max(line,dash*cover(.115,abs(lateral-3.43),aa));
        asphalt=mix(asphalt,atlas(uChalk,w/4.),line*(1.-smoothstep(.28,1.,aa)));
` : `        line=max(line,(1.-special)*dash*cover(.16,abs(lateral-3.43),aa));
        asphalt=mix(asphalt,vec3(1.,.945,.84),line*(1.-smoothstep(.28,1.,aa)));
`;
    // Reprojecting world coordinates into the 2043-texel sunset panorama
    // needs full precision on both axes, including the first rows of water.
    const precision=sunset===true ? 'precision highp float;' : `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif`;
    const header=`
${precision}
varying vec2 outTexCoord;
uniform sampler2D uField, uRoad, uMark;
uniform vec4 uCamera, uView, uLens, uBox, uKerbStyle, uFinish, uBridge, uRiver;
uniform vec4 uAsphalt, uGrass, uMeadow, uStripe, uStone, uWood, uWater, uSquare, uBoost;
${coast || frost || park || hazards ? 'uniform vec4 uRails, uChalk;\n' : ''}${uniforms}uniform vec3 uLift, uRoadMean, uStripeMean;
uniform float uTop;
const float PI2=6.28318530718;
const float RELIEF=${relief.toFixed(2)};
float cover(float edge,float d,float aa) { return clamp((edge-d)/aa+.5,0.,1.); }
vec3 atlas(vec4 rect,vec2 p) {
    return texture2D(uRoad,rect.xy+fract(p)*rect.zw).rgb;
}
${park==='jardin' || park==='regate' || park==='bocage' || park==='mountain' || park==='vineyard' || park==='marsh' || park==='ribbon' || park==='cliff' || park==='museum' || lavender || alpine ? '' : `vec3 mirrored(vec4 rect,vec2 p) {
    return texture2D(uRoad,rect.xy+abs(2.*fract(.5*p)-1.)*rect.zw).rgb;
}
`}${pads.map(name=>'uniform vec4 '+name+';').join('\n')}`;
    if(park==='jardin') return header+museumFragment(projectedField,range,false,true,false,false,false,false,false,sunset,true);
    if(park==='regate') return header+museumFragment(projectedField,range,false,true,false,false,false,false,true,sunset);
    if(park==='bocage') return header+museumFragment(projectedField,range,false,true,true,false,false,true);
    if(park==='mountain') return header+museumFragment(projectedField,range,false,true,true,false,true);
    if(park==='vineyard') return header+museumFragment(projectedField,range,false,true,true,true);
    if(park==='marsh') return header+museumFragment(projectedField,range,false,true,true);
    if(park==='ribbon') return header+museumFragment(projectedField,range,false,true);
    if(park==='museum' || park==='cliff') return header+museumFragment(projectedField,range,park==='cliff');
    if(lavender) return header+lavenderFragment(projectedField,range);
    if(alpine) return header+`
uniform vec3 uDrift;
vec3 verge(vec2 w,vec4 mark,float aa) {
    vec3 sand=atlas(uWood,w/1.5+.23*atlas(uGrass,w/2.).rg);
${verge}
}
`+alpineMain;
    return header+`
${pads.length && !hazards ? padFunction : ''}
vec3 verge(vec2 w,vec4 mark,float d,float aa,float depth,${park ? 'vec3 sand' : coast ? 'float phaseX,float phaseY' : 'float special,float bridge'}) {
${verge}
}
void main() {
${projection}
    vec4 field=texture2D(uField,uv);
    float coarse=(2.*field.r-1.)*${range.toFixed(1)};
    float d=coarse;
${wet ? '    d=8.*field.g-5.5; vec3 sand=atlas(uWood,w/7.);' : red ? '    d=8.*field.g-5.5; vec3 sand=mirrored(uWood,w/15.);' : park==='beach' ? '    d=10.*field.g-7.; vec3 sand=mirrored(uWood,w/6.);' : park ? '    d=8.*field.g-5.5; vec3 sand=mirrored(uWood,w/6.);' : canals || hazards ? '    float original=18.*field.g-8.; d=original-(uKerbStyle.y-1.4);' : frost ? '    d=18.*field.g-8.-(uKerbStyle.y-1.4);' : coast ? '    if(coarse<1.75) d=13.*field.g-11.;\n    float original=d; d-=uKerbStyle.y-1.4;' : `    if(abs(coarse+1.)<2.6 || abs(coarse+11.)<2.6)
        d=6.*field.g-(coarse < -7. ? 14. : 4.);`}
    vec2 phase=field.ba*2.-1.;
    vec4 mark=${marks};
${canyon ? `    float lip=uKerbStyle.y+.35+mark.g*24.;
    if(coarse>lip && coarse>uKerbStyle.w-.5*distance(w,uCamera.xy)) discard;
    vec3 planks=mirrored(uStone,w.yx/1.3);
    sand=mix(sand,planks,mark.b);
` : ''}${surfaces}${disk}    float special=smoothstep(.15,.38,mark.b), bridge=smoothstep(.63,.86,mark.b);
    float road=cover(0.,d,aa*1.5), kerb=cover(${frost ? (1.4+SNOW_KERB_OVERLAP).toFixed(2) : '1.4'},d,aa);
    vec3 color=vec3(0.);
    if(kerb<1. && road<1.) color=verge(w,mark,${park ? 'coarse' : coast ? 'original' : 'd'},aa,depth,${bank});
    if(kerb>0. && road<1.) {
        vec3 stripe=${hazards ? 'aa*8.>=uBox.w ? uStripeMean : ' : ''}atlas(uStripe,vec2(clamp(d/1.4,0.,.9999),atan(phase.y,phase.x)/PI2));
        stripe=mix(mix(stripe,vec3(1.),uLift.z),uStripeMean,smoothstep(.3,1.,aa*8./uBox.w));
        color=mix(color,stripe,kerb);
    }
    if(road>0.) {
        float lateral=${frost ? '18.*field.g-8.' : coast ? 'original' : 'd'}+uKerbStyle.z;
        float grain=cover(-.20,d,aa*1.5);
        vec3 asphalt=uRoadMean;
        ${hazards ? '' : `if(aa<.45 && grain>0.) asphalt=mix(atlas(uAsphalt,w/${wet ? '5' : '2'}.)+uLift.x,uRoadMean,smoothstep(.035,.45,aa));`}
        ${canals || park || hazards ? '' : 'asphalt=mix(vec3(1.,.967,.92),asphalt,grain);'}
        ${hazards || park ? '' : frost ? 'asphalt=mix(asphalt,mirrored(uStone,w/5.),.06);' : `if(special>0.${coast ? '' : ' && aa<1.'}) {
            vec2 tile=${coast ? 'w/8.' : 'vec2(lateral/14.,atan(phase.y,phase.x)*2./PI2)'};
            vec3 surface=mirrored(bridge<1. ? uStone : uWood,tile);
            if(bridge>0. && bridge<1.) surface=mix(surface,mirrored(uWood,tile),bridge);
            asphalt=mix(asphalt,surface,${mixAmount});
        }`}
${wet ? '        asphalt=mix(asphalt,atlas(uGrass,w/10.)*vec3(1.85,1.34,.30),.12+.30*mark.a);\n' : ''}${canyon ? '        asphalt=mix(asphalt,planks,mark.b);\n' : ''}        // cos(2*pi*.22) and its slope at the end of the dash.
        float dash=cover(-.187381,-phase.x,aa*6.172/uBox.w);
        float line=${wet ? 'cover(.10,abs(d+.82),aa);' : canals || hazards ? 'cover(.12,abs(d+.82),aa);' : frost ? '0.;' : coast ? 'max(cover(.09,abs(d+.9),aa),dash*cover(.1,abs(d+1.6),aa));' : 'max(cover(.14,abs(d+1.6),aa),dash*cover(.17,abs(d+2.8),aa));'}
${lines}        color=mix(color,asphalt,road);
    }
${!wet && !red && !canyon && park && park!=='beach' && park!=='fair' ? `    if(mark.b>0.) {
        float path=smoothstep(.04,.96,mark.b);
        float rut=abs(abs(mark.g*8.-4.)-1.08);
        vec3 earth=sand*vec3(.91,.83,.72)*mix(.79,1.,smoothstep(.06,.39,rut));
        color=mix(color,earth*(.76+.24*path),path);
    }
` : ''}    color=mix(color,vec3(.11,.055,.21),mark.r*.31);
${canyon ? '    color*=mix(vec3(1.),vec3(.62,.75,1.08),mark.a);\n' : ''}    ${boosts}
    vec2 axis=normalize(uFinish.zw), offset=w-uFinish.xy;
    float along=dot(offset,axis), across=dot(offset,vec2(-axis.y,axis.x));
    float edge=max(abs(across)-.47,max(-along,along-length(uFinish.zw)));
    if(edge<aa*.5) {
        vec2 tile=vec2(along,across+1.)*.5;
        vec2 bands=clamp((1.-4.*abs(fract(tile+.25)-.5))/aa,-1.,1.);
        vec3 checks=mix(vec3(.12,.07,.20),vec3(1.,.96,.86),.5-.5*bands.x*bands.y);
        color=mix(color,checks,cover(0.,edge,aa)*min(1.,2./aa));
    }
    ${wet ? `// Let the painted far bank show through beyond the quay.
    float opacity=max(cover(13.,coarse,2.),smoothstep(uRiver.z,uRiver.w,y));
    gl_FragColor=vec4(color*opacity,opacity);` : 'gl_FragColor=vec4(color,1.);'}
}`;
}
export function currentDrift(frame=0) {
    const phase=frame%360/360;
    return [.16*(phase-.5),.16*((phase+.5)%1-.5),Math.abs(2*phase-1)];
}

// All pixels share the camera rotation, pixel scale factors, and
// the pad fade (which depends on the camera, never on the fragment).
export function alpineView(t:Track,camera:Vec & {angle:number},view:{
    focal:number;heightFocal:number;zoom:number;frame?:number;
},period:number) {
    const c=Math.cos(camera.angle),s=Math.sin(camera.angle);
    const fade=t.boosts.map(pad=>{
        const x=pad.x-camera.x,y=pad.y-camera.y;
        return smooth(0,.4,(Math.hypot(x,y)-1.2)/pad.radius-1)*smooth(1,3,-x*c-y*s);
    });

    return {
        uRotation:[c,s,-s,c],
        uPixel:[1/(view.focal*view.zoom),1/(view.heightFocal*view.zoom),8/period,6.172/period],
        uFadeA:fade.slice(0,4),uFadeB:fade.slice(4),
        uDrift:currentDrift(view.frame),
    };
}

const projectedField=`    vec2 screen=vec2(outTexCoord.x,1.-outTexCoord.y)*vec2(uView.y,640.-uTop)+vec2(uView.x,uTop);
    float y=screen.y;
    float depth=uView.w/(y-uView.z);
    vec2 w=uCamera.xy+mat2(uRotation)*vec2(depth-uLens.y,(screen.x-180.)*depth/uLens.x);
    float aa=depth*max(uPixel.x,depth*uPixel.y);
    vec2 uv=(w-uBox.xy)*uBox.z;
    vec4 field=texture2D(uField,uv),mark=texture2D(uMark,uv);
`;

// The stream, meadows, road and pads share a single opaque atlas. Select
// the pad and its frame-wide fade together, then sample only inside it.
const alpineMain=`
uniform vec4 uFadeA, uRotation, uPixel;
uniform vec3 uFadeB;
void main() {
${projectedField}    float d=8.*field.g-5.5;
    float road=cover(0.,d,aa*1.5),kerb=cover(1.4,d,aa);
    vec3 color=vec3(0.);
    if(kerb<1. && road<1.) color=verge(w,mark,aa);
    vec2 phase=field.ba*2.-1.;
    if(kerb>0. && road<1.) {
        vec3 stripe=atlas(uStripe,vec2(clamp(d/1.4,0.,.9999),2.*atan(phase.y,phase.x)/PI2));
        stripe=mix(mix(stripe,vec3(1.),uLift.z),uStripeMean,smoothstep(.3,1.,aa*uPixel.z));
        color=mix(color,stripe,kerb);
    }
    // Sample each paint once, including at the four rows of checks.
    vec2 axis=normalize(uFinish.zw),offset=w-uFinish.xy;
    float along=dot(offset,axis),across=dot(offset,vec2(-axis.y,axis.x));
    float edge=max(abs(across)-1.,max(-along,along-length(uFinish.zw)));
    bool finish=edge<aa*.5;
    vec3 black=vec3(0.),white=vec3(0.);
    if(road>0. || finish) {
        float dash=cover(-.187381,-phase.x,aa*uPixel.w);
        float line=max(cover(.12,abs(d+.82),aa),dash*cover(.1,abs(d+uKerbStyle.z-3.43),aa));
        if(line>0. || finish) white=atlas(uChalk,w/1.63);
        vec3 asphalt=uRoadMean;
        bool grain=aa<.45 && d<aa*.75-.2;
        if(finish || grain) black=atlas(uAsphalt,w/2.);
        if(grain) asphalt=mix(black+uLift.x,uRoadMean,smoothstep(.035,.45,aa));
        color=mix(color,mix(asphalt,white,line),road);
    }
    color=mix(color,vec3(.11,.055,.21),mark.r*.31*(1.-smoothstep(0.,.04,mark.g)));
    vec4 pad;
    float fade;
    if(w.x< -75.) {pad=uPad6;fade=uFadeB.z;}
    else if(w.y>30.) {
        if(w.x>0.) {pad=uPad4;fade=uFadeB.x;}
        else {pad=uPad5;fade=uFadeB.y;}
    } else if(w.y>0.) {pad=uPad3;fade=uFadeA.w;}
    else if(w.x<0.) {pad=uPad0;fade=uFadeA.x;}
    else if(w.x<35.) {pad=uPad1;fade=uFadeA.y;}
    else {pad=uPad2;fade=uFadeA.z;}
    vec2 local=mat2(-pad.w,-pad.z,pad.z,-pad.w)*(w-pad.xy);
    if(dot(local,local)<1. && fade<1.) color=mix(atlas(uBoost,.5+local*.5),color,fade);
    if(finish) {
        vec2 tile=vec2(along,across+1.);
        vec2 bands=clamp((1.-4.*abs(fract(tile+.25)-.5))/aa,-1.,1.);
        vec3 checks=mix(black*black,white,smoothstep(-.5,.5,-bands.x*bands.y));
        color=mix(color,checks,cover(0.,edge,aa)*min(1.,2./aa));
    }
    float opacity=max(max(mark.b,smoothstep(.23,.48,mark.g)),max(1.-smoothstep(.6,.6625,field.r),smoothstep(uRiver.y,uRiver.z,y)));
    gl_FragColor=vec4(color*opacity,opacity);
}`;
