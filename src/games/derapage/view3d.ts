import type { Palette } from './meadow-atlas';
import { hazardClip, paintedPole, paintSurface, railSections } from './track-art';
import { harbours } from './landscape';
import { surfaceIndex } from './surface';
export { surfaceIndex, roadColor } from './surface';
import { meadowScenery, scenerySprites, type Scenery } from './scenery';
import type Phaser from 'phaser';
import type { Engine } from '../../engines/derapage/engine';
import { nearest, wrap, type Track, onBoost, kartFootprint, onShortcut, boostStrip, type Vec } from '../../engines/derapage/track';
import { clipNear } from './ground3d';
export const HORIZON = 212;
export const FAR = 180;
export const BAND = 4;
export const COLUMN = 12;
export const FOCAL = 220;
/**
 * Camera height. Over the shader ground the camera rises so the kart stands near the bottom of the view (y ≈ 597) and
 * the road ahead fills it; the Graphics ground (fallback without WebGL) keeps its original framing and sample budget.
 */
export const CAMERA_HEIGHT = { graphics: 7, shader: 10.5 } as const;
let HEIGHT: number = CAMERA_HEIGHT.graphics;
/** Chooses the framing of the frame being drawn; every projection of that frame follows it. */
export function setCameraHeight(height: number): void { HEIGHT = height; }
/** The camera stands this far behind the player's kart. */
export const BEHIND = 6;
export interface Camera extends Vec { angle: number }
export function groundDistance(y: number): number { return Math.min(FAR, HEIGHT * FOCAL / Math.max(1, y-HORIZON)); }
export function projectPoint(point: Vec, camera: Camera): { x: number; y: number; scale: number; depth: number } | null {
    const dx=point.x-camera.x, dy=point.y-camera.y;
    const depth=dx*Math.cos(camera.angle)+dy*Math.sin(camera.angle)+BEHIND;
    if (depth<2 || depth>FAR) return null;
    return projectAtDepth(dx,dy,camera.angle,depth);
}
function projectAtDepth(dx:number,dy:number,angle:number,depth:number) {
    const scale=FOCAL/depth;
    return { x:180+(-dx*Math.sin(angle)+dy*Math.cos(angle))*scale, y:HORIZON+HEIGHT*scale, scale, depth };
}
/** Ground polygon on screen, cut at the near plane, with no far limit (the ground shader draws to the horizon). */
export function groundPolygon(points: Vec[], camera: Camera): Vec[] | null {
    const c=Math.cos(camera.angle), s=Math.sin(camera.angle);
    const depth=(p: Vec): number => (p.x-camera.x)*c+(p.y-camera.y)*s+BEHIND;
    const clipped=clipNear(points,depth,2);
    if(clipped.length<3) return null;
    return clipped.map(p=>{
        const dx=p.x-camera.x, dy=p.y-camera.y, scale=FOCAL/Math.max(2,depth(p));
        return { x:180+(-dx*s+dy*c)*scale, y:HORIZON+HEIGHT*scale };
    });
}
/** Inverse of projectPoint on the ground plane, using the same capped depth. */
export function groundPoint(x: number, y: number, camera: Camera): Vec {
    const depth=groundDistance(y), forward=depth-BEHIND, side=(x-180)*depth/FOCAL;
    return {x:camera.x+Math.cos(camera.angle)*forward-Math.sin(camera.angle)*side,
        y:camera.y+Math.sin(camera.angle)*forward+Math.cos(camera.angle)*side};
}
/** Screen up is the current heading. Undefined retains the joystick dead zone. */
export function screenHeading(heading: number | undefined, angle: number): number | undefined {
    return heading === undefined ? undefined : angle+heading+Math.PI/2;
}
/** Raw frame intervals supplied by the scene; independent of simulation steps. */
export class Cadence {
    /** `automatic` false measures the cadence without ever falling back (test pages only: `?test=1&repli=0`). */
    constructor(readonly automatic = true) {}
    private samples: number[] = [];
    private sum = 0;
    private low = 0;
    private wasLow = false;
    elapsed = 0;
    fps = 60;
    fallback = false;
    add(delta: number): void {
        if (!Number.isFinite(delta) || delta<=0 || this.fallback) return;
        this.elapsed+=delta; this.samples.push(delta); this.sum+=delta;
        while (this.samples.length>1 && this.sum-(this.samples[0] ?? 0)>=2000) this.sum-=this.samples.shift() ?? 0;
        this.fps=this.samples.length*1000/this.sum;
        const below=this.sum>=2000 && this.fps<30-1e-9;
        if (below && this.wasLow) this.low+=delta;
        else this.low=0;
        this.wasLow=below;
        this.fallback=this.automatic && this.low>=3000;
    }
}
export interface RenderCost { lines: number; samples: number; segmentChecks: number; boostChecks: number; sprites: number }
export function frameReport(intervals:number[]) {
    const ordered=intervals.slice().sort((a,b)=>a-b);
    const percentile=(q:number)=>ordered[Math.ceil(q*ordered.length)-1] ?? 0;
    return { frames:ordered.length,p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),
        interruptions:ordered.filter(ms=>ms>50).length,smooth:smoothRace(intervals) };
}
export function smoothRace(intervals: number[]): boolean {
    const sorted=intervals.slice().sort((a,b)=>a-b);
    return sorted.length>=120 && sorted.every(n=>n>0 && Number.isFinite(n)) &&
        sorted.reduce((a,b)=>a+b,0)/sorted.length<=1000/59.5 && (sorted[Math.floor(sorted.length*.95)] ?? Infinity)<=18;
}

export function chaseAngle(t: Track, p:Camera & {vx:number;vy:number}, previous:number, ms:number):number {
    const n=nearest(t,p), off=n.distance-(t.widths[n.index] ?? 16)/2;
    const recovery=Math.min(1,Math.max(0,off/5));
    const lead=Math.min(.16,Math.hypot(p.vx,p.vy)*.005);
    const tangent=Math.atan2(-n.nx,n.ny);
    const target=p.angle+wrap(tangent-p.angle)*lead;
    const desired=target+wrap(Math.atan2(n.y-p.y,n.x-p.x)-target)*recovery;
    const limit=Math.min(50,ms)*.006;
    return previous+Math.max(-limit,Math.min(limit,wrap(desired-previous)*(1-Math.exp(-ms/85))));
}

interface Run { x:number; y:number; width:number; height:number; color:number; next?:Run; linked?:boolean }
const runs:Run[]=[], colors:number[]=[];
let above:Run[]=[], row:Run[]=[];
export function draw3d(graphics: Phaser.GameObjects.Graphics, e: ReturnType<Engine['snapshot']>, kart: (id: number, x: number, y: number, size: number, rotation: number, depth: number) => void, layer?: (depth: number) => Phaser.GameObjects.Graphics, scenery?: (item: Scenery, screen: NonNullable<ReturnType<typeof projectPoint>>, depth: number) => void, pickup?: (kind: 'crate' | 'puddle', x: number, y: number, size: number, depth: number) => boolean, tree?: (item: Vec & { radius: number }, kind: 'engine' | 'tree' | 'fir', screen: NonNullable<ReturnType<typeof projectPoint>>, depth: number) => boolean, skyDrawn = false, boostGround = 0x64edbd, width = 360, heading = e.karts[0]?.angle, top = 96, groundDrawn = false, meadow = false, palette?:Palette): RenderCost {
    const g=graphics;
    const p=e.karts[0];
    const cost={lines:0,samples:0,segmentChecks:0,boostChecks:0,sprites:0};
    if (!p) return cost;
    const camera={x:p.x,y:p.y,angle:heading ?? p.angle};
    const t=e.track, theme=t.circuit.theme, c=Math.cos(camera.angle), s=Math.sin(camera.angle);
    const left=180-width/2, right=left+width, columns=Math.max(30,Math.min(72,Math.ceil(width/COLUMN))), step=width/columns;
    // Spend the same sample budget on wider, shorter frames.
    const band=Math.ceil((640-HORIZON)/Math.floor(3210/columns));
    const index=surfaceIndex(t);
    if(groundDrawn) groundMarks(g,t,camera,left,right,boostGround,meadow,palette);
    // The flat sky is the fallback until the horizon of the cup covers it.
    // The drawn horizon fills the whole band from the view top (scene.drawSky), so no flat sky shows above it.
    else if(!skyDrawn) { g.fillStyle(0x8ac7dd); g.fillRect(left,top,width,HORIZON-top); }
    if(!groundDrawn) { g.fillStyle(theme.ground); g.fillRect(left,HORIZON,width,640-HORIZON); }
    let used=0;
    colors.length=0; above.length=0;
    const finish=t.finishLine, vx=finish.b.x-finish.a.x, vy=finish.b.y-finish.a.y, finishLength=Math.hypot(vx,vy);
    // Reuse the query for boost and shortcut tests.
    const q={x:0,y:0};
    const drawRun = (r: Run): void => {
        if(!r.next) { g.fillRect(r.x,r.y,r.width,r.height); return; }
        const west:Vec[]=[], east:Vec[]=[];
        for(let part:Run|undefined=r;part;part=part.next) {
            const {x,y,width:w,height:h}=part;
            west.push({x,y},{x,y:y+h});
            east.push({x:x+w,y},{x:x+w,y:y+h});
        }
        g.fillPoints(west.concat(east.reverse()),true);
    };
    let backing: Run | undefined, tail: Run | undefined;
    g.fillStyle(0x101827);
    for(let y=HORIZON;y<640 && !groundDrawn;y+=band) {
        cost.lines++;
        const depth=groundDistance(y+band/2), forward=depth-BEHIND;
        let runStart=0,runColor=-1,firstCheck=-1,lastCheck=-1;
        row.length=0;
        const run=(end:number):void=>{
            if(runColor===theme.ground) return;
            const old=above[runStart];
            if(old && old.width===(end-runStart)*step && old.color===runColor) {
                old.height+=band; row[runStart]=old; return;
            }
            const rect=runs[used] ??= {x:0,y:0,width:0,height:0,color:0};
            rect.x=left+runStart*step; rect.y=y; rect.width=(end-runStart)*step; rect.height=band; rect.color=runColor;
            // Adjacent runs of one colour form a simple staircase. Link
            // only overlapping intervals so the outline never crosses itself.
            delete rect.next; rect.linked=false;
            for(let j=end-1;j>=0;j--) {
                const prev=above[j];
                if(prev && !prev.next && prev.color===runColor && prev.x+prev.width>rect.x && prev.y+prev.height===y) {
                    prev.next=rect; rect.linked=true; break;
                }
            }
            used++; row[runStart]=rect;
            if(!colors.includes(runColor)) colors.push(runColor);
        };
        for(let x=0;x<columns;x++) {
            const side=(left+(x+.5)*step-180)*depth/FOCAL;
            q.x=p.x+c*forward-s*side; q.y=p.y+s*forward+c*side;
            const n=index.query(q.x,q.y), half=(t.widths[n.index] ?? 16)/2;
            cost.samples++; cost.segmentChecks+=n.checks;
            let color=theme.ground;
            if(n.distance<half+.7) color=n.distance>half ? theme.border : n.color;
            if(!meadow && t.walls[n.index] && n.distance>half && n.distance<half+1.8) color=n.distance>half+1.35 ? 0xf1f5f8 : 0xbec5ca;
            if(onShortcut(t,q)) color=0xd0a267;
            if(n.distance<half) for(const b of t.boosts) {
                cost.boostChecks++;
                if(onBoost(t,b,q,0)) { color=boostGround; break; }
            }
            const a=finish.a;
            const along=((q.x-a.x)*vx+(q.y-a.y)*vy)/finishLength, across=((q.x-a.x)*-vy+(q.y-a.y)*vx)/finishLength;
            if(along>=0 && along<=finishLength && Math.abs(across)<1) {
                if(firstCheck<0) firstCheck=x;
                lastCheck=x;
                color=(Math.floor(along*2)+Math.floor(across+1))%2 ? 0xffffff : theme.ground;
            }
            if(color!==runColor) {
                if(x>runStart) run(x);
                runStart=x; runColor=color;
            }
        }
        // A straight scanline crosses the convex finish strip once. Paint its
        // full dark backing now, leaving just the white checks in the run list.
        if(firstCheck>=0) {
            const x=left+firstCheck*step,w=(lastCheck-firstCheck+1)*step;
            const adjacent = tail && tail.y + tail.height === y ? tail : undefined;
            if (adjacent && adjacent.x === x && adjacent.width === w) adjacent.height += band;
            else {
                const strip = { x, y, width: w, height: band, color: 0x101827 };
                if (adjacent && adjacent.x < x+w && x < adjacent.x+adjacent.width) adjacent.next = strip;
                else {
                    if (backing) drawRun(backing);
                    backing = strip;
                }
                tail = strip;
            }
        }
        run(columns); const swap=above; above=row; row=swap;
    }
    if (backing) drawRun(backing);
    // Merge identical runs vertically, then submit one style per ground colour.
    for(const color of colors) {
        g.fillStyle(color);
        for(let i=0;i<used;i++) {
            const r=runs[i];
            if(!r || r.color!==color || r.linked) continue;
            drawRun(r);
        }
    }
    if(meadow && !groundDrawn) groundMarks(g,t,camera,left,right,boostGround,true,palette);
    for(const kind of ['ramp','leaves','lava','gap'] as const) {
        const indices=kind==='ramp' ? t.circuit.jumps : t.circuit[kind] ?? [];
        for(const index of indices) {
            const f=kartFootprint(t,index,kind);
            const corners=[{x:f.a.x+f.nx*f.half,y:f.a.y+f.ny*f.half},{x:f.b.x+f.nx*f.half,y:f.b.y+f.ny*f.half},
                {x:f.b.x-f.nx*f.half,y:f.b.y-f.ny*f.half},{x:f.a.x-f.nx*f.half,y:f.a.y-f.ny*f.half}];
            const surface=kind==='leaves' || kind==='lava';
            const outline=surface ? hazardClip(t,index,corners) : corners;
            if(groundDrawn || meadow) {
                const clipped=groundPolygon(outline,camera);
                if(!clipped || clipped.every(q=>q.x<left) || clipped.every(q=>q.x>right) || clipped.every(q=>q.y>640)) continue;
                if(meadow) {
                    const sharedPad=kind==='ramp' && t.boosts.some(b=>b.index===index || b.index===index+1);
                    paintSurface(t,index,kind,(points,color)=>{
                        const polygon=groundPolygon(points,camera);
                        if(polygon) { g.fillStyle(color,sharedPad ? .42 : 1); g.fillPoints(polygon,true); }
                    });
                } else {
                    g.fillStyle({ramp:0xdbaa55,leaves:0xeeb83b,lava:0xb92f22,gap:0x211b2b}[kind]);
                    g.fillPoints(clipped,true);
                }
                continue;
            }
            const polygon=outline.map(q=>projectPoint(q,camera));
            if(polygon.some(q=>!q) || !polygon.some(q=>q && q.x>=left && q.x<=right && q.y<=640)) continue;
            g.fillStyle({ramp:0xdbaa55,leaves:0xeeb83b,lava:0xb92f22,gap:0x211b2b}[kind]);
            g.fillPoints(polygon as Vec[],true);
        }
    }
    for(const [i,gate] of t.slalom.entries()) {
        const ends=[-1,1].map(side=>projectPoint({x:gate.x+gate.nx*gate.half*side,y:gate.y+gate.ny*gate.half*side},camera));
        const a=ends[0],b=ends[1];
        if(!a || !b || Math.max(a.x,b.x)<left || Math.min(a.x,b.x)>right || Math.min(a.y,b.y)>640) continue;
        const color=p.slalomMissed?.[i]===p.lap ? 0xe64049 : p.slalomPassed?.[i]===p.lap ? 0x49e087 : i%2 ? 0x3285e8 : 0xe64049;
        if(meadow) {
            const direction=Math.sign(b.x-a.x);
            paintedPole(g,a,color,direction);
            paintedPole(g,b,color,-direction);
        } else {
            g.lineStyle(Math.max(2,a.scale*.7),color);
            g.lineBetween(a.x,a.y,a.x,a.y-7*a.scale); g.lineBetween(b.x,b.y,b.x,b.y-7*b.scale);
        }
        gateMark(g,(a.x+b.x)/2,(a.y+b.y-7*(a.scale+b.scale))/2,p.slalomMissed?.[i]===p.lap,p.slalomPassed?.[i]===p.lap);
    }
    // A pickup or puddle acts on the kart centre within three world units.
    if(meadow) for(const object of [...e.crates,...e.puddles]) {
        const crate='cooldown' in object;
        if(crate && object.cooldown>0) continue;
        const ring=groundPolygon(Array.from({length:32},(_,i)=>{
            const a=i*Math.PI/16;
            return {x:object.x+3*Math.cos(a),y:object.y+3*Math.sin(a)};
        }),camera);
        if(!ring || ring.every(v=>v.y>640) || ring.every(v=>v.x<left) || ring.every(v=>v.x>right)) continue;
        const colour=crate ? 0x67d9ec : 0xb54bce;
        g.fillStyle(colour,.18); g.fillPoints(ring,true);
        g.lineStyle(1.5,colour,.85); g.strokePoints(ring,true);
    }
    const sprites=[...((meadow || (scenery && !theme.kart)) ? [] : t.trees).map(tree=>({...tree,kind:'tree' as const})),...(scenery ? (meadow ? meadowScenery(t) : scenerySprites(t)).map(item=>({...item,art:item.kind,kind:'scenery' as const})) : []),...e.karts.map(k=>({...k,kind:'kart' as const})),...e.crates.filter(c=>c.cooldown===0).map(c=>({...c,kind:'crate' as const})),...e.puddles.map(c=>({...c,kind:'puddle' as const}))]
        .map(item=>({item,screen:projectPoint(item,camera)})).filter(v=>v.screen!==null).sort((a,b)=>(b.screen?.depth ?? 0)-(a.screen?.depth ?? 0));
    const capsules=meadow ? sprites.filter(v=>v.item.kind==='crate') : [];
    for(const {item,screen:a} of sprites) {
        if(!a) continue;
        // Cull by the largest crown (six times the maximum trunk radius).
        const drawnTree=tree && (item.kind==='tree' || (item.kind==='scenery' && (item.art==='tree' || item.art==='fir')));
        const half=drawnTree ? 7.5*a.scale : item.kind==='kart' ? Math.min(90,4*a.scale)/2 : (item.kind==='tree' || item.kind==='scenery') ? item.radius*a.scale : 1.5*a.scale;
        const height=drawnTree ? 15*a.scale : item.kind==='kart' ? Math.min(90,4*a.scale) : (item.kind==='tree' || item.kind==='scenery') ? (5+item.radius)*a.scale : item.kind==='crate' ? 3*a.scale : a.scale;
        if(a.x+half<left || a.x-half>right || a.y<top || a.y-height>640) continue;
        // Only non-colliding props can disappear in front of a pickup.
        if(item.kind==='scenery' && (item.art!=='tree' || theme.urban) && capsules.some(({screen:b})=>b && a.depth<=b.depth &&
            Math.abs(a.x-b.x)<=half+2*b.scale && a.y-Math.max(height,3*half)<=b.y)) continue;
        cost.sprites++;
        // David's drawn trees (side view, facing the camera) once their chunk is loaded; the vector trees stay the fallback.
        if(drawnTree && tree(item,item.kind==='tree' ? 'engine' : item.art==='fir' ? 'fir' : 'tree',a,FAR-a.depth+2)) continue;
        if(item.kind==='scenery') { scenery?.({...item,kind:item.art},a,FAR-a.depth+2); }
        else if(item.kind==='kart') { kart(item.id,a.x,a.y-(item.jumpHeight ?? 0)*a.scale,Math.min(90,4*a.scale),item.angle-camera.angle,FAR-a.depth+2); }
        // Drawn panels (capsule, cloud) once their chunk is loaded; the vector box and puddle stay the fallback.
        else if((item.kind==='crate' || item.kind==='puddle') && pickup?.(item.kind,a.x,a.y,3*a.scale,FAR-a.depth+2)) { continue; }
        else {
        const g=layer?.(FAR-a.depth+2) ?? graphics;
        if(item.kind==='tree') {
            g.fillStyle(0x664730); g.fillRect(a.x-a.scale/2,a.y-5*a.scale,a.scale,5*a.scale); g.fillStyle(theme.decor); g.fillCircle(a.x,a.y-5*a.scale,item.radius*a.scale);
        } else if(item.kind==='crate') {
            g.fillStyle(0xffd166); g.fillRect(a.x-1.5*a.scale,a.y-3*a.scale,3*a.scale,3*a.scale);
            g.lineStyle(Math.max(1,a.scale*.25),0x533946); g.lineBetween(a.x-a.scale,a.y-1.5*a.scale,a.x+a.scale,a.y-1.5*a.scale);
            g.lineBetween(a.x,a.y-2.5*a.scale,a.x,a.y-.5*a.scale);
        } else { g.fillStyle(0x302842); g.fillEllipse(a.x,a.y,3*a.scale,a.scale); }
        }
    }
    const a=projectPoint(t.finishLine.a,camera),b=projectPoint(t.finishLine.b,camera);
    if(a && b && !meadow) {
        const g=layer?.(FAR-(a.depth+b.depth)/2+2) ?? graphics;
        g.lineStyle(Math.max(1,a.scale*.6),0xf4e6b1); g.lineBetween(a.x,a.y,a.x,a.y-8*a.scale); g.lineBetween(b.x,b.y,b.x,b.y-8*b.scale);
        // A continuous dark rail with white checks, two styles for the whole span.
        const y=a.y-8*a.scale, dy=b.y-8*b.scale-y, dx=b.x-a.x;
        g.lineStyle(6,0x101827); g.lineBetween(a.x,y,b.x,y+dy);
        g.lineStyle(6,0xffffff);
        for(let i=1;i<12;i+=2) {
            const u=i/12,v=(i+1)/12;
            g.lineBetween(a.x+dx*u,y+dy*u,a.x+dx*v,y+dy*v);
        }
    }
    return cost;
}

/** Boost strips, shortcut and finish checks as ground polygons, over the shader ground. */
function groundMarks(g: Phaser.GameObjects.Graphics, t: Track, camera: Camera, left: number, right: number, boostGround: number, painted:boolean,palette?:Palette): void {
    const visible=(q: Vec[]): boolean => q.some(p=>p.x>=left && p.x<=right && p.y<=640) || (Math.min(...q.map(p=>p.x))<left && Math.max(...q.map(p=>p.x))>right);
    const fill=(points: Vec[], color: number,alpha=1): void => {
        const q=groundPolygon(points,camera);
        if(!q || !visible(q)) return;
        g.fillStyle(color,alpha); g.fillPoints(q,true);
    };
    if(painted) {
        const c=t.circuit;
        const rgb=([r,g,b]:Palette['vibreur'])=>r*65536+g*256+b;
        const cap=palette ? rgb(palette.vibreur) : c.theme.border;
        const jointColor=palette ? rgb(palette.bitume) : 0x422437;
        const cos=Math.cos(camera.angle),sin=Math.sin(camera.angle);
        const depth=(q:Vec)=>(q.x-camera.x)*cos+(q.y-camera.y)*sin+BEHIND;
        const raised=(line:Vec[],h:number)=>line.map(p=>({x:p.x,y:p.y-(p.y-HORIZON)*h/HEIGHT}));
        const face=(points:Vec[],color:number,alpha=1)=>{ g.fillStyle(color,alpha); g.fillPoints(points,true); };
        // Interpolate the lateral coordinate only. Recomputing depth from a
        // clipped world point can put it a fraction behind the near plane.
        const line=([a,b]:Vec[])=>{
            if(!a || !b) return [];
            const da=depth(a),db=depth(b);
            if(Math.max(da,db)<2 || Math.min(da,db)>FAR) return [];
            const end=(p:Vec,q:Vec,d:number,other:number)=>{
                const z=Math.max(2,Math.min(FAR,d));
                const u=z===d ? 0 : (z-d)/(other-d);
                return projectAtDepth(p.x-camera.x+u*(q.x-p.x),p.y-camera.y+u*(q.y-p.y),camera.angle,z);
            };
            return [end(a,b,da,db),end(b,a,db,da)];
        };
        const range=(p:{x:number;depth:number;scale:number})=>((p.x-180)/p.scale)**2+p.depth**2;
        for(const rail of railSections(t)) {
            const shadow=groundPolygon(rail.shadow,camera);
            if(!shadow || shadow.every(p=>p.x<left) || shadow.every(p=>p.x>right) || shadow.every(p=>p.y>730)) continue;
            const [a,b]=line(rail.inside),[c1,d]=line(rail.outside);
            if(!a || !b || !c1 || !d) continue;
            face(shadow,0x23162e,.42);
            const [start,end]=range(a)<range(c1) ? [a,b] as const : [c1,d] as const;
            const strip=(low:number,high:number,color:number)=>{
                face([...raised([start,end],low),...raised([end,start],high)],color);
            };
            strip(0,.98,0x352338);
            strip(.21,.86,rail.color);
            strip(.71,.82,0xffefbf);
            strip(.29,.38,0x63384a);
            const joint=[start,{x:start.x+(end.x-start.x)*.065,y:start.y+(end.y-start.y)*.065}];
            face([...joint,...raised(joint,.98).reverse()],jointColor);
            face(raised([a,b,d,c1],.98),cap);
        }
        // The two timber bridges and the intact sides of the broken deck.
        const first=c.theme.kart==='bamboo' ? 27 : c.theme.kart==='autumn' ? 78 : undefined;
        for(const i of first===undefined ? c.gap ?? [] : [first,first+1,first+2,first+3]) {
            const f=kartFootprint(t,i,'ramp');
            const point=(u:number,v:number)=>({x:f.a.x+(f.b.x-f.a.x)*u+v*f.nx,y:f.a.y+(f.b.y-f.a.y)*u+v*f.ny});
            // Leave the shader pad visible where it shares the timber approach.
            const alpha=t.boosts.some(b=>b.index===i || b.index===i+1) ? .35 : 1;
            const plank=(u:number,end:number,color:number)=>{ fill([point(u,-f.half),point(end,-f.half),point(end,f.half),point(u,f.half)],color,alpha); };
            plank(0,1,0x845934);
            for(const u of [0,.25,.5,.75]) {
                plank(u,u+.032,0xffcd86);
                plank(u+.22,u+.25,0x412432);
                if(c.gap) for(const side of [-1,1]) {
                    const v=side*f.half;
                    fill([point(u+.08,v*.6),point(u+.095,v*.6),point(u+.14,v*.98),point(u+.115,v*.98)],0xb97948,alpha);
                }
            }
        }
        for(const {a,b} of t.bermEdges) {
            const len=Math.hypot(b.x-a.x,b.y-a.y), x=(b.y-a.y)/len,y=(a.x-b.x)/len;
            fill([{x:a.x+x,y:a.y+y},{x:b.x+x,y:b.y+y},{x:b.x-x,y:b.y-y},{x:a.x-x,y:a.y-y}],0xffe6a1);
        }
        for(const p of harbours(t)) {
            const dock=(dx:number,w:number,h:number,color:number)=>{ fill([
                {x:p.x+dx-w,y:p.y-h},{x:p.x+dx+w,y:p.y-h},{x:p.x+dx+w,y:p.y+h},{x:p.x+dx-w,y:p.y+h},
            ],color); };
            dock(0,7,5,0xffdc97); dock(0,6.5,4.5,0x218abb);
            for(const x of [-3,3]) dock(x,.5,4,0xe59250);
        }
    }
    const route=t.circuit.shortcut;
    if(route) {
        const a=t.points[route.from], b=t.points[route.to];
        if(a && b) {
            const angle=Math.atan2(b.y-a.y,b.x-a.x), r=route.width/2, outline:Vec[]=[];
            for(let i=0;i<=8;i++) { const u=angle+Math.PI/2+i*Math.PI/8; outline.push({x:b.x+Math.cos(u-Math.PI)*r,y:b.y+Math.sin(u-Math.PI)*r}); }
            for(let i=0;i<=8;i++) { const u=angle+Math.PI/2+i*Math.PI/8; outline.push({x:a.x+Math.cos(u)*r,y:a.y+Math.sin(u)*r}); }
            if(painted) {
                const dx=b.x-a.x,dy=b.y-a.y;
                const point=(u:number,v:number)=>({x:a.x+dx*u-v*Math.sin(angle),y:a.y+dy*u+v*Math.cos(angle)});
                for(const side of [-1,1]) {
                    const strip=(inner:number,outer:number,color:number)=>{ fill([
                        point(.2,inner*side),point(.8,inner*side),point(.8,outer*side),point(.2,outer*side),
                    ],color); };
                    strip(r,r+3.5,0x247ca2); strip(r,r+1.5,0x4dc8ca);
                }
            }
            fill(outline,0xd0a267);
            if(painted) {
                const q=groundPolygon(outline,camera);
                if(q && visible(q)) { g.lineStyle(2,0xffe2a2); g.strokePoints(q,true); }
            }
        }
    }
    if(painted) return;
    for(const b of t.boosts) fill(boostStrip(t,b).corners,boostGround);
    const f=t.finishLine, vx=f.b.x-f.a.x, vy=f.b.y-f.a.y, length=Math.hypot(vx,vy), ux=vx/length, uy=vy/length;
    const at=(along: number, across: number): Vec => ({x:f.a.x+ux*along-uy*across,y:f.a.y+uy*along+ux*across});
    fill([at(0,-1),at(length,-1),at(length,1),at(0,1)],0x101827);
    for(let i=0;i*.5<length;i++) for(const row of [-1,0]) {
        if((i+row+1)%2===0) continue;
        const u0=i*.5, u1=Math.min(length,u0+.5);
        fill([at(u0,row),at(u1,row),at(u1,row+1),at(u0,row+1)],0xffffff);
    }
}

export function gateMark(g: Phaser.GameObjects.Graphics,x:number,y:number,missed:boolean,passed:boolean):void {
    if(!missed && !passed) return;
    g.fillStyle(0x101827); g.fillCircle(x,y,9);
    g.lineStyle(2,0xffffff);
    if(missed) { g.lineBetween(x-4,y-4,x+4,y+4); g.lineBetween(x-4,y+4,x+4,y-4); }
    else { g.lineBetween(x-5,y,x-1,y+4); g.lineBetween(x-1,y+4,x+5,y-4); }
}
