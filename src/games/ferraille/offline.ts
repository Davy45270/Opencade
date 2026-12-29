import { fingerprint, hashes } from './manifest';

interface PaintingCache { name: string; files: string[]; hashes: Record<string, string> }

async function verified(response: Response, expected: string): Promise<ArrayBuffer> {
    if (response.status !== 200) throw new Error(response.url);
    const bytes = await response.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    if (Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') !== expected) throw new Error(response.url);
    return bytes;
}

function offline(): boolean {
    return typeof navigator !== 'undefined' && 'onLine' in navigator && !navigator.onLine;
}

function cacheName(): string {
    return 'opencade-paintings-ferraille-v' + String(Date.parse(__BUILD_DATE__)) + '-' + fingerprint;
}

async function cached(cache: Cache, url: string, expected: string): Promise<ArrayBuffer | undefined> {
    const saved = await cache.match(url);
    if (!saved) return;
    try { return await verified(saved, expected); }
    catch { await cache.delete(url); return; }
}

export async function loadPainting(file: string, signal?: AbortSignal): Promise<ArrayBuffer> {
    const path = 'ferraille/' + file;
    const expected = hashes[path];
    if (!expected) throw new Error(path);
    const url = './' + path;
    let cache: Cache | undefined;
    try {
        // A catalogue preview alone must never create a cache.
        if ('caches' in globalThis && (signal || await caches.has(cacheName()))) {
            cache = await caches.open(cacheName());
            const bytes = await cached(cache, url, expected);
            if (bytes) return bytes;
        }
    } catch { /* Storage can be disabled or cleared during an update. */ }
    signal?.throwIfAborted();
    // onLine is only a hint. A level must try its missing files even on a reported offline connection.
    if ((file === 'vignette.webp' || file === 'niveaux.webp') && offline()) throw new Error(path);
    const response = await fetch(url, { signal, cache: 'no-store' });
    if (!cache) return verified(response, expected);
    const bytes = await verified(response.clone(), expected);
    try { await cache.put(url, response); }
    catch { /* A full cache must not prevent play. */ }
    return bytes;
}

/** Small sheets shared by CSS and the catalogue, with no object URL to retain. */
export async function preview(file: 'vignette.webp' | 'niveaux.webp'): Promise<string> {
    const bytes = new Uint8Array(await loadPainting(file));
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return 'data:image/webp;base64,' + btoa(binary);
}

/** Keep the previous version until the entire new set is available. */
export async function fillPaintings(storage: CacheStorage, scope: string, { name, files, hashes }: PaintingCache): Promise<boolean> {
    const cache = await storage.open(name);
    let complete = true;
    for (const file of files) {
        const url = new URL(file, scope).href;
        try {
            const expected = hashes[file];
            if (!expected) throw new Error(file);
            if (await cached(cache, url, expected)) continue;
            if (offline()) return false;
            const response = await fetch(new Request(url + '?v=' + expected, { cache: 'no-store', priority: 'low' }));
            await verified(response.clone(), expected);
            await cache.put(url, response);
        } catch { complete = false; }
    }
    if (!complete) return false;
    // A previous release can open its cache last. Compare publication dates,
    // keeping ties and using a prefix outside the legacy writer's cleanup.
    const publication = (key: string) => Number(/^opencade-paintings-ferraille-v(\d+)-/.exec(key)?.[1]);
    const keys = await storage.keys();
    if (!keys.includes(name)) return false;
    for (const key of keys) {
        if (publication(key) < publication(name) || key.startsWith('opencade-ferraille-verified-')) await storage.delete(key);
    }
    return true;
}

export function preparePaintings(): void {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !('caches' in window)) return;
    let requested = matchMedia('(display-mode: standalone)').matches;
    let busy = false, complete = false, retried = false;
    const fill = (): void => {
        if (!requested || busy || complete) return;
        busy = true;
        void navigator.serviceWorker.ready.then(worker => fillPaintings(caches, worker.scope, { name: cacheName(), files: Object.keys(hashes), hashes }))
            .then(done => { complete = done; })
            .catch(() => { /* Storage may be disabled or full. */ })
            .finally(() => {
                busy = false;
                if (!complete && !retried) {
                    retried = true;
                    setTimeout(fill, 30000);
                }
            });
    };
    const visit = (): void => {
        if (location.hash === '#/ferraille' || location.hash === '#ferraille') { requested = true; fill(); }
    };
    window.addEventListener('appinstalled', () => { requested = true; fill(); });
    window.addEventListener('hashchange', visit);
    window.addEventListener('online', fill);
    if (requested) fill();
    else visit();
}
