import { ground } from '../src/games/derapage/ground';
import { expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { createTrack, type Vec } from '../src/engines/derapage/track';
import { groundOf, horizonOf } from '../src/games/derapage/horizon-sprites';
import { drawnDecor, decorTop } from '../src/games/derapage/decor-sprites';
import { CRYSTAL_SIZE } from '../src/games/derapage/motifs';
import { crystals, fallbackScenery, features, landmarks, roadClearance, type Feature } from '../src/games/derapage/landscape';
import { parisTop } from '../src/games/derapage/paris-sprites';
import { terrainFiles } from '../src/games/derapage/terrain';
import { TREE_SPRITES, ambiance, drawnTrees, treeCrown, TREE_CLEARANCE } from '../src/games/derapage/tree-sprites';

test.each(Array.from({ length: 30 }, (_, i) => i))('décor et horizon du circuit %i', level => {
    const track=createTrack(level), theme=horizonOf(track), props=features(track);
    const soil=groundOf(track), files=terrainFiles(soil);
    for(const tree of drawnTrees(track)) {
        expect(treeCrown(tree)/8.4).toBeGreaterThanOrEqual(2.5);
        expect(treeCrown(tree)/8.4).toBeLessThanOrEqual(3);
        expect(roadClearance(track,tree)).toBeGreaterThanOrEqual(TREE_CLEARANCE);
    }
    expect(files).toContain('bitume');
    expect(files.includes('vibreur')).toBe(!track.circuit.theme.urban);
    expect(files.includes('herbe')).toBe(['rapide','quais'].includes(theme));
    const kinds=new Set(props.map(p=>p.kind));
    expect(kinds.has('torii')).toBe(theme==='bambou');
    if(theme==='urbaine') {
        expect(files).toEqual(expect.arrayContaining(['immeuble_dessus','colonne_dessus','lampadaire_dessus']));
        expect(kinds.has('bench')).toBe(true);
        for(const kind of ['mansard','rotunda','courtyard','colonne_dessus','lampadaire_dessus'] as const)
            expect(kinds.has(kind)).toBe(true);
        for(const p of props.filter(o=>o.kind==='colonne_dessus' || o.kind==='lampadaire_dessus'))
            expect(roadClearance(track,p)).toBeCloseTo(8,0);
    }
    if(theme==='falaises') {
        expect(props.filter(p=>p.kind==='lighthouse')).toHaveLength(1);
        expect(kinds.has('cottage')).toBe(true);
        expect(kinds.has('sail')).toBe(true);
    }
    if(theme==='nature') expect(kinds.has('erable')).toBe(true);
    if(theme==='slalom') expect(kinds.has('pine')).toBe(true);
    for(const k of ['cafe','roof','pool','beacon','fountain','snowfir']) expect([...kinds]).not.toContain(k);
    expect(kinds.size).toBeGreaterThanOrEqual(6);
    expect(kinds.size).toBeLessThanOrEqual(10);
    for(const kind of kinds) expect(landmarks[soil]).toContain(kind);
    expect(Math.min(...props.map(p=>roadClearance(track,p)-p.radius))).toBeGreaterThanOrEqual(.49);
    const devicePixels=5*700/640*3;
    for(const p of props) {
        const pixels=crystals.some(k=>k===p.kind) ? CRYSTAL_SIZE : 144;
        expect(p.radius*2*devicePixels/pixels).toBeLessThanOrEqual(2);
    }
    if(track.circuit.theme.urban) {
        // Town circuits show no tree at all: no tree motif, no drawn tree, no tree material.
        const treeKinds=['feuillu','erable','cerisier','pine','bamboo','palmier','sapin'];
        expect(props.filter(p=>treeKinds.includes(p.kind))).toEqual([]);
        expect(drawnTrees(track)).toEqual([]);
        expect(files.filter(f=>treeKinds.includes(f))).toEqual([]);
    }
    if(theme==='bambou') {
        // Every obstacle stays a bamboo seen from above, as in the 3D view.
        for(const tree of track.trees) {
            const here=props.filter(p=>Math.hypot(p.x-tree.x,p.y-tree.y)<1);
            for(const p of here) expect(p.kind).toBe('bamboo');
        }
    }
    if(theme==='technique') {
        expect(ambiance(track)).toEqual(['palmier']);
        for(const tree of drawnTrees(track))
            expect(treeCrown(tree)*devicePixels/TREE_SPRITES.palmier_top.w).toBeLessThanOrEqual(2);
    }
    if(theme==='ovales') expect(ambiance(track)).toEqual([]);
    if(theme==='falaises') expect(ambiance(track)).toEqual(['sapin']);
});

test('le mur de pneus du Triangle arrondi laisse une bande libre de huit unités', async () => {
    const { roadside }=await import('../src/games/derapage/scenery');
    const { decorFootprint }=await import('../src/games/derapage/decor-sprites');
    const t=createTrack(15), tyres=roadside(t).filter(p=>p.kind==='tyres');
    expect(tyres.length).toBeGreaterThanOrEqual(2);
    for(const p of tyres.flatMap(decorFootprint)) expect(roadClearance(t,p)).toBeGreaterThanOrEqual(8);
});

test('les roseaux et les barques se posent directement sur le lac', async () => {
    const { motif }=await import('../src/games/derapage/motifs');
    const ellipse=vi.fn();
    const context={ellipse,save:vi.fn(),restore:vi.fn(),translate:vi.fn(),rotate:vi.fn(),scale:vi.fn(),beginPath:vi.fn(),fill:vi.fn(),stroke:vi.fn(),fillRect:vi.fn()};
    vi.stubGlobal('document',{createElement:()=>({getContext:()=>context})});
    vi.stubGlobal('Path2D',vi.fn());
    try {
        for(const kind of ['reeds','boat'] as const) {
            motif(kind,'quais',new Map());
            expect(ellipse.mock.calls.some(([, ,rx,ry])=>rx>30 && ry>30)).toBe(false);
        }
    } finally { vi.unstubAllGlobals(); }
});

test('Z48 chaque pile longe le bord extérieur d’un virage serré', async () => {
    const { nearest, at }=await import('../src/engines/derapage/track');
    const { roadside, turnAhead, TIGHT_BEND }=await import('../src/games/derapage/scenery');
    for(let level=0;level<30;level++) {
        const t=createTrack(level);
        // Measure from the outside edge at the midpoint of each qualifying 20-unit arc.
        const edge=[];
        for(let s=0;s<t.length;s+=.25) {
            const turn=turnAhead(t,s);
            if(Math.abs(turn)<TIGHT_BEND) continue;
            const n=nearest(t,at(t,s+10)), offset=-Math.sign(turn)*(t.widths[n.index] ?? 28)/2;
            edge.push({x:n.x+n.nx*offset,y:n.y+n.ny*offset});
        }
        for(const p of roadside(t).filter(o=>o.kind==='tyres')) {
            const distance=Math.min(...edge.map(q=>Math.hypot(p.x-q.x,p.y-q.y)));
            // The Triangle needs eight clear units beyond the entire footprint.
            expect(distance,`circuit ${String(level+1)}`).toBeLessThan(level===15 ? 14 : 10);
        }
    }
});

test.each([12,13,14,15])('ovales %i, trois formes et au plus douze cristaux par écran', async level=>{
    const { nearest, at }=await import('../src/engines/derapage/track');
    const t=createTrack(level);
    const gems=features(t).filter(p=>['amethyst','geode','prism'].includes(p.kind));
    expect(gems.length).toBeLessThanOrEqual(33);
    // Portrait 390 × 844, 700 px of track, north up. Count centres for density
    // and only complete silhouettes for variety, across five driving lines.
    const halfWidth=390/2/(5*700/640);
    let minimum=Infinity,maximum=0;
    for(let d=0;d<t.length;d++) {
        const n=nearest(t,at(t,d));
        for(const lateral of [-8,-4,0,4,8]) {
            const x=n.x+n.nx*lateral,y=n.y+n.ny*lateral;
            const margin=(p:typeof gems[number])=>Math.min(halfWidth-Math.abs(p.x-x),p.y-y+368/5,y-p.y+272/5);
            maximum=Math.max(maximum,gems.filter(p=>margin(p)>=0).length);
            minimum=Math.min(minimum,new Set(gems.filter(p=>margin(p)>=p.radius).map(p=>p.kind)).size);
        }
    }
    expect(minimum).toBeGreaterThanOrEqual(3);
    expect(maximum).toBeLessThanOrEqual(12);
});

// Distance from a segment to the rotated roof in its own frame. For disjoint
// shapes a closest pair includes a segment endpoint or a rectangle corner.
function roofDistance(f: Feature | (Vec & {kind: 'building'; radius: number; angle: number; height: number}), a: Vec, b: Vec): number {
    // Bounds in the 100 × 100 motif canvas, including half the outline stroke.
    // The rotunda has a square wing behind the dome, so enclose both.
    const bounds = {
        mansard: [1.5,17.5,98.5,82.5], courtyard: [5.5,4.5,94.5,94.5],
        rotunda: [4.5,15.5,95.5,87.5], immeuble_dessus: [3,5,97,91],
        building: [0,0,100,100], kiosk: [7.2,7.2,92.8,92.8],
    } as const;
    if (!(f.kind in bounds)) throw new Error(f.kind);
    const [left,y0,right,y1]=bounds[f.kind as keyof typeof bounds];
    const c=Math.cos(f.angle), s=Math.sin(f.angle), unit=f.radius/50;
    const top=f.kind==='building' ? 50-f.height/(2*unit) : y0, bottom=f.kind==='building' ? 100-top : y1;
    const local=(p: Vec)=>({
        x:50+((p.x-f.x)*c+(p.y-f.y)*s)/unit,
        y:50+((p.y-f.y)*c-(p.x-f.x)*s)/unit,
    });
    const p=local(a), q=local(b), dx=q.x-p.x, dy=q.y-p.y;
    const gap=(v: Vec)=>Math.hypot(Math.max(left-v.x,0,v.x-right),Math.max(top-v.y,0,v.y-bottom));
    let best=Math.min(gap(p),gap(q));
    for(const x of [left,right]) for(const y of [top,bottom]) {
        const u=Math.max(0,Math.min(1,((x-p.x)*dx+(y-p.y)*dy)/(dx*dx+dy*dy)));
        best=Math.min(best,Math.hypot(x-p.x-u*dx,y-p.y-u*dy));
    }
    // A crossing can have both endpoints outside.
    for(const x of [left,right]) {
        const u=(x-p.x)/dx;
        if(u>=0 && u<=1 && p.y+u*dy>=top && p.y+u*dy<=bottom) return 0;
    }
    for(const y of [top,bottom]) {
        const u=(y-p.y)/dy;
        if(u>=0 && u<=1 && p.x+u*dx>=left && p.x+u*dx<=right) return 0;
    }
    return best*unit;
}

test.each([2,3,4,5,21,22,23,24])('circuit %i — bâtiments hors trottoir et portique', number => {
    const t=createTrack(number-1), paris=horizonOf(t)==='urbaine';
    const roofs=features(t).filter(f=>['mansard','courtyard','rotunda','immeuble_dessus','kiosk'].includes(f.kind));
    expect(roofs.length).toBeGreaterThan(0);
    for(const f of roofs) {
        const gap=Math.min(...t.points.map((a,i)=>{
            const b=required(t.points[(i+1)%t.points.length]);
            const pavement=paris ? 210/10 : required(t.widths[i])/2+3;
            return roofDistance(f,a,b)-pavement;
        }));
        expect.soft(gap,f.kind).toBeGreaterThanOrEqual(1);
        // All post and beam pixels lie within eight units of the finish
        // segment plus the post cap (3 px at scale 5 also covers the city rail).
        expect.soft(roofDistance(f,t.finishLine.a,t.finishLine.b),f.kind).toBeGreaterThan(8.6);
    }
});

test.each([2,3,4,5])('circuit %i — immeubles pendant le chargement des textures', number => {
    const t=createTrack(number-1), buildings=fallbackScenery(t).filter(p=>p.kind==='building');
    expect(buildings.length).toBeGreaterThan(0);
    for(const p of buildings) {
        const {width,height,rotation}=parisTop(p);
        const f={...p,kind:'building' as const,radius:width/2,height,angle:rotation};
        const gap=Math.min(...t.points.map((a,i)=>
            roofDistance(f,a,required(t.points[(i+1)%t.points.length]))-required(t.widths[i])/2-3));
        expect.soft(gap).toBeGreaterThanOrEqual(1);
        expect.soft(roofDistance(f,t.finishLine.a,t.finishLine.b)).toBeGreaterThan(8.6);
    }
});

test.each([12,13,14,15])('Z44 cristal de 2,5 longueurs de kart ou plus sur l’ovale %i', level => {
    const track=createTrack(level), props=features(track);
    const gems=props.filter(p=>['amethyst','geode','prism'].includes(p.kind));
    expect(Math.max(...gems.map(p=>2*p.radius/8.4))).toBeGreaterThanOrEqual(2.5);
    for(const p of gems.filter(g=>g.radius>=10.5))
        expect(roadClearance(track,p)).toBeGreaterThanOrEqual(TREE_CLEARANCE);
    for(const stack of drawnDecor(track).filter(p=>p.kind==='tyres'))
        for(const gem of gems)
            expect(Math.hypot(stack.x-gem.x,stack.y-gem.y)).toBeGreaterThan(gem.radius+decorTop(stack).width/2);
    expect(props.filter(p=>p.kind==='saucer')).toHaveLength(1);
});

test('Z44 quelques arbres morts parmi les érables de Feuilles Folles', () => {
    const track=createTrack(19);
    const bare=features(track).filter(p=>p.kind==='snag');
    expect(bare.length).toBeGreaterThanOrEqual(2);
    expect(bare.length).toBeLessThanOrEqual(5);
    for(const p of bare) expect(roadClearance(track,p)).toBeGreaterThanOrEqual(TREE_CLEARANCE);
});

test('les rides du désert se raccordent aux bords de la tuile HD', () => {
    const crests: number[][] = [];
    const context = {
        scale: vi.fn(), fillRect: vi.fn(), createRadialGradient: () => ({ addColorStop: vi.fn() }),
        beginPath: vi.fn(), moveTo: (x: number, y: number) => crests.push([x, y]),
        lineTo: (x: number, y: number) => required(crests.at(-1)).push(x, y),
        stroke: vi.fn(), bezierCurveTo: vi.fn(),
    };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    try {
        const tile = ground('technique');
        expect(384 * 700/640 * 3 / tile.width).toBeLessThanOrEqual(2);
        expect(crests.length).toBeGreaterThan(12);
        for (const ridge of crests) {
            expect(ridge.length).toBeGreaterThan(20);
            expect(ridge.at(-2)).toBe(384);
            expect(ridge.at(-1)).toBeCloseTo(required(ridge[1]));
        }
    } finally { vi.unstubAllGlobals(); }
});

test('BMX : terre battue et bottes de paille, sans neige au sol', async () => {
    const { groundTheme } = await import('../src/games/derapage/ground3d');
    const levels = Array.from({ length: 30 }, (_, i) => createTrack(i)).filter(t => t.circuit.family === 'bmx');
    expect(levels.length).toBeGreaterThan(0);
    for (const track of levels) {
        expect(horizonOf(track)).toBe('slalom');
        expect(groundOf(track)).toBe('bmx');
        const kinds = new Set(features(track).map(p => p.kind));
        expect(kinds.has('botte_foin')).toBe(true);
        for (const snow of ['ice', 'drift']) expect(kinds.has(snow as never)).toBe(false);
        const files = terrainFiles(groundOf(track));
        for (const p of features(track)) if (p.kind === 'botte_foin') expect(files).toContain('botte_foin');
        const [r, , b, a] = groundTheme(track).tint;
        expect(r).toBeGreaterThan(b);
        expect(a).toBeGreaterThan(.5);
    }
});
