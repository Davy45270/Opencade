import { treeCrown } from './tree-sprites';
import { Random } from '../../engines/shared/random';
import { required } from '../../engines/derapage/access';
import { at, nearest, TREE_CLEARANCE, type Track, type Vec } from '../../engines/derapage/track';
import { groundOf, type Ground } from './horizon-sprites';
import { parisTop } from './paris-sprites';
import { roadside, scenerySprites, type Scenery } from './scenery';
import { isDecor } from './decor-sprites';

export const crystals=['amethyst','geode','prism'] as const;
export const landmarks = {
    rapide: ['botte_foin','cloture_bois','flowers','fanions','brook','daisies'],
    // Town circuits show no tree (urban and quays alike).
    urbaine: ['immeuble_dessus','bench','garden','colonne_dessus','lampadaire_dessus','courtyard','rotunda','mansard'],
    technique: ['arch','sandstone','dune','pyramid','cactus','pillar'],
    ovales: [...crystals,'dome','crater','moonrock','saucer'],
    nature: ['fern','mushrooms','moss','rocher','erable','feuillu'],
    bambou: ['cerisier','bridge','bamboo','stoneLamp','torii','lilies'],
    feuilles: ['ruin','lantern','snag','pumpkin','arch','grave'],
    quais: ['jetty','kiosk','bench','lamp','boat','reeds'],
    falaises: ['rocher','heather','stones','broom','lighthouse','cottage','sail'],
    slalom: ['chalet','pine','drift','ice','fanions','cabin'],
    volcan: ['obsidian','ember','vent','basalt','magma','cinder'],
    // Packed dirt: hay bales first, fences, bunting and green pines; nothing snowy.
    bmx: ['botte_foin','cloture_bois','fanions','pine','flowers','daisies'],
} as const satisfies Record<Ground, readonly string[]>;
export type Motif = typeof landmarks[Ground][number];
export interface Feature extends Vec { kind: Motif; radius: number; angle: number }

/** Minimum clearance to the union of all road capsules, including the shortcut.
 * Testing just the closest centre line misses wider neighbours in hairpins. */
export function roadClearance(t: Track, q: Vec): number {
    let gap = Infinity;
    const test = (a: Vec, b: Vec, width: number) => {
        const dx=b.x-a.x, dy=b.y-a.y;
        const u=Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/(dx*dx+dy*dy)));
        gap=Math.min(gap,Math.hypot(q.x-a.x-u*dx,q.y-a.y-u*dy)-width/2);
    };
    for (const [i,a] of t.points.entries()) test(a,required(t.points[(i+1)%t.points.length]),required(t.widths[i]));
    const fork=t.circuit.shortcut;
    if (fork) test(required(t.points[fork.from]),required(t.points[fork.to]),fork.width);
    return gap;
}

export function harbours(t: Track): Vec[] {
    const ports: Vec[]=[];
    for (const section of t.circuit.port) {
        const [x,y]=required(t.circuit.controls[section]), n=nearest(t,{x,y});
        const offset=required(t.widths[n.index])/2+25;
        for (const shift of [0,10,-10,20,-20]) {
            const p={x:n.x-n.nx*offset+n.ny*shift,y:n.y-n.ny*offset-n.nx*shift};
            if (roadClearance(t,p)>10 && roadside(t).every(o=>Math.hypot(o.x-p.x,o.y-p.y)>14)) {
                ports.push(p);
                break;
            }
        }
    }
    return ports;
}

// At five pixels per unit the 210 px Paris paving reaches 21 units from
// the centreline. The 30 px extra stroke on the quays adds three per side.
export const PARIS_PAVING_RADIUS=21, CITY_KERB=3;
const roofs=['rotunda','mansard','courtyard','immeuble_dessus'] as const;

function roofScale(t: Track, f: Vec, angle: number, halfWidth: number, halfHeight: number, paris: boolean): number {
    let scale=1;
    const c=Math.cos(angle), s=Math.sin(angle);
    const limit=(a: Vec,b: Vec,clearance: number)=>{
        const dx=b.x-a.x, dy=b.y-a.y;
        const u=Math.max(0,Math.min(1,((f.x-a.x)*dx+(f.y-a.y)*dy)/(dx*dx+dy*dy)));
        const x=f.x-a.x-u*dx, y=f.y-a.y-u*dy, distance=Math.hypot(x,y);
        // Project the whole rotated sprite rectangle onto the separating normal.
        // This includes the corners of the wing behind a round dome.
        const extent=(halfWidth*Math.abs(x*c+y*s)+halfHeight*Math.abs(y*c-x*s))/distance;
        scale=Math.min(scale,(distance-clearance)/extent);
    };
    for(const [i,a] of t.points.entries()) {
        const edge=paris ? PARIS_PAVING_RADIUS : required(t.widths[i])/2+CITY_KERB;
        limit(a,required(t.points[(i+1)%t.points.length]),edge+1);
    }
    // Reserve the sweep of the eight-unit posts and beam as the camera turns.
    limit(t.finishLine.a,t.finishLine.b,9);
    return scale;
}

// While materials load, the vector layer and Paris sprites share fixed slots.
// Omit unsafe slots from above only. The 3D view keeps its original facades.
const fallbackCache=new WeakMap<Track, readonly Scenery[]>();
export function fallbackScenery(t: Track): readonly Scenery[] {
    const cached=fallbackCache.get(t);
    if(cached) return cached;
    const items=scenerySprites(t).filter(p=>{
        if(p.kind!=='building') return true;
        const {width,height,rotation}=parisTop(p);
        return roofScale(t,p,rotation,width/2,height/2,false)===1;
    });
    fallbackCache.set(t,items);
    return items;
}

export function features(t: Track): Feature[] {
    const theme=groundOf(t), list=landmarks[theme], random=new Random(212+t.points.length);
    const result: Feature[]=[];
    const occupied = roadside(t).filter(p=>isDecor(p.kind))
        .map(p=>({...p,radius:p.kind==='barrier' ? 7 : 5}));
    const blocked: (Vec & {radius:number})[] = [...occupied,...harbours(t).map(p=>({...p,radius:8}))];
    let outcrops=0;
    if (!t.circuit.theme.urban) for (const [i,p] of t.trees.entries()) {
        if (theme==='ovales') {
            // Keep each collision visible. Space the tall outcrops and use
            // low rocks for the other obstacles, including adjacent trunks.
            const tall=occupied.every(o=>Math.hypot(o.x-p.x,o.y-p.y)>o.radius+11.55)
                && !result.some(o=>o.kind!=='moonrock' && Math.hypot(o.x-p.x,o.y-p.y)<62);
            const radius=tall ? 11.55 : p.radius+1;
            const kind=tall ? required(crystals[outcrops++%3]) : 'moonrock';
            const item: Feature={...p,radius,kind,angle:Math.sin(i*17)*.7};
            blocked.push(item);result.push(item);
            continue;
        }
        const radius=theme==='volcan' ? Math.min(5,roadClearance(t,p)-.5) : theme==='bambou' ? 8.25 : treeCrown(p)/2;
        blocked.push({...p,radius});
        if (theme==='volcan' || theme==='bambou') {
            const kind=theme==='volcan' ? i%2 ? 'obsidian' : 'ember' : 'bamboo';
            if (!result.some(o=>Math.hypot(o.x-p.x,o.y-p.y)<radius*1.35))
                result.push({...p,radius,kind,angle:0});
        }
    }
    const add=(x:number,y:number,angle:number,radius:number,kind:Motif):void=>{
        if (blocked.some(o=>Math.hypot(o.x-x,o.y-y)<radius+o.radius+.6)) return;
        if (roadClearance(t,{x,y})<radius+3.4) return;
        if (theme==='falaises') {
            const d=nearest(t,{x,y}).distance;
            if (kind==='sail' ? d<37+radius : d>36-radius) return;
            if (kind==='lighthouse' && result.some(o=>o.kind===kind)) return;
        }
        if (theme==='quais') {
            const n=nearest(t,{x,y});
            // Decks cross the shoreline, while boats and reeds stay on water.
            if (Math.abs(n.distance-26)<radius) {
                if (radius<5) return;
                kind='jetty'; angle=Math.atan2(n.ny,n.nx);
            } else if (n.distance>26) {
                if (kind!=='boat' && kind!=='reeds') return;
            } else if (kind==='boat' || kind==='reeds' || kind==='jetty') return;
        }
        const item={x,y,angle,radius,kind};
        result.push(item); blocked.push(item);
    };
    if (theme==='falaises') {
        // Put the one lighthouse near the grid, where the headland is wide enough.
        for(let d=0; d<t.length && !result.length; d+=5) {
            const n=nearest(t,at(t,-d));
            for(const side of [-1,1]) add(n.x+side*n.nx*27,n.y+side*n.ny*27,0,8,'lighthouse');
        }
        // Cottages sit in sheltered gaps between the pines.
        for(let d=0;d<t.length;d+=8) {
            const n=nearest(t,at(t,-d));
            for(const side of [-1,1]) add(n.x+side*n.nx*28,n.y+side*n.ny*28,0,6,'cottage');
            if(result.length>=6) break;
        }
        let patch=0;
        for(let d=0;d<t.length;d+=2) {
            const n=nearest(t,at(t,d));
            for(const side of [-1,1]) {
                const before=result.length;
                const kind=required((['rocher','heather','broom'] as const)[patch%3]);
                add(n.x+side*n.nx*31,n.y+side*n.ny*31,d,3.2,kind);
                if(result.length>before) patch++;
            }
        }
    }
    if (theme==='urbaine') {
        // A sparse double row at the kerb, no tree. Keep the ironwork out of the tyre recesses.
        const furniture=['lampadaire_dessus','colonne_dessus','lampadaire_dessus','colonne_dessus'] as const;
        for(let d=5,i=0;d<t.length;d+=21,i++) {
            const n=nearest(t,at(t,d));
            for(const side of [-1,1]) {
                const kind=required(furniture[(i+side+1)%4]);
                const offset=side*(required(t.widths[n.index])/2+8);
                const x=n.x+n.nx*offset,y=n.y+n.ny*offset;
                if(Math.abs(roadClearance(t,{x,y})-8)<.45)
                    add(x,y,0,kind==='colonne_dessus' ? 3.2 : 3,kind);
            }
        }
        // Orient street fronts along the pavement. Rear blocks fill the gaps farther back.
        for(let d=0;d<t.length;d+=9) {
            const n=nearest(t,at(t,d));
            for(const side of [-1,1]) {
                const x=n.x+side*n.nx*31,y=n.y+side*n.ny*31;
                if(roadClearance(t,{x,y})<19) continue;
                add(x,y,Math.atan2(side*n.nx,-side*n.ny),8.6,required(roofs[Math.floor(random.next()*4)]));
            }
        }
    }
    const xs=t.points.map(q=>q.x), ys=t.points.map(q=>q.y);
    if(theme==='feuilles') {
        // Find a clearing close to the track in each quarter of the forest.
        for(let q=0;q<4;q++) {
            const before=result.length;
            for(let d=0;d<t.length/4 && result.length===before;d+=3) {
                const n=nearest(t,at(t,q*t.length/4+d));
                for(const offset of [26,-26,34,-34,41,-41]) {
                    const x=n.x+n.nx*offset,y=n.y+n.ny*offset;
                    if(roadClearance(t,{x,y})>=TREE_CLEARANCE) add(x,y,q*1.7,8.4,'snag');
                    if(result.length>before) break;
                }
            }
        }
    }
    if(theme==='ovales') {
        // Paint low stones first where two physical obstacles are close together.
        result.sort((a,b)=>a.radius-b.radius);
        for(let d=0;d<t.length && !result.some(o=>o.kind==='saucer');d+=3) {
            const n=nearest(t,at(t,d));
            add(n.x+n.nx*36,n.y+n.ny*36,0,8,'saucer');
        }
        // Complete the three silhouettes visible from each stretch of road.
        // Leave a margin for the gaps between samples and prefer nearby groups.
        const views: Vec[]=[];
        for(let d=0;d<t.length;d+=2) {
            const n=nearest(t,at(t,d));
            for(const side of [-1,0,1]) views.push({x:n.x+side*n.nx*8,y:n.y+side*n.ny*8});
        }
        const visible=(p:Vec,v:Vec,r:number)=>Math.abs(p.x-v.x)<34-r && p.y>v.y-72+r && p.y<v.y+53-r;
        const patches=[];
        for(let y=Math.min(...ys)-45;y<=Math.max(...ys)+45;y+=4) {
            for(let x=Math.min(...xs)-30;x<=Math.max(...xs)+30;x+=4) {
                if(blocked.some(o=>Math.hypot(x-o.x,y-o.y)<o.radius+3.6)) continue;
                if(roadClearance(t,{x,y})<6.5) continue;
                const seen=views.filter(v=>visible({x,y},v,3));
                if(seen.length) patches.push({x,y,seen});
            }
        }
        for(const kind of crystals) {
            const remaining=new Set(views.filter(v=>!result.some(p=>p.kind===kind && visible(p,v,p.radius))));
            while(remaining.size) {
                let best,score=0;
                for(const p of patches) {
                    const count=p.seen.reduce((sum,v)=>remaining.has(v) ? sum+1 : sum,0);
                    if(count*1.25<=score) continue;
                    if(blocked.some(o=>Math.hypot(p.x-o.x,p.y-o.y)<o.radius+3.6)) continue;
                    const grouped=result.some(o=>o.kind!=='moonrock' && Math.hypot(p.x-o.x,p.y-o.y)<o.radius+10);
                    const value=count*(grouped ? 1.25 : 1);
                    if(value>score) { best=p;score=value; }
                }
                if(!best) break;
                for(const v of best.seen) remaining.delete(v);
                add(best.x,best.y,random.next()*Math.PI*2,2+random.next(),kind);
            }
            // Later patches can cover both ends of a previously chosen patch.
            for(const gem of result.filter(p=>p.kind===kind && p.radius<=3)) {
                if(views.every(v=>!visible(gem,v,gem.radius) ||
                    result.some(p=>p!==gem && p.kind===kind && visible(p,v,p.radius)))) {
                    result.splice(result.indexOf(gem),1);
                    blocked.splice(blocked.indexOf(gem),1);
                }
            }
        }
    }
    // Two scales: silhouettes first, then small details in the gaps.
    for(const step of [22,12]) {
        for(let y=Math.min(...ys)-68;y<Math.max(...ys)+68;y+=step) {
            for(let x=Math.min(...xs)-68;x<Math.max(...xs)+68;x+=step) {
                let kind: Motif=required(list[Math.floor(random.next()*list.length)]);
                if(theme==='ovales') {
                    if(step===12 || random.next()<.45) continue;
                    kind=required((['dome','crater','moonrock'] as const)[Math.floor(random.next()*3)]);
                }
                if (theme==='urbaine') {
                    if(roadClearance(t,{x,y})<20) continue;
                    if(step===22) kind=required((['mansard','courtyard','rotunda','immeuble_dessus'] as const)[Math.floor(random.next()*4)]);
                    else if(random.next()<.8) continue;
                    else kind=random.next()<.5 ? 'bench' : 'garden';
                }
                if(theme==='technique' && step===12) continue;
                if(kind==='snag') continue;
                if(theme==='falaises' && kind==='lighthouse') continue;
                const small=['flowers','daisies','mushrooms','lamp','lantern','heather','broom','stoneLamp','cactus'].includes(kind);
                const radius=kind==='immeuble_dessus' ? 8.4 : kind==='lampadaire_dessus' || kind==='colonne_dessus' ? 3.5 : Math.min(small ? 4.3 : 8.4,step*(.29+random.next()*.14));
                add(x+random.next()*step*.7,y+random.next()*step*.7,theme==='urbaine' || kind==='lighthouse' ? 0 : (random.next()-.5)*.8,radius,kind);
            }
        }
    }
    // Keep the original spacing and random sequence of the surrounding props.
    if(t.circuit.theme.urban) for(const f of result)
        if(f.kind==='kiosk' || roofs.some(kind=>kind===f.kind))
            f.radius*=roofScale(t,f,f.angle,f.radius,f.radius,theme==='urbaine');
    return result;
}
