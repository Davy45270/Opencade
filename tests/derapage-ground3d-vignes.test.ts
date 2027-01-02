import { expect, it } from 'vitest';
import { probe } from './derapage-ground3d-checks';
import { composite } from './derapage-composite';

const directory=probe('vines');
it.for([390,844].flatMap(w=>[0,1,2,3].map(phase=>[w,phase] as const)))(
    'vineyard colour and clear kerbs at %i part %i',{timeout:60000},([w,phase],ctx)=>{
        const stations=Array.from({length:24},(_,j)=>4*j+phase);
        const {green,over}=composite(directory(ctx),18,w,stations,'vines');
        const peaks=[12,22,40,63,73,96].map((end,j,ends)=>Math.max(...green.filter((_,k)=>{
            const i=stations[k] ?? -1;
            return i>=(ends[j-1] ?? 0) && i<end;
        })));
        console.log({w,phase,over,peaks});
        expect.soft(over).toBe(0);
        for(const [j,limit] of [.12,.12,.08,.1,.1,.18].entries()) expect.soft(peaks[j]).toBeLessThanOrEqual(limit);
    });
