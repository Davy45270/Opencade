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
    const response=await verified(await fetch(url,{signal,cache:'no-store'}),file);
    const value=await decode(response.clone());
    if(cache) await cache.put(url,response).catch(()=>undefined);
    return value;
}
