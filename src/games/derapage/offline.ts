import { hashes } from './painting-hashes';

async function verified(response:Response,file:string):Promise<Response> {
    if(response.status!==200) throw new Error(file);
    if('subtle' in crypto) {
        const digest=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer());
        if(Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')!==hashes[file]) throw new Error(file);
    }
    return response;
}

// Only a validated page can enter the offline cache.
// A course weighs several megabytes. On a slow connection it must keep loading
// for as long as bytes arrive: only silence means that the network is gone.
const LONGEST=60_000;
let heard=-Infinity;
/** Calls `giveUp` after `quiet` ms without a single byte, or after a minute. */
export function patience(quiet:number,giveUp:()=>void):()=>void {
    const start=performance.now();
    let timer=setTimeout(check,quiet);
    function check():void {
        const now=performance.now();
        const left=Math.min(quiet-(now-Math.max(start,heard)),LONGEST-(now-start));
        if(left<1) giveUp();
        else timer=setTimeout(check,left);
    }
    return ()=>{ clearTimeout(timer); };
}
/** Resolves once every promise is settled, or when nothing has come for `quiet` ms. */
export function settledWithin(quiet:number,promises:readonly Promise<unknown>[]):Promise<void> {
    return new Promise(resolve=>{
        const stop=patience(quiet,resolve);
        void Promise.allSettled(promises).then(()=>{ stop(); resolve(); });
    });
}
async function listen(response:Response):Promise<Response> {
    if(!response.ok || !(response.body instanceof ReadableStream)) return response;
    const reader=response.body.getReader(),parts:Uint8Array<ArrayBuffer>[]=[];
    for(;;) {
        const {done,value}=await reader.read();
        heard=performance.now();
        if(done) break;
        parts.push(value);
    }
    return new Response(new Blob(parts),{status:response.status,headers:response.headers});
}
export async function readPainting<T>(file:string, signal:AbortSignal, decode:(response:Response)=>Promise<T>):Promise<T> {
    const url='./derapage/'+file;
    let cache:Cache|undefined;
    try {
        if('subtle' in crypto) cache=await caches.open('opencade-derapage-lot1-v1');
        const hit=await cache?.match(url);
        if(hit) return await decode(await verified(hit,file));
    } catch { /* Missing storage or a damaged entry. */ }
    signal.throwIfAborted();
    // Never issue an offline fetch: even a caught rejection logs a resource error.
    if('onLine' in navigator && !navigator.onLine) throw new Error(file);
    const response=await verified(await listen(await fetch(url,{signal,cache:'no-store'})),file);
    const value=await decode(response.clone());
    if(cache) await cache.put(url,response).catch(()=>undefined);
    return value;
}
