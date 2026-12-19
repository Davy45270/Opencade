/* global console */
import './ts-loader.js';
import assert from 'node:assert/strict';
const { mobileCases } = await import('../tests/derapage-mobile.ts');
for(const test of mobileCases.filter(c=>/^Z4[12]/.test(c.name))) {
    test.run(assert);
    console.log(test.name,'OK');
}
const { createTrack }=await import('../src/engines/derapage/track.ts');
let previous=Infinity;
for(let level=0;level<30;level++) {
    const min=Math.min(...createTrack(level).widths);
    assert(min<previous && Math.abs(min-(level===0?28:20-.27*level))<.01,'largeur décroissante '+(level+1));
    previous=min;
}
