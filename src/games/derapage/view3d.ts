import { airGrowth } from './kart-sprites';
import type { Palette } from './meadow-atlas';
import { hazardClip, paintedPole, paintSurface, railSections } from './track-art';
import { harbours } from './landscape';
import { surfaceIndex } from './surface';
export { surfaceIndex, roadColor } from './surface';
import { bankSites, groundCover, treeline, propId, meadowScenery, scenerySprites, type Scenery } from './scenery';
import type Phaser from 'phaser';
import { gridSlot, type Engine } from '../../engines/derapage/engine';
import { offRoad, at, nearest, wrap, type Track, onBoost, kartFootprint, onShortcut, boostStrip, type Vec } from '../../engines/derapage/track';
import { clipNear } from './ground3d';
export let HORIZON = 212;
export const FAR = 180;
export const BAND = 4;
export const COLUMN = 12;
export let FOCAL = 220;
/**
 * Camera height. Over the shader ground the camera rises so the kart stands near the bottom of the view (y ≈ 597) and
 * the road ahead fills it; the Graphics ground (fallback without WebGL) keeps its original framing and sample budget.
 */
export const CAMERA_HEIGHT = { graphics: 7, shader: 10.5 } as const;
export let HEIGHT: number = CAMERA_HEIGHT.graphics;
/** Chooses the framing of the frame being drawn; every projection of that frame follows it. */
export function setCameraHeight(height:number,focal=220,behind=6,horizon=212):void {
    HORIZON=horizon;
    HEIGHT=height;
    FOCAL=focal;
    BEHIND=behind;
}
// Keep the wheel contact at 78%. On a straight, 15.512 units from the
// centre project to 40.3% of the portrait width on either side.
export function tourCamera(width:number,lens?:{focal:number;portrait:number;behind:number;landscapeBehind?:number;portraitHorizon?:number},lookUp?:number):number {
    const behind=width<640 && lens ? lens.behind : lens?.landscapeBehind ?? 10;
    const focal=Math.min(lens?.focal ?? 238,width*(lens?.portrait ?? .26));
    const horizon=lookUp ?? (width<640 ? lens?.portraitHorizon ?? 212 : 212);
    const height=(640*.78-horizon)*behind/focal;
    setCameraHeight(height,focal,behind,horizon);
    return height;
}
/** The camera stands this far behind the player's kart. */
export let BEHIND = 6;
export interface Camera extends Vec { angle: number; shift?:number }
/** One painted place of the starting grid, open to the front: four points on the road. */
export function gridMark(t:Track,place:number):Vec[] {
    const q=gridSlot(t,place), dx=Math.sin(q.angle)*3.3, dy=Math.cos(q.angle)*3.3;
    const back={x:q.x-1.3*dy,y:q.y-1.3*dx};
    return [{x:back.x-dx+dy,y:back.y+dy+dx},{x:back.x-dx,y:back.y+dy},{x:back.x+dx,y:back.y-dy},{x:back.x+dx+dy,y:back.y-dy+dx}];
}
/** The water curtain hiding the shortcut, across the middle of the narrow road: its two feet, seen from behind. */
export function waterfall(t:Track,camera:Camera,zoom=4.37) {
    // Nearer than this its picture would take more than two screen pixels per painted one.
    const near=Math.max(10.1,2.32*zoom);
    const route=t.circuit.shortcut, a=route && t.points[route.from], b=route && t.points[route.to];
    if(!route || !a || !b) return null;
    const angle=Math.atan2(b.y-a.y,b.x-a.x), half=route.width/2+2.5, x=(a.x+b.x)/2, y=(a.y+b.y)/2;
    const left=projectPoint({x:x+Math.sin(angle)*half,y:y-Math.cos(angle)*half},camera);
    const right=projectPoint({x:x-Math.sin(angle)*half,y:y+Math.cos(angle)*half},camera);
    const middle=projectPoint({x,y},camera);
    // Gone before its picture would take two screen pixels per painted one. Seen edge-on or from too far, there is nothing to hide.
    if(!left || !right || !middle || middle.depth>110 || middle.depth<=near || Math.abs(right.x-left.x)<4) return null;
    return { left, right, middle, depth:middle.depth, height:11, alpha:Math.min(1,Math.max(0,(middle.depth-near)/5)) };
}
export function groundDistance(y: number): number { return Math.min(FAR, HEIGHT * FOCAL / Math.max(1, y-HORIZON)); }
export function projectPoint(point: Vec, camera: Camera): { x: number; y: number; scale: number; depth: number } | null {
    const dx=point.x-camera.x, dy=point.y-camera.y;
    const depth=dx*Math.cos(camera.angle)+dy*Math.sin(camera.angle)+BEHIND;
    if (depth<2 || depth>FAR) return null;
    return projectAtDepth(dx,dy,camera.angle,depth,camera.shift);
}
function projectAtDepth(dx:number,dy:number,angle:number,depth:number,shift=0) {
    const scale=FOCAL/depth;
    return { x:180+shift+(-dx*Math.sin(angle)+dy*Math.cos(angle))*scale, y:HORIZON+HEIGHT*scale, scale, depth };
}
// Fraction of each atlas rectangle below full opacity, rounded up.
// Budget in 640-high view coordinates (1170 physical rows on a phone).
const cutouts:Record<string,number>={
    cypres:.4,cerisier:.45,saule:.41,reverbere:.73,villa:.25,globes:.68,glacier:.42,
    palmier:.68,fumerolle:.42,cristaux:.41,projecteurs:.64,bambous:.48,pin:.47,rocher:.45,
    peuplier:.4,pommier:.45,meule:.45,cactus:.54,buisson:.72,arche:.51,
    maison:.26,kiosque:.36,garage:.27,topiaire:.38,bouleau:.52,erable:.49,souche:.42,
    epicea:.61,meleze:.65,pic:.4,sapin:.51,chalet:.26,igloo:.34,
};
// Crop the same projection on rotation. Resolve overlaps in the central
// field first, so a tree beyond the crop cannot displace a visible one.
export const centreHalf=320*390/844;
const fullWidth=640*844/390;
function foliageCost(o:Scenery,scale:number):number {
    if(o.kind==='sign') return (2*o.radius*scale)**2*.21;
    // Obstacle coverage uses the WebGL discard pass, without alpha blending.
    if(o.obstacle) return 0;
    if(!o.paint) return 10*12*scale*scale*.51;
    const {name,unit,design}=o.paint;
    const h=unit*design.hauteur*design.size[1]/design.utile[1];
    const w=h*design.size[0]/design.size[1];
    const fraction=design.type==='monument' ? .53 : design.type==='tribune' ? .3 : cutouts[name] ?? .65;
    return w*h*fraction*scale*scale;
}
// Keep nearby collision cues. Elsewhere omit oversized side panels
// as a whole instead of reducing their height in close-up.
function tooClose(o:Scenery,lateral:number,depth:number,outer:boolean):boolean {
    if(o.middle || o.fenceLine || o.patch || o.kind==='sign' || lateral<=11) return false;
    const w=o.obstacle?.width ?? o.radius*2;
    const h=o.paint ? o.paint.unit*o.paint.design.hauteur : o.canopy?.height ?? 11;
    const limit=o.paint?.name==='cerisier' ? 1.65 : o.paint?.name==='reverbere' ? 1.55 : outer ? 2.24 : 3.65;
    return depth<Math.min(Math.sqrt(w*h)*limit,lateral*2);
}
type ProjectedPoint=ReturnType<typeof projectAtDepth>;

// Fade the whole painting before it crosses the racing line or another kart.
// The contact shadow stays in the ground pass at the measured trunk width.
function obstacleOpacity(o:NonNullable<Scenery['obstacle']>,a:ProjectedPoint,
    ahead:readonly ProjectedPoint[],rivals:readonly ProjectedPoint[],signs:readonly ProjectedPoint[]):number {
    const left=a.x-o.origin*o.width*a.scale,right=left+o.width*a.scale;
    let clear=1;
    const protect=(b:ProjectedPoint,half:number,margin:number)=>{
        const gap=Math.max(left-b.x,b.x-right)-half;
        clear=Math.min(clear,Math.max(0,gap/margin,(a.depth-b.depth)/2));
    };
    for(const p of ahead) protect(p,2.4*p.scale,18);
    for(const p of rivals) protect(p,Math.min(45,2*p.scale),24);
    for(const p of signs) protect(p,2*p.scale,12);
    // Keep the trunk lighter still while it overlaps the driver. Start
    // restoring it before the wider crown has completely cleared the kart.
    const gap=Math.abs(a.x-180)-o.foot*a.scale/2-85;
    const free=Math.min(1,Math.max(0,gap/85,a.depth-BEHIND));
    const minimum=.12+.12*free*free*(3-2*free);
    protect({x:180,y:499.2,depth:BEHIND,scale:1},105,40);
    return minimum+(1-minimum)*clear*clear*(3-2*clear);
}

// Select from the current pose only. A frame may span several simulation steps.
// Pick whole groups in world space. Prefer the foreground of each outer
// third, keeping room for the second group, the road and the other karts.
function frameBanks(t:Track,camera:Camera,banks:readonly Scenery[],crowded:boolean,
    ahead:readonly ProjectedPoint[],actors:readonly {screen:ReturnType<typeof projectPoint>}[]):Scenery[] {
    const c=Math.cos(camera.angle),s=Math.sin(camera.angle);
    const width=fullWidth;
    const selected:Scenery[]=[];
    const middle:Scenery[]=[];
    function bank() {
        const groups:({site:Scenery;score:number}|undefined)[]=[];
        const alternatives=new Map<number,Scenery>();
        const ranked=new Map<string,{site:Scenery;score:number}>();
        return {groups,alternatives,ranked};
    }
    const left=bank(),right=bank();
    for(const site of banks) {
        const dx=site.x-camera.x,dy=site.y-camera.y,d=dx*c+dy*s+BEHIND;
        if(d<9 || d>110 || !site.paint) continue;
        const lateral=dy*c-dx*s,side=lateral<0 ? -1 : 1;
        const {groups,alternatives,ranked}=side<0 ? left : right;
        const edge=Math.abs(lateral)*FOCAL*2/(d*width);
        if(edge<.21 || edge>1.06) continue;
        const {design,unit,name}=site.paint;
        const h=unit*design.hauteur*FOCAL/d*design.size[1]/design.utile[1];
        const w=h*design.size[0]/design.size[1];
        const x=180+side*edge*width/2;
        const half=w*.52;
        if(Math.abs(x-180)-half<centreHalf) continue;
        const alpha=foliageCost(site,FOCAL/d);
        if(d>=27 && h*design.utile[1]/design.size[1]>=37 && h<=110 && alpha<2600 && edge<.99) {
            // Stagger the pairs across the bank and in depth.
            const slot=Math.max(0,Math.min(11,Math.floor((edge-.22)*15.5)));
            const target=crowded ? 40 : slot%3===0 ? 43 : slot%3===1 ? 65 : 50;
            const centre=.25+(slot+(slot%2 ? -.19 : .19))/15.5;
            // Mix tall, medium and low silhouettes within each cluster.
            const preferred=slot%5===0 ? 2.7 : slot%2 ? 5.8 : 4.4;
            const variety=crowded || design.hauteur===preferred ? 0 : 19;
            const value=Math.abs(h-target)+Math.abs(edge-centre)*360+alpha/35+variety;
            const current=groups[slot];
            if(!current || value<current.score) {
                if(current && current.site!==site) alternatives.set(slot,current.site);
                groups[slot]={site,score:value};
            } else if(current.site!==site && !alternatives.has(slot)) alternatives.set(slot,site);
        }
        if(d>92 || edge<.35 || name==='projecteurs') continue;
        if(Math.abs(x-180)-half<width*.15 || Math.abs(x-180)>width/2+w*.2) continue;
        if(ahead.some(b=>d<=b.depth && Math.abs(x-b.x)<half+10*b.scale)) continue;
        if(actors.some(({screen:b})=>b && d<=b.depth && b.depth<FAR &&
            Math.abs(x-b.x)<half+2*b.scale)) continue;
        const street=name==='kiosque' || name==='maison' || name==='villa' || name==='glacier';
        if(alpha>9900 || h<60) continue;
        const desert=name==='cactus' || name==='buisson' || name==='arche';
        const excess=Math.max(0,alpha-(crowded ? 1800 : desert ? 3000 : street ? 4200 : 4500));
        // Leave the right-hand controls and the inset map clear.
        const controls=side>0 ? Math.max(0,edge+2*half/width-.78) : 0;
        const value=Math.abs(edge-.67)*25+controls*40+Math.abs(alpha-(street ? 3100 : 5300))/650+
            Math.max(0,alpha-6800)/120+Math.max(0,112-h)*.55+d*.33;
        const fallback=excess+Math.max(0,74-h)*100+Math.max(0,d-65)*100;
        const rank=fallback+(crowded ? alpha/100+Math.abs(edge-.65)*28+Math.max(0,82-h) : value);
        if(rank<(ranked.get(name)?.score ?? Infinity)) ranked.set(name,{site,score:rank});
    }
    for(const {groups,alternatives,ranked} of [left,right]) {
        let best,score=Infinity;
        for(const [name,v] of ranked) {
            const repeated=selected[0]?.paint?.name===name;
            if(repeated && name==='kiosque') continue;
            const rank=v.score+(repeated ? 23 : 0);
            if(rank<score) { best=v.site;score=rank; }
        }
        if(best) selected.push(best);
        for(const [slot,group] of groups.entries()) {
            if(!group) continue;
            if(group.site!==best) middle.push({...group.site,bed:false,middle:'group'});
            const other=alternatives.get(slot);
            if(other && other!==best && other!==group.site) middle.push({...other,bed:false,middle:'gap'});
        }
    }
    return [...selected,...middle];
}

/** Ground polygon on screen, cut at the near plane, with no far limit (the ground shader draws to the horizon). */
export function groundPolygon(points: Vec[], camera: Camera): Vec[] | null {
    const c=Math.cos(camera.angle), s=Math.sin(camera.angle);
    const depth=(p: Vec): number => (p.x-camera.x)*c+(p.y-camera.y)*s+BEHIND;
    const clipped=clipNear(points,depth,2);
    if(clipped.length<3) return null;
    return clipped.map(p=>{
        const dx=p.x-camera.x, dy=p.y-camera.y, scale=FOCAL/Math.max(2,depth(p));
        return { x:180+(camera.shift ?? 0)+(-dx*s+dy*c)*scale, y:HORIZON+HEIGHT*scale };
    });
}
/** Inverse of projectPoint on the ground plane, using the same capped depth. */
export function groundPoint(x: number, y: number, camera: Camera): Vec {
    const depth=groundDistance(y), forward=depth-BEHIND, side=(x-180-(camera.shift ?? 0))*depth/FOCAL;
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
export interface RenderCost { lines: number; samples: number; segmentChecks: number; boostChecks: number; sprites: number; sites?:number }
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

const GLANCE=.35;
export function chaseAngle(t: Track, p:Camera & {vx:number;vy:number}, previous:number, ms:number):number {
    const n=nearest(t,p), recovery=Math.min(1,offRoad(t,p,n)/5);
    const lead=Math.min(.16,Math.hypot(p.vx,p.vy)*.005);
    const tangent=Math.atan2(-n.nx,n.ny);
    const target=p.angle+wrap(tangent-p.angle)*lead;
    // Glance towards the road but stay behind the kart: any further, it would
    // seem to drive backwards. The guide arrow already points to the way back.
    const wanted=target+wrap(Math.atan2(n.y-p.y,n.x-p.x)-target)*recovery;
    const desired=p.angle+Math.max(-GLANCE,Math.min(GLANCE,wrap(wanted-p.angle)));
    const limit=Math.min(50,ms)*.006;
    return previous+Math.max(-limit,Math.min(limit,wrap(desired-previous)*(1-Math.exp(-ms/85))));
}

interface Run { x:number; y:number; width:number; height:number; color:number; next?:Run; linked?:boolean }
const runs:Run[]=[], colors:number[]=[];
let above:Run[]=[], row:Run[]=[];
export function draw3d(graphics: Phaser.GameObjects.Graphics, e: ReturnType<Engine['snapshot']>, kart: (id: number, x: number, y: number, size: number, rotation: number, depth: number) => void, layer?: (depth: number) => Phaser.GameObjects.Graphics, scenery?: (item: Scenery, screen: NonNullable<ReturnType<typeof projectPoint>>, depth: number) => void, pickup?: (kind: 'crate' | 'puddle', x: number, y: number, size: number, depth: number) => boolean, tree?: (item: Vec & Pick<Scenery,'radius'|'obstacle'|'paint'>, kind: 'engine' | 'tree' | 'fir', screen: NonNullable<ReturnType<typeof projectPoint>>, depth: number) => boolean, skyDrawn = false, boostGround = 0x64edbd, width = 360, heading = e.karts[0]?.angle, top = 96, groundDrawn = false, meadow = false, palette?:Palette,tour=false,paintedHazards=false,paintedTrail=false,paintedRails=false,paintedBerms=paintedRails,shift=0): RenderCost {
    const g=graphics;
    const p=e.karts[0];
    const cost={lines:0,samples:0,segmentChecks:0,boostChecks:0,sprites:0,sites:0};
    if (!p) return cost;
    const camera={x:p.x,y:p.y,angle:heading ?? p.angle,shift};
    const t=e.track, theme=t.circuit.theme, c=Math.cos(camera.angle), s=Math.sin(camera.angle);
    const left=180-width/2, right=left+width, columns=Math.max(30,Math.min(72,Math.ceil(width/COLUMN))), step=width/columns;
    // Spend the same sample budget on wider, shorter frames.
    const band=Math.ceil((640-HORIZON)/Math.floor(3210/columns));
    const index=surfaceIndex(t);
    if(groundDrawn) groundMarks(g,t,camera,left,right,boostGround,meadow,palette,paintedHazards,paintedTrail,paintedRails,paintedBerms);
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
    if(!paintedHazards || !groundDrawn) for(const kind of ['ramp','leaves','lava','gap'] as const) {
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
        if(tour) {
            if(p.slalomPassed?.[i]===p.lap) {
                gateMark(layer?.(183) ?? g,(a.x+b.x)/2,(a.y+b.y-7*(a.scale+b.scale))/2,p.slalomMissed?.[i]===p.lap,true);
            }
            continue;
        }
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
    // Project before copying or sorting. On narrow views most scenery
    // lies outside the frustum, including the opposite bank of the lap.
    // Streamed pictures can overhang the contact disc on either side.
    // The asymmetric sled extends almost five radii from its pivot.
    const pictureReach=tour ? (t.slalom.length ? 5 : 2) : 0;
    const props=tour ? meadowScenery(t).filter(o=>o.obstacle || o.kind==='sign') : scenery ? (meadow ? meadowScenery(t) : scenerySprites(t)) : [];
    const actors=[...((meadow || (scenery && !theme.kart)) ? [] : t.trees).map(tree=>({...tree,kind:'tree' as const})),...e.karts.map(k=>({...k,kind:'kart' as const})),...e.crates.filter(c=>c.cooldown===0).map(c=>({...c,kind:'crate' as const})),...e.puddles.map(c=>({...c,kind:'puddle' as const}))]
        .map(item=>({item,screen:projectPoint(item,camera)}));
    const capsules=meadow ? actors.filter(v=>v.item.kind==='crate') : [];
    const visible=[];

    const extent=meadow ? Math.max(width,fullWidth) : width;
    // Protect the next bend even when the heading lags behind the kart.
    const along=meadow ? nearest(t,camera).along : 0;
    const ahead=[];
    for(let distance=4;meadow && distance<=36;distance+=4) {
        const point=projectPoint(at(t,along+distance),camera);
        if(point) ahead.push(point);
    }
    const signs=props.flatMap(o=>{
        const point=o.kind==='sign' && projectPoint(o,camera);
        return point ? [point] : [];
    });
    const rivals=actors.flatMap(({item,screen})=>item.kind==='kart' && item.id!==0 && screen && screen.depth<42 ? [screen] : []);
    const banks=!tour && meadow && scenery ? bankSites(t,camera,c,s,fullWidth/(2*FOCAL),BEHIND) : [];
    cost.sites=banks.length;
    const candidates=[...props];
    if(!tour && meadow && scenery) for(const cell of groundCover(t)) {
        const d=(cell.x-camera.x)*c+(cell.y-camera.y)*s+BEHIND;
        if(d>-100 && d<FAR+100) candidates.push(...cell.members);
    }
    // Leave room for large central panels when picking the outer banks.
    let largeProp=false;
    for(const pass of [candidates,banks]) {
        if(!pass.length) continue;
        const batch=pass===banks ? frameBanks(t,camera,banks,largeProp,ahead,actors) : candidates;
        for(let o of batch) {
            const dx=o.x-camera.x,dy=o.y-camera.y,d=dx*c+dy*s+BEHIND;
            if(d<2 || d>FAR) continue;
            const radius=o.obstacle ? Math.max(pictureReach*o.radius,o.obstacle.width*Math.max(o.obstacle.origin,1-o.obstacle.origin)) : o.kind==='tree' || o.kind==='fir' ? 7.5 : o.radius;
            if(Math.abs(dy*c-dx*s+shift*d/FOCAL)>extent*d/(2*FOCAL)+radius) continue;
            const screen=projectAtDepth(dx,dy,camera.angle,d,shift);
            if(o.obstacle) {
                const opacity=obstacleOpacity(o.obstacle,screen,ahead,rivals,signs);
                if(opacity<1) o={...o,obstacle:{...o.obstacle,opacity}};
            }
            // A prop hidden by a capsule must not use a visible slot.
            if(meadow && !o.obstacle && !o.bed && o.kind!=='sign') {
                const half=radius*screen.scale;
                const height=(o.paint ? o.paint.unit*o.paint.design.hauteur : 5+radius)*screen.scale;
                if(capsules.some(({screen:b})=>b && d<=b.depth &&
                    Math.abs(screen.x-b.x)<=half+2*b.scale && screen.y-Math.max(height,3*half)<=b.y)) continue;
            }
            if(meadow && !o.bed && !o.middle && Math.abs(screen.x-180)<=centreHalf+radius*screen.scale) {
                const lateral=Math.abs(screen.x-180)/screen.scale;
                if(!tour && !o.obstacle && tooClose(o,lateral,d,false)) continue;
                const area=foliageCost(o,screen.scale);
                if(area>8500) largeProp=true;
            }
            visible.push({item:{...o,art:o.kind,kind:'scenery' as const},screen,source:o});
        }
    }
    if(!tour && meadow && scenery) {
        // Beyond the road mesh the row scrolls with the viewing direction.
        const row=treeline(t);
        const span=row.reduce((sum,o)=>sum+o.radius,0);
        const step=FOCAL*Math.PI/Math.round(Math.PI*FAR/span);
        const start=180-camera.angle*FOCAL;
        for(let i=Math.floor((180-extent/2-start)/step);i<=(180+extent/2-start)/step+1;i++) {
            const o=row[(i%row.length+row.length)%row.length];
            if(!o) continue;
            const x=start+i*step;
            const outer=Math.abs(x-180)>centreHalf+step;
            const depth=outer ? FAR-42*(.5+.5*Math.sin(i*2.35)) : FAR;
            const screen={x,y:HORIZON+HEIGHT*FOCAL/depth,depth,scale:FOCAL/depth};
            visible.push({item:{...o,art:o.kind,kind:'scenery' as const},screen,source:o});
        }
        type Projected={screen:ReturnType<typeof projectAtDepth>;source:Scenery};
        const central=({screen,source:o}:Projected)=>{
            const radius=o.obstacle ? o.obstacle.width*Math.max(o.obstacle.origin,1-o.obstacle.origin) : o.kind==='tree' || o.kind==='fir' ? 7.5 : o.radius;
            return Math.abs(screen.x-180)<=centreHalf+radius*screen.scale;
        };
        const priority=(v:Projected)=>v.source.obstacle ? 0 : v.source.bed || v.source.kind==='sign' ? 1 :
            v.source.middle ? 2 : central(v) ? 3 : 4;
        visible.sort((a,b)=>priority(a)-priority(b) || (a.source.middle && b.source.middle ?
            foliageCost(a.source,a.screen.scale)-foliageCost(b.source,b.screen.scale) : a.screen.depth-b.screen.depth));
        const rows:{x:number;half:number;id:string}[]=[];
        // Reserve five silhouettes per bank before filling distant gaps.
        const counts:[number,number]=[0,0];
        let remaining=38800;
        let kept=0;
        for(const v of visible) {
            const o=v.source,{depth,x,scale}=v.screen;
            if(o.obstacle || o.bed) {
                remaining-=foliageCost(o,scale);
                rows.push({x,half:(o.obstacle ? o.obstacle.foot/2 : o.radius)*scale,id:propId(o)});
                visible[kept++]=v;
                continue;
            }
            const outer=!central(v);
            const cost=foliageCost(o,scale);
            const side=x<180 ? 0 : 1;
            const needed=o.middle && counts[side]<5;

            if(o.middle==='gap' && !needed) continue;
            if(!needed && o.kind!=='sign' && cost>remaining) continue;
            if(outer && !needed && o.kind!=='sign' && cost>2600) continue;
            if(o.patch && depth>55) continue;
            const lateral=Math.abs(x-180)/scale;
            if(o.fenceLine && depth>85) continue;
            if(tooClose(o,lateral,depth,outer)) continue;
            if(o.grove && !needed) {
                const half=o.radius*scale;
                const id=propId(o);
                if(depth>18 && rows.some(r=>{
                    const spacing=outer ? (id===r.id ? .8 : .24) : id===r.id ? 1.35 : depth===FAR ? .73 : .49;
                    return Math.abs(x-r.x)<(r.half+half)*spacing;
                })) continue;
                rows.push({x,half,id});
            }
            if(o.middle) counts[side]++;
            remaining-=cost;
            visible[kept++]=v;
        }
        visible.length=kept;
    }
    const sprites=[...visible,...actors].sort((a,b)=>(b.screen?.depth ?? 0)-(a.screen?.depth ?? 0));
    for(const {item,screen:a} of sprites) {
        if(!a) continue;
        // Cull by the largest crown (six times the maximum trunk radius).
        const drawnTree=tree && (item.kind==='tree' || (item.kind==='scenery' && (item.art==='tree' || item.art==='fir')));
        const half=item.kind==='scenery' && item.obstacle ? Math.max(pictureReach*item.radius,item.obstacle.width*Math.max(item.obstacle.origin,1-item.obstacle.origin))*a.scale : drawnTree ? 7.5*a.scale : item.kind==='kart' ? Math.min(90,4*a.scale)/2 : (item.kind==='tree' || item.kind==='scenery') ? item.radius*a.scale : 1.5*a.scale;
        const paint=item.kind==='scenery' ? item.paint : undefined;
        const height=paint ? paint.unit*paint.design.hauteur*a.scale : drawnTree ? 15*a.scale : item.kind==='kart' ? Math.min(90,4*a.scale) : (item.kind==='tree' || item.kind==='scenery') ? (5+item.radius)*a.scale : item.kind==='crate' ? 3*a.scale : a.scale;
        if(a.x+half<left || a.x-half>right || a.y<top || a.y-height>640 && !(item.kind==='scenery' && item.obstacle)) continue;
        // Wide facades never cross the player's depth, even off road.
        if(paint && a.depth<=BEHIND && paint.design.type==='silhouette' && item.kind==='scenery' && !item.obstacle) continue;
        if(item.kind==='scenery' && item.obstacle) {
            const diameter=(tour ? 2*item.radius : item.obstacle.foot)*a.scale;
            g.fillStyle(0x38283c,.06);
            for(const fraction of [1,.85,.7,.55]) {
                const w=diameter*fraction;
                g.fillEllipse(a.x,a.y,w,w*Math.min(.16,HEIGHT/a.depth));
            }
        }
        cost.sprites++;
        // David's drawn trees (side view, facing the camera) once their chunk is loaded; the vector trees stay the fallback.
        if(drawnTree && tree(item,item.kind==='tree' ? 'engine' : item.art==='fir' ? 'fir' : 'tree',a,FAR-a.depth+2)) continue;
        if(item.kind==='scenery') {
            scenery?.({...item,kind:item.art},a,FAR-a.depth+2);
        }
        else if(item.kind==='kart') { kart(item.id,a.x,a.y-(item.jumpHeight ?? 0)*a.scale,Math.min(90,4*a.scale)*airGrowth(item.jumpHeight),item.angle-camera.angle,tour && item.id===0 ? 184 : FAR-a.depth+2); }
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
function groundMarks(g: Phaser.GameObjects.Graphics, t: Track, camera: Camera, left: number, right: number, boostGround: number, painted:boolean,palette?:Palette,paintedHazards=false,paintedTrail=false,paintedRails=false,paintedBerms=paintedRails): void {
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
                return projectAtDepth(p.x-camera.x+u*(q.x-p.x),p.y-camera.y+u*(q.y-p.y),camera.angle,z,camera.shift);
            };
            return [end(a,b,da,db),end(b,a,db,da)];
        };
        const range=(p:{x:number;depth:number;scale:number})=>((p.x-180)/p.scale)**2+p.depth**2;
        if(!paintedRails) for(const rail of railSections(t)) {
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
        if(!paintedHazards) for(const i of first===undefined ? c.gap ?? [] : [first,first+1,first+2,first+3]) {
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
        // A painted fence can coexist with the light lip of a banked turn.
        if(!paintedBerms) for(const {a,b} of t.bermEdges) {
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
    if(route && !paintedTrail) {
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
