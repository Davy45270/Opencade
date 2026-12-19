import { drawnTrees, treeCrown } from './tree-sprites';
import { drawnDecor, decorTop } from './decor-sprites';
import { CITY_KERB, PARIS_PAVING_RADIUS, features, type Motif } from './landscape';
import { ground } from './ground';
import { motif } from './motifs';
import { required } from '../../engines/derapage/access';
import type { Track, Vec } from '../../engines/derapage/track';
import { horizonOf, type Horizon } from './horizon-sprites';

export type Materials = Map<string, HTMLImageElement>;
const cache = new Map<string, Promise<HTMLImageElement>>();
async function material(name: string): Promise<HTMLImageElement> {
    const { tiles, crowns, paris } = await import('./terrain-atlas');
    const image = new Image();
    image.src = await required(tiles[`./terrain/${name}.webp`] ?? paris[`./paris/${name}.webp`] ?? crowns[`./trees/${name}_top.webp`])();
    await image.decode();
    return image;
}
export function terrainFiles(theme: Horizon): string[] {
    const names = ['bitume'];
    if (theme !== 'urbaine' && theme !== 'quais') names.push('vibreur');
    if (theme === 'rapide' || theme === 'quais') names.push('herbe');
    if (theme === 'rapide') names.push('botte_foin','cloture_bois','fanions');
    if (theme === 'slalom') names.push('fanions','sapin');
    if (theme === 'falaises' || theme === 'nature') names.push('rocher');
    if (theme === 'urbaine' || theme === 'quais') names.push('feuillu');
    if (theme === 'urbaine') names.push('immeuble_dessus','colonne_dessus','lampadaire_dessus');
    if (theme === 'nature') names.push('erable','feuillu');
    if (theme === 'bambou') names.push('cerisier');
    return names;
}
export async function materials(theme: Horizon): Promise<Materials> {
    const images: Materials = new Map();
    await Promise.all(terrainFiles(theme).map(async name => {
        const pending = cache.get(name) ?? material(name);
        cache.set(name, pending);
        images.set(name, await pending);
    }));
    return images;
}

type Context = CanvasRenderingContext2D;
type Project = (x: number, y: number) => Vec;
function repeat(ctx: Context, image: HTMLImageElement | HTMLCanvasElement): CanvasPattern {
    const pattern = required(ctx.createPattern(image, 'repeat') ?? undefined);
    pattern.setTransform(new DOMMatrix().scale(.5));
    return pattern;
}

/** One continuous world-space pattern. Rounded capsules cover the inner seams
 * of the kerb, including at the tightest bends and changes of width. */
export function surface(ctx: Context, t: Track, project: Project, images: Materials): void {
    const grass = images.get('herbe'), kerb = images.get('vibreur');
    const theme=horizonOf(t);
    ctx.fillStyle = repeat(ctx,ground(theme==='falaises' ? 'quais' : theme,grass));
    ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
    const points = t.points.map(p => project(p.x,p.y));
    if(theme==='falaises' || theme==='urbaine') {
        ctx.lineJoin='round';ctx.beginPath();
        for(const p of points) ctx.lineTo(p.x,p.y);
        ctx.closePath();
        if(theme==='falaises') {
            ctx.strokeStyle='#b9ffff';ctx.lineWidth=374;ctx.stroke();
            ctx.strokeStyle='#f6dc9e';ctx.lineWidth=366;ctx.stroke();
            ctx.strokeStyle=repeat(ctx,ground(theme));ctx.lineWidth=310;ctx.stroke();
        } else {
            const paving=ctx.fillStyle;
            ctx.strokeStyle='#877d75';ctx.lineWidth=PARIS_PAVING_RADIUS*10;ctx.stroke();
            ctx.strokeStyle='#d2c8b7';ctx.lineWidth=206;ctx.stroke();
            ctx.strokeStyle='#b4a998';ctx.lineWidth=204;ctx.setLineDash([1,18]);ctx.stroke();ctx.setLineDash([]);
            // Recess the kerb around a tyre wall. Restore the same world-space
            // paving underneath the entire stack, including its outer lip.
            const recess=new Path2D();
            for(const stack of drawnDecor(t)) {
                if(stack.kind!=='tyres') continue;
                const p=project(stack.x,stack.y), r=decorTop(stack).width*2.5+5;
                recess.moveTo(p.x+r,p.y);
                recess.arc(p.x,p.y,r,0,Math.PI*2);
            }
            ctx.strokeStyle='#877d75';ctx.lineWidth=4;ctx.stroke(recess);
            ctx.fillStyle=paving;ctx.fill(recess);
        }
    }
    if (theme==='quais' && grass) {
        ctx.strokeStyle=repeat(ctx,grass); ctx.lineWidth=260; ctx.lineJoin='round';
        ctx.beginPath();
        for (const p of points) ctx.lineTo(p.x,p.y);
        ctx.closePath();ctx.stroke();
    }
    // One world-space light from the north-west. The road pass clips any
    // penumbra at tight bends. Never blur the whole track or a live frame.
    const shade=(p: Vec,w:number,h:number,angle=0)=>{
        ctx.save();
        ctx.translate(p.x+w*.13,p.y+h*.18);
        ctx.rotate(angle);ctx.scale(w*.56,h*.55);
        const shadow=ctx.createRadialGradient(0,0,.24,0,0,1);
        shadow.addColorStop(0,'#1c102c95');shadow.addColorStop(.68,'#20122d60');shadow.addColorStop(1,'#29143800');
        ctx.fillStyle=shadow;ctx.fillRect(-1,-1,2,2);
        ctx.restore();
    };
    for(const tree of drawnTrees(t)) if(!tree.hiddenFromAbove && tree.essence!=='bambou') {
        const diameter=treeCrown(tree)*5;
        shade(project(tree.x,tree.y),diameter,diameter);
    }
    for(const prop of drawnDecor(t)) {
        const top=decorTop(prop);
        shade(project(prop.x,prop.y),top.width*5,top.height*5,top.rotation);
    }
    const sprites = new Map<Motif,HTMLCanvasElement>();
    for (const f of features(t)) {
        const sprite=sprites.get(f.kind) ?? motif(f.kind,theme,images);
        sprites.set(f.kind,sprite);
        const p=project(f.x,f.y), r=f.radius*5;
        if(!['pool','crater','dune','drift','magma','lilies','vent'].includes(f.kind)) {
            const aspect = images.get(f.kind);
            shade(p,r*1.8,r*1.65*(aspect ? aspect.height/aspect.width : 1),f.angle);
        }
        ctx.save();
        ctx.translate(p.x,p.y);ctx.rotate(f.angle);
        ctx.drawImage(sprite,-r,-r,r*2,r*2);
        ctx.restore();
    }
    const road = new Path2D();
    for (const [i,a] of points.entries()) {
        const b = required(points[(i+1)%points.length]), half = required(t.widths[i])*2.5;
        const angle = Math.atan2(b.y-a.y,b.x-a.x), length = Math.hypot(b.x-a.x,b.y-a.y);
        const segment = new Path2D();
        segment.roundRect(-half,-half,length+2*half,2*half,half);
        road.addPath(segment,new DOMMatrix().translate(a.x,a.y).rotate(angle*180/Math.PI));
        ctx.save();
        ctx.translate(a.x,a.y);
        ctx.rotate(angle);
        ctx.lineWidth = half*2 + (kerb ? 14 : CITY_KERB*10);
        ctx.lineCap = 'round';
        ctx.strokeStyle = kerb ? '#f6e5ca' : '#cbbca6';
        ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(length,0); ctx.stroke();
        ctx.restore();
    }
    if (kerb) for (const [i,a] of points.entries()) {
        const b = required(points[(i+1)%points.length]), half = required(t.widths[i])*2.5;
        const length = Math.hypot(b.x-a.x,b.y-a.y);
        ctx.save();
        ctx.translate(a.x,a.y);
        ctx.rotate(Math.atan2(b.y-a.y,b.x-a.x) - Math.PI/2);
        // Keep a constant repeat along the arc, even across a segment boundary.
        for (const side of [-1,1]) {
            ctx.save();
            ctx.scale(side,1);
            ctx.translate(half-1,-3);
            const pattern = required(ctx.createPattern(kerb,'repeat') ?? undefined);
            pattern.setTransform(new DOMMatrix().translate(0,3-required(t.distances[i])*5).scale(9/kerb.width));
            ctx.fillStyle = pattern;
            ctx.fillRect(0,0,9,length+6);
            ctx.restore();
        }
        ctx.restore();
    }
    ctx.fillStyle = repeat(ctx,required(images.get('bitume')));
    ctx.fill(road);
    ctx.fillStyle = horizonOf(t)==='slalom' ? '#86c1e344' : '#25344744';
    ctx.fill(road);
}
