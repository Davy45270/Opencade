import { BONUS_SPRITES, bonusSize, type BonusSpriteKey } from '../src/games/derapage/bonus-sprites';
import { TREE_SPRITES } from '../src/games/derapage/tree-sprites';
import { expect, test } from 'vitest';
import { TOP_LENGTH, jumpGrowth, topScale } from '../src/games/derapage/kart-sprites';

test('a flying kart grows without passing two screen pixels per painted one',()=>{
    expect(jumpGrowth(0,1)).toBe(1);
    expect(jumpGrowth(3,1)).toBeCloseTo(1.35);
    // A dense phone in portrait, where the full growth would reach 2.2.
    const zoom=700*3/640,grown=jumpGrowth(3,zoom);
    expect(grown).toBeGreaterThan(1.2);
    expect(TOP_LENGTH*zoom*grown/84).toBeCloseTo(2);
});

test.each([[390,844,3],[430,932,3],[844,390,3],[360,640,4],[1280,800,2]])('from above on %i×%i, density %i, paintings stay sharp',(_,height,dpr)=>{
    const zoom=height*dpr/640,scale=topScale(zoom,dpr);
    expect(26*scale/5*zoom/48).toBeLessThanOrEqual(2+1e-9);
    expect(TOP_LENGTH*scale/5*zoom*jumpGrowth(3,scale/5*zoom)/84).toBeLessThanOrEqual(2+1e-9);
    // Every crown David drew at 192 px, the widest thing on the map.
    for(const [name,{h}] of Object.entries(TREE_SPRITES)) if(name.endsWith('_top')) expect(23.1*scale*zoom/h,name).toBeLessThanOrEqual(2);
    // Never so small that the road would shrink to a thread.
    expect(scale*zoom/dpr).toBeGreaterThan(4);
});

test('no drawn bonus, near or far, takes more than two screen pixels per painted one',()=>{
    for(const key of Object.keys(BONUS_SPRITES) as BonusSpriteKey[]) for(const zoom of [1,2.4,3.96,4.37]) for(const size of [8,24,63,400]) {
        const drawn=bonusSize(key,size,zoom);
        expect(drawn*zoom/BONUS_SPRITES[key],key).toBeLessThanOrEqual(2+1e-9);
        expect(drawn).toBeLessThanOrEqual(size);
    }
    expect(bonusSize('capsule',10,1)).toBe(10);
});
