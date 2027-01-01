/* global process, console */
import './ts-loader.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

// Isolate the altered clock and module graph. No fixture or source is written.
const probe=process.argv.slice(2).find(arg=>['penalty','clock','late'].includes(arg));
if (!probe) {
    for(const [name,expected] of [['penalty',/Z30 portes.*pénalité 2000 ms/],['clock',/bloc historique.*2000 ms/],['late',/historical checkpoint.*1800/]]) {
        const result=spawnSync(process.execPath,[fileURLToPath(import.meta.url),name,'--checks-only'],{encoding:'utf8',timeout:120000});
        assert.ifError(result.error);
        assert.equal(result.status,1,name);
        assert.match(result.stderr,expected);
        console.log('Mutation détectée',name);
    }
} else {
    let changed=false;
    registerHooks({load(url,context,next) {
        const result=next(url,context);
        if(probe==='penalty' && url.endsWith('/derapage/physics.ts')) {
            assert(result.source.includes('+ 2000;'));
            result.source=result.source.replace('+ 2000;', '+ 0;');
            changed=true;
        }
        if(probe==='late' && url.endsWith('/validate-derapage-historical.js')) {
            result.source=String(result.source).replace('const timings = [];', "reference.campaign[1].steps[2].digest='altered'; const timings = [];");
            changed=true;
        }
        return result;
    }});
    if(probe==='clock') {
        let t=0;
        globalThis.performance={now:()=>{t+=2001;return t;}};
        process.cpuUsage=previous=>({user:previous ? 2001000 : 0,system:0});
        changed=true;
    }
    await import(probe==='penalty'?'./validate-derapage.js':'./validate-derapage-historical.js');
    assert(changed);
    throw new Error('Mutation non détectée '+probe);
}
