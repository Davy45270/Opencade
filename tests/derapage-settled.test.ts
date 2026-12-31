import { afterEach, expect, test, vi } from 'vitest';
import { settledWithin } from '../src/games/derapage/offline';

afterEach(()=>{ vi.useRealTimers(); });
test('a chunk that never answers does not keep the race from opening',async()=>{
    vi.useFakeTimers();
    let open=false;
    void settledWithin(5000,[Promise.resolve(),new Promise(()=>{ /* never */ })]).then(()=>{ open=true; });
    await vi.advanceTimersByTimeAsync(4000);
    expect(open).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(open).toBe(true);
});
test('settled chunks open at once, a failed one included',async()=>{
    await expect(settledWithin(60000,[Promise.resolve(),Promise.reject(new Error('404'))])).resolves.toBeUndefined();
});
