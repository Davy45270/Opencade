import { afterEach, expect, test, vi } from 'vitest';

afterEach(()=>{ vi.useRealTimers(); vi.unstubAllGlobals(); });

async function download(chunks:number,every:number) {
    vi.resetModules();
    const {patience,readPainting}=await import('../src/games/derapage/offline');
    vi.useFakeTimers();
    vi.stubGlobal('crypto',{});
    vi.stubGlobal('caches',undefined);
    vi.stubGlobal('navigator',{onLine:true});
    vi.stubGlobal('fetch',()=>Promise.resolve(new Response(new ReadableStream({
        async start(controller) {
            for(let i=0;i<chunks;i++) {
                await new Promise(resolve=>setTimeout(resolve,every));
                controller.enqueue(new Uint8Array([i]));
            }
            if(chunks) controller.close();
        },
    }))));
    const giveUp=vi.fn(),stop=patience(5000,giveUp);
    const page=readPainting('lot1/x.webp',new AbortController().signal,async response=>new Uint8Array(await response.arrayBuffer()));
    return {giveUp,stop,page};
}
test('a slow connection keeps loading as long as bytes arrive',async()=>{
    const {giveUp,stop,page}=await download(10,3000);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(giveUp).not.toHaveBeenCalled();
    expect([...await page]).toEqual([0,1,2,3,4,5,6,7,8,9]);
    stop();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(giveUp).not.toHaveBeenCalled();
});
test('five silent seconds give up',async()=>{
    const {giveUp}=await download(0,0);
    await vi.advanceTimersByTimeAsync(4999);
    expect(giveUp).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(giveUp).toHaveBeenCalledTimes(1);
});
test('even a trickle ends after a minute',async()=>{
    const {giveUp}=await download(100,2000);
    await vi.advanceTimersByTimeAsync(59_900);
    expect(giveUp).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(giveUp).toHaveBeenCalledTimes(1);
});
