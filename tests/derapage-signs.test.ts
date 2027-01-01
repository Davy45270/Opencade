import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { at, createTrack, nearest } from '../src/engines/derapage/track';
import { bends, meadowScenery, roadside } from '../src/games/derapage/scenery';

import { decorFootprint, DECOR_MARGIN } from '../src/games/derapage/decor-sprites';

vi.setConfig({testTimeout:20000});

test('each bend has its own top view arrow outside the asphalt',()=>{
    const counts=[2,4,5,5,6,2,2,2,6,5,6,6,2,2,2,3,5,3,5,4,7,5,5,4,7,5,2,7,6,6];
    const original=[
        [[-24.89,-37.8],[22.42,-57.6],[61.74,-14.73],[21.5,33.61],[-28.32,50]],
        [[38.96,-73.06],[56.35,-30.3],[-39.89,57.43],[-105.69,-3.29]],
        [[30.8,-73.57],[82.89,.63],[24.79,33.17],[-25.47,56.57],[-109.16,2.66]],
        [[-5.76,-34.07],[40.11,-44.95],[32.19,33.98],[-11.13,60.27],[-60.54,31.43],[-87.2,-2.14]],
    ];
    for(const [level,count] of counts.entries()) {
        const track=createTrack(level),signs=roadside(track).filter(item=>item.kind==='sign');
        expect(signs).toHaveLength(count);
        expect(new Set(signs.map(s=>s.bend)).size).toBe(count);
        for(const turn of bends(track)) expect(signs.find(s=>s.bend===turn.along)?.mirror).toBe(!turn.right);
        for(const sign of signs) for(const point of decorFootprint(sign)) {
            const edge=nearest(track,point);
            expect(edge.distance-(track.widths[edge.index] ?? 28)/2).toBeGreaterThanOrEqual(DECOR_MARGIN);
        }
        const fixed=original[level-8];
        if(fixed) expect(signs.slice(0,fixed.length).map(s=>[Number(s.x.toFixed(2)),Number(s.y.toFixed(2))])).toEqual(fixed);
    }
});

const bearing=(t:ReturnType<typeof createTrack>,s:number)=>{ const a=at(t,s),b=at(t,s+2); return Math.atan2(b.y-a.y,b.x-a.x); };
test('on the thirty circuits every bend keeps one arrow, and it shows the next turn of the road',()=>{
    for(let level=0;level<30;level++) {
        const t=createTrack(level),turns=bends(t),signs=meadowScenery(t).filter(p=>p.kind==='sign');
        expect(signs,`circuit ${String(level+1)}`).toHaveLength(turns.length);
        for(const sign of signs) {
            // Drive on from the arrow: the first stretch of 20 units that turns by 12 degrees goes the way it points.
            const from=nearest(t,sign).along; let turned=0;
            for(let s=0;s<=60 && Math.abs(turned)<12;s+=2) {
                const d=bearing(t,from+s+20)-bearing(t,from+s);
                turned=Math.atan2(Math.sin(d),Math.cos(d))*180/Math.PI;
            }
            expect(Math.abs(turned),`circuit ${String(level+1)}, arrow at ${from.toFixed(0)}`).toBeGreaterThanOrEqual(12);
            expect(turned>0,`circuit ${String(level+1)}, arrow at ${from.toFixed(0)}: ${turned.toFixed(0)}`).toBe(!sign.mirror);
        }
    }
});
test('the bonus icons keep the shape of their drawing on the button',()=>{
    const css=readFileSync('src/style.css','utf8'), scene=readFileSync('src/games/derapage/scene.ts','utf8');
    const rule=/#derapage-bonus::before \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('width: calc(30px * var(--item-l, 1))');
    expect(rule).toContain('height: calc(30px * var(--item-h, 1))');
    expect(scene).toContain("'--item-'+axis");
});
