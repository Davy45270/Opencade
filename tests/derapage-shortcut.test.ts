import { gridMark, waterfall } from '../src/games/derapage/view3d';
import { railEdge, railSections } from '../src/games/derapage/rails';
import { FALL } from '../src/games/derapage/waterfall-art';
import { placeFall } from '../src/games/derapage/waterfall';
import { expect, test } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { assistedHeading, physics } from '../src/engines/derapage/physics';
import { nearest, offRoad, onShortcut } from '../src/engines/derapage/track';

const start=()=>{
    const engine=new Engine(17,28),track=engine.track,kart=required(engine.karts[0]);
    const route=required(track.circuit.shortcut),a=required(track.points[route.from]),b=required(track.points[route.to]);
    const heading=Math.atan2(b.y-a.y,b.x-a.x);
    Object.assign(kart,{x:a.x,y:a.y,angle:heading,vx:24*Math.cos(heading),vy:24*Math.sin(heading)});
    return {track,kart,heading,a,b};
};

test.each([false,true])('a kart steered along the shortcut stays on it, help %s',assist=>{
    const {track,kart,heading,a,b}=start();
    const total=Math.hypot(b.x-a.x,b.y-a.y);
    const along=()=>((kart.x-a.x)*(b.x-a.x)+(kart.y-a.y)*(b.y-a.y))/total;
    let steps=0;
    while(along()<total*.85 && steps++<600) {
        physics(kart,{steer:0,mode:'joystick',heading,assist,drift:false,bonus:false},track,1/60,.5);
        if(along()>total*.15) expect(onShortcut(track,kart)).toBe(true);
    }
    expect(along()).toBeGreaterThan(total*.8);
});

test('the shortcut counts as road: no help, no grass, no way back',()=>{
    const {track,kart,heading,a,b}=start();
    const middle={x:(a.x+b.x)/2,y:(a.y+b.y)/2},edge=nearest(track,middle);
    // Far from the main road, which used to mean lost.
    expect(edge.distance-required(track.widths[edge.index])/2).toBeGreaterThan(3);
    expect(offRoad(track,middle)).toBe(0);
    Object.assign(kart,middle);
    expect(assistedHeading(kart,track,heading)).toBe(heading);
    const n=required(track.points[20]),wide=required(track.widths[20]),q=nearest(track,n);
    expect(offRoad(track,{x:n.x+q.nx*(wide/2+4),y:n.y+q.ny*(wide/2+4)})).toBeCloseTo(4,0);
});

test('a water curtain stands across the shortcut of Bambou Express, and nowhere else',()=>{
    const t=new Engine(17).track, route=t.circuit.shortcut, a=route && t.points[route.from], b=route && t.points[route.to];
    if(!route || !a || !b) throw new Error('no shortcut');
    const angle=Math.atan2(b.y-a.y,b.x-a.x), middle={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    const from=(d:number,zoom?:number)=>waterfall(t,{x:middle.x-Math.cos(angle)*d,y:middle.y-Math.sin(angle)*d,angle},zoom);
    const far=from(60), near=from(14);
    if(!far || !near) throw new Error('no waterfall');
    for(const fall of [far,near]) {
        // It covers the road from edge to edge and stands taller than a kart.
        expect(Math.abs(fall.right.x-fall.left.x)).toBeGreaterThan(route.width*fall.left.scale);
        expect((fall.left.x+fall.right.x)/2).toBeCloseTo(180,0);
        expect(fall.height).toBeGreaterThan(8);
        const placed=placeFall(fall);
        expect(placed.y+placed.height*(FALL.foot/FALL.height-.5)).toBeCloseTo(fall.middle.y);
    }
    expect(near.depth).toBeLessThan(far.depth);
    expect(near.alpha).toBe(1);
    expect(from(0)?.alpha ?? 0).toBeLessThan(.5);
    expect(from(-30)).toBeNull();
    // Never more than two screen pixels per painted one on the tallest dense phone.
    for(let d=0;d<60;d+=.25) {
        for(const zoom of [390*3/640,932*3/640,915*4/640]) {
            const fall=from(d,zoom);
            if(!fall) continue;
            const placed=placeFall(fall);
            expect(Math.max(placed.width/FALL.width,placed.height/FALL.height)*zoom).toBeLessThanOrEqual(2);
        }
    }
    for(let level=0;level<30;level++) if(level!==17) expect(waterfall(new Engine(level).track,{x:0,y:0,angle:0})).toBeNull();
});

test('beside the shortcut, the rail is drawn wherever karts hit it and nowhere else',()=>{
    const t=new Engine(17).track, sections=railSections(t);
    let hits=0, open=0;
    for(const [i,wall] of t.walls.entries()) if(wall) for(const side of [-1,1]) for(let step=1;step<20;step++) {
        const a=railEdge(t,i,side,0), b=railEdge(t,(i+1)%96,side,0), u=step/20, p={x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u};
        const drawn=sections.some(({inside})=>{
            const [c,d]=[required(inside[0]),required(inside[1])], dx=d.x-c.x, dy=d.y-c.y;
            const v=Math.max(0,Math.min(1,((p.x-c.x)*dx+(p.y-c.y)*dy)/(dx*dx+dy*dy)));
            return Math.hypot(p.x-c.x-dx*v,p.y-c.y-dy*v)<.1;
        });
        if(onShortcut(t,p)) { open++; expect(drawn,`${String(i)} ${String(u)}`).toBe(false); }
        else { hits++; expect(drawn,`${String(i)} ${String(u)}`).toBe(true); }
    }
    expect(open).toBeGreaterThan(0);
    expect(hits).toBeGreaterThan(open);
});
test('the six painted places lie on the road behind the finish line',()=>{
    for(let level=0;level<30;level++) {
        const t=new Engine(level).track;
        for(let place=0;place<6;place++) {
            const mark=gridMark(t,place);
            expect(mark).toHaveLength(4);
            for(const p of mark) expect(offRoad(t,p),`circuit ${String(level+1)}`).toBeLessThan(1.5);
        }
    }
});
