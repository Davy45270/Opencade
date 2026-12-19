/* global console, performance */
import { getHeapStatistics } from 'node:v8';
import assert from 'node:assert/strict';
import { Engine } from '../src/engines/derapage/engine.ts';
import { draw3d } from '../src/games/derapage/view3d.ts';
const noop=()=>{};
const graphics=new Proxy({}, {get:()=>noop});
let bytes=0, checks=0;
const times=[];
for(let level=0;level<30;level++) {
    const e=new Engine(level,28).snapshot(false);
    const draw=()=>draw3d(graphics,e,noop);
    draw();
    for(let i=0;i<96;i+=8) {
        Object.assign(e.karts[0],e.track.points[i]);
        const before=getHeapStatistics().total_allocated_bytes;
        const start=performance.now(), cost=draw(), elapsed=performance.now()-start;
        bytes+=getHeapStatistics().total_allocated_bytes-before;
        times.push(elapsed);
        checks=Math.max(checks,cost.segmentChecks);
    }
}
times.sort((a,b)=>a-b);
console.log({frames:times.length,mean:times.reduce((a,b)=>a+b)/times.length,p95:times[341],bytes:bytes/times.length,checks});
assert(checks<=3210*16,'bounded local segment search');
