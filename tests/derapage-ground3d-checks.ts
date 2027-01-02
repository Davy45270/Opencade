import { tours } from '../src/games/derapage/places';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi, type TestContext } from 'vitest';
import { composite } from './derapage-composite';

vi.setConfig({testTimeout:60000,hookTimeout:60000});

export function missingGles(dir:string,flags:string[]) {
    const checkFile=join(dir,'check.c');
    const webp=flags.includes('-lwebp') ? '#include <webp/decode.h>\n' : '';
    writeFileSync(checkFile,webp+'#include "derapage-egl.h"\nint main(void){return start(1,1);}');
    const check=spawnSync('cc',['-Itests',checkFile,...flags],{stdio:['ignore','pipe','pipe']});
    if(check.error && 'code' in check.error && check.error.code==='ENOENT') return 'cc indisponible';
    if(check.error) throw check.error;
    if(check.status!==0) return 'EGL/GLES indisponible — '+check.stderr.toString();
    const binary=flags[1];
    if(!binary) throw new Error('Missing probe path');
    const context=spawnSync(binary,[],{stdio:['ignore','pipe','pipe'],
        env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}});
    if(context.error) throw context.error;
    if(context.status===4 || context.status===5) return 'contexte EGL hors écran indisponible';
    expect(context.status).toBe(0);
}

// Cases run sequentially within a file. Each worker owns its executable
// and scratch files, including the frame stream rewritten by composite().
export function probe(program:'composite'|'granite'|'vines') {
    let dir='',reason:string|undefined;
    afterAll(()=>{
        if(dir) rmSync(dir,{recursive:true,force:true});
    });
    return (ctx:TestContext)=>{
        if(!dir) {
            dir=mkdtempSync(join(tmpdir(),'derapage-'+program+'-'));
            const binary=program==='vines' ? 'composite' : program;
            const flags=['-o',join(dir,binary),'-lEGL','-lGLESv2'];
            if(program==='vines') flags.push('-DVINEYARD','-lwebp');
            if(program==='granite') flags.push('-lwebp');
            reason=missingGles(dir,flags);
            if(!reason) execFileSync('cc',['tests/derapage-'+binary+'.c',...flags],{stdio:['ignore','pipe','pipe']});
        }
        if(reason) ctx.skip(reason);
        return dir;
    };
}

const compositeDir=probe('composite');

export function edges(...levels:number[]) {
    describe('offscreen GLES composite',()=>{
        const cases=levels.flatMap(level=>[390,844].flatMap(width=>{
            const rows:[number,number,'kerbs'|'wall sharpness',number][]=[];
            if([1,4,7,8,9,21,24,27,29].includes(level)) rows.push([level,width,'kerbs',0]);
            const phases=level===24 ? 0 : level===29 ? 1 : level===16 ? 3 : tours[level]?.autumn ? 1 : 4;
            for(let phase=0;phase<phases;phase++) rows.push([level,width,'wall sharpness',phase]);
            return rows;
        }));
        it.for(cases)('course %i at width %i checks %s',{timeout:60000},([course,w,checkName,phase],ctx)=>{
            const dir=compositeDir(ctx);
            if(checkName==='wall sharpness') {
                // Sample sparse vineyard walls over a full lap and bamboo slopes over a third.
                const stride=course===16 ? 3 : tours[course]?.autumn ? 1 : 4;
                const walls=composite(dir,course,w,Array.from({length:96/stride},(_,i)=>course!==29 ? i*stride+phase : 10+i),true);
                expect(walls.count).toBeGreaterThan(100_000);
                if(course!==29) {
                    console.log({course,w,phase,peak:walls.peak});
                    expect(walls.peak).toBeLessThanOrEqual(w===390 ? 9.67 : 25.88);
                    return;
                }
                expect(walls.peak).toBeLessThanOrEqual(2);
                expect(walls.over).toBe(0);
                expect(walls.stone).toBeGreaterThan(w===390 ? 3_000_000 : 3_800_000);
                expect(walls.detail).toBeGreaterThan(w===390 ? .14 : .065);
                return;
            }
            expect(composite(dir,course,w,Array.from({length:96},(_,i)=>i))).toEqual([]);
            if(course===24) for(const level of [3,14,17]) expect(composite(dir,level,w,[5,32,78]),String(level)).toEqual([]);
        });
    });
}

export function marsh() {
    it.for([[390,.085,.065],[844,.115,.065]] as const)('visible water and exposed banks across the marsh lap at %i',([w,minWater,maxBank],ctx)=>{
        const dir=compositeDir(ctx);
        const report=composite(dir,7,w,Array.from({length:96},(_,i)=>i),'shore');
        console.log({w,...report});
        expect.soft(report.water).toBeGreaterThan(minWater);
        expect.soft(report.bank).toBeLessThan(maxBank);
    });
}

export function vineyard() {
    it.for([390,844] as const)('maximum and mean bare soil across the vineyard lap at %i',(w,ctx)=>{
        const dir=compositeDir(ctx);
        const report=composite(dir,9,w,Array.from({length:96},(_,i)=>i),'soil');
        console.log({w,...report});
        expect.soft(report.peak).toBeLessThanOrEqual(.12);
        expect.soft(report.mean).toBeLessThanOrEqual(.07);
    });
}

export function mountain() {
    // Interleave four sets of tangents so each covers the entire route.
    it.for([390,844].flatMap(w=>[0,1,2,3].map(phase=>[w,phase] as const)))(
        'mountain at %i checks bare soil and road part %i',([w,phase],ctx)=>{
            const dir=compositeDir(ctx);
            const stations=Array.from({length:24},(_,i)=>4*i+phase);
            const report=composite(dir,10,w,stations,'soil');
            console.log({w,phase,...report});
            expect.soft(report.peak).toBeLessThanOrEqual(.12);
            expect.soft(report.mean).toBeLessThanOrEqual(.07);
            expect(composite(dir,10,w,stations)).toEqual([]);
        });

    // Before planting, mean / peak were 18.378 / 24.648 % in portrait
    // and 20.244 / 30.671 % in landscape. Round the reduced limits down.
    it.for([390,844] as const)('empty mountain ground over all 96 views at %i',(w,ctx)=>{
        const dir=compositeDir(ctx);
        const report=composite(dir,10,w,Array.from({length:96},(_,i)=>i),'empty');
        console.log({w,...report});
        expect.soft(report.mean).toBeLessThanOrEqual(w===390 ? .110 : .121);
        expect(report.peak).toBeLessThanOrEqual(w===390 ? .16 : .199);
    });
}

export function bocage() {
    it.for([390,844].flatMap(w=>[0,1,2,3].flatMap(phase=>
        (['soil','empty','road'] as const).map(mode=>[w,phase,mode] as const))))(
        'bocage at %i part %i checks %s',([w,phase,mode],ctx)=>{
            const dir=compositeDir(ctx);
            const stations=Array.from({length:24},(_,i)=>4*i+phase);
            if(mode==='road') {
                expect(composite(dir,11,w,stations)).toEqual([]);
                return;
            }
            const report=composite(dir,11,w,stations,mode);
            console.log({w,phase,mode,...report});
            if(mode==='soil') expect(report.peak).toBeLessThanOrEqual(.05);
            else {
                expect(report.mean).toBeLessThanOrEqual(.09);
                expect(report.peak).toBeLessThanOrEqual(.17);
            }
        });
}

export function regate() {
    it.for([390,844].flatMap(w=>[0,1,2,3].flatMap(phase=>
        (['empty','road','detail'] as const).map(mode=>[w,phase,mode] as const))))(
        'regate at %i part %i checks %s',([w,phase,mode],ctx)=>{
            const dir=compositeDir(ctx);
            const stations=Array.from({length:24},(_,i)=>4*i+phase);
            if(mode==='road') {
                expect(composite(dir,12,w,stations)).toEqual([]);
                return;
            }
            if(mode==='detail') {
                const report=composite(dir,12,w,stations,mode);
                expect(report.count).toBeGreaterThan(100000);
                expect(report.peak).toBeLessThanOrEqual(2);
                return;
            }
            const report=composite(dir,12,w,stations,mode);
            console.log({w,phase,mode,...report});

            expect(report.mean).toBeLessThanOrEqual(.09);
            expect(report.peak).toBeLessThanOrEqual(.17);
        });
}

export function port(level=15) {
    it.for([390,844].flatMap(w=>[0,1,2,3].flatMap(phase=>
        (['sea'] as const).map(mode=>[w,phase,mode] as const))))(
        'port at %i part %i checks %s',{timeout:60000},([w,phase,mode],ctx)=>{
            const dir=compositeDir(ctx);
            const stations=Array.from({length:24},(_,i)=>4*i+phase);
            const report=composite(dir,level,w,stations,mode);
            console.log({w,phase,mode,...report});

            expect(report.mean).toBeLessThanOrEqual(.12);
            expect(report.peak).toBeLessThanOrEqual(.22);
            if(tours[level]?.autumn) {
                expect(report.mean).toBeLessThanOrEqual(w===390 ? .003 : .005);
                expect(report.peak).toBeLessThanOrEqual(w===390 ? .023 : .037);
            }
        });
}

export function surfaces(folder:'spis'|'jardin'|'tesselles'|'brumes'|'clairiere',level:number) {
    it.for([390,844].flatMap(w=>[0,1,2,3].flatMap(phase=>
        (['empty','road','detail'] as const).map(mode=>[w,phase,mode] as const))))(
        folder+' at %i part %i checks %s',{timeout:60000},([w,phase,mode],ctx)=>{
            const dir=compositeDir(ctx);
            const stations=Array.from({length:24},(_,i)=>4*i+phase);
            if(mode==='road') {
                expect(composite(dir,level,w,stations)).toEqual([]);
                return;
            }
            if(mode==='detail') {
                const report=composite(dir,level,w,stations,mode);
                expect(report.count).toBeGreaterThan(100000);
                expect(report.peak).toBeLessThanOrEqual(2);
                return;
            }
            const report=composite(dir,level,w,stations,mode);
            console.log({folder,w,phase,mode,...report});

            expect(report.mean).toBeLessThanOrEqual(.09);
            expect(report.peak).toBeLessThanOrEqual(.17);
            if(folder==='clairiere') {
                // Upper bounds for each interleaved set of 24 views.
                expect(report.mean).toBeLessThanOrEqual(w===390 ? .080 : .072);
                expect(report.peak).toBeLessThanOrEqual(w===390 ? .138 : .099);
            }
        });
}

export function quay(level:number) {
    it.for([390,844].flatMap(w=>[0,1,2,3].map(phase=>[level,w,phase] as const)))(
        'dry quay %i at %i part %i',{timeout:60000},([level,w,phase],ctx)=>{
            const dir=compositeDir(ctx);
            const report=composite(dir,level,w,Array.from({length:24},(_,i)=>4*i+phase),'quay');
            const wet=Math.round(report.mean*24*390*844);
            console.log({level,w,phase,wet});
            expect(wet).toBe(0);
        });
}
