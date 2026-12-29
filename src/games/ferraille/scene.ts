import { preview } from './offline';
import { bombMarks, type Controls } from './bomb-marks';
import { PILOTES, reliefEdite, type Pilote } from '../../engines/ferraille/pilote';
import { fingerProof } from './finger';
import { fingerReceipts } from '../finger-receipts';
import Phaser from 'phaser';
import { ids } from '../../characters/model';
import { GameCharacter } from '../../characters/game';
import { FerraillePaint as ActionPaint } from './paint';
import { actionThemes, type FighterView } from '../../characters/arcade-art';
import { drawModule } from './modules-art';
import { enemyArt, weaponArt } from './actors-art';
import { scenery, sceneryTheme, sceneryMotion } from './scenery';
import { Aim } from './pose';
import { SceneryCache, VIEW, decorTiles, decorWidth, doorArt, platformArt, tileArt } from './world-art';
import { bossAppearance, PALETTES, backdropX } from '../../engines/ferraille/appearance';
import { Engine, LEVELS, TILE, type Input } from '../../engines/ferraille/engine';
import { Inputs, renderTouchControls, virtualJoystick, type TouchButton } from '../../shell/input';
import { PlaySession } from '../../shell/pause';
import { Progression } from '../../shell/progression';
import { browserStorage, readSave, writeSave } from '../../shell/storage';
import { renderPanels } from '../../shell/panels';
import { renderLevels } from '../../shell/levels';
import { sound } from '../../shell/services';
import { Impacts, BLAST_RADIUS, BEAM_REACH, BEAM_HALF_HEIGHT } from './impacts';
import { ARENA_ENTRY, MAX_SPAN, rangedDuel, BLEED, FIELD_HEIGHT, HUD_BAND, victoryCamera, jungleLook, portraitArena, paintedPlan, previewMs, lookLeft, ferraillePlan, fieldFrame, worldBottom, type FerraillePlan } from './plan';
import { DESTRUCTION_MS, duelControls, type Guardian } from './guardian';
import { LevelArt, paintings } from './lot';
import { Jungle } from './jungle';
import { JungleHud, weaponLabels } from './jungle-hud';

const MOBILE = '(pointer: coarse), (width < 600px)';
export const ferrailleButtons: readonly TouchButton[] = [
    // Main action last: Saut (72 px) sits under the thumb, bottom of the column or end of the row.
    { id: 'ferraille-special', label: 'Super', ariaLabel: 'Super-tir', size: 56, placement: 'right', mode: 'tap' },
    { id: 'ferraille-fire', label: 'Tir', ariaLabel: 'Tirer', size: 56, placement: 'right', mode: 'hold' },
    { id: 'ferraille-jump', label: 'Saut', ariaLabel: 'Sauter', size: 72, placement: 'right', mode: 'hold' },
];
const HUD = { x: 10, y: 8, width: 340, height: 98 };
interface Bounds { x: number; y: number; width: number; height: number }
export interface FerrailleHook {
    mode(): 'loading' | 'painted' | 'classic';
    images(): { name: string; bottom: number; sole?: number; x: number; y: number; width: number }[];
    projection(): { viewport: Bounds; worldView: Bounds; zoom: number; actor: Bounds; plates: Bounds[];
        shots: Bounds[]; door?: Bounds; ground: Bounds };
    /** Pilote chargé par ?pilote=N ou ?relief=, sinon undefined. */
    pilote(): { nom: string; base: number; rows: readonly string[] } | undefined;
    performance(): { frames: number; gameMs: number };
    layout(): {
        world: { x: number; y: number; width: number; height: number };
        hud: { x: number; y: number; width: number; height: number };
        ground: { x: number; y: number; width: number; height: number };
        hudFont: number;
        visibleWorldBottom: number;
        /** The hero's drawn box, in canvas pixels (world, HUD and ground too). */
        hero: { x: number; y: number; width: number; height: number };
    };
    advance(ms: number): void;
    hudText(): string;
    art(): ReturnType<ActionPaint['stats']>;
    bake(): { ms: number; textures: number };
    rendering(): FerrailleScene['rendering'];
    inspect(change: { heroX?: number; shield?: boolean; weapon?: Engine['state']['weapon']; ammo?: number; score?: number; bossHp?: number; bossClock?: number }): void;
    usefulArea(): { x: number; y: number; width: number; height: number };
    fingerReceipts: ReturnType<typeof fingerReceipts>;
    read(): ReturnType<Engine['snapshot']> & { fingerInput: { paused: boolean; controls: ReturnType<Engine['snapshot']>['input'] }; cumulativeScore: number; progression: string; character: ReturnType<GameCharacter['snapshot']> };
    loadLevel(index: number, seed?: number): void;
    duel(level: 5 | 10 | 15 | 20 | 25 | 30): void;
    duelFrame(): { action?: Guardian['action']; elapsed: number; ticks: number };
    scenario(name: 'finish' | 'danger' | 'showcase'): void;
    /** Feel layer: hits, kills, blasts and lives lost it reacted to, and the effects on screen. */
    impacts(): { message: string; counts: Impacts['counts']; bursts: string[]; blinking: number; shake: number; red: number };
}
declare global { interface Window { __FERRAILLE_TEST__?: FerrailleHook } }
// Zoom under which the shortest of the five fallback fighters, drawn at 128 units, falls below 56 pixels.
const FIGHTER_ZOOM = .75;

export class FerrailleScene extends Phaser.Scene {
    private engine = new Engine();
    private hero = new GameCharacter();
    private specialGraphics?: Phaser.GameObjects.Graphics;
    private progress = new Progression(readSave(browserStorage(), 'ferraille', 30), 30);
    private inputs = new Inputs();
    private selecting = false;
    private testManual = false;
    private testDuel = false;
    private testAdvancing = false;
    private art?: ActionPaint;
    private decor?: SceneryCache;
    private graphics?: Phaser.GameObjects.Graphics;
    private hudGraphics?: Phaser.GameObjects.Graphics;
    private hud?: Phaser.GameObjects.Text;
    private hurtText?: Phaser.GameObjects.Text;
    private classicAim = new Aim();
    private discovery?: Phaser.GameObjects.Text;
    private panelSignature = '';
    private keys = new Set<string>();
    private stick: number | null = null;
    private jump = false;
    private fire = false;
    private flash = 0;
    private impacts = new Impacts();
    private scoreTexts = new Map<object, Phaser.GameObjects.Text>();
    /** Logical width of the play field: the full-screen plan widens it on a wide screen (more of the level ahead). */
    private look = 0;
    private span = VIEW.width;
    private plan: FerraillePlan = ferraillePlan(VIEW.width, VIEW.height);
    private classicView?: FerraillePlan;
    private overlay?: HTMLDivElement;
    private touchInputs?: Inputs;
    private hudCam?: Phaser.Cameras.Scene2D.Camera;
    constructor(private session = new PlaySession(true)) { super('ferraille'); }
    private panels(): void {
        const signature = `${this.engine.status}|${this.progress.state}|${String(this.engine.level)}|${String(this.engine.state.score)}|${String(this.progress.total)}|${String(this.selecting)}`;
        if (signature === this.panelSignature) return;
        this.panelSignature = signature;
        renderPanels(this.engine.status, this.progress.state, this.engine.level, this.engine.state.score, this.progress.total, this.selecting);
    }
    private levelArt?: LevelArt;
    private preview = 0;
    private contextLost = false;
    private readonly first = { x: 0, y: 0, jump: false, fire: false, special: false };
    private clearFirst(): void {
        this.first.x = this.first.y = 0;
        this.first.jump = this.first.fire = this.first.special = false;
    }
    private cancelControls(): void {
        this.clearFirst();
        this.keys.clear(); this.stick = null; this.jump = this.fire = false;
    }
    private activate(): void {
        if (this.session.state === 'ready') this.session.send('start');
        if (this.session.paused || this.selecting || !(this.levelArt?.pending || this.preview > 0)) return;
        const input = this.controls();
        // A new direction replaces the previous one: never add two separate presses.
        if (input.x || input.y) { this.first.x = input.x; this.first.y = input.y; }
        this.first.jump ||= input.jump;
        this.first.fire ||= input.fire;
    }
    private finale = 0;
    private touch = false;
    private rightInset = 0;
    private controlBounds?: Controls;
    private jungle?: Jungle;
    private paintedHud?: JungleHud;
    private loadingCover?: HTMLDivElement;
    private loadingTimer?: ReturnType<typeof setTimeout>;
    private stopLoading(): void {
        clearTimeout(this.loadingTimer);
        this.overlay?.classList.remove('loading', 'pending');
        this.overlay?.replaceChildren();
    }
    private releaseArt(): void {
        if (!this.levelArt) return;
        this.preview = 0; this.finale = 0;
        this.jungle?.destroy(); this.jungle = undefined;
        this.paintedHud?.destroy(); this.paintedHud = undefined;
        this.levelArt.leave(); this.levelArt = undefined;
        this.stopLoading();
    }
    private fallback(): void {
        this.art ??= new ActionPaint(this, 224);
        this.decor ??= new SceneryCache(this, 0);
        this.decor.reserve(this.span);
    }
    private loadArt(index: number): void {
        this.releaseArt();
        if (typeof Image === 'undefined' || typeof this.textures.addAtlas !== 'function' || !this.overlay || !this.hudCam) {
            this.fallback();
            return;
        }
        this.art?.destroy(); this.art = undefined;
        this.decor?.destroy(); this.decor = undefined;
        const loader = this.levelArt = new LevelArt(this.textures, () => {
            // The fallback bakes stay until verified paintings replace them.
            SceneryCache.release(this.textures);
            ActionPaint.release(this.textures);
        });
        const overlay = this.overlay;
        const cover = this.loadingCover ??= document.createElement('div');
        cover.className = 'ferraille-loading-cover';
        cover.dataset.theme = LEVELS[index]?.theme ?? 'factory';
        cover.hidden = false;
        overlay.before(cover);
        this.cameras.main.setVisible(false);
        this.hudCam.setVisible(false);
        overlay.hidden = true;
        overlay.classList.remove('boss');
        overlay.classList.add('pending');
        const level = LEVELS[index];
        const bar = document.createElement('progress');
        bar.max = 1;
        bar.value = 0;
        bar.setAttribute('aria-label', 'Chargement');
        this.loadingTimer = setTimeout(() => {
            if (this.levelArt !== loader || !loader.pending) return;
            const runner = document.createElement('span');
            runner.className = 'painted-runner';
            void preview('vignette.webp').then(src => { runner.style.backgroundImage = 'url(' + src + ')'; })
                .catch(() => { /* The progress bar remains visible. */ });
            runner.style.backgroundPositionY = String(ids.indexOf(this.hero.id) * 100 / 7) + '%';
            const title = document.createElement('strong');
            title.textContent = level?.name ?? 'Ferraille';
            overlay.replaceChildren(runner, bar, title, 'Chargement…');
            overlay.classList.add('loading');
            overlay.hidden = false;
        }, 300);
        void loader.enter(index, this.hero.id, fraction => { bar.value = fraction; }).then(() => {
            if (this.levelArt !== loader || !this.overlay || !this.hudCam) return;
            this.stopLoading();
            this.preview = previewMs(this.engine.state);
            if (loader.lot) {
                this.hurtText?.setVisible(false);
                for (const text of this.scoreTexts.values()) text.destroy();
                this.scoreTexts.clear();
                this.specialGraphics?.clear();
                this.jungle = new Jungle(this, loader.lot, this.hudCam);
                this.paintedHud = new JungleHud(loader.lot, this.overlay, this.jungle.friend + '-tete');
            } else this.fallback();
            this.cameras.main.setVisible(true);
            this.measure(); this.draw();
            // The canvas still holds the previous frame until Phaser renders the new scene.
            this.events.once('render', () => {
                if (this.levelArt === loader) cover.hidden = true;
            });
        });
    }
    private pilote?: Pilote;
    private start(index: number, seed?: number, fresh = false): void {
        if (this.pilote) this.engine.terrain = index === this.pilote.base ? { rows: this.pilote.rows } : undefined;
        this.flash = 0;
        this.testDuel = false;
        this.testManual = false; this.progress.start(index, fresh); this.engine.loadLevel(index, seed); this.impacts.reset(this.engine.state); this.selecting = false;
        this.look = 0;
        this.clearFirst();
        this.loadArt(index);
        if (this.overlay) this.measure();
        this.keys.clear(); this.stick = null; this.jump = this.fire = false; this.panels(); this.draw();
    }
    private special(): void {
        this.activate();
        if (this.contextLost || this.session.paused || this.selecting) return;
        if (this.levelArt?.pending || this.preview > 0) { this.first.special = true; return; }
        if (this.engine.special()) {
            const h = this.engine.state.hero;
            this.impacts.superShot(h.x + h.w / 2, h.y + h.h / 2, this.engine.state.facing);
            sound.playEffect('super'); this.draw();
        }
    }
    private bindTouch(): void {
        const inputs = this.touchInputs = new Inputs();
        renderTouchControls(inputs, ferrailleButtons, (id, held) => { if (id === 'ferraille-special') { if (held) this.special(); return; } if (id === 'ferraille-jump') this.jump = held; else this.fire = held; if (held) this.activate(); });
        const slot = document.querySelector<HTMLElement>('#touch-controls .left');
        if (slot) virtualJoystick(inputs, slot, direction => { this.stick = direction; if (direction !== null) this.activate(); }, 120);
    }
    create(): void {
        const receipts = fingerReceipts(this.inputs);
        const renderer = (this.game as Partial<Phaser.Game>).renderer;
        const lost = (): void => { this.cancelControls(); this.contextLost = true; this.session.send('hide'); };
        const restored = (): void => { this.contextLost = false; this.session.send('hide'); this.draw(); };
        renderer?.on('losewebgl', lost);
        renderer?.on('restorewebgl', restored);
        this.inputs.cleanup(() => {
            renderer?.off('losewebgl', lost);
            renderer?.off('restorewebgl', restored);
        });
        this.specialGraphics = this.add.graphics().setDepth(4);
        document.body.classList.add('ferraille');
        const cleanup = (): void => {
            if (typeof this.events.off === 'function') {
                this.events.off('shutdown', cleanup);
                this.events.off('destroy', cleanup);
            }
            this.releaseArt();
            this.touchInputs?.dispose();
            this.touchInputs = undefined;
            this.loadingCover?.remove();
            this.overlay?.remove();
            this.inputs.dispose();
            this.inputs = new Inputs();
            this.art?.destroy();
            this.art = undefined;
            this.decor?.destroy();
            this.decor = undefined;
            document.body.classList.remove('ferraille');
            delete window.__FERRAILLE_TEST__;
            sound.stop();
        };
        this.events.once('shutdown', cleanup); this.events.once('destroy', cleanup);
        this.graphics = this.add.graphics();
        this.hudGraphics = this.add.graphics();
        this.discovery = this.add.text(HUD.x + 12, HUD.y + 68, '', { fontFamily: 'system-ui', fontSize: '10px', color: '#a6cccf' });
        this.hud = this.add.text(14, 16, '', { fontFamily: 'system-ui', fontSize: '12px', color: '#e5f3ff', lineSpacing: 6 }).setDepth(5);
        const codes = ['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD', 'ArrowUp', 'KeyW', 'ArrowDown', 'KeyS', 'Space', 'KeyZ', 'KeyX', 'KeyJ'];
        this.inputs.on(document, 'keydown', event => { const e = event as KeyboardEvent; if (e.code === 'KeyC' && !e.repeat) this.special(); if (!codes.includes(e.code)) return; e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); this.activate(); });
        this.inputs.on(document, 'keyup', event => { this.keys.delete((event as KeyboardEvent).code); });
        this.inputs.on(window, 'blur', () => { this.cancelControls(); });
        const choose = (): void => {
            this.selecting = !this.selecting;
            renderLevels(LEVELS, this.progress.save, index => { this.start(index, undefined, true); });
            if (this.selecting) {
                const icons: HTMLElement[] = [];
                const themes = { factory: 0, desert: 1, jungle: 2, night: 3 };
                document.querySelectorAll<HTMLButtonElement>('#level-list button').forEach((button, index) => {
                    const level = paintings[index];
                    if (!level) return;
                    const cell = level.guardian ? 4 + Math.floor(index / 5) : themes[level.theme];
                    const icon = document.createElement('span');
                    icon.style.cssText = 'display:inline-block;vertical-align:middle;width:32px;height:24px;background-size:320px 24px;background-position:' + String(-32 * cell) + 'px 0';
                    icons.push(icon);
                    button.prepend(icon);
                });
                void preview('niveaux.webp').then(src => {
                    for (const icon of icons) icon.style.backgroundImage = 'url(' + src + ')';
                }).catch(() => { /* The numbered buttons work without icons. */ });
            }
            this.panels();
        };
        for (const id of ['levels', 'result-levels', 'close-levels']) this.inputs.on(document.querySelector(`#${id}`), 'click', choose);
        this.inputs.on(document.querySelector('#next-level'), 'click', () => { if (this.progress.state === 'won') this.start(this.engine.level + 1); });
        const retry = (): void => {
            this.flash = 0;
            if (this.jungle) { this.preview = previewMs(this.engine.state); this.look = this.finale = 0; this.jungle.reset(); }
            this.testDuel = false;
            this.clearFirst();
            this.progress.retry();
            this.engine.loadLevel(this.engine.level, this.engine.seed);
            if (this.levelArt && !this.levelArt.pending && !this.jungle) this.loadArt(this.engine.level);
            this.impacts.reset(this.engine.state);
            this.panels(); this.draw();
        };
        for (const id of ['retry-level', 'replay-level', 'restart']) this.inputs.on(document.querySelector(`#${id}`), 'click', retry);
        this.game.canvas.setAttribute('aria-label', 'Ferraille : aventurier dans les ateliers suspendus');
        if (new URLSearchParams(location.search).get('test') === '1') window.__FERRAILLE_TEST__ = {
            ...fingerProof,
            mode: () => this.levelArt?.pending ? 'loading' : this.jungle ? 'painted' : 'classic',
            images: () => this.jungle?.images() ?? [],
            advance: ms => { this.advanceTest(ms); },
            layout: () => this.layout(),
            projection: () => this.projection(),
            art: () => {
                if (this.art) return this.art.stats();
                const character = this.hero.id;
                return { character, ...actionThemes[character], textures: this.levelArt?.lot?.pages.length ?? 0,
                    ...this.jungle?.stats() ?? { capacity: 0, used: 0, visible: [] } };
            },
            bake: () => ({ ms: this.decor?.bakeMs ?? 0, textures: this.decor?.baked ?? 0 }),
            hudText: () => (this.plan.overlay || this.jungle ? this.overlay?.textContent : this.hud?.text) ?? '',
            pilote: () => this.pilote ? { nom: this.pilote.nom, base: this.pilote.base, rows: [...this.pilote.rows] } : undefined,
            rendering: () => structuredClone(this.rendering),
            inspect: change => {
                const s = this.engine.state;
                if (change.heroX !== undefined) s.hero.x = change.heroX;
                if (change.shield !== undefined) s.shield = change.shield;
                if (change.weapon !== undefined) s.weapon = change.weapon;
                if (change.ammo !== undefined) s.ammo = change.ammo;
                if (change.score !== undefined) s.score = change.score;
                if (s.boss) {
                    if (change.bossHp !== undefined) { s.boss.hp = change.bossHp; s.boss.phase = s.boss.hp <= s.boss.maxHp / 3 ? 3 : s.boss.hp <= s.boss.maxHp * 2 / 3 ? 2 : 1; }
                    if (change.bossClock !== undefined) { s.boss.clock = change.bossClock; s.boss.exposed = s.boss.clock % 2400 >= 1200; }
                }
                this.draw();
            },
            usefulArea: () => ({ x: 0, y: 0, width: this.plan.width, height: this.plan.height }),
            performance: () => ({ frames: this.game.loop.frame, gameMs: this.engine.state.ticks * 1000 / 60 }),
            fingerReceipts: receipts,
            read: () => ({ fingerInput: { paused: this.session.paused, controls: { ...this.controls() } }, character: this.hero.snapshot(), ...this.engine.snapshot(), cumulativeScore: this.progress.total, progression: this.progress.state }),
            loadLevel: (index, seed) => { this.start(index, seed, true); },
            impacts: () => ({ message: this.impacts.message, counts: { ...this.impacts.counts }, bursts: this.impacts.bursts.map(b => b.kind), blinking: this.impacts.blink.size, shake: this.impacts.shake, red: this.impacts.red }),
            duel: level => {
                if (!paintings[level - 1]?.guardian) throw new RangeError('Gardien sans peinture');
                this.start(level - 1, 28, true);
                const s = structuredClone(this.engine.state);
                if (!s.boss) throw new Error('Gardien absent');
                s.hero.x = s.boss.x - 110;
                s.enemies = [];
                s.shield = true;
                this.engine.loadState(s);
                this.impacts.reset(this.engine.state);
                this.testDuel = true;
                this.session.send('start');
            },
            duelFrame: () => ({ action: this.jungle?.guardian?.action, elapsed: this.finale, ticks: this.engine.state.ticks }),
            scenario: name => {
                if (name === 'showcase') {
                    const s = structuredClone(this.engine.state);
                    s.hero.x = s.boss ? s.boss.x - 150 : s.cages[0] ? s.cages[0].x - 70 : 300;
                    s.hero.y = 234; s.hero.vx = s.hero.vy = 0;
                    this.engine.loadState(s); this.draw(); return;
                }
                this.start(0, 460, true); const s = structuredClone(this.engine.state);
                s.enemies = []; s.bonuses = []; s.platforms = []; s.hero.x = s.door - (name === 'finish' ? 50 : 120); s.hero.y = 234;
                s.checkpoint = s.hero.x; s.checkpoints = []; s.lives = name === 'danger' ? 1 : 3;
                if (name === 'danger') { for (let x = Math.floor((s.hero.x + 24) / TILE); x < s.columns; x++) for (let y = 16; y < 20; y++) s.tiles[y * s.columns + x] = false; }
                this.engine.loadState(s); this.draw();
            },
        };
        // Headless harnesses (scripts/validate-*.js) build Ferraille without cameras: they keep the 360 × 640 plan.
        if (typeof (this as { cameras?: { add?: unknown } }).cameras?.add === 'function') {
            this.overlay = document.createElement('div');
            this.overlay.id = 'ferraille-hud';
            document.querySelector('#play-area')?.append(this.overlay);
            const hudCam = this.hudCam = this.cameras.add(0, 0, 1, 1, false, 'hud');
            this.cameras.main.ignore([this.hudGraphics, this.discovery, this.hud]);
            hudCam.ignore([this.graphics, this.specialGraphics]);
            // All later objects (including replacement scenery and score labels) belong to the field.
            const fieldObject = (object: Phaser.GameObjects.GameObject): void => { hudCam.ignore(object); };
            this.events.on('addedtoscene', fieldObject);
            this.inputs.cleanup(() => { this.events.off('addedtoscene', fieldObject); });
            this.measure();
            const resized = (): void => { this.measure(); this.draw(); };
            this.scale.on('resize', resized);
            this.inputs.cleanup(() => { this.scale.off('resize', resized); });
        }
        if (!this.overlay) this.bindTouch();
        // Niveaux au relief généré (Sturgeon) : ?pilote=N ; relief retouché dans l’éditeur : ?relief=.
        const pilote = PILOTES[Number(new URLSearchParams(location.search).get('pilote')) - 1] ?? reliefEdite(new URLSearchParams(location.search).get('relief'));
        if (pilote) { this.pilote = pilote; this.engine.terrain = { rows: pilote.rows }; this.start(pilote.base, pilote.seed, true); }
        else this.loadArt(this.engine.level);
        this.scale.refresh(); this.panels(); this.draw();
    }
    /** Screen plan from the canvas size: the HUD camera shows the HUD band, the main camera the play field. */
    private measure(): void {
        const touch = matchMedia(MOBILE).matches;
        const wide = !touch || matchMedia('(orientation: landscape)').matches;
        const css = getComputedStyle(document.body);
        const inset = (edge: string): number => parseFloat(css.getPropertyValue('--ferraille-' + edge)) || 0;
        const p = ferraillePlan(this.scale.width, this.scale.height, touch, wide, { left: inset('left'), right: inset('right'), top: inset('top') }, this.engine.state.boss?.pattern === 'crossfire');
        this.touch = touch;
        this.rightInset = inset('right');
        p.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!this.touchInputs || p.width !== this.plan.width || p.height !== this.plan.height || p.overlay !== this.plan.overlay) {
            // Drop pointer captures and the joystick's active pointer as well as held keys.
            this.touchInputs?.dispose();
            this.cancelControls();
            this.bindTouch();
        }
        this.classicView = this.art && wide && this.engine.state.boss ? { ...p } : undefined;
        this.plan = p;
        if (this.overlay) {
            if (!this.levelArt?.pending) this.overlay.hidden = !wide;
            const { x, y, w } = p.hud;
            Object.assign(this.overlay.style, { left: `${String(x)}px`, top: `${String(y)}px`, maxWidth: `${String(w)}px`, fontSize: `${String(p.hudFont)}px` });
        }
        this.paintedHud?.layout(p);
        this.controlBounds = undefined;
        if (touch && wide) {
            const left = document.querySelector('#touch-controls .joystick')?.getBoundingClientRect();
            const right = document.querySelector('#touch-controls .right')?.getBoundingClientRect();
            this.controlBounds = {
                left: left?.right || Math.max(16, inset('left')) + 120,
                leftTop: left?.top || p.height - 136,
                right: right?.left || p.width - Math.max(16, this.rightInset) - 72,
                rightTop: right?.top || p.height - 216,
            };
        }
        if (this.jungle && wide) {
            this.look = jungleLook(0, this.engine.state, 0, true);
            paintedPlan(p, touch, this.rightInset, this.engine.state, window.devicePixelRatio || 1, this.controlBounds);
        }
        this.hudCam?.setVisible(!wide && !this.jungle && !this.levelArt?.pending);
        this.hud?.setVisible(!wide && !this.jungle); this.discovery?.setVisible(!wide && !this.jungle);
        this.span = p.span;
        this.decor?.reserve(p.span);
        this.hudCam?.setViewport(p.hud.x, p.hud.y, p.hud.w, p.hud.h).setZoom(p.hudZoom).centerOn(HUD_BAND.width / 2, HUD_BAND.height / 2);
        this.cameras.main.setViewport(p.field.x, p.field.y, p.field.w, p.field.h).setZoom(p.zoom);
        this.placeField(0, 0);
    }
    /** Centres the field camera on the field, moved by the shake offset. Headless harnesses have no cameras. */
    private placeField(dx: number, dy: number): void {
        const camera = (this as { cameras?: { main?: { centerOn?: (x: number, y: number) => unknown } } }).cameras?.main;
        camera?.centerOn?.(this.span / 2 + dx, VIEW.worldTop + FIELD_HEIGHT / 2 + dy);
    }
    private readonly held: Input = { x: 0, y: 0, fire: false, jump: false };
    private pressed(a: string, b: string): boolean { return this.keys.has(a) || this.keys.has(b); }
    private controls(): Input {
        if (this.testDuel && this.engine.state.boss) return duelControls(this.engine.state.boss, this.engine.state.hero.x);
        const angle = this.stick === null ? null : this.stick * Math.PI / 4;
        const held = this.held;
        held.x = angle === null ? Number(this.pressed('ArrowRight', 'KeyD')) - Number(this.pressed('ArrowLeft', 'KeyA')) : Math.round(Math.cos(angle));
        held.y = angle === null ? Number(this.pressed('ArrowDown', 'KeyS')) - Number(this.pressed('ArrowUp', 'KeyW')) : Math.round(Math.sin(angle));
        held.jump = this.jump || this.pressed('Space', 'KeyZ');
        held.fire = this.fire || this.pressed('KeyX', 'KeyJ');
        return held;
    }
    private advanceTest(ms: number): void {
        if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Temps invalide');
        this.testManual = true;
        this.testAdvancing = true;
        try {
            if (!this.session.paused && !this.selecting) {
                const step = 1000 / 60;
                for (let i = 0; i < Math.ceil(ms / step); i++) {
                    const delta = Math.min(step, ms - i * step);
                    this.tick(delta);
                }
            }
        } finally {
            this.testAdvancing = false;
            this.tick(0);
        }
    }
    update(_time: number, delta: number): void {
        this.tick(this.testManual ? 0 : delta);
    }
    private tick(delta: number): void {
        if (this.levelArt?.pending || this.contextLost) return;
        if (this.preview > 0 && delta > 0 && !this.selecting) {
            // The step that ends the preview gives its remainder to the engine.
            const left = delta - this.preview;
            this.preview = Math.max(0, -left);
            if (left <= 0) return;
            delta = left;
        }
        this.hero.advance(delta, this.session.paused, this.engine.status, false);
        if (!this.selecting && !this.session.paused) {
            const input = this.controls(), first = this.first;
            const { ticks, lives } = this.engine.state;
            if (delta > 0) {
                if (first.special) { first.special = false; this.special(); }
                if (!input.x && !input.y) { input.x = first.x; input.y = first.y; }
                input.jump ||= first.jump;
                input.fire ||= first.fire;
            }
            this.engine.input(input); this.engine.step(delta);
            if (this.engine.state.ticks !== ticks) this.clearFirst();
            if (this.engine.events.length) for (const event of new Set(this.engine.events)) { sound.playEffect(event); if (['bonus', 'checkpoint'].includes(event)) this.flash = 1; }
            this.impacts.observe(this.engine.state, this.engine.events, this.engine.hurt);
            if (this.impacts.sounds.length) for (const effect of new Set(this.impacts.sounds)) sound.playEffect(effect);
            this.impacts.advance(delta);
            const { facing, hero } = this.engine.state;
            this.look = this.jungle && this.plan.overlay
                ? jungleLook(this.look, this.engine.state, delta, this.rendering.reducedMotion || lives !== this.engine.state.lives)
                : lookLeft(this.look, facing, hero.vx, delta, this.rendering.reducedMotion);
        }
        if (!this.testDuel && this.engine.status !== 'playing' && this.progress.state === 'playing') {
            this.progress.finish(this.engine.status, this.engine.state.score);
            writeSave(browserStorage(), this.progress.save, 'ferraille');
            sound.playEffect(this.engine.status);
        }
        if (this.jungle && this.engine.state.boss && this.engine.status === 'won' && this.finale < DESTRUCTION_MS) {
            if (!this.selecting && !this.session.paused) this.finale += delta;
            if (this.finale < DESTRUCTION_MS) { if (!this.testAdvancing) this.draw(); return; }
        }

        this.flash = Math.max(0, this.flash - delta / 300); if (!this.testAdvancing) { this.panels(); this.draw(); }
    }
    /** Sparks, scrap, grenade blasts, floating scores, red edges and shake (impacts.ts decides, this draws). */
    private drawFlash(g: Phaser.GameObjects.Graphics, reducedMotion: boolean, dx = 0, dy = 0): void {
        if (!this.flash || reducedMotion) return;
        const height = this.plan.field.h / this.plan.zoom;
        const edge = VIEW.worldTop + (FIELD_HEIGHT - height) / 2;
        g.lineStyle(3, 0xffe8ad, this.flash);
        g.strokeRoundedRect(dx + 3, edge + dy + 3, this.span - 6, height - 6, 16);
    }
    /** Red border of a lost life, over the painted scene as well as the fallback. */
    private drawHurt(g: Phaser.GameObjects.Graphics, reducedMotion: boolean, dx = 0, dy = 0): void {
        if (this.impacts.red <= 0 || reducedMotion) return;
        const height = this.plan.field.h / this.plan.zoom, a = this.impacts.red / 400;
        const edge = VIEW.worldTop + (FIELD_HEIGHT - height) / 2;
        g.lineStyle(14, 0xff2f4e, .75 * a);
        g.strokeRoundedRect(dx + 7, edge + dy + 7, this.span - 14, height - 14, 16);
        g.fillStyle(0xff2f4e, .12 * a);
        g.fillRect(dx, edge + dy, this.span, height);
    }
    private drawImpacts(g: Phaser.GameObjects.Graphics, xx: (x: number) => number, yy: (y: number) => number, reducedMotion: boolean) {
        const live = new Set<object>();
        for (const b of this.impacts.bursts) {
            const t = b.age / b.life, x = xx(b.x), y = yy(b.y);
            if (b.kind === 'spark') {
                g.lineStyle(3, 0xfff1a8, 1 - t);
                const r0 = reducedMotion ? 10 : 6 + 22 * t, r1 = r0 + 10;
                for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .4; g.lineBetween(x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r1, y + Math.sin(a) * r1); }
            } else if (b.kind === 'scrap') {
                g.fillStyle(0x6d7480, .55 * (1 - t)); g.fillCircle(x, y - (reducedMotion ? 0 : 18 * t), 18 + (reducedMotion ? 0 : 26 * t));
                g.fillStyle(0xffb35c, 1 - t); g.fillCircle(x, y, 22 * (1 - t));
                for (let i = 0; i < 10; i++) {
                    const a = i * 2.4, v = 50 + (i % 3) * 18, k = reducedMotion ? .35 : t;
                    const px = x + Math.cos(a) * v * k, py = y + Math.sin(a) * v * k + (reducedMotion ? 0 : 90 * t * t);
                    g.fillStyle(i % 2 ? 0xb7c0c8 : 0xe0904a, 1 - t * .8); g.fillRect(px - 4, py - 4, 8, 8);
                }
            } else if (b.kind === 'beam') {
                // The engine's real reach: 80 px ahead, 64 px tall; a white core inside an amber glow.
                const dir = b.facing ?? 1, len = BEAM_REACH * VIEW.scale, half = BEAM_HALF_HEIGHT * VIEW.scale, left = dir > 0 ? x : x - len;
                g.fillStyle(0xffb000, .35 * (1 - t)); g.fillRect(left, y - half, len, half * 2);
                g.fillStyle(0xfff4cf, .95 * (1 - t)); g.fillRect(left, y - half * .3, len, half * .6);
                g.lineStyle(3, 0xffffff, 1 - t); g.strokeRect(left, y - half, len, half * 2);
            } else if (b.kind === 'cause') {
                // What cost the life: a red ring where it hit.
                g.lineStyle(5, 0xff2f4e, 1 - t * .7); g.strokeCircle(x, y, (reducedMotion ? 22 : 30 - 8 * t) * VIEW.scale);
            } else if (b.kind === 'blast') {
                const r = BLAST_RADIUS * VIEW.scale;
                g.fillStyle(0xff7a2f, .45 * (1 - t)); g.fillCircle(x, y, r * (reducedMotion ? 1 : .55 + .45 * t));
                g.fillStyle(0xffe08a, .8 * (1 - t)); g.fillCircle(x, y, r * .45 * (1 - t * .5));
                g.lineStyle(4, 0xfff4cf, 1 - t); g.strokeCircle(x, y, r);
            } else {
                live.add(b);
                let text = this.scoreTexts.get(b);
                if (!text) { text = this.add.text(0, 0, b.text ?? '', { fontFamily: 'system-ui', fontSize: '20px', fontStyle: 'bold', color: '#fff1a8', stroke: '#132c3d', strokeThickness: 4 }).setOrigin(.5).setDepth(6); this.scoreTexts.set(b, text); }
                text.setPosition(x, y - (reducedMotion ? 10 : 10 + 40 * t)).setAlpha(1 - t * t);
            }
        }
        for (const [b, text] of this.scoreTexts) if (!live.has(b)) { text.destroy(); this.scoreTexts.delete(b); }
        if (this.impacts.message) {
            this.hurtText ??= this.add.text(this.span / 2, 300, '', { fontFamily: 'system-ui', fontSize: '18px', fontStyle: 'bold', color: '#ffffff', backgroundColor: '#8a1028e6', padding: { x: 10, y: 6 }, align: 'center', wordWrap: { width: 320 } }).setOrigin(.5).setDepth(7);
            this.hurtText.setX(this.span / 2).setText(this.impacts.message).setVisible(true).setAlpha(Math.min(1, this.impacts.messageLeft / 300));
        } else this.hurtText?.setVisible(false);
        this.drawFlash(g, reducedMotion);
        this.drawHurt(g, reducedMotion);
        // Headless scene harnesses (scripts/validate-*.js) build Ferraille without cameras.
        const shake = this.impacts.offset(reducedMotion);
        this.placeField(shake.x, shake.y);
        return shake;
    }
    rendering: { palette: number[]; layers: { factor: number; x: number }[]; camera: number; boss: ReturnType<typeof bossAppearance> | null; reducedMotion: boolean } = { palette: [], layers: [], camera: 0, boss: null, reducedMotion: false };
    private readonly view = { camera: 0, top: 0 };
    private framing(state = this.engine.state, plan = this.plan, view = this.view) {
        const { hero, columns } = state;
        const duel = state.boss && this.overlay;
        if ((this.jungle || duel) && !plan.overlay) return portraitArena(plan, state, window.devicePixelRatio || 1, view, Boolean(this.jungle));
        // Keep the vector fighter clear of the wider text panel. Extend only
        // the right side, preserving the original screen anchor during a pan.
        const base = this.classicView, b = state.boss;
        if (base && b) {
            const distance = b.x - hero.x;
            const anchor = (base.anchor + this.look * (base.leftAnchor - base.anchor)) * base.zoom;
            const right = base.width - (this.touch ? Math.max(16, this.rightInset) + 72 : 0);
            const reach = Math.max(124, distance + b.w + 6) * VIEW.scale;
            const fit = (right - anchor * VIEW.scale) / reach;
            const p = plan;
            p.zoom = distance <= ARENA_ENTRY || rangedDuel(state)
                ? Math.max(base.width / MAX_SPAN, Math.min(base.zoom, fit)) : base.zoom;
            p.span = base.width / p.zoom;
            p.decorHeight = base.height / p.zoom;
            p.anchor = p.leftAnchor = anchor / p.zoom;
        }
        const top = this.jungle && plan.overlay ? paintedPlan(plan, this.touch, this.rightInset, state, window.devicePixelRatio || 1, this.controlBounds) : undefined;
        const frame = fieldFrame(plan, hero, columns * TILE, this.look, view);
        if (top !== undefined) {
            frame.top = top;
            if (this.engine.status === 'won') {
                const progress = state.boss && !this.rendering.reducedMotion ? Math.min(1, this.finale / DESTRUCTION_MS) : 1;
                frame.camera = victoryCamera(plan, frame.camera, hero.x + hero.w / 2, this.touch, progress);
            }
        }
        return frame;
    }
    private drawn?: { door: Bounds; ground: Bounds; shots: Bounds[] };
    private projection(): ReturnType<FerrailleHook['projection']> {
        const camera = this.cameras.main;
        const bounds = ({ x, y, width, height }: Bounds): Bounds => ({ x, y, width, height });
        const images = this.children.list.filter((item): item is Phaser.GameObjects.Image =>
            item instanceof Phaser.GameObjects.Image && item.visible && (!this.jungle || item.alpha > 0));
        if (this.jungle) {
            const { top } = this.framing(), s = this.engine.state;
            const body = images.filter(image => image.frame.name === 'tibia' || image.frame.name.endsWith('-tete'));
            if (!body.some(image => image.frame.name === 'tibia')) throw new Error('Héros absent');
            const parts = body.map(image => image.getBounds());
            const x = Math.min(...parts.map(part => part.x)), y = Math.min(...parts.map(part => part.y));
            const ground = { x: 0, y: (256 - top) * VIEW.scale + VIEW.worldTop, width: this.span, height: TILE * VIEW.scale };
            const painted = (name: string) => images.filter(image => image.frame.name === name).map(image => bounds(image.getBounds()));
            return { viewport: bounds(camera), worldView: bounds(camera.worldView), zoom: camera.zoom,
                actor: { x, y, width: Math.max(...parts.map(part => part.right)) - x, height: Math.max(...parts.map(part => part.bottom)) - y },
                plates: s.theme === 'factory' ? [...painted('u-halle'), ...painted('halle-basse')] : [...painted('ciel'), ...painted('d3-horizon'), ...painted('n3-horizon')], door: painted('porte')[0], ground,
                shots: ['missile', 'm-bombe', 'm-salve', 'm-arc', 'pilon-onde', 'faucheuse-lame', 'reacteur-plasma', 'reacteur-onde', 'reacteur-bombe'].flatMap(painted) };
        }
        const actor = images.find(image => /-(fighter|vehicles)-/.test(image.texture.key));
        if (!actor || !this.drawn) throw new Error('Sprite absent');
        const plates = images.filter(image => image.depth === -6).map(image => bounds(image.getBounds()));
        return { viewport: bounds(camera), worldView: bounds(camera.worldView), zoom: camera.zoom,
            actor: bounds(actor.getBounds()), plates, ...this.drawn };
    }
    private layout() {
        const h = this.engine.state.hero, { camera, top } = this.framing();
        const groundTop = Math.max(VIEW.worldTop, Math.min(VIEW.height, (16 * TILE - top) * VIEW.scale + VIEW.worldTop));
        const groundBottom = Math.max(groundTop, Math.min(VIEW.height, (20 * TILE - top) * VIEW.scale + VIEW.worldTop));
        // Logical field and HUD coordinates to canvas pixels, through the two cameras of the plan.
        const p = this.plan, offset = p.overlay ? (FIELD_HEIGHT - p.field.h / p.zoom) / 2 : 0;
        const shake = p.overlay ? this.impacts.offset(this.rendering.reducedMotion) : { x: 0, y: 0 };
        const f = (x: number, y: number, width: number, height: number) => ({ x: p.field.x + x * p.zoom, y: p.field.y + (y - VIEW.worldTop - offset) * p.zoom, width: width * p.zoom, height: height * p.zoom });
        const vertical = this.jungle ? p.vertical ?? VIEW.scale : VIEW.scale;
        const fall = { ...p };
        const threshold = this.framing({ ...this.engine.state, hero: { ...h, y: 340, h: 22 } }, fall, { camera: 0, top: 0 });
        const hz = p.hudZoom, field = f(0, VIEW.worldTop, this.span, FIELD_HEIGHT);
        const start = Math.max(groundTop, VIEW.worldTop + offset), end = Math.min(groundBottom, VIEW.height - offset);
        return {
            world: p.overlay ? { x: 0, y: 0, width: p.width, height: p.height } : field,
            hudFont: this.overlay && p.overlay ? parseFloat(getComputedStyle(this.overlay).fontSize) : p.hudFont,
            hud: p.overlay ? { x: p.hud.x, y: p.hud.y, width: this.overlay?.offsetWidth ?? p.hud.w, height: this.overlay?.offsetHeight ?? p.hud.h } : { x: p.hud.x + HUD.x * hz, y: p.hud.y + HUD.y * hz, width: HUD.width * hz, height: HUD.height * hz },
            ground: f(0, start, this.span, Math.max(0, end - start)),
            // Camera reach at the physical fall threshold, including the standing body.
            visibleWorldBottom: worldBottom(fall, threshold.top, this.jungle ? fall.vertical : VIEW.scale),
            hero: f((h.x - camera) * VIEW.scale - shake.x, (256 - top) * VIEW.scale + (h.y - 256) * vertical + VIEW.worldTop - shake.y, h.w * VIEW.scale, h.h * vertical),
        };
    }
    private draw(): void {
        const g = this.graphics; if (!g) return;
        if (this.levelArt?.pending) return;
        const s = this.engine.state, h = s.hero;
        this.plan.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const { camera, top } = this.framing();
        const span = this.span = this.plan.span;
        if (this.overlay) this.cameras.main.setZoom(this.plan.zoom);
        const reducedMotion = this.plan.reducedMotion;
        this.art?.begin();
        if (this.jungle && this.paintedHud) {
            this.rendering.camera = camera;
            this.rendering.palette = PALETTES[s.theme];
            this.rendering.reducedMotion = reducedMotion;
            this.specialGraphics?.clear();
            this.rendering.boss = null;
            this.rendering.layers.length = 0;
            g.clear();
            const shake = this.impacts.offset(reducedMotion);
            this.placeField(shake.x, shake.y);
            this.jungle.draw(s, this.plan, camera, top, window.devicePixelRatio || 1, reducedMotion, this.engine.status === 'won', this.impacts, g, this.finale, this.specialGraphics);
            if (this.specialGraphics) bombMarks(this.specialGraphics, s.shots, this.plan, camera, top, shake, this.controlBounds);
            this.drawFlash(this.specialGraphics ?? g, reducedMotion, shake.x, shake.y);
            this.drawHurt(this.specialGraphics ?? g, reducedMotion, shake.x, shake.y);
            const outside = Boolean(s.boss && (s.boss.x + s.boss.w / 2 > camera + span / VIEW.scale ||
                (this.plan.overlay && s.boss.x - h.x >= ARENA_ENTRY && !rangedDuel(s))));
            this.paintedHud.draw(s, this.impacts.message, outside);
            this.hero.advance(0, this.session.paused, this.engine.status, (s.specialTicks ?? 0) > 0);
            this.updateStatus();
            return;
        }
        const xx = (x: number): number => (x - camera) * VIEW.scale, yy = (y: number): number => (y - top) * VIEW.scale + VIEW.worldTop;
        this.decor?.reserve(span);
        const palette = PALETTES[s.theme];
        this.rendering = { palette, camera, layers: [], boss: s.boss ? bossAppearance(s.boss, s.ticks, reducedMotion) : null, reducedMotion };
        // A guardian widens the portrait lens: keep the fighter at 56 CSS pixels or more.
        const build = this.plan.overlay ? 1 : Math.max(1, FIGHTER_ZOOM / this.plan.zoom);
        const stride = !reducedMotion && h.vx && s.grounded ? Math.sin(s.ticks * .55) * 3 : 0;
        if (this.art) { this.art.clock = s.ticks; this.art.firing = s.input.fire; this.art.running = Boolean(h.vx && s.grounded); this.art.reduced = reducedMotion; }
        g.clear(); if (!this.decor) { g.fillStyle(palette[0]); g.fillRoundedRect(0, 0, span, 640, 16); }
        const band = this.hudGraphics ?? g;
        this.hudGraphics?.clear();
        if (!this.plan.overlay) { band.fillStyle(0x142a3d); band.fillRoundedRect(HUD.x, HUD.y, HUD.width, HUD.height, 10); }
        for (const factor of [.15, .3, .55]) this.rendering.layers.push({ factor, x: backdropX(0, camera, factor) });
        const margin = this.plan.overlay ? BLEED : 0;
        if (this.decor) {
            this.decor.begin();
            const theme = sceneryTheme(this.engine.level, s.theme);
            // Tall fields enlarge the whole backdrop, plates and motion together, so its proportions never change.
            const scale = Math.max(1, this.plan.decorHeight / FIELD_HEIGHT), lift = (VIEW.worldTop + FIELD_HEIGHT / 2) * (1 - scale);
            const keys = this.decor.prepare(theme, this.plan.overlay, this.plan.zoom * scale, window.devicePixelRatio);
            for (const [part, key] of keys.entries()) {
                const plate = part === 0 && this.plan.overlay;
                for (const x of decorTiles(part, camera, span, margin, scale)) this.decor.draw(key, x, lift, decorWidth(part) * scale, (VIEW.height + (plate ? BLEED : 0)) * scale, -6 + part * .1);
            }
            if (scale !== 1) { g.save(); g.translateCanvas(0, lift); g.scaleCanvas(scale, scale); }
            sceneryMotion(g, this.engine.level, camera, s.ticks, reducedMotion, s.theme, this.plan.overlay ? span / scale : undefined);
            if (scale !== 1) g.restore();
        } else scenery(g, this.engine.level, camera, s.ticks, reducedMotion, s.theme);
        const first = Math.floor((camera - margin / VIEW.scale) / TILE);
        const last = first + Math.ceil((span + 2 * margin) / (TILE * VIEW.scale)) + 1;
        for (let x = first; x < last; x++) {
            const outside = x < 0 || x >= s.columns;
            if (outside && !this.plan.overlay) continue;
            // Continue solid columns below the authored map on tall windows, leaving pits open.
            if (this.plan.overlay && (outside || s.tiles[19 * s.columns + x])) {
                const bottom = VIEW.height + (this.plan.decorHeight - FIELD_HEIGHT) / 2 + margin;
                for (let y = 20; yy(y * TILE) < bottom; y++) tileArt(g, palette, xx(x * TILE), yy(y * TILE), TILE * VIEW.scale, false);
            }
            for (let y = outside ? 16 : 0; y < 20; y++) {
                if (outside || s.tiles[y * s.columns + x]) tileArt(g, palette, xx(x * TILE), yy(y * TILE), TILE * VIEW.scale, y === 16 || !outside && !s.tiles[(y - 1) * s.columns + x]);
            }
        }
        for (const m of s.modules ?? []) {
            if (m.x + m.w < camera || m.x > camera + span / VIEW.scale + 142) continue;
            const platform = m.kind === 'lift' || m.kind === 'chain' ? s.platforms.find(p => p.originX === m.x - 32) : undefined;
            drawModule(g, platform ? { ...m, x: platform.x, y: platform.y, w: platform.w } : m, xx, yy, VIEW.scale, s.ticks, reducedMotion);
        }

        for (const p of s.platforms) {
            if (p.originY !== undefined || s.modules?.some(m => m.kind === 'chain' && p.originX === m.x - 32)) { g.lineStyle(2, 0xd4bd87, .6); for (const dx of [6, p.w - 6]) { g.lineBetween(xx(p.x + dx), yy(70), xx(p.x + dx), yy(p.y)); for (let j = 90; j < p.y; j += 14) g.strokeCircle(xx(p.x + dx), yy(j), 2); } }
            platformArt(g, xx(p.x), yy(p.y), p.w * VIEW.scale);
        }
        for (const x of s.checkpoints) if (Math.abs(x - camera) < span / VIEW.scale + 122) { g.lineStyle(2, 0x74f1c7); g.lineBetween(xx(x), yy(220), xx(x), yy(256)); g.fillStyle(x <= s.checkpoint ? 0x74f1c7 : 0x61768d); g.fillTriangle(xx(x), yy(220), xx(x + 14), yy(226), xx(x), yy(232)); }
        for (const b of s.bonuses) {
            const x = xx(b.x), y = yy(b.y);
            g.fillStyle(b.kind === 'flame' ? 0xffa45c : b.kind === 'bounce' ? 0x8bbfff : b.kind === 'grenade' ? 0xa4dc76 : b.kind === 'fan' ? 0xffc66e : b.kind === 'burst' ? 0xf688b1 : 0x74f1c7);
            g.fillRoundedRect(x, y, 24, 36, 4); g.lineStyle(2, 0x132c3d); g.strokeRect(x + 6, y + 7, 12, 20);
            g.fillStyle(0x132c3d);
            if (b.kind === 'flame') g.fillTriangle(x + 8, y + 24, x + 12, y + 9, x + 17, y + 24);
            else if (b.kind === 'grenade') { g.fillCircle(x + 12, y + 20, 5); g.fillRect(x + 11, y + 10, 3, 6); }
            else if (b.kind === 'bounce') { g.lineBetween(x + 8, y + 10, x + 16, y + 18); g.lineBetween(x + 16, y + 18, x + 8, y + 26); }
        }
        const doorX = xx(s.boss && s.boss.h > 36 ? Math.max(s.door, s.boss.x + s.boss.w + 14) : s.door), doorY = yy(216);
        doorArt(g, doorX, doorY, VIEW.scale);
        if (window.__FERRAILLE_TEST__) this.drawn = {
            door: { x: doorX, y: doorY, width: 28, height: 60 },
            ground: { x: 0, y: yy(16 * TILE), width: span, height: TILE * VIEW.scale }, shots: [],
        };
        for (const cage of s.cages) {
            const x = xx(cage.x), y = yy(cage.y);
            g.fillStyle(cage.rescued ? 0x74f1c7 : 0xffde93); g.fillCircle(x + 16, y + 18, 7);
            if (!cage.rescued) { g.lineStyle(2, 0xa6cccf); g.strokeRect(x, y, 34, 44); for (let bar = 1; bar < 4; bar++) g.lineBetween(x + bar * 8, y, x + bar * 8, y + 44); }
        }
        if (s.vehicle) this.art?.craft('vehicles', s.facing < 0 ? 'gauche' : 'droite', xx(h.x + h.w / 2), yy(h.y + h.h) - 45, 148, 126);
        for (const e of s.enemies) {
            if (e.x + e.w < camera || e.x > camera + span / VIEW.scale) continue;
            const x = xx(e.x) - 10, y = yy(e.y) - 10;
            enemyArt(g, e.kind, x, y);
            const blink = this.impacts.blink.get(e);
            if (blink) { g.fillStyle(0xffffff, .7 * blink / 80); g.fillRoundedRect(xx(e.x) - 4, yy(e.y) - 4, e.w * VIEW.scale + 8, e.h * VIEW.scale + 8, 8); }
        }
        const b = s.boss;
        const appearance = this.rendering.boss;
        if (b && appearance) {
            // Normalise the vector fallback to the same contact box if the atlas failed.
            let left = 0, topEdge = 0, sx = 1, sy = 1;
            if (b.h > 36) {
                left = Math.min(...appearance.parts.map(part => part.x));
                topEdge = Math.min(...appearance.parts.map(part => part.y));
                sx = b.w / (Math.max(...appearance.parts.map(part => part.x + part.w)) - left);
                sy = b.h / (Math.max(...appearance.parts.map(part => part.y + part.h)) - topEdge);
            }
            for (const [index, part] of appearance.parts.entries()) {
                g.fillStyle(appearance.colors[index % 2] ?? 0xffffff);
                const x = xx(b.x + (part.x - left) * sx), y = yy(b.y + (part.y - topEdge) * sy);
                const w = part.w * VIEW.scale * sx, h = part.h * VIEW.scale * sy;
                if (part.shape === 'ellipse') g.fillEllipse(x + w / 2, y + h / 2, w, h);
                else if (part.shape === 'triangle') g.fillTriangle(x, y + h, x + w / 2, y, x + w, y + h);
                else g.fillRect(x, y, w, h);
            }
            const core = appearance.core, x = xx(b.x + core.x * b.w / 30), y = yy(b.y + core.y * b.h / 36);
            g.fillStyle(0x101e30); g.fillCircle(x, y, 14);
            g.lineStyle(2, core.color); g.strokeCircle(x, y, 14);
            g.fillStyle(core.color, core.alpha); g.fillCircle(x, y, core.radius * VIEW.scale);
            if (!core.exposed) { g.lineStyle(3, appearance.colors[1] ?? 0xffffff); g.lineBetween(x - 10, y - 10, x + 10, y + 10); g.lineBetween(x + 10, y - 10, x - 10, y + 10); }
            if (!this.plan.overlay) {
                band.fillStyle(0x3e405a); band.fillRect(HUD.x + 6, HUD.y + 86, HUD.width - 12, 8);
                band.fillStyle(appearance.colors[0] ?? 0xffffff); band.fillRect(HUD.x + 6, HUD.y + 86, (HUD.width - 12) * b.hp / b.maxHp, 8);
            }
        }
        for (const p of s.shots) {
            if (p.friendly) this.art?.projectile(xx(p.x) + 3, yy(p.y) + 3, p.vx, p.vy, p.kind === 'flame' ? 28 : p.kind === 'grenade' ? 24 : 17, p.kind === 'grenade' || p.kind === 'bounce' ? this.art.id === 'pandaroux' ? 'feuille' : this.art.id === 'singe' ? 'banane' : this.art.theme.special : false, reducedMotion);
            else if (p.kind === 'bomb') {
                const x = xx(p.x + p.w / 2), y = yy(p.y + p.h / 2);
                this.drawn?.shots.push({ x: x - 13, y: y - 13, width: 26, height: 26 });
                g.lineStyle(3, 0xffdf83, .8);
                g.strokeCircle(x, y, 11);
                g.fillStyle(0x302135); g.fillCircle(x, y, 8);
                g.fillStyle(0xff537b); g.fillCircle(x, y, p.w * VIEW.scale / 2);
                g.fillStyle(0xfff1cb); g.fillCircle(x - 1, y - 1, 2);
            } else {
                const x = xx(p.x) + 3, y = yy(p.y) + 3;
                this.drawn?.shots.push({ x: x - 7, y: y - 7, width: 14, height: 14 });
                g.fillStyle(0x302135); g.fillCircle(x, y, 7); g.fillStyle(0xff537b); g.fillCircle(xx(p.x) + 3, yy(p.y) + 3, 5); g.fillStyle(0xfff1cb); g.fillCircle(xx(p.x) + 2, yy(p.y) + 2, 2); }
        }
        if (!s.vehicle && (reducedMotion || !(s.grace > 0 && s.ticks % 8 < 3))) {
            const view: FighterView = s.crouched ? s.facing < 0 ? 'accroupi-gauche' : 'accroupi' : !s.grounded ? s.facing < 0 ? 'saut-gauche' : 'saut' : h.vx ? s.facing < 0 ? 'gauche' : 'marche' : s.input.fire ? s.facing < 0 ? 'gauche' : 'tir' : s.input.y < 0 ? 'dos' : s.facing < 0 ? 'gauche' : 'droite';
            this.art?.fighter(view, xx(h.x + h.w / 2), yy(h.y + h.h) - 48 * build + stride, 128 * build);
            if (s.shield) { g.lineStyle(2, 0x89f8ff); g.strokeEllipse(xx(h.x + h.w / 2), yy(h.y + h.h / 2), 43, 55); }
        }
        if (!this.plan.overlay) { band.fillStyle(0x3b6070); band.fillRect(HUD.x + 12, HUD.y + 58, HUD.width - 24, 5); band.fillStyle(0x74f1c7); band.fillRect(HUD.x + 12, HUD.y + 58, (HUD.width - 24) * Math.min(1, h.x / s.door), 5); }
        const shake = this.drawImpacts(g, xx, yy, reducedMotion);
        this.specialGraphics?.clear();
        let aimX = Math.sign(s.input.x), aimY = Math.sign(s.input.y);
        if (!aimX && !aimY) aimX = s.facing;
        if ((!s.grounded || s.crouched) && aimX && aimY) aimY = 0;
        const held = this.classicAim.held(s);
        const weaponAngle = (s.specialTicks ?? 0) > 0 && !s.input.fire ? Math.atan2(0, s.facing) : held === 'grenade' ? Math.atan2(-260, (aimX || 1) * 170) : Math.atan2(aimY, aimX);
        if (!s.vehicle && this.art && this.specialGraphics) weaponArt(this.specialGraphics, this.art.id, xx(h.x + h.w / 2), yy(h.y + h.h) - 37 * build + stride, s.facing, s.input.fire, s.ticks, reducedMotion, weaponAngle);
        this.hero.advance(0, this.session.paused, this.engine.status, (s.specialTicks ?? 0) > 0);
        if ((s.specialTicks ?? 0) > 0 && this.specialGraphics) this.hero.drawEffect(this.specialGraphics, xx(h.x + h.w / 2 + s.facing * 35) - 47.5, yy(h.y + h.h / 2) - 47.5, 95);
        if (this.specialGraphics) bombMarks(this.specialGraphics, s.shots, this.plan, camera, top, shake, this.controlBounds);
        const config = LEVELS[this.engine.level];
        const discovery = s.ticks < 120 && config ? config.discovery : 'CAP SUR LA PORTE · GARDEZ VOTRE ÉLAN';
        const name = config?.name ?? 'Ferraille';
        const wide = this.plan.overlay;
        const ammo = String(s.ammo).padEnd(wide ? 3 : 0, '\u2007');
        const weapon = weaponLabels[s.weapon];
        const charge = (s.specialCooldown ?? 0) > 0 ? `${String(Math.ceil((s.specialCooldown ?? 0) / 60))}s` : 'PRÊT';
        const extra = wide ? '\n' : ' · ';
        const details = b ? `\n${appearance?.name ?? ''} · P${String(b.phase)} ${b.exposed ? 'OUVERT' : 'BLINDÉ'}`
            : s.vehicle ? extra + 'WAGON' : s.cages.length ? `${extra}OTAGES ${String(s.rescued)}/${String(s.cages.length)}` : s.recovery ? extra + 'RESPIRATION' : '';
        const title = `${name} · ${String(this.engine.level + 1)}`;
        const shield = s.shield ? ' · BOUCLIER' : '';
        const stats = `${'◆'.repeat(s.lives)}     ${String(s.score)} pts${wide ? shield : ''}`;
        const label = `${title}${wide ? '\n' : '     '}${stats}\nSuper-tir ${charge} · ${weapon}${s.weapon !== 'single' ? ' · ' + ammo : ''}${wide ? '' : shield}${details}`;
        if (this.overlay && wide) {
            const hint = discovery.startsWith(name + ' · ') ? discovery.slice(name.length + 3) : discovery;
            const text = label + (hint ? '\n' + hint : '');
            if (this.overlay.textContent !== text) this.overlay.textContent = text;
            this.overlay.style.setProperty('--progress', String(Math.min(1, h.x / s.door)));
            this.overlay.classList.toggle('boss', Boolean(b));
            if (b) this.overlay.style.setProperty('--health', String(b.hp / b.maxHp));
        } else {
            this.discovery?.setText(discovery);
            this.hud?.setText(label);
        }
        this.updateStatus();
    }
    private updateStatus(): void {
        const s = this.engine.state;
        // One persistent label; graphics and camera remain independent of DOM panels.
        const status = document.querySelector('#status');
        const label = `Score : ${String(s.score)} · Vies : ${String(s.lives)} · ${this.engine.status === 'playing' ? 'En jeu' : this.engine.status === 'won' ? 'Victoire' : 'Défaite'}`;
        if (status && status.textContent !== label) status.textContent = label;
    }
}
