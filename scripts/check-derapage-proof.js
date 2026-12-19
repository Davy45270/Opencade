/* global process, console */
import './ts-loader.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const { recordings } = await import('../tests/derapage-recordings.ts');
const { circuits } = await import('../src/engines/derapage/circuits.ts');
export const path = 'docs/derapage-joystick-validation.json';
const digest = paths => {
    const hash = createHash('sha256');
    for (const file of paths) hash.update(file).update('\0').update(readFileSync(file)).update('\0');
    return hash.digest('hex');
};
export const fingerprints = {
    engine:digest(['engine','ai','physics','race','items','track'].map(name=>'src/engines/derapage/'+name+'.ts')
        .concat(['src/engines/shared/random.ts','scripts/derapage-human.js'])),
    recordings:digest(['tests/derapage-recordings.ts']),
    catalogue:digest(['src/engines/derapage/circuits.ts']),
};
export function verify(report, mutations) {
    assert.equal(recordings.length,4);
    assert.deepEqual(report.humanResults,recordings.map(({level,name,laps,longestStop,off,frames})=>({level:level+1,name,laps,longestStop,off,frames})));
    assert.deepEqual(report.order,circuits.map(({name},i)=>({level:i+1,name})));
    assert.equal(report.mutations.length,4);
    assert.deepEqual(report.mutations,mutations);
    assert.deepEqual(report.fingerprints,fingerprints);
    assert.equal(report.replayTimings.length,4);
    for(const [i,timing] of report.replayTimings.entries()) {
        assert.equal(timing.name,recordings[i].name);
        assert(timing.ms>=0 && timing.ms<=2000);
    }
}
if(!process.argv.includes('--write-report')) {
    const report=JSON.parse(readFileSync(path,'utf8'));
    assert.deepEqual(report.humanResults.map(r=>r.frames),recordings.map(r=>r.frames));
    const { expectedMutations } = await import('./check-derapage-joystick-mutations.js');
    verify(report,expectedMutations);
    assert.throws(()=>verify({...report,mutations:[]},expectedMutations),{name:'AssertionError'});
    console.log('Z36 rapport, catalogue, empreintes et mutations vérifiés');
}
