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
void main(){
    vec4 c=texture2D(sheet,uv);
    if(c.a<.5) discard;
    gl_FragColor=vec4(c.rgb*paint.y/c.a,1.)*paint.x;
}`;

function pipeline(gl:WebGLRenderingContext) {
    const program=gl.createProgram();
    for(const [type,source] of [[gl.VERTEX_SHADER,streetVertex],[gl.FRAGMENT_SHADER,streetFragment]] as const) {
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
    return {program,buffer,viewport:gl.getUniformLocation(program,'viewport'),gl};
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
            const {program,buffer,viewport}=this.resources;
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
                    const {vertices,plane,edgeDepths,floorDepths,depth,alpha,light:shade=1}=required(list[k]);
                    const z=100/(depth-3)-1,depths=plane?.z ?? edgeDepths;
                    const opacity=alpha ?? 1,light=plane?.wall ? .72 : shade;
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
                            data[p+4]=floorDepths?.[j>>2] ?? depths?.[j>>3] ?? z;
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
            try {
                gl.useProgram(program);
                gl.uniform2f(viewport,2/context.width,-2/context.height);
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
