import { groundKey, groundViews, vergeMask } from './verge-mask';
import type Phaser from 'phaser';
import { required } from '../../engines/derapage/access';
import { meadowKey } from './meadow-atlas';
import type { Batch } from './street-view';

export const streetVertex=`
attribute vec4 point;
attribute vec3 material;
uniform vec2 viewport;
varying vec2 uv;
varying vec2 paint;
void main(){
    float w=material.x;
    gl_Position=vec4((point.xy*viewport+vec2(-1.,1.))*w,w-4.,w);
    uv=vec2(point.z,1.-point.w);
    paint=material.yz;
}`;
export const streetFragment=`
precision highp float;
uniform sampler2D sheet;
varying vec2 uv;
varying vec2 paint;
uniform vec4 rockMap;
uniform vec4 rockLimits;
${vergeMask}

// Continuous along a bank and across the join with its overhang.
float hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
}
float stone(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y)-.5;
}
vec3 sandstone(vec2 p,float detail){
    // Wind-carved folds, with thinner beds pinching out in their hollows.
    float fold=stone(p*vec2(.108,.143));
    float ledge=stone(p*vec2(.26,.32)+fold);
    float chip=stone(p*vec2(2.4,5.));
    float grit=detail*stone(p*vec2(12.,20.));
    float y=p.y+.22*p.x+6.*fold+1.6*ledge+.096*chip+.023*grit;
    float bed=stone(vec2(p.x*.095,y*.52));
    float lamina=stone(vec2(p.x*.42,y*2.7));
    float edge=fract(y*.56+.41*bed+.13*lamina);
    float cut=smoothstep(.04,.31,ledge+.3*chip+.1);
    float crack=abs(fract(.28*p.x+.39*ledge+.09*bed+.024*chip)-.5);
    float shade=.49+.46*fold+.62*bed+.34*ledge+.19*lamina+.09*chip+.075*grit;
    shade+=detail*(.19*smoothstep(.62,1.,edge)-.17*(1.-smoothstep(.0,.16,edge)));
    cut*=detail;
    shade-=cut*.42*(1.-smoothstep(.002,.016,crack));
    shade+=cut*.19*(1.-smoothstep(.0,.012,abs(crack-.022)));
    shade+=detail*.11*stone(vec2(.8*p.x,8.*y));
    vec3 red=mix(vec3(.32,.096,.24),vec3(.88,.365,.36),smoothstep(-.1,.68,shade));
    return mix(red,vec3(1.,.79,.52),smoothstep(.58,1.12,shade));
}
// The same brass ribs continue into the water. Coordinates are fractions
// of the full painting, so a change of viewing angle cannot move the sill.
vec3 marquee(vec2 p){
    float ripple=stone(p*vec2(54.,210.));
    float glow=stone(p*vec2(14.,42.));
    if(p.y>.5) p.x+=.018*ripple;
    vec2 d=vec2(p.x-.5,abs(p.y-.5)-.18);
    float r=length(d);
    vec3 gold=vec3(1.,.72,.24);
    vec3 dark=vec3(.32,.11,.25);
    vec3 color=mix(dark,vec3(.63,.43,.68),.6+.32*sin(p.x*86.));
    if(d.y>0. && r<.385){
        float rib=atan(d.x,d.y)*11./3.141593;
        float panel=abs(fract(rib)-.5);
        color=mix(vec3(.96,.03,.43),vec3(.02,.88,.84),step(.5,fract(.5*rib)));
        color*=.60+.35*sin(8.*r)+.3*panel;
        color+=.31*pow(panel*2.,4.)+.18*glow;
        if(r>.345) color=mix(color,dark,smoothstep(.345,.378,r));
        if(r<.113 || panel>.46 || r>.37) color=gold*(.84+.24*cos(62.*rib));
    }else if(d.y<0. && abs(d.x)<.22){
        float bar=abs(fract(d.x*9.)-.5);
        color=mix(dark,gold+.17*cos(d.y*39.),smoothstep(.036,.16,bar));
        color*=.65+.35*smoothstep(-.18,-.045,d.y)+.38*glow;
        if(abs(d.y+.135)<.006 || abs(d.y+.05)<.005) color=dark;
    }
    if(abs(d.y)<.017 || (d.y<0. && abs(abs(d.x)-.30)<.014)) color=gold;
    if(abs(d.y)<.012) color*=.52+.62*step(.38,fract(24.*p.x));
    if(p.y>.5) color*=.85+.28*cos(391.*p.y)+.4*ripple;
    return clamp(color+ripple*.18,0.,1.);
}
uniform sampler2D horizon;
vec4 eclaircie(vec4 initial, float point) {
    vec4 cadre=vec4(2.5/1160.,1.-2.5/727.,401./1160.,-413./727.);
    vec4 ciel=vec4(2.5/2048.,1.-2.5/1085.,2043./2048.,-723./1085.);
    vec2 local=(uv-cadre.xy)/cadre.zw;
    vec2 p = local * vec2(487.,501.);
    float x = p.x, y = p.y;
    float g = max(166.-(y-185.)*.048,193.-(y-162.)*.92);
    float d = min(331.+(y-185.)*.053,303.+(y-162.)*.94);
    float bord = min(min(x-g,d-x),min(y-162.,288.-.215*abs(x-248.)-y));
    if (bord <= 0. || point == 77.) return initial;
    float dx = clamp((point-77.)*122.,-126.,126.);
    float u = x-dx;
    float poids = clamp(min(u-176.,321.-u)/21.,0.,1.);
    poids = mix(poids,1.,max(0.,1.-abs(dx)/32.));
    float r = max(1.,288.-y)*4.3;
    u = clamp(clamp(u,g+3.,d-3.),248.-r,248.+r);
    vec4 rayon = texture2D(sheet,cadre.xy+vec2(u/487.,local.y)*cadre.zw);
    vec4 fond = texture2D(horizon,ciel.xy+vec2(.38+x/2200.,.49+(y-160.)/1050.)*ciel.zw);
    return mix(initial,mix(fond,rayon,poids),clamp(bord/5.,0.,1.));
}
void main(){
    // Drift the painted wisps on a rolling crest. Continue their shade
    // into the opaque body, with a soft trailing edge at ground level.
    if(paint.y>110.) {
        float swell=sin(3.1*uv.x)+.55*sin(6.7*uv.x+.6);
        float wash=stone(vec2(uv.x*4.,uv.y*8.))+.4*stone(vec2(uv.x*15.,uv.y*31.));
        float y=uv.y+.055*swell+.08*wash;
        float x=.5+.36*sin(3.9*uv.x+.7*sin(uv.x));
        vec2 st=(vec2(1376.5,53.5)+vec2(x,clamp((y-.19)*1.95,.08,1.))*vec2(189.,66.))/vec2(2048.,1085.);
        vec4 plume=texture2D(sheet,st);
        float crest=mix(1.,plume.a,smoothstep(.21,.41,y));
        float density=crest*smoothstep(.0,.19,uv.y-.06-.05*swell+.09*wash)*(1.-smoothstep(.56,.73,y));
        vec3 cloud=mix(vec3(.69,.73,.77),vec3(1.,.945,.84),smoothstep(.03,.49,y)+.26*wash);
        cloud=mix(cloud,plume.rgb/max(.01,plume.a),.42*plume.a*smoothstep(.22,.38,y));
        gl_FragColor=vec4(cloud,1.)*density*paint.x;
        return;
    }
    vec4 c=texture2D(sheet,uv);
    if(paint.y>100.) {
        if(c.a<.5 || onTrack()) discard;
        // Warm the gold leaves of the orchard, preserving pale bark and stone.
        float light=paint.y-100.;
        if(light>5.) {
            light-=5.;
            float gold=smoothstep(.08,.52,(c.r-c.b)/c.a);
            c.rgb*=mix(vec3(1.),vec3(.99,.62,.47),gold);
        }
        gl_FragColor=vec4(c.rgb*light/c.a,1.)*paint.x;
        return;
    }
    if(paint.y>=5.) {
        c=eclaircie(c,paint.y-5.);
        if(c.a<.5) discard;
        gl_FragColor=vec4(c.rgb/c.a,1.);
        return;
    }
    if(paint.y<0.){
        vec2 p=vec2(uv.x,1.-uv.y)*rockMap.xy+rockMap.zw;
        float size=-paint.y*gl_FragCoord.w;
        float detail=smoothstep(.02,.08,gl_FragCoord.w);
#ifdef ROCK_DERIVATIVES
        // Differentiate the affine numerator before perspective division.
        // The inverse Jacobian gives screen pixels per resident texel.
        float z=gl_FragCoord.w;
        vec2 t=uv*rockLimits.zw;
        vec2 a=dFdx(t*z)-t*dFdx(z),b=dFdy(t*z)-t*dFdy(z);
        detail=1.-smoothstep(.035,.22,max(length(dFdx(p)),length(dFdy(p))));
        size=z*max(length(vec2(a.x,b.x)),length(vec2(a.y,b.y)))/max(1.e-16,abs(a.x*b.y-b.x*a.y));
#endif
        if(c.a<.5) discard;
        if(rockLimits.x>rockLimits.y){
            float painting=1.-smoothstep(1.48,1.98,size);
            vec3 material=rockLimits.x==3. ? marquee(p) :
                mix(vec3(.43,.23,.49),vec3(1.,.68,.17),.46+.33*sin(24.*p.x)+.26*stone(p*vec2(30.,110.)));
            gl_FragColor=vec4(mix(clamp(material,0.,1.),c.rgb/c.a,painting),1.)*paint.x;
            return;
        }
        // A shared strip of stone hides differences in painting resolution
        // both at the cornice and where the bank changes direction.
        float edge=min(p.x-rockLimits.x,rockLimits.y-p.x);
        float inside=smoothstep(.0,2.4,edge)*(1.-smoothstep(10.,14.6,p.y));
        float mural=inside*(1.-smoothstep(1.34,1.98,size));
        gl_FragColor=vec4(mix(sandstone(p,detail),c.rgb/c.a,mural),1.)*paint.x;
    }else{
        if(c.a<.5) discard;
        // The offset tags backlit cloth. As the sun clears the loft,
        // restore the full colour of the fabric.
        vec3 light=vec3(paint.y);
        if(paint.y>2.) {
            float sun=paint.y-2.;
            light=mix(vec3(.94,.68,.63),vec3(1.08),smoothstep(.51,1.08,sun));
        }
        gl_FragColor=vec4(c.rgb*light/c.a,1.)*paint.x;
    }
}`;

function pipeline(gl:WebGLRenderingContext) {
    const fragment=gl.getExtension('OES_standard_derivatives') ?
        '#extension GL_OES_standard_derivatives : enable\n#define ROCK_DERIVATIVES\n'+streetFragment : streetFragment;
    const program=gl.createProgram();
    for(const [type,source] of [[gl.VERTEX_SHADER,streetVertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
        const shader=gl.createShader(type);
        if(!shader) {
            gl.deleteProgram(program);
            throw new Error('Street shader');
        }
        gl.shaderSource(shader,source);
        gl.compileShader(shader);
        gl.attachShader(program,shader);
        gl.deleteShader(shader);
    }
    gl.bindAttribLocation(program,0,'point');
    gl.bindAttribLocation(program,1,'material');
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) {
        const error=gl.getProgramInfoLog(program);
        gl.deleteProgram(program);
        throw new Error(error ?? 'Street program');
    }
    const buffer=gl.createBuffer();
    const location=(name:string)=>gl.getUniformLocation(program,name);
    const lens=['uCamera','uView','uLens','uBox','uRotation'].map(name=>[name,location(name)] as const);
    return {program,buffer,lens,field:location('uField'),resolution:location('resolution'),horizon:location('horizon'),
        rockMap:location('rockMap'),rockLimits:location('rockLimits'),viewport:location('viewport'),gl};
}

// A single Extern shares Phaser's depth attachment and the resident pages.
// YieldContext flushes Mesh2D first, RebindContext restores the renderer.
export class StreetPass {
    private resources?:ReturnType<typeof pipeline>;
    private object:Phaser.GameObjects.Extern;
    private batches:Batch[]=[];
    // Amortize the extra draw calls for sorted fades. Budget both the
    // staging array and the largest upload alongside the resident atlas.
    static readonly bufferBytes=672*6*7*Float32Array.BYTES_PER_ELEMENT;
    private readonly data=new Float32Array(StreetPass.bufferBytes/Float32Array.BYTES_PER_ELEMENT);
    private detach?:()=>void;
    private readonly lost=()=>{ this.resources=undefined; };
    constructor(scene:Phaser.Scene) {
        this.object=scene.add.extern().setSize(360,640).setOrigin(0,0).setDepth(3);
        this.object.render=(renderer,context,matrix)=>{
            const gl=renderer.gl;
            if(renderer.contextLost) return;
            if(!this.detach) {
                renderer.on('losewebgl',this.lost);
                this.detach=()=>{ renderer.off('losewebgl',this.lost); };
            }
            this.resources ??= pipeline(gl);
            const {program,buffer,viewport,rockMap,rockLimits,lens,field,resolution}=this.resources;
            // YieldContext selects normal premultiplied blending. Leave it
            // untouched for both the cutouts and the translucent pass.
            const groups=new Map<string,Batch[]>();
            const fading:Batch[]=[];
            for(const batch of this.batches) {
                if((batch.alpha ?? 1)<1) {
                    fading.push(batch);
                    continue;
                }
                const group=groups.get(batch.page);
                if(group) group.push(batch);
                else groups.set(batch.page,[batch]);
            }
            const submit=(page:string,list:Batch[],start=0,end=list.length)=>{
                const texture=scene.textures.get(meadowKey(page)).source[0]?.glTexture?.webGLTexture;
                if(!texture) return;
                gl.bindTexture(gl.TEXTURE_2D,texture);
                let n=0;
                const flush=()=>{
                    gl.bufferData(gl.ARRAY_BUFFER,this.data.subarray(0,n),gl.STREAM_DRAW);
                    gl.drawArrays(gl.TRIANGLES,0,n/7);
                    n=0;
                };
                for(let k=start;k<end;k++) {
                    const {vertices,plane,rockDepths:rock,rockFootprint,rockMap:map,rockLimits:limits,edgeDepths,floorDepths,depth,alpha,warm,sun,fog,vegetation,light:shade=1}=required(list[k]);
                    if(map && limits) {
                        if(n) flush();
                        gl.uniform4f(rockMap,...map);
                        gl.uniform4f(rockLimits,...limits);
                    }
                    const z=100/(depth-3)-1,depths=plane?.z ?? edgeDepths;
                    const opacity=alpha ?? 1,light=fog ? 120 : vegetation ? (warm ? 105 : 100)+shade : sun!==undefined ? 5+sun : rockFootprint ? -rockFootprint : plane?.wall ? .72 : warm ? shade+2 : shade;
                    const data=this.data;
                    for(let i=0;i<vertices.length;i+=16) {
                        if(n===data.length) flush();
                        // Transform the four corners once. The second triangle
                        // reuses the bottom left and top right of the first.
                        for(let j=i;j<i+16;j+=4) {
                            const x=required(vertices[j]),y=required(vertices[j+1]);
                            const p=n+(j===i+12 ? 28 : (j-i)*7/4);
                            data[p]=matrix.getX(x,y);
                            data[p+1]=matrix.getY(x,y);
                            data[p+2]=required(vertices[j+2]);
                            data[p+3]=required(vertices[j+3]);
                            data[p+4]=rock?.[j>>2] ?? floorDepths?.[j>>2] ?? depths?.[j>>3] ?? z;
                            data[p+5]=opacity;
                            data[p+6]=light;
                        }
                        for(let j=0;j<7;j++) {
                            data[n+21+j]=required(data[n+7+j]);
                            data[n+35+j]=required(data[n+14+j]);
                        }
                        n+=42;
                    }
                }
                if(n) flush();
            };
            const sunset=this.batches.some(b=>b.sun!==undefined);
            const ground=this.batches.some(b=>b.vegetation) && groundViews.get(scene);
            try {
                gl.useProgram(program);
                if(ground) {
                    gl.activeTexture(gl.TEXTURE1);
                    gl.bindTexture(gl.TEXTURE_2D,scene.textures.get(groundKey).source[0]?.glTexture?.webGLTexture ?? null);
                    gl.uniform1i(field,1);
                    gl.uniform2f(resolution,context.width,context.height);
                    for(const [name,uniform] of lens) {
                        const value=ground[name];
                        if(Array.isArray(value)) gl.uniform4fv(uniform,value);
                    }
                }
                gl.uniform2f(viewport,2/context.width,-2/context.height);
                if(sunset) {
                    gl.activeTexture(gl.TEXTURE1);
                    gl.bindTexture(gl.TEXTURE_2D,scene.textures.get(meadowKey('piste')).source[0]?.glTexture?.webGLTexture ?? null);
                    gl.uniform1i(this.resources.horizon,1);
                }
                gl.activeTexture(gl.TEXTURE0);
                gl.enable(gl.DEPTH_TEST);
                gl.depthMask(true);
                gl.clearDepth(1);
                gl.clear(gl.DEPTH_BUFFER_BIT);
                gl.depthFunc(gl.LEQUAL);
                gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
                gl.enableVertexAttribArray(0);
                gl.enableVertexAttribArray(1);
                gl.vertexAttribPointer(0,4,gl.FLOAT,false,28,0);
                gl.vertexAttribPointer(1,3,gl.FLOAT,false,28,16);
                for(const [page,list] of groups) submit(page,list);
                gl.depthMask(false);
                // Depth is reciprocal. Only merge consecutive pages after sorting.
                fading.sort((a,b)=>a.depth-b.depth);
                for(let i=0;i<fading.length;) {
                    const page=required(fading[i]).page;
                    let end=i+1;
                    while(fading[end]?.page===page) end++;
                    submit(page,fading,i,end);
                    i=end;
                }
            } finally {
                // Phaser rebinds its tracked state, but does not track the
                // depth write mask or comparison function.
                gl.depthMask(true);
                gl.depthFunc(gl.LESS);
                gl.disable(gl.DEPTH_TEST);
                gl.disableVertexAttribArray(0);
                gl.disableVertexAttribArray(1);
                gl.bindBuffer(gl.ARRAY_BUFFER,null);
                gl.bindTexture(gl.TEXTURE_2D,null);
                if(sunset || ground) {
                    gl.uniform1i(this.resources.horizon,0);
                    gl.uniform1i(field,0);
                    gl.activeTexture(gl.TEXTURE1);
                    gl.bindTexture(gl.TEXTURE_2D,null);
                    gl.activeTexture(gl.TEXTURE0);
                }
                gl.useProgram(null);
            }
        };
    }
    draw(batches:Batch[]) {
        this.batches=batches;
        this.object.setVisible(batches.length>0);
    }
    add(batch:Batch) {
        this.batches.push(batch);
    }
    destroy() {
        this.detach?.();
        this.detach=undefined;
        this.object.destroy();
        this.batches=[];
        if(this.resources) {
            const {gl,program,buffer}=this.resources;
            this.resources=undefined;
            gl.deleteBuffer(buffer);
            gl.deleteProgram(program);
        }
    }
}
