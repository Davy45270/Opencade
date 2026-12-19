/* global console, process */
import './ts-loader.js';
import assert from 'node:assert/strict';
import { humanRun } from './derapage-human.js';
const { Engine } = await import('../src/engines/derapage/engine.ts');
const { nearest } = await import('../src/engines/derapage/track.ts');
const { ranking } = await import('../src/engines/derapage/race.ts');

// Same delayed observations as Z36. Only the seed and player item use vary.
function race(level, seed, items) {
    const stats = Array.from({length:4}, (_,i)=>({id:i+1, frames:0, off:0, gates:0, lastGate:0, longest:0}));
    let engine;
    class Observed extends Engine {
        constructor(index) { super(index, seed); engine = this; }
        input(command) { super.input({...command, bonus:items}); }
        step(ms) {
            super.step(ms);
            for (const s of stats) {
                const k = this.karts[s.id];
                if (s.gates === 36) continue;
                const n = nearest(this.track,k);
                s.frames++;
                if (n.distance > this.track.widths[n.index]/2) s.off++;
                s.longest = Math.max(s.longest,s.frames-s.lastGate);
                if (s.gates !== k.passed) {
                    assert.equal(k.passed,s.gates+1);
                    s.gates = k.passed;
                    s.lastGate = s.frames;
                }
            }
        }
    }
    const run = humanRun(level,true,undefined,Observed);
    const order = ranking(engine.karts,engine.track);
    const player = engine.karts[0];
    const gap = id => {
        const k = engine.karts[id];
        return {gates:player.passed-k.passed, ms:k.finishMs===null ? null : player.finishMs-k.finishMs};
    };
    return { level:level+1, seed, items, laps:run.laps, time:player.finishMs, place:order.indexOf(0)+1, penalty:player.penaltyMs,
        first:gap(order[0]), third:gap(order[2]), rivals:stats.map(s=>({...s,grass:s.off/s.frames})) };
}
const failures = [];
const adult=process.argv.includes('--adult');
const sample = process.argv.includes('--sample');
for (const seed of adult || sample ? [28] : [28,73]) for (const items of adult || sample ? [false] : [false,true]) {
    const places=[];
    let streak = 0, previous;
    for (const level of sample ? [2,10,15,29] : Array.from({length:30},(_,i)=>i)) {
        const result = race(level,seed,items);
        places.push(result.place);
        console.log(JSON.stringify(result));
        for (const r of result.rivals) {
            if (r.grass > .05 || r.longest > 900 || r.gates === 0)
                failures.push({level:level+1,seed,items,...r});
        }
        streak = result.place===1 ? streak+1 : 0;
        if (!sample && ((!items && streak===8) || Math.abs(result.place-previous)>=4))
            console.warn('Difficulté à examiner', {level:level+1,seed,items,streak,previous,place:result.place});
        previous = result.place;
        if (result.laps!==3) failures.push({level:level+1,seed,items,laps:result.laps});
    }
    if(!sample && !items) {
        const wins=places.filter(p=>p===1).length;
        console.error({seed,wins,podiums:places.filter(p=>p<=3).length,places:places.join('')});
        if(wins>16 || Math.abs(places[28]-places[27])>2 || Math.abs(places[28]-places[29])>2)
            failures.push({seed,wins,places});
    }
}
assert.deepEqual(failures, [], 'Z24 en course, progression et pilote sur trois tours');
