import { expect, test } from 'vitest';
import { HeldActions } from '../src/games/derapage/held-actions';

test('a finger and a key on the same action let go independently',()=>{
    const held=new HeldActions();
    held.press('drift','ShiftLeft');
    held.press('drift','touch');
    held.release('drift','touch');
    expect(held.has('drift')).toBe(true);
    held.release('drift','ShiftLeft');
    expect(held.has('drift')).toBe(false);
});

test('clearing forgets every key still down',()=>{
    const held=new HeldActions();
    held.press('drift','ShiftLeft');
    held.clear();
    expect(held.from('drift','ShiftLeft')).toBe(false);
    held.press('drift','Space');
    held.release('drift','Space');
    expect(held.has('drift')).toBe(false);
});
