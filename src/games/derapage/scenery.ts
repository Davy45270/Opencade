import { bases, treeBases } from './feet';
import { Random } from '../../engines/shared/random';
import { circuits } from '../../engines/derapage/circuits';
import { kits } from './meadow-atlas';
import { collections, type Design } from './variety-data';
import { required } from '../../engines/derapage/access';
import { railSections } from './rails';
import { inTunnel } from './surface';
import type Phaser from 'phaser';
import type { Primitive } from '../../characters/model';
import { renderCharacter } from '../../characters/phaser';
import { at, nearest, wrap, TREE_CLEARANCE, type Track, type Vec } from '../../engines/derapage/track';
import { paintedTree } from './tree-sprites';
import { KART_HEIGHT, DECOR_MARGIN, decorFootprint, decorReach, decorTop, isDecor, type DecorKind } from './decor-sprites';

export const sceneryKinds = ['building','lamp','crossing','fence','flowers','hay','rock','turn','arrow','stand','flag','banner','fir','stump','pond','bollard','cargo','dockLamp','cliff','bush','stones','pennant','mound','ribbon','tree','barrier','sign','tyres','crystal'] as const;
export type SceneryKind = typeof sceneryKinds[number];
/** `angle`: heading of the road at a drawn prop (barrier and crate lie along it, the sign faces the karts coming
 *  down it); `mirror`: a sign announcing a left bend; `alt`: the blue and yellow sign, every other one. */
export interface Scenery extends Vec { kind: SceneryKind; radius: number; angle?: number; mirror?: boolean; alt?: boolean;
    bend?:number;
    patch?:boolean;
    bed?:boolean;
    middle?:'group'|'gap';
    grove?:boolean;
    fenceLine?:boolean;
    canopy?: {frame:Exclude<ReturnType<typeof paintedTree>,'rocher'>; height:number};
    obstacle?: { segment:number; frame:ReturnType<typeof paintedTree>|'foin'|'buisson'; compact:boolean; opacity?:number; width:number; foot:number; origin:number; scale:number; mirror:boolean; tint:number };
    paint?: { name:string; design:Design; unit:number; mirror:boolean; tint:number; poses?:string[] };
}
const overheadCache = new WeakMap<Track, readonly Scenery[]>();
const perspectiveCache = new WeakMap<Track, readonly Scenery[]>();
/** Theme colours identify the existing eight palettes without changing engine data. */
export function sceneryTheme(t: Pick<Track,"circuit">): number {
    return [0x686b70,0x597b49,0x826b54,0x675a80,0x244d3d,0x756b61,0x4e6574,0x88734e].indexOf(t.circuit.theme.ground);
}
// Only the overhead map adds the missing arrows. Keep the perspective
// fallback's original placements, including the space reserved for tyres.
export function roadside(t: Track,overhead=true): readonly Scenery[] {
    const cache=overhead ? overheadCache : perspectiveCache;
    const old=cache.get(t); if(old) return old;
    const items: Scenery[]=[], theme=sceneryTheme(t);
    if (!t.circuit.theme.kart && theme>=0) for(let i=0;i<t.points.length;i+=4) {
        const p=t.points[i]; if(!p) continue;
        const n=nearest(t,p);
        const slot=(side: number): SceneryKind | undefined => sceneryKinds[theme*3+(i/4+(side===1?1:0))%3];
        const preferred=(i-4)/8%2 ? 1 : -1, barrierSide=slot(preferred)==='cargo' ? -preferred : preferred;
        for(const side of [-1,1]) {
            const kind=t.circuit.family==='bmx' && side===1 && i%12===0 ? 'hay' : slot(side);
            // David's works barrier (Z47) takes one regular slot in eight points of the city circuits (Paris and the
            // quays), on alternate sides, at the kerb and along the road; never a crate's slot (the quays keep their crates).
            if(t.circuit.theme.urban && i%8===4 && side===barrierSide && kind!=='cargo') {
                const barrier=beside(t,t.distances[i] ?? 0,side,'barrier',3.2);
                if(clear(t,barrier)) { items.push(barrier); continue; }
            }
            // A fir is one of David's trees (Z46): its crown needs the trees' clearance.
            const radius=4, clearance=kind==='fir' ? TREE_CLEARANCE : radius+4, offset=(t.widths[i] ?? 28)/2+(kind==='fir' ? TREE_CLEARANCE+1 : radius+7);
            const q={x:p.x+n.nx*side*offset,y:p.y+n.ny*side*offset};
            const edge=nearest(t,q);
            // Check against every road section, including tight hairpins and shortcuts.
            if(edge.distance<(t.widths[edge.index] ?? 28)/2+clearance) continue;
            const shortcut=t.circuit.shortcut;
            if(shortcut) {
                const a=t.points[shortcut.from], b=t.points[shortcut.to];
                if(a && b) {
                    const dx=b.x-a.x,dy=b.y-a.y, u=Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/(dx*dx+dy*dy)));
                    if(Math.hypot(q.x-a.x-u*dx,q.y-a.y-u*dy)<shortcut.width+clearance) continue;
                }
            }
            // The technical cup's yellow chevrons are David's direction signs now, set before the bends (below).
            if(kind && kind!=='turn' && kind!=='arrow') items.push({...q,kind,radius,angle:Math.atan2(-n.nx,n.ny)});
        }
    }
    if(overhead || (!t.circuit.theme.kart && theme===2)) items.push(...signs(t,overhead));
    // From above a barrier never lies over another prop (tight bends bring the other side's props close): the
    // prop's drawing (70 % of its box) stays clear of the bar; otherwise the slot stays empty.
    const half=decorTop({x:0,y:0,kind:'barrier',radius:0,angle:0}).width/2;
    const over=(b: Scenery): boolean => items.some(o => {
        if(o===b) return false;
        const c=Math.cos(b.angle ?? 0), sn=Math.sin(b.angle ?? 0), u=Math.max(-half,Math.min(half,(o.x-b.x)*c+(o.y-b.y)*sn));
        return Math.hypot(o.x-b.x-u*c,o.y-b.y-u*sn)<2+.7*o.radius;
    });
    const kept=items.filter(item => item.kind!=='barrier' || !over(item));
    // Tyre walls (Z48) on the outside of the tight bends, where no other prop stands.
    if (!t.circuit.theme.kart && theme>=0) {
        const reach=decorTop({x:0,y:0,kind:'tyres',radius:0,angle:0}).width/2;
        const near=(o: Scenery, stack: Scenery): boolean => Math.hypot(o.x-stack.x,o.y-stack.y)<reach+(o.kind==='barrier' ? half : .7*o.radius);
        // A wall gives way to David's other props, the program's ordinary props give way to the wall.
        const free=tyreWalls(t).filter(stack => !kept.some(o => isDecor(o.kind) && near(o,stack)));
        // A stack alone is not a wall.
        const stacks=free.filter(a => free.some(b => b!==a && Math.hypot(a.x-b.x,a.y-b.y)<1.6*TYRE_SPACING));
        const walled=[...kept.filter(o => isDecor(o.kind) || !stacks.some(stack => near(o,stack))),...stacks];
        cache.set(t,walled);return walled;
    }
    cache.set(t,kept);return kept;
}
/** Off the road with DECOR_MARGIN at every point of its footprint, and off the shortcut. */
function clear(t: Track, item: Scenery): boolean {
    const shortcut=t.circuit.shortcut, a=shortcut && t.points[shortcut.from], b=shortcut && t.points[shortcut.to];
    return decorFootprint(item).every(q => {
        const n=nearest(t,q);
        if(n.distance<(t.widths[n.index] ?? 28)/2+DECOR_MARGIN) return false;
        if(!shortcut || !a || !b) return true;
        const dx=b.x-a.x,dy=b.y-a.y, u=Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/(dx*dx+dy*dy)));
        return Math.hypot(q.x-a.x-u*dx,q.y-a.y-u*dy)>=shortcut.width+DECOR_MARGIN;
    });
}
/** A prop at `along` on the road, `side` = 1 to the right of the driver, -1 to the left, standing just off the edge. */
function beside(t: Track, along: number, side: number, kind: Exclude<DecorKind, 'cargo'>, radius: number, mirror?: boolean, slack=1): Scenery {
    const p=at(t,along), n=nearest(t,p), offset=(t.widths[n.index] ?? 28)/2+DECOR_MARGIN+decorReach(kind)+slack;
    const q={x:p.x+n.nx*side*offset,y:p.y+n.ny*side*offset}, edge=nearest(t,q);
    // Square to the road section it stands beside (in a bend, the nearest one), not to the point it was measured from.
    return {...q,kind,radius,angle:Math.atan2(-edge.nx,edge.ny),...(mirror===undefined ? {} : {mirror})};
}
/** Heading change over the next 20 units of road, in radians: positive = a right bend (the y axis points down). */
export function turnAhead(t: Track, along: number): number {
    const heading=(s: number): number => { const a=at(t,s), b=at(t,s+2); return Math.atan2(b.y-a.y,b.x-a.x); };
    return wrap(heading(along+20)-heading(along));
}
/** Bends of the road: where the heading starts to change by more than 25° over 20 units (until it falls under 12°),
 *  with their direction (the strongest change in the bend). */
export function bends(t: Track): { along: number; right: boolean }[] {
    const step=2, count=Math.floor(t.length/step), turns=Array.from({length:count},(_,k)=>turnAhead(t,k*step));
    const quiet=Math.max(0,turns.findIndex(v=>Math.abs(v)<12*Math.PI/180));
    const found: { along: number; right: boolean }[]=[];
    let start=-1, peak=0;
    for(let j=0;j<=count;j++) {
        const k=(quiet+j)%count, v=turns[k] ?? 0;
        if(start<0 && Math.abs(v)>25*Math.PI/180) { start=k; peak=v; }
        else if(start>=0 && Math.abs(v)>Math.abs(peak) && Math.sign(v)===Math.sign(peak)) peak=v;
        if(start>=0 && (Math.abs(v)<12*Math.PI/180 || Math.sign(v)!==Math.sign(peak))) { found.push({along:start*step,right:peak>0}); start=-1; }
    }
    return found;
}
/** Reserve the original positions first. A fallback in a linked bend
 * must never displace a later sign or change its colour. */
function signs(t: Track,overhead:boolean): Scenery[] {
    const items:Scenery[]=[],missing:ReturnType<typeof bends>=[];
    function place(bend:ReturnType<typeof bends>[number],lead:number,slack=1) {
        const item=beside(t,bend.along-lead,bend.right ? -1 : 1,'sign',2,!bend.right,slack);
        if(items.length%2) item.alt=true;
        if(!clear(t,item) || items.some(o=>Math.hypot(o.x-item.x,o.y-item.y)<12)) return false;
        const from=nearest(t,item).along;
        let first=0;
        for(let d=5;d<=55 && Math.abs(first)<25*Math.PI/180;d++) first=turnAhead(t,from+d);
        if(Math.abs(first)<25*Math.PI/180 || first>0!==bend.right) return false;
        items.push({...item,bend:bend.along});
        return true;
    }
    for(const bend of bends(t)) {
        if(![15,20,10,25,30].some(lead=>place(bend,lead))) missing.push(bend);
    }
    if(!overhead) return items;
    for(const bend of missing) {
        // Search the gaps between the five anchors, then the outer verge.
        for(const slack of [1,3,6,9,12]) {
            let placed=false;
            for(let lead=14;lead>=-5 && !placed;lead--) placed=place(bend,lead,slack);
            if(placed) break;
        }
    }
    return items;
}
/** A tight bend: the heading turns by this much over the next 20 units of road. */
export const TIGHT_BEND = 60*Math.PI/180;
/** Centre distance between two stacks of a tyre wall: they touch in 3D (a stack is 3.9 units wide). */
export const TYRE_SPACING = 4;
/** David's tyre stacks (06/11 evening): walls side by side along the outside of the tight bends, off the road. */
function tyreWalls(t: Track): Scenery[] {
    const items: Scenery[]=[], step=.25;
    // The tight stretches of road, a short dip under the threshold bridged (the wall runs on).
    const runs: { from: number; to: number; right: boolean }[]=[];
    for(let s=0;s<t.length;s+=step) {
        const turn=turnAhead(t,s);
        if(Math.abs(turn)<TIGHT_BEND) continue;
        const last=runs.at(-1);
        if(last && last.right===turn>0 && s-last.to<5) last.to=s;
        else runs.push({from:s,to:s,right:turn>0});
    }
    // Fine steps: on the outside of a tight bend one unit of the centre line is two or three units of the wall.
    for(const run of runs) for(let s=run.from;s<=run.to;s+=step) {
        // Z48: one extra unit beyond the margin, with more room for the wide oval kerb.
        const slack=sceneryTheme(t)===3 ? 5 : 1;
        const item=beside(t,s+10,run.right ? -1 : 1,'tyres',2,undefined,slack);
        // Bridge a short dip only while the stack still hugs the outside edge of a tight arc.
        if(Math.abs(turnAhead(t,s))<TIGHT_BEND) {
            const close=(start:number):boolean=>{
                if(Math.abs(turnAhead(t,start))<TIGHT_BEND) return false;
                const n=nearest(t,at(t,start+10)), offset=(run.right ? -1 : 1)*(t.widths[n.index] ?? 28)/2;
                return Math.hypot(item.x-n.x-offset*n.nx,item.y-n.y-offset*n.ny)<10;
            };
            let anchored=false;
            for(let d=step;d<5 && !anchored;d+=step) anchored=close(s-d) || close(s+d);
            if(!anchored) continue;
        }
        if(!clear(t,item) || items.some(o=>Math.hypot(o.x-item.x,o.y-item.y)<TYRE_SPACING)) continue;
        items.push(item);
    }
    return items;
}
const spriteCache = new WeakMap<Track, readonly Scenery[]>();
/** Existing trees remain visible because they already have engine collisions. */
export function scenerySprites(t: Track,overhead=false): readonly Scenery[] {
    const old=!overhead && spriteCache.get(t);if(old) return old;
    const items=[...roadside(t,overhead)];
    if(!t.circuit.theme.kart && !t.circuit.theme.urban)
        for(const tree of t.trees) items.push({...tree,kind:sceneryTheme(t)===3 ? 'crystal' : 'tree'});
    if(!overhead) spriteCache.set(t,items);
    return items;
}
/** Shared silhouettes: top-view raster and perspective sprite use the same code art. */
export function sceneryDrawing(kind: SceneryKind): Primitive[] {
    const list: Primitive[]=[];
    const poly=(points: [number,number][],fill:string):void=>{list.push({kind:'polygon',points,fill,stroke:'#354350',width:3});};
    const rect=(x:number,y:number,w:number,h:number,c:string):void=>{poly([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],c);};
    const oval=(x:number,y:number,rx:number,ry:number,fill:string):void=>{list.push({kind:'ellipse',x,y,rx,ry,fill,stroke:'#354350',width:3,rotation:0});};
    const post=():void=>{rect(111,65,14,150,'#d8d4be');};
    if(kind==='crystal') {
        poly([[15,104],[57,66],[115,222],[48,194]],'#c552ff');
        poly([[80,75],[132,9],[185,77],[151,223],[105,231]],'#5732cc');
        poly([[80,75],[132,9],[127,90],[105,231]],'#87ebff');
        poly([[132,9],[185,77],[127,90]],'#f6ffff');
        poly([[151,223],[183,142],[225,93],[208,194]],'#ec62f4');
    } else if(kind==='tree') {
        rect(108,150,24,85,'#886343');oval(120,113,115,106,'#398255');oval(88,77,49,43,'#69a865');
    } else if(kind==='building') {
        rect(40,28,160,188,'#718595');rect(33,20,174,24,'#b5c4cd');
        for(let y=56;y<190;y+=40) for(let x=60;x<190;x+=40) rect(x,y,19,24,'#ffe2a1');
    } else if(kind==='lamp') {post();poly([[115,70],[115,35],[187,35],[187,58]],'#445668');oval(183,66,26,15,'#fff0ac');
    } else if(kind==='crossing') {
        rect(24,54,192,132,'#727b82');for(let x=35;x<210;x+=35) rect(x,66,20,108,'#f0ebdc');
    } else if(kind==='fence') {
        for(const x of [30,110,190]) rect(x,70,16,130,'#e3ce9e');rect(24,95,190,16,'#f4dfae');rect(24,151,190,16,'#f4dfae');
    } else if(kind==='flowers') {
        for(const x of [54,120,183]) {rect(x,112,7,90,'#45814e');for(let i=0;i<5;i++) oval(x+Math.cos(i*1.26)*18,95+Math.sin(i*1.26)*18,14,14,x===120?'#fff0b0':'#f4a4b2');oval(x,95,11,11,'#efc342');}
    } else if(kind==='hay') {oval(120,137,89,66,'#e5bd61');oval(120,137,54,46,'#bf8f43');oval(120,137,24,24,'#e5bd61');
    } else if(kind==='rock' || kind==='cliff' || kind==='stones') {
        poly([[24,190],[40,77],[96,37],[173,55],[213,190]],kind==='cliff'?'#758b98':'#a79c89');poly([[40,77],[96,37],[115,120],[24,190]],'#677783');
    } else if(kind==='barrier') {
        for(const x of [44,176]) {rect(x,96,20,110,'#8d96a0');oval(x+10,82,16,16,'#f6a73a');}
        for(const y of [112,160]) {rect(24,y,192,26,'#e4473f');for(let x=40;x<200;x+=48) poly([[x,y],[x+20,y],[x+8,y+26],[x-12,y+26]],'#f4efe6');}
    } else if(kind==='tyres') {
        for(const y of [178,128,78]) {oval(120,y,92,30,y===128 ? '#ece8e0' : '#e4473f');oval(120,y-8,52,13,'#30323a');}
    } else if(kind==='turn' || kind==='arrow' || kind==='sign') {
        if(kind!=='arrow') post();rect(24,45,192,95,'#f2cd61');poly([[60,63],[113,63],[164,93],[113,123],[60,123],[111,93]],'#384453');
    } else if(kind==='stand') {
        for(let i=0;i<4;i++) {rect(25,60+i*38,190,30,'#b6a2cb');for(let j=0;j<6;j++) oval(40+j*30,65+i*38,8,9,j%2?'#e5c979':'#775a9e');}
    } else if(kind==='flag' || kind==='banner' || kind==='pennant' || kind==='ribbon') {
        post();poly([[125,42],[218,65],[125,112]],kind==='pennant'?'#e79a56':'#d98bc3');rect(108,34,20,14,'#f2d783');
        if(kind==='banner' || kind==='ribbon') {rect(24,55,12,160,'#d8d4be');poly([[36,55],[108,55],[108,110],[36,90]],'#8baddd');}
    } else if(kind==='fir') {
        rect(106,143,28,75,'#886343');for(let i=0;i<3;i++) poly([[30+i*13,175-i*48],[210-i*13,175-i*48],[120,30-i*8]],i%2?'#46956b':'#286047');
    } else if(kind==='stump') {rect(57,107,126,105,'#886343');oval(120,106,63,33,'#e1bf82');oval(120,106,36,17,'#af8755');
    } else if(kind==='pond') {oval(120,135,101,68,'#7db6a4');oval(120,135,84,51,'#62a3bc');oval(108,124,47,25,'#9acbd5');
    } else if(kind==='bollard') {rect(84,79,72,125,'#a8b4b6');oval(120,78,36,20,'#ecdfb8');rect(76,103,88,20,'#5c747c');
    } else if(kind==='cargo') {rect(36,50,168,158,'#b68c59');rect(45,61,150,15,'#e6bb79');poly([[45,194],[58,199],[194,70],[180,61]],'#e6bb79');rect(36,188,168,20,'#795e49');
    } else if(kind==='dockLamp') {
        post();rect(80,40,80,65,'#ffe79d');poly([[67,42],[120,11],[173,42]],'#294256');
    } else if(kind==='bush') {for(const x of [65,120,174]) oval(x,145-Math.abs(x-120)/3,49,50,'#51836b');
    } else {oval(120,163,100,46,'#bb965e');oval(114,147,74,29,'#dec18a');}
    return list;
}
export function drawScenery(g: Phaser.GameObjects.Graphics, item: Scenery, p: Vec, scale: number): void {
    const size=item.radius*2*scale;
    renderCharacter(g,sceneryDrawing(item.kind),p.x-size/2,p.y-size/2,size);
}
/** Sparse low-contrast marks are baked beneath the road, once per track. */
export function groundTexture(g: Phaser.GameObjects.Graphics,t:Track,project:(x:number,y:number)=>Vec): void {
    if(t.circuit.theme.kart) return;
    const xs=t.points.map(p=>p.x), ys=t.points.map(p=>p.y);
    g.fillStyle(t.circuit.theme.border,.12);
    for(let y=Math.min(...ys)-32;y<Math.max(...ys)+32;y+=7) for(let x=Math.min(...xs)-32;x<Math.max(...xs)+32;x+=7) {
        const p=project(x+Math.sin(y)*2,y);
        g.fillRect(p.x,p.y,t.circuit.theme.urban?9:3,t.circuit.theme.urban?3:6);
    }
}

export function roadClearance(t: Track, q: Vec, limit=Infinity): number {
    let gap = Infinity;
    const test = (a: Vec, b: Vec, width: number) => {
        const reach=limit+width/2;
        if(q.x+reach<Math.min(a.x,b.x) || q.x-reach>Math.max(a.x,b.x) ||
            q.y+reach<Math.min(a.y,b.y) || q.y-reach>Math.max(a.y,b.y)) return;
        const dx=b.x-a.x, dy=b.y-a.y;
        const u=Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/(dx*dx+dy*dy)));
        gap=Math.min(gap,Math.hypot(q.x-a.x-u*dx,q.y-a.y-u*dy)-width/2);
    };
    for (let i=0;i<t.points.length;i++) {
        test(required(t.points[i]),required(t.points[(i+1)%t.points.length]),required(t.widths[i]));
        if(gap<limit && Number.isFinite(limit)) return gap;
    }
    const fork=t.circuit.shortcut;
    if (fork) test(required(t.points[fork.from]),required(t.points[fork.to]),fork.width);
    return gap;
}

const tints=[0xfff0d9,0xdceeff,0xe5ffda,0xffdfef,0xffffff];

function dressObstacles(t:Track,level:number,items:Scenery[]) {
    const key=required(kits[level]),kit=collections[key];
    const random=new Random(41231+level);
    const trees=items.filter(o=>o.kind==='tree').map(o=>{
        const n=nearest(t,o);
        return {o,n,side:Math.sign((o.x-n.x)*n.nx+(o.y-n.y)*n.ny)};
    }).sort((a,b)=>a.n.along-b.n.along);
    // Prefer local trunks and lamps. Wide facades stay on the distant banks.
    const options=[...Object.keys(bases[key]),''];
    const slots=trees.map(({o,n,side})=>{
        const tree=paintedTree(key,o);
        const scale=.87+.07*random.next(),mirror=random.next()<.5,tint=required(tints[Math.floor(random.next()*tints.length)]);
        const choices=options.flatMap((name,index)=>{
            const compact=name==='rocher' || name==='foin' || name==='buisson';
            const frame:NonNullable<Scenery['obstacle']>['frame']=compact ? name : tree;
            const design=compact ? undefined : kit.decor[name];
            const bounds=name ? bases[key][name] : tree==='rocher' ? undefined : treeBases[tree];
            if(!bounds) return [];
            const [left,right,w]=bounds;
            const base=(right-left)/w;
            // Small kit props are anchored by their base. Trees and variety
            // frames have a fixed reference height and may not always fit.
            const reference=compact ? 4.5/base : design ? KART_HEIGHT*design.hauteur*w/design.utile[1] :
                KART_HEIGHT*3*w/160;
            const ratio=2*o.radius/(reference*base);
            // A narrow painting shrinks to stay sharp beside the road on a
            // phone. If its foot no longer fits, another one takes the place.
            const sharp=design ? SHARP_WIDTH*w/reference : Infinity;
            const factor=Math.min(1.59*ratio,Math.max(scale,ratio*1.01),sharp);
            if(factor<.851 || factor>1.2 || factor<ratio) return [];
            const width=reference*factor,centre=(left+right)/(2*w);
            return [{name,design,frame,compact,factor,width,base,centre,rank:index*.12+random.next()+(design ? 0 : compact ? .65 : .35)}];
        }).sort((a,b)=>a.rank-b.rank);
        return {o,segment:n.index,side,mirror,tint,choices};
    });
    // Close all three rings (lap, left bank, right bank). A small foot may
    // rule out a lamp, so retry the preceding slot if the seam has no choice.
    const chosen: (typeof slots)[number]['choices']=[];
    const failed=new Set<string>();
    const firstLeft=slots.findIndex(v=>v.side<0),firstRight=slots.findIndex(v=>v.side>0);
    const sides=slots.map(v=>v.side);
    const lastLeft=sides.lastIndexOf(-1),lastRight=sides.lastIndexOf(1);
    function assign(i:number,left?:string,right?:string):boolean {
        if(i===slots.length) return true;
        const {side,choices}=required(slots[i]);
        const last=chosen[i-1]?.name;
        const state=[i,left,right,last,chosen[firstLeft]?.name,chosen[firstRight]?.name].join('/');
        if(failed.has(state)) return false;
        const end=i===(side<0 ? lastLeft : lastRight);
        const first=chosen[side<0 ? firstLeft : firstRight]?.name;
        const unused=(name:string)=>!chosen.some(v=>v.name===name);
        const order=i<options.length ? choices.slice().sort((a,b)=>Number(unused(b.name))-Number(unused(a.name))) : choices;
        for(const candidate of order) {
            const name=candidate.name;
            if(name===last || i===slots.length-1 && name===chosen[0]?.name ||
                name===(side<0 ? left : right) || end && name===first) continue;
            chosen.push(candidate);
            if(assign(i+1,side<0 ? name : left,side>0 ? name : right)) return true;
            chosen.pop();
        }
        failed.add(state);
        return false;
    }
    assign(0);
    for(const [i,{o,segment,mirror,tint,choices}] of slots.entries()) {
        const {name,design,frame,compact,width,factor,base,centre}=required(chosen[i] ?? choices[0]);
        o.obstacle={segment,frame,compact,width,foot:width*base,scale:factor,mirror,tint,origin:mirror ? 1-centre : centre};
        if(design) o.paint={name,design,unit:KART_HEIGHT*factor,mirror,tint};
    }
}

const meadows = new WeakMap<Track, readonly Scenery[]>();
/** Check the whole billboard against every road segment, including the shortcut. */
/** World units per painted pixel: twice the size of the drawing on a 390 x 844
 * phone with three physical pixels per point, at the closest solid view. */
const SHARP_WIDTH=2/(6.84*844*3/640);
export function meadowScenery(t:Track):readonly Scenery[] {
    const cached=meadows.get(t);
    if(cached) return cached;
    const level=circuits.findIndex(c=>c.name===t.circuit.name);
    const items:Scenery[]=t.trees.map(tree=>({...tree,kind:'tree'}));
    const rails=railSections(t);
    const room=(o:Scenery)=>roadClearance(t,o)>=o.radius+1.5 && rails.every(({outside})=>{
        const a=required(outside[0]),b=required(outside[1]);
        const dx=b.x-a.x,dy=b.y-a.y;
        const u=Math.max(0,Math.min(1,((o.x-a.x)*dx+(o.y-a.y)*dy)/(dx*dx+dy*dy)));
        return (a.x+u*dx-o.x)**2+(a.y+u*dy-o.y)**2>o.radius**2;
    });
    // Reserve both possible banks of each physical tree. Its actual side,
    // trunk radius and setback vary with the race seed, unlike the scenery.
    const short=t.circuit.theme.urban || t.circuit.theme.kart==='volcano';
    const treeSlots=t.points.flatMap((p,i)=>{
        if(i%(t.circuit.family==='nature' ? 1 : 2+level%3)) return [];
        const n=nearest(t,p),offset=required(t.widths[i])/2+(short ? 8 : TREE_CLEARANCE+4);
        return [-1,1].map(side=>({x:p.x+n.nx*offset*side,y:p.y+n.ny*offset*side,n}));
    });
    const space=(o:Scenery)=>items.every(p=>p.kind==='tree' || Math.hypot(o.x-p.x,o.y-p.y)>o.radius+p.radius) &&
        treeSlots.every(({x,y,n})=>{
            const dx=o.x-x,dy=o.y-y,along=Math.max(0,Math.abs(dx*n.nx+dy*n.ny)-(short ? 3 : 2.5));
            return along**2+(dx*n.ny-dy*n.nx)**2>(o.radius+2.5)**2;
        });
    const kit=collections[required(kits[level])], pick=required(kit.courses[level+1]);
    const random=new Random(98765+level*73939);

    const c=t.circuit;
    const summit=t.heights.indexOf(Math.max(...t.heights));
    const reserved=(i:number)=>inTunnel(t,i) || c.port.includes(Math.floor(i*c.controls.length/96)) ||
        (c.gates.length && i>=6 && i<=50) || (c.name==='La Côte des Ardennes' && Math.abs(i-summit)<=3) || (c.gap && i>=44 && i<=54) ||
        (c.shortcut && i>=c.shortcut.from-2 && i<=c.shortcut.to+2) ||
        [...c.jumps,...c.berms,...c.leaves ?? [],...c.lava ?? []].some(j=>Math.abs(i-j)<=2);
    const wideSigns=c.name==='La Clairière brisée' || c.name==='La Côte des Ardennes' || c.name==='Le Triangle arrondi' || c.name==='Le Grand détour' || c.name==='Le Bol incliné' || c.name==='La Grande ellipse' || c.name==='Les Coudes de cuivre' || c.name==='Le Ruban plié' || c.name==='La Clef des champs' || c.name==='Le Vent des plaines' || c.name==='Les Deux horizons' || c.name==='Le Rocher' || c.name==='Autour des Invalides' || c.name==='Les Trois replis' || c.name==='Les Sept lacets' || c.name==='La Terrasse des quais' || c.theme.kart==='bamboo' || c.name==='La Combe des échos' || c.name==='Le Petit guidon';
    const signMargin=wideSigns || c.theme.kart==='volcano' ? 8 : ['La Cour des arches','L’Anneau des vents'].includes(c.name) ? 7.3 :
        ['La Descente en ruban','Les Balcons de pierre','Les Docks clairs'].includes(c.name) ? 6 : 1;
    const turns=bends(t);
    for(const bend of turns) {
        // On linked bends a sign upstream can be behind the approaching
        // driver. Keep the arrow in the narrow view for several positions.
        let best:Scenery|undefined,score=-1;
        // The left bend at the museum opens onto the fountains. Put its
        // chevron farther around the bend so it clears the action buttons at the jets.
        const basin=c.name==='Autour des Invalides' && !bend.right;
        // A sign set far back can leave the frame on a tight approach: then move it closer to the road.
        for(const margin of basin ? [1.7] : [signMargin,6,5,4,3,2,1].filter(m=>m<=signMargin)) {
            if(score>=2) break;
            for(const lead of basin ? [-20,-19,-18,-17] : [14,11,8,5,2,-1,-4,-7,-10,-13,-16,-19,-22,-25,17,20,23,26,-28,-31,-34,-37,-40,-46,-52]) {
                const sign=beside(t,bend.along-lead,bend.right ? -1 : 1,'sign',basin ? 2.25 : 3.5,!bend.right,margin);
                if(!room(sign) || (wideSigns && roadClearance(t,sign)<sign.radius+margin+.3)) continue;
                // The arrow always tells the next move: never where the road still turns the other way,
                // nor, past the start of its bend, where that bend is over (12 degrees over 20 units, as in bends()).
                const going=turnAhead(t,nearest(t,sign).along)*(bend.right ? 1 : -1);
                if(going<(lead<0 ? 12 : -12)*Math.PI/180) continue;
                let visible=0;
                for(let d=6;d<=70;d+=2) {
                    const p=at(t,bend.along-d),q=at(t,bend.along-d+2);
                    const angle=Math.atan2(q.y-p.y,q.x-p.x),c=Math.cos(angle),s=Math.sin(angle);
                    const dx=sign.x-p.x,dy=sign.y-p.y,depth=dx*c+dy*s+6;
                    // The narrow view shows 147 units each side of its middle, at a focal length of 220.
                    if(depth>10 && depth<90 && Math.abs(dy*c-dx*s)+2<=depth*147/220) visible++;
                }
                if(visible>score) { best=sign; score=visible; }
                if(score>=8) break;
            }
        }
        if(best) items.push({...best,bend:bend.along});
    }
    function placeMonument(s:number,side:number,setback:number):boolean {
        const name=pick.monument,design=required(kit.decor[name]),unit=KART_HEIGHT*.96;
        const radius=unit*design.sol[0]/2;
        const n=nearest(t,at(t,s));
        if(reserved(n.index)) return false;
        const offset=side*(required(t.widths[n.index])/2+radius+setback);
        const prop:Scenery={kind:'rock',x:n.x+n.nx*offset,y:n.y+n.ny*offset,radius};
        if(!space(prop) || !room(prop) || reserved(nearest(t,prop).index)) return false;
        const framed=[40,55,70,85,100,115].some(lead=>{
            const a=at(t,s-lead),b=at(t,s-lead+2);
            const angle=Math.atan2(b.y-a.y,b.x-a.x),dx=prop.x-a.x,dy=prop.y-a.y;
            const depth=dx*Math.cos(angle)+dy*Math.sin(angle);
            return depth>35 && Math.abs(dx*Math.sin(angle)-dy*Math.cos(angle))+radius<depth*.55;
        });
        if(!framed) return false;
        prop.paint={name,design,unit,mirror:random.next()<.5,tint:0xffffff};
        items.push(prop);
        return true;
    }
    // Prefer a bend seen down a straight approach. Sample gentle arcs too.
    const sites=Array.from({length:Math.floor(t.length/3)},(_,i)=>{
        const s=i*3,turn=turnAhead(t,s-10);
        return {s,side:turn>0 ? -1 : 1,score:Math.abs(turn)-.7*Math.abs(turnAhead(t,s-35))};
    });
    sites.sort((a,b)=>b.score-a.score);
    for(const {s,side} of sites) {
        if([5,12,21,30].some(d=>placeMonument(s,side,d))) break;
    }
    // A pair at the grid and a second pair on the outside of a bend.
    const crowds=[pick.tribune,...Object.keys(kit.animations).filter(n=>n!==pick.tribune)];
    const distance=(a:number,b:number)=>Math.min(Math.abs(a-b),t.length-Math.abs(a-b));
    let first=0;
    for(const grid of [true,false]) {
        sites.sort((a,b)=>grid ? distance(a.s,12)-distance(b.s,12) : b.score-a.score);
        pair: for(const {s,side} of sites) {
            if(!grid && distance(first,s)<t.length*.25) continue;
            const n=nearest(t,at(t,s));
            if(reserved(n.index)) continue;
            for(const bank of [side,-side]) for(const setback of [10,16,24,32,40]) {
                const offset=bank*(required(t.widths[n.index])/2+setback);
                // Place both on one tangent, even on a hairpin.
                const stands=crowds.map((name,i):Scenery=>{
                    const poses=required(kit.animations[name]).poses;
                    const design=required(kit.decor[required(poses[0])]);
                    const shift=i ? 7.5 : -7.5;
                    return {kind:'stand',radius:KART_HEIGHT*design.sol[0]/2,
                        x:n.x+n.nx*offset+n.ny*shift,y:n.y+n.ny*offset-n.nx*shift,
                        paint:{name,design,poses,unit:KART_HEIGHT,mirror:false,tint:0xffffff}};
                });
                if(stands.every(p=>room(p) && space(p) && distance(nearest(t,p).along,s)<20)) {
                    items.push(...stands);
                    first=s;
                    break pair;
                }
            }
        }
    }
    // A single continuous run of four panels along a straight field boundary.
    const fence=Object.keys(kit.decor).find(name=>['palissade','cloture','rondins','cannes','filet','cordage','barriere'].includes(name));
    if(fence) {
        const design=required(kit.decor[fence]),radius=KART_HEIGHT*design.sol[0]/2;
        sites.sort((a,b)=>Math.abs(a.score)-Math.abs(b.score));
        for(const {s,side} of sites) {
            const n=nearest(t,at(t,s));
            if(reserved(n.index)) continue;
            const offset=side*(required(t.widths[n.index])/2+7);
            const panels=[-3,-1,1,3].map((j):Scenery=>({
                kind:'fence',radius,fenceLine:true,
                x:n.x+n.nx*offset+n.ny*j*radius*.91,y:n.y+n.ny*offset-n.nx*j*radius*.91,
                paint:{name:fence,design,unit:KART_HEIGHT,mirror:false,tint:0xffffff},
            }));
            if(panels.every(p=>room(p) && space(p))) {
                items.push(...panels);
                break;
            }
        }
    }
    // One picnic basket beside the dovecote, never loose in the grass.
    if(kit.decor.colombier && kit.decor.panier) {
        const house=kit.decor.colombier,basket=kit.decor.panier;
        for(const {s,side} of sites) {
            const n=nearest(t,at(t,s));
            if(reserved(n.index)) continue;
            const offset=side*(required(t.widths[n.index])/2+25);
            const pair=[house,basket].map((design,i):Scenery=>({
                kind:'bush',radius:KART_HEIGHT*design.sol[0]/2,
                x:n.x+n.nx*offset+n.ny*i*8,y:n.y+n.ny*offset-n.nx*i*8,
                paint:{name:i ? 'panier' : 'colombier',design,unit:KART_HEIGHT,mirror:false,tint:0xffffff},
            }));
            if(pair.every(p=>room(p) && space(p))) {
                items.push(...pair);
                break;
            }
        }
    }
    dressObstacles(t,level,items);
    meadows.set(t,items);
    return items;
}

export function propId(o:Scenery):string {
    return o.canopy ? 'kit/'+o.canopy.frame : o.paint ? 'variete/'+o.paint.name : o.obstacle?.frame==='rocher' ? 'stones' : o.obstacle ? 'kit/'+o.obstacle.frame : o.kind==='sign' && o.mirror ? 'left' : o.kind;
}

// Each cell follows a bank. The outer row closes the gaps between groups.
interface Patch extends Vec { members:Scenery[] }
const fields=new WeakMap<Track,Patch[]>();
export function groundCover(t:Track):readonly Patch[] {
    const cached=fields.get(t);
    if(cached) return cached;
    const level=circuits.findIndex(c=>c.name===t.circuit.name),random=new Random(7039+level);
    const key=required(kits[level]),kit=collections[key];
    const urban=key.startsWith('ville') || key==='anneaux';
    const silhouettes=Object.keys(kit.decor).filter(n=>kit.decor[n]?.type==='silhouette');
    const a=required(silhouettes[0]),b=required(silhouettes[1]),c=required(silhouettes[2]);
    const cells:Patch[]=[];
    const fixed=meadowScenery(t);
    const props=fixed.filter(p=>p.kind!=='tree');
    const planted=fixed.filter(p=>p.kind==='tree');
    const flowers=Object.keys(kit.decor).filter(n=>kit.decor[n]?.type==='sol');
    const interval=urban ? 32 : 39;
    for(const side of [-1,1]) for(let i=0;i<t.length/interval;i++) {
        const members:Scenery[]=[];
        const s=i*interval+(side>0 ? interval/2 : 0);
        const centre=at(t,s);
        const add=(name:string,shift:number,setback:number)=>{
            const n=nearest(t,at(t,s+shift));
            const offset=side*(required(t.widths[n.index])/2+setback);
            const x=n.x+n.nx*offset,y=n.y+n.ny*offset;
            const design=kit.decor[name],flat=design?.type==='sol';
            const unit=KART_HEIGHT*(name==='kiosque' || name==='glacier' || name==='igloo' ? 1.16 : .94+random.next()*.08);
            const radius=design ? unit*design.sol[0]/2 : 6;
            const o:Scenery={x,y,kind:'bush',radius,grove:!flat,patch:flat};
            if(roadClearance(t,o)<radius+2 || props.some(p=>Math.hypot(x-p.x,y-p.y)<radius+p.radius+2)) return;
            if(design) o.paint={name,design,unit,mirror:random.next()<.5,tint:required(tints[i%tints.length])};
            else {
                const frame=paintedTree(key,o);
                if(frame==='rocher') return;
                o.canopy={frame,height:unit*3.4};
            }
            // Allow overlapping crowns of different species. Two copies of
            // the same drawing need another tree's width between their feet.
            if(!flat && !urban) {
                const id=propId(o);
                if(planted.some(p=>Math.abs(p.x-x)<18 && Math.hypot(p.x-x,p.y-y)<18 && propId(p)===id)) return;
                planted.push(o);
            }
            members.push(o);
        };
        if(urban) {
            add(b,-8,key==='anneaux' ? 17 : 8);
            add(c,7,10);
            add(a,-4,23);
            add(key==='anneaux' ? b : a,12,38);
        } else {
            add(key==='lot1' && i%2 ? b : i%2 ? a : c,-7,11);
            add('',5,13);
            // Pair a foreground trunk with a taller neighbour, offset across
            // the bank rather than along the road so their crowns overlap.
            if(key==='automne' || key==='relief' || key==='neige') add(key==='automne' ? b : a,7,21);
            add(key==='neige' || key==='terre' ? a : b,-6,20);
            add(a,10,24);
            add(i%2 ? a : '',-15,37);
            add(i%2 ? '' : b,4,40);
            if(members.length) add(required(flowers[i%2]),-5,6);
        }
        // The last row extends past the outside of tight bends.
        const edge=urban ? [a,key==='anneaux' ? b : c] :
            key==='volcan' ? [a,c] : [key==='lot1' ? b : a,''];
        for(let j=0;j<2;j++) add(required(edge[j]),(j-.5)*interval/2,58+random.next()*6);
        if(members.length) cells.push({...centre,members});
    }
    fields.set(t,cells);
    return cells;
}

// A repeating strip at the far plane closes the skyline beyond the last bank.
// Use the same art and world heights as in the planted rows.
const backdrops=new WeakMap<Track,Scenery[]>();
export function treeline(t:Track):readonly Scenery[] {
    const cached=backdrops.get(t);
    if(cached) return cached;
    const level=circuits.findIndex(c=>c.name===t.circuit.name);
    const key=required(kits[level]),kit=collections[key];
    const shapes=Object.keys(kit.decor).filter(n=>kit.decor[n]?.type==='silhouette');
    const names=key.startsWith('ville') ? [shapes[0],shapes[2]] : key==='anneaux' ? ['garage','projecteurs'] :
        key==='volcan' ? ['cristaux','fumerolle'] : [key==='lot1' ? 'cerisier' : shapes[0],''];
    const row=names.map((entry,i):Scenery=>{
        const name=required(entry),frame=paintedTree(key,{x:0,y:0});
        const o:Scenery={kind:'bush',x:0,y:0,radius:6,grove:true};
        if(!name && frame!=='rocher') o.canopy={frame,height:3*KART_HEIGHT};
        else {
            const design=required(kit.decor[name]);
            const unit=KART_HEIGHT*(design.hauteur<3 ? 1.15 : .86);
            o.radius=unit*design.sol[0]/2;
            o.paint={name,design,unit,mirror:!!i,tint:0xffffff};
        }
        return o;
    });
    backdrops.set(t,row);
    return row;
}

// Extra sites for gaps outside the road-following groups.
const banks=new WeakMap<Track,Scenery[]>();
const cells=new WeakMap<Track,Patch[]>();
const cellSize=20;

// Intersect cells with the two outer wedges, then sample each occupied
// cell in turn, with a hard limit for both banks.
export function bankSites(t:Track,camera:Vec,c:number,s:number,slope:number,behind:number):Scenery[] {
    foreground(t);
    const reach=cellSize*Math.SQRT1_2;
    const visible=required(cells.get(t)).filter(cell=>{
        const x=cell.x-camera.x,y=cell.y-camera.y,d=x*c+y*s+behind;
        if(d<9-reach || d>110+reach) return false;
        const lateral=Math.abs(y*c-x*s);
        return lateral+reach>=(d-reach)*slope*.21 && lateral-reach<=(d+reach)*slope*1.06;
    });
    // Round robin keeps the first choices stable as cells enter and leave.
    // The grid has at most sixteen sites per cell.
    const result:Scenery[]=[];
    for(let i=0;i<16;i++) {
        for(const cell of visible) {
            const member=cell.members[i];
            if(member) result.push(member);
            if(result.length===600) return result;
        }
    }
    return result;
}
export function foreground(t:Track):readonly Scenery[] {
    const cached=banks.get(t);
    if(cached) return cached;
    const level=circuits.findIndex(c=>c.name===t.circuit.name);
    const sites:Scenery[]=[];
    banks.set(t,sites);
    const grid=new Map<number,Patch>();

    const kit=collections[required(kits[level])];
    const shapes=Object.keys(kit.decor).filter(n=>kit.decor[n]?.type==='silhouette' && n!=='reverbere');
    const random=new Random(813+level);
    // Sample open ground as well as the straights. Offsetting road normals
    // alone leaves large triangular holes outside the tighter bends.
    const xs=t.points.map(p=>p.x),ys=t.points.map(p=>p.y);
    const left=Math.min(...xs),top=Math.min(...ys),right=Math.max(...xs),bottom=Math.max(...ys);
    for(let u=left-135;u<right+135;u+=5) {
        for(let v=top-135;v<bottom+135;v+=5) {
            const x=u+random.next()*3,y=v+random.next()*3;
            const name=required(shapes[Math.floor(random.next()*shapes.length)]);
            const design=required(kit.decor[name]);
            const unit=KART_HEIGHT*(.87+.13*random.next());
            const radius=unit*design.sol[0]/2;
            const clearance=Math.max(radius,4)+1.5;
            if(Math.max(left-x,x-right,top-y,y-bottom)<32 && roadClearance(t,{x,y},clearance)<clearance) continue;
            const col=Math.floor((u-left+135)/cellSize),row=Math.floor((v-top+135)/cellSize);
            const id=col*1024+row;
            let cell=grid.get(id);
            if(!cell) {
                cell={x:left-135+(col+.5)*cellSize,y:top-135+(row+.5)*cellSize,members:[]};
                grid.set(id,cell);
            }
            const site:Scenery={x,y,kind:'bush',grove:true,radius,bed:true,
                paint:{name,design,unit,mirror:random.next()<.5,tint:required(tints[sites.length%tints.length])}};
            sites.push(site);
            cell.members.push(site);
        }
    }
    for(const cell of grid.values()) {
        for(let i=cell.members.length-1;i>0;i--) {
            const j=Math.floor(random.next()*(i+1));
            const temp=required(cell.members[i]);
            cell.members[i]=required(cell.members[j]);
            cell.members[j]=temp;
        }
    }
    cells.set(t,[...grid.values()]);
    return sites;
}
