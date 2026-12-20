import { fingerProof } from './finger';
import { fingerReceipts } from '../finger-receipts';
import Phaser from 'phaser';
import { pullRecords } from '../../engines/caisses/records';
import { GameCharacter } from '../../characters/game';
import { Engine, LEVELS, type Direction } from '../../engines/caisses/engine';
import { doorOpen, pull, directions, type Position } from '../../engines/caisses/rules';
import { workshopTip } from '../../engines/caisses/tips';
import { Inputs, renderTouchControls, directionalSwipe, type TouchButton } from '../../shell/input';
import { PlaySession } from '../../shell/pause';
import { Progression } from '../../shell/progression';
import { browserStorage, readSave, writeSave } from '../../shell/storage';
import { renderPanels } from '../../shell/panels';
import { renderLevels } from '../../shell/levels';
import { sound } from '../../shell/services';
import { crate, hudVeil, worldOf } from '../universal/art';
import { CRATE_TEXTURE, DRAWN_CRATE, WORLD_BOARD, WorkshopLayer, boxPaint, cellMarks, crateTone, paintCrate, workshopLayout, workshopScenery, type Area, type CrateTone } from './art';
export const caissesButtons: readonly TouchButton[] = [
    // Moves are swipes on the board; Annuler always shows, Tirer only next to a pullable crate.
    { id: 'caisses-undo', label: '↶', ariaLabel: 'Annuler', size: 56, placement: 'left', mode: 'tap' },
    { id: 'caisses-special', label: 'Tirer', ariaLabel: 'Tirer une caisse', size: 56, placement: 'right', mode: 'tap' },
];
export interface CaissesHook {
    performance(): { frames: number; gameMs: number };
    advance(ms: number): void;
    bounds(): { hero: { x: number; y: number; width: number; height: number } };
    fingerReceipts: ReturnType<typeof fingerReceipts>;
    read(): ReturnType<Engine['snapshot']> & { fingerInput: { paused: boolean; pulling: boolean; down: boolean }; cumulativeScore: number; progression: string; character: ReturnType<GameCharacter['snapshot']> };
    loadLevel(index: number, seed?: number): void;
    hudText(): string;
    usefulArea(): { x: number; y: number; width: number; height: number };
    scenario(name: 'finish' | 'corner'): void;
    /** Tone and drawing of every crate on screen: `wood|red|home/drawn` once David's crate is loaded, `/vector` before. */
    crateViews(): string[];
    /** Where the scene draws, in canvas pixels: the 360×640 world (portrait), the HUD column and the board, the HUD text size. */
    frame?(): CaissesFrame;
}
export interface CaissesFrame { zoom: number; world: Box; hud: Box; board: Box; cell: number; hudFontPx: number }
type Box = { x: number; y: number; width: number; height: number };
declare global { interface Window { __CAISSES_TEST__?: CaissesHook } }
export class CaissesScene extends Phaser.Scene {
    private engine = new Engine();
    private hero = new GameCharacter();
    private progress = new Progression(readSave(browserStorage(), 'caisses', 30), 30);
    private inputs = new Inputs();
    private selecting = false;
    private testManual = false;
    private pulling = false;
    private down = false;
    private heroBounds = { x: 0, y: 0, width: 0, height: 0 };
    private graphics?: Phaser.GameObjects.Graphics;
    /** The character, above the crates: it stands a head taller than its cell. */
    private top?: Phaser.GameObjects.Graphics;
    /** David's crate (06/11), one image per crate on screen, once its chunk has arrived; the vector crate until then. */
    private crates: Phaser.GameObjects.Image[] = [];
    private drawnCrate = false;
    private crateViews: string[] = [];
    /** Static scenery layer, repainted only when its key changes (level, board): software rendering stays fast. */
    private scenery?: WorkshopLayer;
    private hud?: Phaser.GameObjects.Text;
    /** Scenery key: a new object whenever the board or the canvas size changes. */
    private sceneryKey: { board?: unknown; size: string } = { size: '' };
    /** HUD text style applied: 'world' is the one it is created with (14 px at 12, 20). */
    private hudStyle = 'world';
    private framed: CaissesFrame = { zoom: 1, world: { x: 0, y: 0, width: 360, height: 640 }, hud: { x: 0, y: 0, width: 0, height: 0 }, board: { x: 0, y: 0, width: 0, height: 0 }, cell: 0, hudFontPx: 14 };
    constructor(private session = new PlaySession(false)) { super('caisses'); }
    private panels(): void { renderPanels(this.engine.status, this.progress.state, this.engine.level, this.engine.state.score, this.progress.total, this.selecting); }
    private start(index: number, seed?: number, fresh = false): void {
        this.pulling = false; this.progress.start(index, fresh); this.engine.loadLevel(index, seed); this.selecting = false; this.sync();
    }
    create(): void {
        const receipts = fingerReceipts(this.inputs);
        document.body.classList.add('caisses');
        const cleanup = (): void => { this.inputs.dispose(); document.body.classList.remove('caisses'); delete window.__CAISSES_TEST__; sound.stop(); };
        this.events.once('shutdown', cleanup); this.events.once('destroy', cleanup);
        this.scenery = new WorkshopLayer(this);
        this.graphics = this.add.graphics();
        this.top = this.add.graphics().setDepth(2);
        this.hud = this.add.text(12, 20, '', { fontFamily: 'system-ui', fontSize: '14px', color: '#e5f3ff', lineSpacing: 6 }).setDepth(3);
        this.crates = []; this.drawnCrate = false;
        // David's crate arrives in its own chunk, like Pistouille's drawings: baked once per tone, the vector crate until then.
        void import('./crate-atlas').then(({ crate }) => {
            if (!this.sys.isActive() || !crate) return;
            if (!this.textures.exists(CRATE_TEXTURE)) this.load.image(CRATE_TEXTURE, crate);
            this.load.once('complete', () => {
                if (!this.sys.isActive() || !this.textures.exists(CRATE_TEXTURE)) return;
                const source = this.textures.get(CRATE_TEXTURE).getSourceImage() as CanvasImageSource;
                for (const tone of ['wood', 'red', 'home'] as const) {
                    const key = `${CRATE_TEXTURE}-${tone}`; if (this.textures.exists(key)) continue;
                    const texture = this.textures.createCanvas(key, DRAWN_CRATE.w, DRAWN_CRATE.h);
                    if (texture) { paintCrate(texture.context, source, tone); texture.refresh(); }
                }
                this.drawnCrate = true; this.draw();
            });
            this.load.start();
        }).catch(() => undefined);
        const action = (d: Direction | 'undo' | 'special'): void => {
            if (this.session.paused || this.selecting) return;
            if (d === 'special') {
                // One crate within reach: pull it at once. Several: the next swipe picks one.
                const reach = this.pullable();
                if (reach.length === 1 && reach[0]) { this.pulling = false; this.step(reach[0], true); }
                else this.pulling = reach.length > 0 && !this.pulling;
            } else if (d === 'undo') {
                if (this.engine.status !== 'playing') this.progress.retry();
                this.engine.undo(); sound.playEffect('undo');
            } else {
                // While pulling, a swipe toward the crate or away from it both mean that crate.
                const reverse = ({ up: 'down', down: 'up', left: 'right', right: 'left' } as const)[d];
                const pulled = this.pulling ? this.pullable().find(p => p === d || p === reverse) : undefined;
                this.step(pulled ?? d, pulled !== undefined); this.pulling = false;
            }
            this.sync();
        };
        renderTouchControls(this.inputs, caissesButtons, (id, held) => { if (held) action(id.replace('caisses-', '') as Direction | 'undo' | 'special'); });
        const area = document.querySelector<HTMLElement>('#game');
        if (area) {
            directionalSwipe(this.inputs, area, action, 20, false);
            // A finger on the board (the swipe origin), for the touch proof.
            this.inputs.on(area, 'pointerdown', () => { this.down = true; });
            for (const type of ['pointerup', 'pointercancel']) this.inputs.on(area, type, () => { this.down = false; });
        }
        const keys: Record<string, Direction> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyQ: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
        const retry = (): void => { this.pulling = false; this.progress.retry(); this.engine.loadLevel(this.engine.level, this.engine.seed); this.sync(); };
        this.inputs.on(document, 'keydown', event => {
            const e = event as KeyboardEvent;
            if (e.repeat || this.session.paused || this.selecting) return;
            if (e.code === 'Space') { e.preventDefault(); action('special'); }
            else if (e.code === 'KeyR') { e.preventDefault(); retry(); }
            else if (e.code === 'Backspace' || e.code === 'KeyZ') { e.preventDefault(); action(e.code === 'KeyZ' && e.shiftKey ? 'up' : 'undo'); }
            else if (keys[e.code]) { e.preventDefault(); action(keys[e.code] ?? 'up'); }
        });
        const choose = (): void => { this.selecting = !this.selecting; renderLevels(LEVELS, this.progress.save, index => { this.start(index, undefined, true); }); this.panels(); };
        for (const id of ['levels', 'result-levels', 'close-levels']) this.inputs.on(document.querySelector(`#${id}`), 'click', choose);
        this.inputs.on(document.querySelector('#next-level'), 'click', () => { if (this.progress.state === 'won') this.start(this.engine.level + 1); });
        for (const id of ['retry-level', 'replay-level', 'restart']) this.inputs.on(document.querySelector(`#${id}`), 'click', retry);
        this.game.canvas.setAttribute('aria-label', 'Caisses : pousser les caisses dorées sur les cibles turquoise');
        if (new URLSearchParams(location.search).get('test') === '1') window.__CAISSES_TEST__ = {
            ...fingerProof,
            advance: ms => {
                if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Temps invalide');
                this.testManual = true;
                const step = 1000 / 60;
                for (let i = 0; i < Math.ceil(ms / step); i++) this.tick(Math.min(step, ms - i * step));
            },
            bounds: () => ({ hero: { ...this.heroBounds } }),
            performance: () => ({ frames: this.game.loop.frame, gameMs: this.hero.time }),
            fingerReceipts: receipts,
            read: () => ({ fingerInput: { paused: this.session.paused, pulling: this.pulling, down: this.down }, ...this.engine.snapshot(), character: this.hero.snapshot(), cumulativeScore: this.progress.total, progression: this.progress.state }),
            loadLevel: (index, seed) => { this.start(index, seed, true); },
            hudText: () => this.hud?.text ?? '', crateViews: () => [...this.crateViews], usefulArea: () => {
                // Canvas pixels (RESIZE): the 360×640 world in portrait; the HUD column and the board in landscape.
                const { world, hud, board } = this.framed;
                if (this.framed.zoom !== 1 || hud.width === 0) return { ...world };
                const x = Math.min(hud.x, board.x), y = Math.min(hud.y, board.y);
                return { x, y, width: Math.max(hud.x + hud.width, board.x + board.width) - x, height: Math.max(hud.y + hud.height, board.y + board.height) - y };
            },
            frame: () => structuredClone(this.framed),
            scenario: name => {
                this.start(0, 28, true);
                // Ordinary legal moves only; level one is already one approach step from its push.
                if (name === 'finish') action('right');
                else { this.engine.loadPuzzle('######\n# $@ #\n# .  #\n######'); this.sync(); }
            },
        };
        this.sync();
    }
    private pullable(): Direction[] {
        const s = this.engine.state, pos: Position = { player: s.player, boxes: s.boxes, colors: s.colors, filled: s.filled, broken: s.broken };
        if (this.engine.status !== 'playing' || this.engine.specialUses === 0) return [];
        return directions.filter(d => pull(this.engine.board, pos, d));
    }
    private step(d: Direction, pulling: boolean): void {
        const before = this.engine.state.pushes, position = this.engine.state.player;
        if (pulling) this.engine.special(d); else this.engine.input(d);
        if (position !== this.engine.state.player) this.hero.move(this.engine.state.player % this.engine.board.width - position % this.engine.board.width);
        else this.hero.impact = 350;
        sound.playEffect(this.engine.state.pushes > before ? 'push' : 'move');
        for (const event of this.engine.events) sound.playEffect(event);
    }
    updatePaused(): void { this.draw(); }
    update(_time: number, delta: number): void {
        this.tick(this.testManual ? 0 : delta);
    }
    private tick(delta: number): void {
        const paused = this.session.paused || this.selecting;
        if (!paused) this.engine.advance(delta);
        this.hero.advance(delta, paused, this.engine.status, this.engine.specialMs > 0);
        this.scale.refresh(); this.draw();
    }
    private sync(): void {
        if (this.engine.status !== 'playing' && this.progress.state === 'playing') {
            this.progress.finish(this.engine.status, this.engine.state.score); writeSave(browserStorage(), this.progress.save, 'caisses'); sound.playEffect(this.engine.status);
        }
        const special = document.querySelector<HTMLButtonElement>('#caisses-special');
        if (special) { const reach = this.pullable().length > 0; special.hidden = !reach; special.setAttribute('aria-pressed', String(reach && this.pulling)); if (!reach) this.pulling = false; }
        this.panels(); this.draw();
    }
    /** Shows crate image `index` of the pool, centred at (x, y), `size` wide. */
    private crate(index: number, tone: CrateTone, x: number, y: number, size: number): void {
        const key = `${CRATE_TEXTURE}-${tone}`;
        let image = this.crates[index];
        if (!image) { image = this.add.image(x, y, key).setDepth(1); this.crates[index] = image; }
        if (image.texture.key !== key) image.setTexture(key);
        image.setPosition(x, y).setDisplaySize(size, size * DRAWN_CRATE.h / DRAWN_CRATE.w).setVisible(true);
    }
    /**
     * Portrait: the 360×640 world scaled to fit and centred, as the former FIT canvas did. Landscape and desktop: the
     * canvas is the whole play area; the HUD is a column on the left (16 px or more), the board fills the rest and the
     * scenery runs across the whole width. Side control bands (landscape touch) stay clear of both.
     */
    private layout(): { wide: boolean; zoom: number; width: number; height: number; sides: number; hud: Area; board: Area; font: number } {
        // A scene without a sized canvas (node checks) keeps the 360×640 world.
        const scale = this.scale as Phaser.Scale.ScaleManager | undefined;
        const width = scale && Number.isFinite(scale.width) ? scale.width : 360, height = scale && Number.isFinite(scale.height) ? scale.height : 640;
        if (width <= height * 1.1) {
            const zoom = Math.min(width / 360, height / 640);
            return { wide: false, zoom, width, height, sides: 0, hud: { x: 6, y: 12, width: 348, height: 116 }, board: WORLD_BOARD, font: 14 };
        }
        const body = document.body;
        const sides = body.classList.contains('side-controls') ? parseFloat(getComputedStyle(body).getPropertyValue('--side-band')) || 0 : 0;
        const margin = 12, font = Math.max(16, Math.min(22, Math.round(height / 24)));
        const hudWidth = Math.min(360, Math.max(220, (width - 2 * sides) * .28));
        const hud = { x: sides + margin, y: margin, width: hudWidth, height: height - 2 * margin };
        // The board's rim and ground slab stand out of its cells: as much room on the right as between HUD and board.
        const left = hud.x + hud.width + margin * 2, right = width - sides - margin * 2;
        // The ground slab under the board keeps the bottom eighth.
        return { wide: true, zoom: 1, width, height, sides, hud, board: { x: left, y: margin, width: Math.max(1, right - left), height: (height - 2 * margin) * .87 }, font };
    }
    private draw(): void {
        const g = this.graphics; if (!g) return;
        const view = this.layout();
        const camera = (this.cameras as Phaser.Cameras.Scene2D.CameraManager | undefined)?.main;
        if (camera) {
            if (camera.zoom !== view.zoom) camera.setZoom(view.zoom);
            if (view.wide) camera.centerOn(view.width / 2, view.height / 2); else camera.centerOn(180, 320);
        }
        this.hero.advance(0, this.session.paused || this.selecting, this.engine.status, this.engine.specialMs > 0);
        const b = this.engine.board, s = this.engine.state;
        const world = worldOf(this.engine.level), time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : this.time.now / 1000;
        g.clear(); this.top?.clear();
        // Landscape: the stone rim (0.3 cell) stands out of the cells; the area is inset so the rim stays on screen.
        const inset = (a: Area): Area => { const u = Math.min(a.width / (b.width + .6), a.height / (b.height + .6)), r = Math.max(6, u * .3); return { x: a.x + r, y: a.y + r, width: a.width - 2 * r, height: a.height - 2 * r }; };
        const area = view.wide ? inset(view.board) : view.board;
        const { unit, ox, oy } = workshopLayout(b, area);
        let shown = 0; this.crateViews = [];
        const layer = this.scenery, sg = layer?.g;
        const size = view.wide ? `${String(view.width)}x${String(view.height)}|${String(view.sides)}` : 'world';
        if (this.sceneryKey.board !== b || this.sceneryKey.size !== size) this.sceneryKey = { board: b, size };
        if (layer && sg && layer.stale(this.sceneryKey)) {
            const h = view.hud;
            if (view.wide) workshopScenery(sg, world, b, area, view.width, view.height); else workshopScenery(sg, world, b);
            hudVeil(sg, world, h.x, h.y, h.width, h.height);
            if (view.wide) layer.commit(view.width, view.height); else layer.commit(360, 640);
        }
        const hud = this.hud, style = view.wide ? `${String(view.font)}|${String(view.hud.x)}|${String(view.hud.width)}` : 'world';
        if (hud && this.hudStyle !== style) {
            this.hudStyle = style;
            if (view.wide) hud.setFontSize(view.font).setPosition(view.hud.x + 10, view.hud.y + 10).setWordWrapWidth(view.hud.width - 20);
            else hud.setFontSize(14).setPosition(12, 20).setWordWrapWidth(null);
        }
        // Test hook: where the scene draws, in canvas pixels.
        const z = view.zoom, wx = view.wide ? 0 : (view.width - 360 * z) / 2, wy = view.wide ? 0 : (view.height - 640 * z) / 2;
        const toCanvas = (r: Area): Area => ({ x: wx + r.x * z, y: wy + r.y * z, width: r.width * z, height: r.height * z });
        this.framed = {
            zoom: z, world: view.wide ? { x: 0, y: 0, width: view.width, height: view.height } : { x: wx, y: wy, width: 360 * z, height: 640 * z },
            hud: toCanvas(view.hud), board: toCanvas({ x: ox, y: oy, width: b.width * unit, height: b.height * unit }), cell: unit * z, hudFontPx: (view.wide ? view.font : 14) * z,
        };
        const open = doorOpen(b, { player: s.player, boxes: s.boxes, colors: s.colors, filled: s.filled, broken: s.broken });
        for (let p=0; p<b.width*b.height; p++) {
            const x=ox+p%b.width*unit, y=oy+Math.floor(p/b.width)*unit, cx = x+unit/2;
            cellMarks(g, b, s, p, x, y, unit, time, open);
            const box = s.boxes.indexOf(p);
            if (box >= 0) {
                const { home, color } = boxPaint(b, s, box, p);
                if (home) { g.fillStyle(0x64e4cc, .45); g.fillRoundedRect(x+1, y+1, unit-2, unit-2, unit*.2); }
                const tone: CrateTone = crateTone(b, s, box, p);
                if (this.drawnCrate) this.crate(shown++, tone, x + unit / 2, y + unit / 2, unit * .96);
                else crate(g, x+unit*.08, y+unit*.08, unit*.84, color);
                this.crateViews.push(`${tone}/${this.drawnCrate ? 'drawn' : 'vector'}`);
            }
            if (s.player===p) {
                // The character stands a head taller than its cell so it reads on a phone.
                const size = unit * 1.55, hx = x + (unit - size) / 2, hy = y + unit - size;
                g.fillStyle(0x000000, .25); g.fillEllipse(cx, y + unit * .9, unit * .7, unit * .2);
                this.heroBounds = { x: hx, y: hy, width: size, height: size };
            }
        }
        // Drawn after every tile: the raised character overlaps its neighbours instead of hiding under them.
        for (let i = shown; i < this.crates.length; i++) this.crates[i]?.setVisible(false);
        this.hero.draw(this.top ?? g, this.heroBounds.x, this.heroBounds.y, this.heroBounds.width);
        const left = this.engine.budgetLeft(), tip = this.engine.status === 'lost' ? 'Budget épuisé : annulez ↶ ou recommencez' : workshopTip(this.engine.level);
        const text = `CAISSES · ${String(this.engine.level+1)}/30 · ${LEVELS[this.engine.level]?.name ?? ''} · SCORE ${String(s.score)}\nPAS ${String(s.moves)}${left > 0 || this.engine.status === 'lost' ? ` (reste ${String(left)})` : ''} · POUSSÉES ${String(s.pushes)}\nTIRER ${String(this.engine.specialUses)}/1${this.pulling ? ' : direction ?' : ''}\nRecords sans/avec : ${String(LEVELS[this.engine.level]?.minimumPushes ?? 0)}/${String(pullRecords[this.engine.level]?.pushes ?? 0)} poussées${this.engine.snapshot().deadlocked ? '\nCoin bloqué : annulez ↶' : `\n${tip}`}`;
        this.hud?.setText(text);
        const status = document.querySelector('#status'); if (status) status.textContent = text;
    }
}
