import { galleries } from './cliff-ground';
import type { Track } from '../../engines/derapage/track';
import { required } from '../../engines/derapage/access';

/** Dark road of a tunnel section, the same in the top view, the fallback and the WebGL ground. */
export const TUNNEL_ROAD = 0x19212d;
const intervals=new WeakMap<Track,readonly (readonly [number,number])[]>();
export function tunnelIntervals(t:Track) {
    const cached=intervals.get(t);
    if(cached) return cached;
    const c=t.circuit;
    const spans=c.name==='Le Rocher' ? galleries : c.tunnel.map(section=>{
        const start=Math.floor(section*96/c.controls.length);
        return [start,start+7] as const;
    });
    intervals.set(t,spans);
    return spans;
}
export function inTunnel(t: Track, index: number): boolean {
    return tunnelIntervals(t).some(([start,end])=>(index+96-start)%96<end-start);
}
/**
 * Forest relief per segment, from -1 (lowest) to 1 (highest); null outside the forest or on a flat profile.
 * The spec has it tint the ground only, never the road.
 */
export function groundRelief(t: Track): number[] | null {
    if (t.circuit.family !== 'nature') return null;
    const h = t.points.map((_, i) => t.heights[i] ?? 0), lo = Math.min(...h), hi = Math.max(...h);
    return hi > lo ? h.map(v => (v - lo) / (hi - lo) * 2 - 1) : null;
}
/** Strength of the relief on the ground: ±18 % of its brightness at the extremes. */
export const RELIEF_STRENGTH = .18;

export function roadColor(t: Track, index: number): number {
    const c = t.circuit;
    if (inTunnel(t, index)) return TUNNEL_ROAD;
    if (c.snow.length) return 0xc9dfe9;
    if (c.family === 'bmx') return 0x9b744d;
    const shade = c.family === 'nature' ? Math.round((t.heights[index] ?? 0) / 2) : 0;
    return (c.theme.road ?? 0x38434d) + shade * 0x040504;
}

// Index every segment in every cell within the widest road's reach, including rails.
// Outside this envelope only the background, shortcut and finish need testing.
const CELL = 8;
function buildIndex(t: Track) {
    const reach = Math.max(...t.widths) / 2 + 3;
    const cells = new Map<number, number[]>();
    const segments = t.points.map((a, i) => {
        const b = required(t.points[(i + 1) % t.points.length]);
        for (let x = Math.floor((Math.min(a.x,b.x)-reach)/CELL); x <= (Math.max(a.x,b.x)+reach)/CELL; x++) {
            for (let y = Math.floor((Math.min(a.y,b.y)-reach)/CELL); y <= (Math.max(a.y,b.y)+reach)/CELL; y++) {
                const key = x + 65536*y, list = cells.get(key) ?? [];
                list.push(i); cells.set(key,list);
            }
        }
        const dx=b.x-a.x, dy=b.y-a.y, length=Math.hypot(dx,dy);
        return { a, dx, dy, square:length*length, color:roadColor(t,i) };
    });
    // Borrowed result, valid until the next sample.
    const hit = { index:0, distance:Infinity, checks:0, color:0 };
    return { query(x:number,y:number) {
        const list=cells.get(Math.floor(x/CELL)+65536*Math.floor(y/CELL));
        hit.distance=Infinity; hit.checks=list?.length ?? 0;
        let best=Infinity;
        if (list) for (const i of list) {
            const s=required(segments[i]);
            const u=Math.max(0,Math.min(1,((x-s.a.x)*s.dx+(y-s.a.y)*s.dy)/s.square));
            const dx=x-(s.a.x+s.dx*u), dy=y-(s.a.y+s.dy*u);
            const square=dx*dx+dy*dy;
            // Keep the exhaustive oracle's tie ordering at a shared endpoint.
            if(square<=best+1e-10) {
                const dist=Math.hypot(dx,dy);
                if(dist<hit.distance) { best=square; hit.index=i; hit.distance=dist; hit.color=s.color; }
            }
        }
        return hit;
    } };
}
const indices=new WeakMap<Track,ReturnType<typeof buildIndex>>();
export function surfaceIndex(t:Track): ReturnType<typeof buildIndex> {
    let index=indices.get(t);
    if(!index) { index=buildIndex(t); indices.set(t,index); }
    return index;
}
