import { required } from './access';
import { circuits, type Circuit } from './circuits';
import { Random } from '../shared/random';
export interface Vec {
    x: number;
    y: number;
}
export interface Track {
    /** Frozen six-kart rules, only enabled by the historical replay engines. */
    historical?: true;
    circuit: Circuit;
    slalom: (Vec & { nx: number; ny: number; half: number; index: number })[];
    heights: number[];
    bermEdges: { a: Vec; b: Vec }[];
    finishLine: { a: Vec; b: Vec };
    boosts: (Vec & { radius: number; index: number })[];
    trees: (Vec & { radius: number })[];
    points: Vec[];
    racingLine: Vec[];
    widths: number[];
    gates: number[];
    walls: boolean[];
    length: number;
    distances: number[];
}
export function difficulty(level: number) {
    const n = Math.max(0, Math.min(29, level));
    return { width: 20 - n * .27, aiSpeed: 15 + n * .23, error: .18 - n * .005, brakeDelay: .45 - n * .012, bend: .015 + n * .0015, wallFraction: .12 + n * .02, grassGrip: .45 - n * .001 };
}
export const LEVELS = circuits.map(c => ({ name: c.name }));
/** `legacyTrees`: the tree margin before Z46, for the frozen historical oracles only (tests). */
export function createTrack(level: number, seed = 28, source?: Circuit, legacyTrees = false): Track {
    const r = new Random(seed + level * 997), d = difficulty(level), circuit = source ?? required(circuits[level]);
    const dense: Vec[] = [], denseWidths: number[] = [];
    const controls = circuit.controls, size = controls.length;
    for (let i = 0; i < size; i++) {
        const a = required(controls[(i + size - 1) % size]), b = required(controls[i]), c = required(controls[(i + 1) % size]), e = required(controls[(i + 2) % size]);
        for (let j = 0; j < 40; j++) {
            const u = j / 40;
            const value = (axis: 0 | 1) => {
                const smooth = ((1-u)**3*a[axis] + (3*u**3-6*u*u+4)*b[axis] + (-3*u**3+3*u*u+3*u+1)*c[axis] + u**3*e[axis])/6;
                const interpolated = .5*(2*b[axis]+(-a[axis]+c[axis])*u+(2*a[axis]-5*b[axis]+4*c[axis]-e[axis])*u*u+(-a[axis]+3*b[axis]-3*c[axis]+e[axis])*u*u*u);
                // Progressive spline tension keeps later combinations more pronounced.
                return smooth+(interpolated-smooth)*(d.bend-.015)*2.75;
            };
            dense.push({ x: value(0), y: value(1) });
            denseWidths.push(d.width + (b[2] - 20) * (1-u) + (c[2] - 20) * u);
        }
    }
    const lengths = [0];
    for (let i = 0; i < dense.length; i++) lengths.push(required(lengths[i]) + distance(required(dense[i]), required(dense[(i+1)%dense.length])));
    const points: Vec[] = [], widths: number[] = [];
    let cursor = 0;
    for (let i = 0; i < 96; i++) {
        const s = i * required(lengths[dense.length]) / 96;
        while (required(lengths[cursor+1]) < s) cursor++;
        const u = (s-required(lengths[cursor])) / (required(lengths[cursor+1])-required(lengths[cursor]));
        const a = required(dense[cursor]), b = required(dense[(cursor+1)%dense.length]);
        points.push({ x: a.x+(b.x-a.x)*u, y: a.y+(b.y-a.y)*u });
        widths.push(required(denseWidths[cursor]));
    }
    const distances = [0];
    for (let i = 0; i < 96; i++) distances.push(required(distances[i]) + distance(required(points[i]), required(points[(i+1)%96])));
    // Two 6.6-unit footprints of the widest kart, plus clearance through the final bend.
    if (!legacyTrees) for (let i = 95; i >= 0 && required(distances[96]) - required(distances[i]) < 60; i--)
        widths[i] = Math.max(required(widths[i]), 14.6);
    const track: Track = { circuit, slalom: [], bermEdges: [], heights: points.map((_, i) => (circuit.elevation[Math.floor(i * circuit.elevation.length / 96)] ?? 0) * (1 - (i * circuit.elevation.length / 96) % 1) + (circuit.elevation[(Math.floor(i * circuit.elevation.length / 96) + 1) % circuit.elevation.length] ?? 0) * ((i * circuit.elevation.length / 96) % 1)), finishLine: { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } }, boosts: [], trees: [], points, racingLine: points.map(p => ({ ...p })), widths, gates: Array.from({ length: 12 }, (_, i) => i*8), walls: points.map((_, i) => circuit.theme.urban || i%24 < Math.round(d.wallFraction*24)), length: required(distances[96]), distances };
    if (legacyTrees) track.historical = true;
    else {
        const cx = points.reduce((sum,p) => sum + p.x, 0) / points.length;
        const cy = points.reduce((sum,p) => sum + p.y, 0) / points.length;
        track.racingLine = points.map(p => ({ x: cx + (p.x-cx)*.99, y: cy + (p.y-cy)*.99 }));
    }
    for (const [j, index] of circuit.gates.entries()) {
        const p = required(points[index]), n = nearest(track, p), offset = j % 2 ? 1.5 : -1.5;
        const gate = { x: p.x + n.nx * offset, y: p.y + n.ny * offset, nx: n.nx, ny: n.ny, half: 3.1, index };
        track.slalom.push(gate);
        for (let d = -2; d <= 2; d++) {
            const i = (index + d + 96) % 96, q = required(points[i]);
            track.racingLine[i] = { x: q.x + n.nx * offset * (1 - Math.abs(d) / 3), y: q.y + n.ny * offset * (1 - Math.abs(d) / 3) };
        }
    }
    for (const i of circuit.berms) {
        const a = required(points[i]), b = required(points[(i + 1) % 96]), previous = required(points[(i + 95) % 96]);
        const n = nearest(track, a), side = Math.sign((a.x-previous.x)*(b.y-a.y)-(a.y-previous.y)*(b.x-a.x)) || 1;
        const offset = -side * required(widths[i]) / 2;
        track.bermEdges.push({ a: { x: a.x+n.nx*offset, y:a.y+n.ny*offset }, b: { x:b.x+n.nx*offset, y:b.y+n.ny*offset } });
    }
    track.finishLine = gateLine(track, 0);
    const candidates = points.map((_, i) => i).filter(i => bendAt(track, i) <= .09);
    const count = level < 2 ? 0 : 1 + Math.floor((level - 2) / 4);
    for (let j = 0; j < count; j++) {
        const candidate = required(candidates[Math.floor((j + .5) * candidates.length / count)]);
        // Keep the pad accessible on either route, before the fork.
        const fork = !legacyTrees && circuit.shortcut;
        const index = fork && candidate > fork.from && candidate < fork.to
            ? required(candidates.filter(i => i < fork.from).at(-1)) : candidate;
        track.boosts.push({ ...required(points[index]), radius: 2.5, index });
    }
    for (let i = 0; i < 96; i += circuit.family === 'nature' ? 1 : 2 + level % 3) {
        const p = required(points[i]), n = nearest(track, p), radius = 1.5 + r.next();
        const side = r.next() < .5 ? -1 : 1;
        // Z46: a drawn crown is about 23 units across, so the trunk stands TREE_CLEARANCE beyond the edge and no
        // crown ever covers a road section, a hairpin or the shortcut (same random draws, so the rest is unchanged).
        // Urban circuits (no visible tree) and the volcano's rock spires keep their former margin.
        const crowned = !legacyTrees && !circuit.theme.urban && circuit.theme.kart !== 'volcano', margin = crowned ? TREE_CLEARANCE : 2 * radius;
        const offset = required(track.widths[i]) / 2 + (crowned ? TREE_CLEARANCE + radius : radius * 2 + 2) + r.next() * 4;
        const tree = { x: p.x + n.nx * offset * side, y: p.y + n.ny * offset * side, radius };
        const edge = nearest(track, tree);
        if (edge.distance >= required(track.widths[edge.index]) / 2 + margin && (shortcutAt(track,tree)?.distance ?? Infinity) > (circuit.shortcut?.width ?? 0)/2 + margin)
            track.trees.push(tree);
    }
    return track;
}
/** Distance from the road edge to a tree's centre, at least (Z46): the drawn crowns, 23 units across, stay off the road. */
export const TREE_CLEARANCE = 12;
export function bendAt(t: Track, i: number): number {
    const a = required(t.points[(i + 95) % 96]), b = required(t.points[i]), c = required(t.points[(i + 1) % 96]);
    return Math.abs(wrap(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x)));
}
export const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const nearestHints = new WeakMap<Vec, { points: Vec[]; index: number }>();
export function nearest(t: Track, p: Vec) {
    let best = { index: 0, distance: Infinity, x: 0, y: 0, along: 0, nx: 0, ny: 0 };
    const points = t.points, count = points.length, px = p.x, py = p.y;
    const hint = nearestHints.get(p);
    const first = hint?.points === points && hint.index < count ? hint.index : 0;
    let reach = Infinity;
    for (let cursor = -1; cursor < count; cursor++) {
        const i = cursor < 0 ? first : cursor;
        const a = required(points[i]), b = required(points[(i + 1) % count]);
        if ((px < a.x - reach && px < b.x - reach) || (px > a.x + reach && px > b.x + reach)
            || (py < a.y - reach && py < b.y - reach) || (py > a.y + reach && py > b.y + reach)) continue;
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
        const u = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (len * len)));
        const x = a.x + dx * u, y = a.y + dy * u, dist = Math.hypot(px - x, py - y);
        if (dist < best.distance || (dist === best.distance && i < best.index)) {
            best = { index: i, distance: dist, x, y, along: required(t.distances[i]) + len * u, nx: -dy / len, ny: dx / len };
            reach = best.distance + 1e-9;
        }
    }
    nearestHints.set(p, { points: t.points, index: best.index });
    return best;
}
export function at(t: Track, along: number, ideal = false): Vec {
    const s = ((along % t.length) + t.length) % t.length;
    let low=1,high=96;
    while(low<high) {const middle=(low+high)>>>1;if(required(t.distances[middle])<s) low=middle+1;else high=middle;}
    const i=low-1;
    const line = ideal ? t.racingLine : t.points;
    const a = required(line[i]), b = required(line[(i + 1) % 96]), u = (s - required(t.distances[i])) / (required(t.distances[i + 1]) - required(t.distances[i]));
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}
export function validateTrack(t: Track): boolean {
    if (t.points.length !== 96 || t.widths.length !== 96 || t.distances.length !== 97 ||
        t.gates.length !== 12 || t.distances[0] !== 0 || t.distances[96] !== t.length) return false;
    for (let i = 0; i < 96; i++) {
        const p = t.points[i], width = t.widths[i];
        if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || width === undefined ||
            !Number.isFinite(width) || width < 12 || !Number.isFinite(t.distances[i])) return false;
        if (i % 8 === 0 && t.gates[i/8] !== i) return false;
    }
    if (!Number.isFinite(t.length)) return false;
    for (let i = 0; i < 96; i++) {
        const len = distance(required(t.points[i]), required(t.points[(i+1)%96]));
        if (len <= 1e-9 || Math.abs(required(t.distances[i+1])-required(t.distances[i])-len) > 1e-8 ||
            distance(required(t.points[(i+95)%96]),required(t.points[(i+1)%96])) <= 1e-9) return false;
    }
    const edges: Vec[][] = [-1,1].map(side => t.points.map((p,i) => {
        const before = required(t.points[(i+95)%96]), after = required(t.points[(i+1)%96]);
        const len = distance(before,after), half = required(t.widths[i])/2;
        return { x:p.x-side*(after.y-before.y)/len*half, y:p.y+side*(after.x-before.x)/len*half };
    }));
    const sign = (a: Vec, b: Vec, c: Vec) => {
        const cross = (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
        return Math.abs(cross) < 1e-9 ? 0 : Math.sign(cross);
    };
    const lines = [t.points, ...edges];
    for (const [index,line] of lines.entries()) for (let i = 0; i < 96; i++) {
        const a = required(line[i]), b = required(line[(i+1)%96]);
        const length = distance(a,b);
        if (!Number.isFinite(length) || length <= 1e-9) return false;
        for (let other = index; other < lines.length; other++) {
            const opposite = required(lines[other]);
            for (let j = other === index ? i+2 : 0; j < 96; j++) {
                if (index === other && i === 0 && j === 95) continue;
                const c = required(opposite[j]), d = required(opposite[(j+1)%96]);
                if (Math.max(a.x,b.x)<Math.min(c.x,d.x) || Math.max(c.x,d.x)<Math.min(a.x,b.x) ||
                    Math.max(a.y,b.y)<Math.min(c.y,d.y) || Math.max(c.y,d.y)<Math.min(a.y,b.y)) continue;
                if (sign(a,b,c)*sign(a,b,d)<=0 && sign(c,d,a)*sign(c,d,b)<=0) return false;
            }
        }
    }
    return distance(required(t.points[95]), required(t.points[0])) < 8;
}

/** Gate normal uses the same centred tangent as lap counting. */
export function gateLine(t: Track, gate: number): { a: Vec; b: Vec } {
    const i = required(t.gates[gate]), p = required(t.points[i]);
    const before = required(t.points[(i+95)%96]), after = required(t.points[(i+1)%96]);
    const len = distance(before, after), half = required(t.widths[i])/2;
    const nx = -(after.y-before.y)/len, ny = (after.x-before.x)/len;
    return { a: { x: p.x+nx*half, y: p.y+ny*half }, b: { x: p.x-nx*half, y: p.y-ny*half } };
}

/** 96 equidistant samples. Signed turn / sample length * perimeter
 * is dimensionless. Histogram bins have fixed width 2 on [-32,32].
 * Turns are contiguous runs above |dimensionless curvature| > 4;
 * their integrated angles are sorted so starting position is irrelevant. */
export function shapeSignature(t: Track) {
    const samples = Array.from({ length: 96 }, (_, i) => at(t, t.length*i/96));
    const angles = samples.map((b, i) => {
        const a = required(samples[(i+95)%96]), c = required(samples[(i+1)%96]);
        return wrap(Math.atan2(c.y-b.y,c.x-b.x)-Math.atan2(b.y-a.y,b.x-a.x));
    });
    const histogram = Array<number>(34).fill(0);
    for (const angle of angles) {
        const bin = Math.max(0, Math.min(33, 1+Math.floor((angle*96+32)/2)));
        histogram[bin] = required(histogram[bin])+1/96;
    }
    const turns: number[] = [];
    const start = angles.findIndex(a => Math.abs(a*96) <= 4);
    let sum = 0;
    for (let j = 1; j <= 96; j++) {
        const a = required(angles[(Math.max(0,start)+j)%96]);
        if (Math.abs(a*96)>4 && (!sum || Math.sign(a)===Math.sign(sum))) sum += a;
        else { if (sum) turns.push(sum); sum = Math.abs(a*96)>4 ? a : 0; }
    }
    if (sum) turns.push(sum);
    return { histogram, turns: turns.sort((a,b)=>a-b) };
}
export function signatureDistance(a: ReturnType<typeof shapeSignature>, b: ReturnType<typeof shapeSignature>): number {
    return a.histogram.reduce((sum, v, i) => sum+Math.abs(v-required(b.histogram[i])),0);
}

/** Optional narrow road, independent of the main spline and its grass boundary. */
export function shortcutAt(t: Track, p: Vec) {
    const route = t.circuit.shortcut;
    if (!route) return undefined;
    const a = required(t.points[route.from]), b = required(t.points[route.to]);
    const dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy);
    const u = Math.max(0, Math.min(1, ((p.x-a.x)*dx+(p.y-a.y)*dy)/(length*length)));
    const x = a.x+dx*u, y = a.y+dy*u;
    return { x, y, u, length, distance: Math.hypot(p.x-x,p.y-y), width: route.width };
}
export function onShortcut(t: Track, p: Vec): boolean {
    const route = shortcutAt(t,p);
    return !!route && route.distance <= route.width/2;
}

/** How far past the edge of the road: the shortcut is road too. */
export function offRoad(t: Track, p: Vec, edge = nearest(t,p)): number {
    return onShortcut(t,p) ? 0 : Math.max(0,edge.distance-required(t.widths[edge.index])/2);
}

/** Shared longitudinal and lateral footprints for simulation and Graphics. */
export function kartFootprint(t: Track, index: number, kind: 'gap' | 'ramp' | 'leaves' | 'lava') {
    const a = required(t.points[index]), next = required(t.points[(index+1)%96]);
    const dx=next.x-a.x, dy=next.y-a.y, length=Math.hypot(dx,dy);
    const nx=-dy/length, ny=dx/length;
    const surface=kind==='leaves' || kind==='lava';
    const side=surface ? ((t.circuit[kind]?.indexOf(index) ?? 0)%2 ? -1 : 1) : 0;
    const roadHalf=required(t.widths[index])/2;
    const fraction=surface ? t.circuit.hazardWidthFraction ?? 1 : 1;
    const offset=side*roadHalf*(1-fraction);
    const origin={x:a.x+nx*offset,y:a.y+ny*offset};
    const half=roadHalf*(kind==='gap' ? .575 : fraction);
    const end=kind==='gap' ? t.circuit.gapEnd ?? 1 : 1;
    const b={x:origin.x+dx*end,y:origin.y+dy*end};
    return { a:origin,b,nx,ny,half,end, contains(p: Vec, from=0): boolean {
        const u=((p.x-a.x)*dx+(p.y-a.y)*dy)/(length*length);
        return u>=from && u<end && Math.abs((p.x-origin.x)*nx+(p.y-origin.y)*ny)<half;
    } };
}
export function inKartHole(t: Track, p: Vec): boolean {
    return (t.circuit.gap ?? []).some(i=>kartFootprint(t,i,'gap').contains(p));
}

/** Local frame of the pad's bounding square, centred on the track vertex. */
export function boostStrip(t: Track, b: Track['boosts'][number]) {
    const next = required(t.points[(b.index + 1) % t.points.length]);
    const len = distance(b, next), tx = (next.x-b.x)/len, ty = (next.y-b.y)/len;
    const half = b.radius, length = 2*half;
    const point = (u: number, v: number): Vec => ({ x:b.x+tx*(u-half)-ty*v, y:b.y+ty*(u-half)+tx*v });
    return { half, length, point, corners: [point(0,-half),point(length,-half),point(length,half),point(0,half)],
        contains(p: Vec): boolean { return onBoost(t,b,p,0); } };
}

/** The kart touches the disk when the two radii overlap. Ground samples are points. */
export function onBoost(_t: Track, b: Track['boosts'][number], p: Vec, radius = 1.2): boolean {
    return (p.x-b.x)**2 + (p.y-b.y)**2 <= (b.radius+radius)**2;
}
