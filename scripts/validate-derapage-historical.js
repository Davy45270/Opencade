/* global console, performance, process */
import './ts-loader.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const { Engine } = await import('../src/engines/derapage/engine.ts');
const { restoreHistoricalGeometry } = await import('../tests/derapage-historical-boosts.ts');
const { legacyCircuits } = await import('../src/engines/derapage/circuits.ts');
const { ranking } = await import('../src/engines/derapage/race.ts');
const { controller } = await import('../src/engines/derapage/ai.ts');
const { recordings } = await import('../tests/derapage-recordings-038a0c1.ts');
const { replayHuman } = await import('../tests/derapage-joystick.ts');
const reference = JSON.parse(readFileSync('tests/fixtures/derapage-038a0c1.json', 'utf8'));
// Test-only campaign rule: rejects every activation, including all five AIs.
class WithoutElan extends Engine {
    // The 038a0c1 oracle was raced by six karts: the game now has five (one per mascot).
    get kartCount() { return 6; }
    // ...with the tree margin of that time (before Z46).
    get legacyTrees() { return true; }
    get legacyAi() { return true; }
    special() { return false; }
    loadLevel(level, seed = 28) {
        super.loadLevel(level, seed);
        // These historical proofs retain their original road and terrain.
        // Current catalogue races have separate complete winning tapes.
        if ([17,19,26].includes(level)) restoreHistoricalGeometry(this,legacyCircuits[level]);
    }
}
function dynamic(engine) {
    const e = engine, player = e.karts[0];
    // Read only dynamic state, avoiding a deep copy of the immutable whole track per step.
    const s = { level: e.level, seed: e.seed, status: e.status, score: e.score, time: e.time,
        timing: { raceMs: e.time + (player.penaltyMs ?? 0), currentLapMs: player.finishMs === null ? (e.frames - e.lapStartFrame) * (1000 / 60) + (player.penaltyMs ?? 0) - e.lapPenaltyStartMs : 0,
            lapTimesMs: e.lapTimesMs, bestLapMs: e.bestLapMs, lastLapDeltaMs: e.lastLapDeltaMs },
        frames: e.frames, remainder: e.remainder, random: e.random.state, controls: e.controls,
        karts: e.karts, crates: e.crates, puddles: e.puddles,
        order: ranking(e.karts, e.track), cup: { races: e.cup.races, scores: e.cup.scores, order: e.cup.standings() } };
    return JSON.stringify(s).replaceAll(',"specialMs":0', '');
}
assert.deepEqual(reference.campaign.map(p=>p.level),Array.from({length:30},(_,i)=>i));
assert.equal(reference.tapes.length,4);
const timings = [];
for (const [mode, proofs] of [['tapes', reference.tapes], ['campaign', reference.campaign]]) for (const proof of proofs) {
    const start = performance.now(), e = new WithoutElan(proof.level, 28), hash = createHash('sha256');
    const tape = recordings.find(t => t.level === proof.level);
    const replayFrames = proof.frames;
    assert(Number.isInteger(replayFrames) && replayFrames > 0 && replayFrames <= 18000, 'historical frame budget');
    let blockStarted = performance.now(), cpu = process.cpuUsage(), maxBlockMs = 0, block = 0;
    for (let frame = 0; frame < replayFrames; frame++) {
        const input = mode === 'tapes' ? { steer: 0, drift: false, bonus: false, mode: 'joystick', heading: tape.events[Math.floor(frame / 9)], assist: true } : controller(e.karts[0], e.track);
        e.input(input); e.advance(1000 / 60); hash.update(dynamic(e));
        if ((frame + 1) % 600 === 0 || frame + 1 === proof.frames) {
            const { user, system } = process.cpuUsage(cpu);
            const ms = Math.min(performance.now() - blockStarted, (user + system) / 1000);
            assert(ms <= 2000, `bloc historique L${proof.level+1} pas ${frame+1} : ${ms} > 2000 ms`);
            maxBlockMs = Math.max(maxBlockMs, ms);
            if ((frame + 1) % 600 === 0) {
                assert.equal(proof.steps[block].frame, frame + 1);
                assert.equal(hash.copy().digest('hex'), proof.steps[block].digest, `historical checkpoint L${proof.level+1} frame ${frame+1}`);
                block++;
            }
            blockStarted = performance.now();
            cpu = process.cpuUsage();
        }
    }
    for (const k of e.karts) { assert.equal(k.specialMs, 0); assert.equal(k.specialLap, undefined); }
    assert.equal(e.frames, proof.frames); assert.equal(e.status, proof.status ?? 'won');
    assert.equal(hash.digest('hex'), proof.digest, `${mode}, L${proof.level + 1}: every historical step (six karts, RNG, items, timing, cup)`);
    timings.push({ mode, level: proof.level + 1, ms: Math.round(performance.now() - start), maxBlockMs: Math.round(maxBlockMs) });
}
// Preserve the four original exact final-position/heading and human-finger checks too.
if (!process.argv.includes('--checks-only')) for (const tape of recordings) replayHuman(tape, (ok, message) => assert(ok, message), WithoutElan);
// Paired modern controls. Same five drivers, seed, track and recorded commands.
class NoRivalImpulse extends Engine {
    special(id=0) { return id===0 && super.special(id); }
}
const divergence = [];
const {recordings: current}=await import('../tests/derapage-recordings.ts');
for (const tape of current) {
    const on=new Engine(tape.level,28), off=new NoRivalImpulse(tape.level,28);
    let firstUse=null;
    for (let frame=0;frame<tape.frames;frame++) {
        const input={steer:0,drift:false,bonus:false,mode:'joystick',heading:tape.events[Math.floor(frame/9)],assist:true};
        for(const e of [on,off]) { e.input(input); e.step(1000/60); }
        if(firstUse===null && on.karts.some(k=>k.specialLap!==undefined)) firstUse=frame+1;
        if(firstUse===null) assert.deepEqual(on.karts,off.karts);
    }
    assert.equal(on.frames,tape.frames);
    assert.equal(on.karts[0].lap,3);
    assert.equal(on.karts[0].specialLap,undefined);
    assert(off.karts.every(k=>k.specialLap===undefined));
    const state=e=>({frames:e.frames,gates:e.karts[0].passed,x:e.karts[0].x,y:e.karts[0].y});
    divergence.push({level:tape.level+1,firstUse,without:state(off),withAI:state(on)});
}
assert(divergence.some(d=>d.firstUse!==null),'activation effective dans les témoins');
console.log(`038a0c1 : ${timings.length} empreintes finales, bloc maximal ${Math.max(...timings.map(t=>t.maxBlockMs))} ms / 2000 ms`);
console.log(JSON.stringify({ historicalCommit: reference.commit, timings, divergence }));

// The catalogue's former whole-road hazards and circular pads remain auditable.
// Current regenerated tapes are covered by the ordinary catalogue validator.
if(!process.argv.includes('--checks-only')) {
    const {kartRecords}=await import('../tests/level-catalogue-kart-historical.ts');
    const {HistoricalBoostEngine}=await import('../tests/derapage-historical-boosts.ts');
    const {replayKart}=await import('../tests/level-catalogue-kart-replay.ts');
    for(const tape of kartRecords) replayKart(tape,HistoricalBoostEngine);
}
