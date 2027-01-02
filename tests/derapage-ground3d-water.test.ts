import { streetFragment } from '../src/games/derapage/street-gl';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { readFileSync, writeFileSync, openSync, closeSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Engine } from '../src/engines/derapage/engine';
import { required } from '../src/engines/derapage/access';
import { MeadowAtlas } from '../src/games/derapage/meadow-atlas';
import { tours } from '../src/games/derapage/places';
import { BEHIND, FOCAL, HORIZON, tourCamera } from '../src/games/derapage/view3d';
import { Ground3d, meadowMaterials, tourShader } from '../src/games/derapage/ground3d';
import { probe } from './derapage-ground3d-checks';

const graniteDir=probe('granite');

it.for(['bocage','regate','spis','jardin','tesselles','brumes','clairiere'] as const)('%s granite has no periodic luminance bands on either world axis',(surface,ctx)=>{
    const dir=graniteDir(ctx),binary=join(dir,'granite');
    // Flatten perspective on a 16 × 16 patch to compare equal world distances.
    const autumn=surface==='clairiere';
    const mixed=autumn || surface==='tesselles' || surface==='brumes';
    const sand=autumn || surface==='brumes' ? 'jardin' : surface==='spis' || surface==='tesselles' ? 'regate' : surface;
    const input=tourShader(autumn ? 5 : mixed ? 4 : 3,false,false,false,[],sand,mixed ? surface : surface==='spis').replace(/vec2 screen=[\s\S]*?mark=texture2D\(uMark,uv\);/,
        'vec2 w=8.*outTexCoord,screen=vec2(180.,400.);float y=400.,depth=10.,aa=.03;vec4 field=vec4(0.),mark=vec4(.5,0.,.5,.5);');
    const shader=join(dir,'granite.frag');
    writeFileSync(shader,autumn || surface==='brumes' ? input.replace('void main()', '#define uAsphalt vec4(3.5/2048.,731.5/1085.,301./2048.,301./1085.)\nvoid main()') :
        surface==='tesselles' ? input.replace('void main()', '#define uAsphalt vec4(795.5/2048.,731.5/1332.,301./2048.,301./1332.)\nvoid main()') : input);
    const fd=openSync(shader,'r');
    const pixels=execFileSync(binary,['public/derapage/'+surface+'/piste.webp'],{stdio:[fd,'pipe','pipe'],maxBuffer:2**21,
        env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}});
    closeSync(fd);
    expect(pixels.length).toBe(512*512*4);
    const axes=[new Float64Array(512),new Float64Array(512)];
    let total=0,squares=0;
    for(let i=0;i<512*512;i++) {
        const l=.299*(pixels[4*i] ?? 0)+.587*(pixels[4*i+1] ?? 0)+.114*(pixels[4*i+2] ?? 0);
        total+=l;
        squares+=l*l;
        axes.forEach((axis,j)=>{
            const k=j ? i>>9 : i%512;
            axis[k]=(axis[k] ?? 0)+l/512;
        });
    }
    // Peak sinusoidal amplitude, 2 to 32 repetitions, including the 2 m grid.
    const peaks=axes.map(axis=>Math.max(...Array.from({length:31},(_,k)=>{
        let a=0,b=0;
        for(const [i,l] of axis.entries()) {
            const phase=2*Math.PI*(k+2)*i/512;
            a+=l*Math.cos(phase);
            b+=l*Math.sin(phase);
        }
        return Math.hypot(a,b)/256;
    })));
    const mean=total/512**2,deviation=Math.sqrt(squares/512**2-mean**2);
    console.log({peaks,mean,deviation});
    expect(Math.max(...peaks)).toBeLessThan(1);
    expect(deviation).toBeGreaterThan(8);
    expect(mean).toBeGreaterThan(45);
    expect(mean).toBeLessThan(85);
});

// Capture what the renderer actually sends at heading zero, without
// duplicating the projection formulas that the join test guards.
function sunsetView(w:number) {
    const h=1234-w,width=640*w/h,zoom=3*h/640;
    const track=new Engine(13,28).track,course=required(tours[13]);
    const height=tourCamera(width,course.camera);
    const uniforms:Record<string,number[]>={};
    const textures={exists:()=>false,addUint8Array:()=>undefined,
        get:()=>({get:()=>({cutX:0,cutY:0,cutWidth:4,cutHeight:4,source:{width:16,height:16}})})};
    const add={shader:({setupUniforms}:{setupUniforms:(set:(name:string,value:number|number[])=>void)=>void})=>({
        setOrigin(){return this;},setDepth(){return this;},setPosition(){return this;},
        setSize(){return this;},setDisplaySize(){return this;},
        setVisible(){setupUniforms((name,value)=>{if(Array.isArray(value)) uniforms[name]=value;});},
    })};
    const ground=new Ground3d({textures,add} as never);
    ground.ready(track,new MeadowAtlas({} as never,'panda').palette,course);
    ground.draw(track,{x:0,y:0,angle:0},{left:180-width/2,width,horizon:HORIZON,heightFocal:height*FOCAL,
        focal:FOCAL,behind:BEHIND,zoom,skyFade:0},{top:0,high:0,haze:0});
    return {river:required(uniforms.uRiver),view:required(uniforms.uView),lens:required(uniforms.uLens)};
}

it.for(['bay','join'] as const)('spis near water matches the painted %s',(mode,ctx)=>{
    const dir=graniteDir(ctx),binary=join(dir,'granite');
    const sheet=JSON.parse(readFileSync('public/derapage/spis/piste.json','utf8')) as import('../src/games/derapage/meadow-atlas').Atlas;
    const cut=(name:string)=>{
        const f=required(sheet.frames[name]).frame;
        return {cutX:f.x,cutY:f.y,cutWidth:f.w,cutHeight:f.h,source:{width:2048,height:1078}};
    };
    // The WebP probe uploads rows top first, unlike Phaser.
    const rect=([x,y,w,h]:readonly number[])=>'vec4('+[x,1-required(y),w,-required(h)].join(',')+')';
    const materials=meadowMaterials(cut,required(tours[13]));
    const uniforms=Object.entries(materials).map(([name,value])=>'#define '+name+' '+rect(value)).join('\n');
    // One turn across the upper half, the band just above the landscape join
    // below it. Sample the water between 125 and 425 rows below the sky.
    const source=tourShader(3,false,false,false,[],'regate',true);
    const shader=source.slice(0,source.indexOf('void main')).replace('vec3 plaza',`
${uniforms}
#define uRotation vec4(1.,0.,0.,1.)
#define uView vec4(0.,1385.,212.,2872.)
#define uLens vec4(318.,10.,0.,0.)
#define uRiver vec4(.5,.77,.0007142857,.00202)
vec3 plaza`)+`
void main(){
    float u=.5+.5*outTexCoord.x;
    float z=2872./(125.+300.*outTexCoord.y);
    vec2 w=vec2(z-10.,700.*outTexCoord.x*z/318.);
    vec3 bay=atlas(${rect([2.5/2048,1-2.5/1078,2043/2048,-723/1078])},vec2(u,.862+.022*outTexCoord.y));
    gl_FragColor=vec4(outTexCoord.y<0. ? bay : plaza(w,vec4(0.),10.,.01),1.);
}`;
    const path=join(dir,'water.frag');
    // At the horizon the first 29 rows must continue the same
    // panorama, before the near-water waves displace its reflection.
    const joinProbe=shader.slice(0,shader.indexOf('void main'))+`
void main(){
    float row=22.+7.*outTexCoord.y;
    float z=2872./row;
    vec2 w=vec2(z-10.,700.*outTexCoord.x*z/318.);
    vec3 sky=atlas(uSquare,vec2(.5+.5*outTexCoord.x,.77+.00202*row));
    gl_FragColor=vec4(abs(sky-plaza(w,vec4(0.),10.,.01)),1.);
}`;

    function render(fragment:string) {
        writeFileSync(path,fragment);
        const fd=openSync(path,'r');
        try {
            const pixels=execFileSync(binary,['public/derapage/spis/piste.webp'],{stdio:[fd,'pipe','pipe'],maxBuffer:2**21,
                env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}});
            expect(pixels.length).toBe(512*512*4);
            return pixels;
        } finally { closeSync(fd); }
    }
    function checkJoin(fragment:string,width:number) {
        const pixels=render(fragment);
        let error=0;
        for(let k=0;k<pixels.length;k++) if(k%4!==3) error+=required(pixels[k]);
        console.log({width,error:error/(512*512*3)});
        expect(error/(512*512*3)).toBeLessThan(.1);
    }
    if(mode==='join') {
        checkJoin(joinProbe,1400);
        for(const [w,base,slope,step] of [
            [390,.7036806100706515,1/925,.003054839071436582],
            [844,.77,1/1400,.002018375815056313],
        ] as const) {
            const {river,view,lens}=sunsetView(w);
            console.log({w,river});
            [.41,base,slope,step].forEach((value,i)=>{expect(river[i]).toBeCloseTo(value,12);});
            const half=required(view[1])/2;
            const fragment=shader.slice(0,shader.indexOf('void main'))
                .replace(/#define uRiver .*/, '#define uRiver vec4('+river.join(',')+')')
                .replace(/#define uView .*/, '#define uView vec4('+view.join(',')+')')
                .replace(/#define uLens .*/, '#define uLens vec4('+lens.join(',')+')')+`
void main(){
    float row=22.+7.*outTexCoord.y;
    float z=uView.w/row;
    float x=${String(half)}*outTexCoord.x;
    vec2 w=vec2(z-uLens.y,x*z/uLens.x);
    vec3 sky=atlas(uSquare,vec2(.41+${String(slope)}*x,${String(base)}+${String(step)}*row));
    gl_FragColor=vec4(abs(sky-plaza(w,vec4(0.),10.,.01)),1.);
}`;
            checkJoin(fragment,w);
        }
        return;
    }
    const pixels=render(shader);
    const mean=(start:number)=>{
        let r=0,g=0,b=0;
        for(let k=start;k<start+512*256*4;k+=4) {
            r+=required(pixels[k]);
            g+=required(pixels[k+1]);
            b+=required(pixels[k+2]);
        }
        return {hue:Math.atan2(Math.sqrt(3)*(g-b),2*r-g-b)*180/Math.PI,
            luminance:(.2126*r+.7152*g+.0722*b)/(512*256)};
    };
    const bay=mean(0),near=mean(512*256*4);
    console.log({bay,near});
    expect.soft(Math.abs(near.hue-bay.hue)).toBeLessThan(6);
    expect(Math.abs(near.luminance-bay.luminance)).toBeLessThan(12);
});

it('sunlight crosses the opening without moving the pavilion',(ctx)=>{
    const dir=graniteDir(ctx),file=join(dir,'sun.frag');
    function sample(point:number) {
        // The probe uploads rows from the top, Phaser uploads them from the bottom.
        const source=streetFragment.replaceAll('texture2D(', 'samplePage(')
            .replace('varying vec2 uv;',`varying vec2 outTexCoord;
vec4 samplePage(sampler2D page,vec2 p){return texture2D(page,vec2(p.x,1.-p.y));}
#define uv (vec2(2.5/1160.,1.-2.5/727.)+(.5+.5*outTexCoord)*vec2(401./1160.,-413./727.))`)
            .replace('varying vec2 paint;',`const vec2 paint=vec2(1.,${(5+point).toFixed(2)});`);
        writeFileSync(file,source);
        const fd=openSync(file,'r');
        try {
            return execFileSync(join(dir,'granite'),['public/derapage/brumes/lieu6.webp','public/derapage/brumes/piste.webp'],
                {stdio:[fd,'pipe','pipe'],maxBuffer:2**21,env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}});
        } finally { closeSync(fd); }
    }
    const centred=sample(77);
    const centres=[76,76.65,77,77.65,78].map(point=>{
        const frame=point===77 ? centred : sample(point);
        let xSum=0,count=0,changed=0;
        for(let i=0;i<512*512;i++) {
            const x=(i%512+.5)*487/512,y=(Math.floor(i/512)+.5)*501/512;
            if(x<155 || x>340 || y<162 || y>288) {
                if(frame.readUInt32LE(4*i)!==centred.readUInt32LE(4*i)) changed++;
            } else if(required(frame[4*i])>245 && required(frame[4*i+1])>240 && required(frame[4*i+2])>185) {
                xSum+=x;
                count++;
            }
        }
        expect(changed).toBe(0);
        return {count,x:Math.round(xSum/Math.max(1,count))};
    });
    expect(required(centres[0]).count).toBeLessThan(100);
    expect(required(centres[4]).count).toBeLessThan(100);
    expect(required(centres[2]).count).toBeGreaterThan(5000);
    for(const [j,x] of [205,247,310].entries()) {
        const sample=required(centres[j+1]);
        expect(sample.count).toBeGreaterThan(2500);
        expect(Math.abs(sample.x-x)).toBeLessThan(3);
    }
});
