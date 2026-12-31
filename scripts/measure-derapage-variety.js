/* global console */
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Engine } from '../src/engines/derapage/engine.ts';
import { at, nearest } from '../src/engines/derapage/track.ts';
import { Meadow, MEADOW_HEIGHT } from '../src/games/derapage/meadow.ts';
import { groundCover, meadowScenery } from '../src/games/derapage/scenery.ts';
import { draw3d, FAR, setCameraHeight } from '../src/games/derapage/view3d.ts';

// One centre-line lap at 20 units/s, ten samples per second. Sample painted
// alpha at one point per 6x6 physical pixels, including obstacles, before karts and HUD.
// Count four surviving opaque samples as visible. Measure each half of the
// view separately, with the first third of the 180-unit frustum as near field.
// --pixels scans every landscape pixel at DPR 3 instead of sampling.
const pixels=process.argv.includes('--pixels');
const noop=()=>{},graphics=new Proxy({},{get:()=>noop});
const sheets=new Map();
function sheet(path) {
    if(!sheets.has(path)) {
        const {frames,meta}=JSON.parse(readFileSync(path+'.json','utf8'));
        const alpha=execFileSync('magick',[path+'.webp','-alpha','extract','-depth','8','gray:-'],{maxBuffer:8000000});
        sheets.set(path,{frames,stride:meta.size.w,alpha});
    }
    return sheets.get(path);
}
function runLength(sequence) {
    let longest=0;
    for(let i=0;i<sequence.length;i++) {
        let run=1;
        while(run<sequence.length && sequence[(i+run)%sequence.length]===sequence[i]) run++;
        longest=Math.max(run,longest);
    }
    return longest;
}
function measure(level,columns,rows) {
    const zoom=rows*6/640,width=columns*640/rows;
    const e=new Engine(level,28).snapshot(false),t=e.track;
    // Capture final display sizes, including atlas caps, pivots and flips.
    const images=[];
    function image() {
        const obj={
            addRenderStep(fn){this.submit=fn;},
            renderWebGLStep(_,image,context){image.strategy=context.alphaStrategy;},
            setCrop(){return this;},clearTint(){return this;},setTint(){return this;},
            setVisible(){return this;},setRotation(){return this;},setAlpha(value){this.alpha=value;return this;},
            setTexture(key,name) {
                this.page=key.slice('derapage-meadow-'.length);
                this.name=name;
                this.atlas=sheet((this.page==='arbres' ? 'public/derapage/lot1/' : root)+this.page);
                this.f=this.atlas.frames[name].frame;
                this.frame={width:this.f.w,height:this.f.h};
                return this;
            },
            setPosition(x,y){this.x=x;this.y=y;return this;},
            setOrigin(x,y){this.ox=x;this.oy=y;return this;},
            setFlip(x){this.flip=x;return this;},
            setFlipX(x){this.flip=x;return this;},
            setDepth(z){this.z=z;return this;},
            setDisplaySize(w,h){this.w=w;this.h=h;return this;},
        };
        images.push(obj);
        return obj;
    }
    const art=new Meadow({add:{image}},'panda',level);
    const root='public/derapage/'+art.kit+'/';
    if(art.kit!=='lot1') art.decor=JSON.parse(readFileSync(root+'ancres.json','utf8')).decor;
    const painted=new Uint16Array(columns*rows),seconds=[];
    const counts=[],gaps=[[],[]];
    let distortion=0,sideMin=100,nearMin=100,firstTwoMin=100,heights=100;
    let maxBlend=0,maxAlpha=0,maxSites=0,minFoot=Infinity,maxFoot=0;
    let peak=0,area=0,transparent=0,frames=0,landmark=0,minimum=100;
    // draw3d tags every projected prop as 'scenery', including the ones
    // routed through its tree callback. Follow the callback, not that tag.
    const render=(o,a,z,physical=false)=>{
        if(physical) art.obstacle(o,a,z);
        else art.prop(o,a,z);
        const obj=images[art.count-1];
        obj.id=obj.page+'/'+(o.paint?.name ?? obj.name);
        obj.depth=a.depth;
        obj.monument=o.paint?.design.type==='monument';
        return true;
    };
    art.begin(zoom,0,false);
    const order=[...meadowScenery(t),...groundCover(t).flatMap(cell=>cell.members)].map(o=>{
        art.begin(zoom,0,false);
        render(o,{scale:1,x:0,y:300},1,o.kind==='tree');
        const obj=images[art.count-1];
        if(o.obstacle) {
            const {f,atlas:{stride,alpha}}=obj;
            let lo=f.w,hi=0;
            for(let y=Math.floor(f.h*.93);y<f.h;y++) for(let x=0;x<f.w;x++) {
                if(alpha[(f.y+y)*stride+f.x+x]<128) continue;
                lo=Math.min(lo,x);
                hi=Math.max(hi,x+1);
            }
            const centre=(lo+hi)/(2*f.w);
            const ratio=obj.w*(hi-lo)/(f.w*2*o.radius);
            if(Math.abs(obj.ox-(obj.flip ? 1-centre : centre))>1e-6 || ratio<1 || ratio>1.6) {
                throw new Error([level+1,obj.id,ratio,centre,obj.ox].join(' '));
            }
            minFoot=Math.min(minFoot,ratio);
            maxFoot=Math.max(maxFoot,ratio);
        }
        return {s:nearest(t,o).along,id:obj.id,tree:o.kind==='tree'};
    }).sort((a,b)=>a.s-b.s);
    for(let s=0;s<t.length;s+=2) {
        const p=at(t,s),q=at(t,s+2),angle=Math.atan2(q.y-p.y,q.x-p.x);
        e.karts[0]={...e.karts[0],...p,angle};
        art.begin(zoom,frames*6,false);
        painted.fill(0);
        const before=transparent;
        let blended=0;
        const cost=draw3d(graphics,e,noop,undefined,render,()=>true,(o,_,a,z)=>render(o,a,z,true),true,undefined,width,angle,0,true,true);
        maxSites=Math.max(maxSites,cost.sites);
        const list=images.slice(0,art.count).sort((a,b)=>a.z-b.z);
        for(const [index,obj] of list.entries()) {
            // Keep the original raw atlas count. Also measure fragments requiring
            // blending after the Phaser render step (dither discards or writes opaque).
            const context={alphaStrategy:'keep',setAlphaStrategy(value){this.alphaStrategy=value;}};
            if(obj.submit) obj.submit(null,obj,context);
            if(context.alphaStrategy!=='keep') throw new Error('Leaked draw state');
            const {f,atlas:{stride,alpha}}=obj;
            distortion=Math.max(distortion,100*Math.abs(obj.w*f.h/(obj.h*f.w)-1));
            const step=pixels ? 1 : 6;
            const sx=obj.w*zoom/step,sy=obj.h*zoom/step;
            const left=(obj.x-180)*zoom/step+columns*3/step-sx*obj.ox,top=obj.y*zoom/step-sy*obj.oy;
            obj.first=rows; obj.last=-1; obj.count=0;
            for(let j=Math.max(0,Math.round(top));j<Math.min(rows*6/step,Math.round(top+sy));j++) {
                const row=(f.y+Math.floor((j+.5-top)*f.h/sy))*stride+f.x;
                for(let i=Math.max(0,Math.round(left));i<Math.min(columns*6/step,Math.round(left+sx));i++) {
                    const u=Math.floor((i+.5-left)*f.w/sx);
                    const opacity=alpha[row+(obj.flip ? f.w-1-u : u)];
                    area++;
                    if(opacity<255 || obj.alpha<1) {
                        transparent++;
                        if(obj.strategy!=='dither') blended++;
                    }
                    if(opacity>=128) painted[Math.floor(j*step/6)*columns+Math.floor(i*step/6)]=index+1;
                }
            }
        }
        for(let i=0;i<painted.length;i++) if(painted[i]) {
            const obj=list[painted[i]-1],y=Math.floor(i/columns);
            obj.first=Math.min(obj.first,y);
            obj.last=y;
            obj.count++;
        }
        maxBlend=Math.max(maxBlend,blended);
        maxAlpha=Math.max(maxAlpha,transparent-before);
        counts.push(list.filter(o=>o.count>=4).length);
        for(const side of [-1,1]) {
            const half=list.filter(o=>o.count>=4 && side*(o.x-180)>0);
            sideMin=Math.min(sideMin,half.length);
            heights=Math.min(heights,new Set(half.map(o=>o.last-o.first+1)).size);
            const near=half.filter(o=>o.depth<=FAR/3).length;
            firstTwoMin=Math.min(firstTwoMin,half.filter(o=>o.depth<=2*FAR/3).length);
            nearMin=Math.min(nearMin,near);
            gaps[side<0 ? 0 : 1].push(near<2);
        }
        const totals=new Map();
        let tallest=0;
        for(const obj of list) {
            const total=(totals.get(obj.id) ?? 0)+obj.count;
            totals.set(obj.id,total);
            peak=Math.max(peak,total);
            const height=100*(obj.last-obj.first+1)/rows;
            if(obj.page==='variete') tallest=Math.max(tallest,height);
            if(obj.monument) landmark=Math.max(landmark,height);
        }
        minimum=Math.min(minimum,tallest);
        const second=Math.floor(s/20);
        seconds[second]=Math.max(seconds[second] ?? 0,tallest);
        frames++;
    }
    let longest=0;
    for(const bank of gaps) {
        let run=0;
        for(const clear of bank.concat(bank)) {
            run=clear ? run+1 : 0;
            longest=Math.max(longest,Math.min(run,frames));
        }
    }
    counts.sort((a,b)=>a-b);
    seconds.sort((a,b)=>a-b);
    const mid=Math.floor(seconds.length/2);
    return [level+1,100*peak/painted.length,runLength(order.map(o=>o.id)),runLength(order.filter(o=>o.tree).map(o=>o.id)),
        (seconds[mid]+seconds[seconds.length-1-mid])/2,seconds[0],minimum,landmark,area/frames,transparent/frames,(counts[Math.floor(frames/2)]+counts[Math.floor((frames-1)/2)])/2,counts[0],distortion,sideMin,nearMin,longest/10,heights,firstTwoMin,maxAlpha,maxSites,minFoot,maxFoot,maxBlend];
}
setCameraHeight(MEADOW_HEIGHT);
console.log('view race peak% run obstacles median% min% frameMin% monument% quadSamples alphaSamples medianVisible minVisible distortion% sideMin nearMin gapSeconds heightCountMin firstTwoThirdsMin maxAlpha maxSites minFoot maxFoot maxBlend');
for(const [w,h] of [[195,422],[422,195]]) {
    if(pixels && w<h) continue;
    for(let level=0;level<30;level++) console.log(w<h ? 'portrait' : 'landscape',measure(level,w,h).map(n=>Number(n.toFixed(3))).join(' '));
}
