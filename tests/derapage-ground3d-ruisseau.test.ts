import { expect, it } from 'vitest';
import { composite } from './derapage-composite';
import { edges, port, probe } from './derapage-ground3d-checks';

port(18);
edges(18);

const directory=probe('composite');
it.for([390,844])('open water beside the wheel at %i',{timeout:60000},(width,ctx)=>{
    const {shares}=composite(directory(ctx),18,width,[82,83,84,85,86],'sea');
    expect(Math.max(...shares)).toBeGreaterThan(.015);
    expect(shares[2]).toBeGreaterThan(.008);
});
