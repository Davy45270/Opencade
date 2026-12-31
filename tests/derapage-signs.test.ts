import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { at, createTrack, nearest } from '../src/engines/derapage/track';
import { bends, meadowScenery } from '../src/games/derapage/scenery';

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
