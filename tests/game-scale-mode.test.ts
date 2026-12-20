import { test, expect, vi, beforeEach } from 'vitest';

// The shell picks each game's canvas mode in startApp (src/shell/app.ts). Caisses alone declares `resize`: a canvas at
// the play area's size inside the ordinary layout. Every other game keeps its own mode: full screen (`fill`, RESIZE, or
// NONE at the screen's resolution) or the 360×640 world scaled to FIT.
const configs: { scale: { mode: number } }[] = [];
vi.mock('phaser', () => ({
    default: {
        Scene: class { key = 'mock'; },
        Scale: { NONE: 0, FIT: 3, RESIZE: 5, CENTER_BOTH: 1 },
        Game: class {
            constructor(config: { scale: { mode: number } }) { configs.push(config); }
            destroy(): void { /* nothing to free */ }
        },
    },
}));
vi.mock('../src/shell/pwa', () => ({}));
vi.mock('../src/shell/layout', () => ({ installAdaptiveLayout: () => undefined }));
vi.mock('../src/shell/menu', () => ({ setupGameMenu: () => undefined }));
vi.mock('../src/shell/hud', () => ({ clearHud: () => undefined }));
vi.mock('../src/shell/scene-update', () => ({ bindSessionUpdate: () => undefined }));
vi.mock('../src/characters/panel', () => ({ setupCharacters: () => undefined }));
vi.mock('../src/shell/thumbnails', async importOriginal => ({ ...await importOriginal<object>(), startThumbnail: () => ({ stop: () => undefined }) }));
vi.mock('../src/shell/services', async importOriginal => ({
    ...await importOriginal<object>(),
    setupSound: () => undefined,
    device: { setFinished: () => undefined, fullscreenAvailable: false, fullscreen: () => Promise.resolve() },
}));
vi.mock('../src/shell/pause', async importOriginal => ({ ...await importOriginal<object>(), setupPause: () => undefined }));

const MODE = { NONE: 0, FIT: 3, RESIZE: 5 };
const fillScreen: boolean[] = [];

beforeEach(() => {
    configs.length = 0;
    fillScreen.length = 0;
    vi.stubGlobal('location', { hash: '', search: '', href: 'http://localhost/' });
    vi.stubGlobal('window', { addEventListener: () => undefined, devicePixelRatio: 2 });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('document', {
        querySelector: () => null,
        querySelectorAll: () => [],
        body: { classList: { toggle: (name: string, on: boolean) => { if (name === 'fill-screen') fillScreen.push(on); } } },
    });
});

test('only Caisses declares the resize flag', async () => {
    const { games } = await import('../src/games/all');
    expect(games.filter(game => game.resize === true).map(game => game.id)).toEqual(['caisses']);
    expect(games.find(game => game.id === 'caisses')?.fill).not.toBe(true);
});

test('the shell applies RESIZE to Caisses and keeps fill or FIT for every other game', async () => {
    const { games } = await import('../src/games/all');
    const { startApp } = await import('../src/shell/app');
    const modes: Record<string, number> = {};
    for (const game of games) {
        location.hash = `#/${game.id}`;
        startApp({ games });
        const config = configs.at(-1);
        expect(config, game.id).toBeDefined();
        modes[game.id] = config?.scale.mode ?? -1;
        // Caisses stays in the ordinary layout: the body never gets the full-screen class.
        expect(fillScreen.at(-1), game.id).toBe(game.fill === true);
    }
    expect(modes.caisses).toBe(MODE.RESIZE);
    const expected = (id: string, fill?: boolean, native?: boolean): number =>
        id === 'caisses' ? MODE.RESIZE : fill === true ? (native === true ? MODE.NONE : MODE.RESIZE) : MODE.FIT;
    for (const game of games) expect(modes[game.id], game.id).toBe(expected(game.id, game.fill, game.deviceResolution));
    // The check bites: some games keep the scaled 360×640 world, others the full screen.
    expect(games.filter(game => modes[game.id] === MODE.FIT).length).toBeGreaterThan(0);
    expect(games.filter(game => game.fill === true).length).toBeGreaterThan(0);
});
