import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { hashes } from './ferraille-manifest';
import { fingerprint } from '../src/games/ferraille/manifest';
import { fillPaintings, loadPainting, preview } from '../src/games/ferraille/offline';

afterEach(() => { vi.unstubAllGlobals(); });
const files = Object.keys(hashes);
const name = 'opencade-paintings-ferraille-v200-new', scope = 'https://example.test/jeux/';
const manifest = { name, files, hashes };

it('isole les peintures du précache obligatoire et empêche les écritures directes de Workbox', () => {
    const config = readFileSync('vite.config.ts', 'utf8');
    expect(config.match(/globPatterns: .*/)?.[0]).not.toMatch(/webp|ferraille/);
    expect(files).toHaveLength(48);
    expect(config).toContain('runtimeCaching: []');
    expect(config).not.toMatch(/ferraille|__PAINTINGS__/i);
});

it.each(['<html>Erreur</html>', '{"frames":{}}'])('refuse une réponse 200 incorrecte puis récupère les peintures après %s', async invalid => {
    const entries = new Map<string, Response>(), removed: string[] = [];
    let offline = false, missing = true, attempts = 0;
    const target = scope + 'ferraille/lot1/atlas2.json';
    const network = (request: Request) => {
        attempts++;
        const url = request.url.split('?')[0] ?? '';
        if (offline) throw new Error('hors ligne');
        if (missing && url.endsWith('reacteur.webp')) return new Response(null, { status: 404 });
        if (missing && url === target) return new Response(invalid);
        return new Response(readFileSync('public/' + url.slice(scope.length)));
    };
    vi.stubGlobal('fetch', network);
    const cache = {
        match: (url: string) => entries.get(url)?.clone(),
        delete: (url: string) => entries.delete(url),
        put: (url: string, response: Response) => entries.set(url, response.clone()),
    };
    const storage = {
        open: (key: string) => { expect(key).toBe(name); return cache; },
        keys: () => ['opencade-paintings-ferraille-v100-old', 'opencade-precache', 'foreign', name, 'opencade-paintings-ferraille-v200-tie', 'opencade-paintings-ferraille-v300-next'],
        delete: (key: string) => removed.push(key),
    } as unknown as CacheStorage;
    await fillPaintings(storage, scope, manifest);
    expect(entries.has(target)).toBe(false);
    expect(entries.size).toBe(files.length - 2);
    expect(removed).toEqual([]);
    missing = false;
    await fillPaintings(storage, scope, manifest);
    expect(attempts).toBe(files.length + 2);
    expect(removed).toEqual(['opencade-paintings-ferraille-v100-old']);
    entries.set(target, new Response(invalid));
    await fillPaintings(storage, scope, manifest);
    offline = true;
    await fillPaintings(storage, scope, manifest);
    expect(attempts).toBe(files.length + 3);
    for (const file of files) {
        const response = await cache.match(scope + file)?.arrayBuffer();
        expect(response && Buffer.from(response).equals(readFileSync('public/' + file))).toBe(true);
    }
});

it.each(['appinstalled', 'hashchange'])('ne télécharge rien pour un autre jeu avant %s', async event => {
    vi.resetModules();
    const ready = vi.fn(() => new Promise<never>(() => {}));
    vi.stubGlobal('navigator', { serviceWorker: { get ready() { return ready(); } } });
    vi.stubGlobal('window', Object.assign(new EventTarget(), { caches: {} }));
    vi.stubGlobal('location', { hash: '#/bubble' });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubEnv('PROD', true);
    vi.doMock('../src/games/registry', () => ({ games: [] }));
    vi.doMock('../src/shell/app', () => ({ startApp() {} }));
    vi.doMock('../src/shell/other-games-menu', () => ({}));
    try {
        await import('../src/main');
        window.dispatchEvent(new Event('hashchange'));
        expect(ready).not.toHaveBeenCalled();
        if (event === 'hashchange') location.hash = '#/ferraille';
        window.dispatchEvent(new Event(event));
        expect(ready).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllEnvs(); }
});

it.each([true, false])('conserve la publication récente, ancienne ouverte en premier = %s', async olderFirst => {
    const caches = new Map<string, Map<string, Response>>();
    const storage = {
        open(key: string) {
            const entries = new Map<string, Response>();
            caches.set(key, entries);
            return { match: (url: string) => entries.get(url), put: (url: string, value: Response) => entries.set(url, value) };
        },
        keys: () => [...caches.keys()],
        delete: (key: string) => caches.delete(key),
    } as unknown as CacheStorage;
    const file = 'ferraille/lot1/atlas2.json';
    for (const version of olderFirst ? [100, 200] : [200, 100]) {
        const bytes = JSON.stringify({ version });
        vi.stubGlobal('fetch', () => new Response(bytes));
        const ok = await fillPaintings(storage, scope, {
            name: 'opencade-paintings-ferraille-v' + String(version) + '-lot', files: [file],
            hashes: { [file]: createHash('sha256').update(bytes).digest('hex') },
        });
        expect(ok).toBe(true);
    }
    expect(await caches.get('opencade-paintings-ferraille-v200-lot')?.get(scope + file)?.json()).toEqual({ version: 200 });
    if (olderFirst) expect(caches.size).toBe(1);
});

it('publie les empreintes exactes de tous les fichiers et du lot', async () => {
    const manifest = await import('../src/games/ferraille/manifest');
    expect(manifest.hashes).toEqual(hashes);
    const digest = createHash('sha256');
    for (const file of files) digest.update(file).update(readFileSync('public/' + file));
    expect(manifest.fingerprint).toBe(digest.digest('hex'));
});

it('retrouve depuis la page les fichiers remplis sous la portée du catalogue', async () => {
    vi.stubGlobal('__BUILD_DATE__', '1970-01-01T00:00:00.200Z');
    const key = 'opencade-paintings-ferraille-v200-' + fingerprint;
    const entries = new Map<string, Response>();
    const cache = {
        match: (url: string) => entries.get(new URL(url, scope).href)?.clone(),
        put: (url: string, value: Response) => entries.set(new URL(url, scope).href, value),
    };
    const open = vi.fn(() => cache);
    vi.stubGlobal('caches', { open, has: () => entries.size > 0, keys: () => [key] });
    vi.stubGlobal('fetch', (input: Request | string) => {
        const url = new URL(typeof input === 'string' ? input : input.url, scope);
        return new Response(readFileSync('public/' + url.pathname.slice('/jeux/'.length)));
    });
    const thumbnail = await preview('vignette.webp');
    expect(open).not.toHaveBeenCalled();
    expect(await fillPaintings(caches, scope, { ...manifest, name: key })).toBe(true);
    vi.stubGlobal('navigator', { onLine: false });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('hors ligne')));
    expect(await preview('vignette.webp')).toBe(thumbnail);
    for (const file of files) {
        const bytes = await loadPainting(file.slice('ferraille/'.length), new AbortController().signal);
        expect(Buffer.from(bytes).equals(readFileSync('public/' + file))).toBe(true);
    }
    expect(new Set(open.mock.calls.flat())).toEqual(new Set([key]));
    expect(fetch).not.toHaveBeenCalled();
});

it.each(['vignette.webp', 'niveaux.webp'] as const)('sans cache, attend le retour du réseau pour %s', async file => {
    const network = { onLine: false };
    vi.stubGlobal('navigator', network);
    const bytes = readFileSync('public/ferraille/' + file);
    const request = vi.fn(() => new Response(bytes));
    vi.stubGlobal('fetch', request);
    await expect(preview(file)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
    network.onLine = true;
    expect(await preview(file)).toBe('data:image/webp;base64,' + bytes.toString('base64'));
    expect(request).toHaveBeenCalledTimes(1);
});

it('ne lance aucune requête de remplissage hors ligne quand le cache est vide', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    vi.stubGlobal('fetch', vi.fn());
    const storage = { open: () => ({ match: () => undefined }) } as unknown as CacheStorage;
    expect(await fillPaintings(storage, scope, manifest)).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
});

it('tente le réseau pour un niveau même si la connexion est signalée absente', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const file = 'lot1/atlas2.json', bytes = readFileSync('public/ferraille/' + file);
    const signal = new AbortController().signal;
    const request = vi.fn().mockRejectedValueOnce(new Error('réseau indisponible')).mockResolvedValueOnce(new Response(bytes));
    vi.stubGlobal('fetch', request);
    await expect(loadPainting(file, signal)).rejects.toThrow('réseau indisponible');
    expect(Buffer.from(await loadPainting(file, signal))).toEqual(bytes);
    expect(request).toHaveBeenCalledTimes(2);
});
