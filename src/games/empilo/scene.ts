import { fingerProof } from './finger';
import { fingerReceipts } from '../finger-receipts';
import Phaser from 'phaser';
import { GameCharacter } from '../../characters/game';
import { Engine, LEVELS, SHAPES, BOMB, TILE, stratum, emptyBoard, type Action, type Cell } from '../../engines/empilo/engine';
import { empiloReplay } from '../../engines/empilo/replay';
import { dailySeed, dayKey } from '../../engines/shared/daily';
import { renderReplayPanel } from '../../shell/replay-panel';
import { readRecords, writeRecords, recordWin, recordDaily, recordEndless, type Records } from '../../shell/records';
import type { Preset, ReplayResult } from '../../shell/replay';
import { strataTip } from '../../engines/empilo/tips';
import { Inputs, renderTouchControls, type TouchButton } from '../../shell/input';
import { PlaySession } from '../../shell/pause';
import { Progression } from '../../shell/progression';
import { browserStorage, readSave, writeSave } from '../../shell/storage';
import { renderPanels } from '../../shell/panels';
import { renderLevels } from '../../shell/levels';
import { sound } from '../../shell/services';
import { worldOf, SceneryLayer, BlockPool } from '../universal/art';
import { PIECE_COLORS, RESERVE_TILE, settledColor, wellScenery } from './art';
export const empiloButtons: readonly TouchButton[] = [
    // Drag to move, tap to turn, swipe down to drop, tap the reserve tile (top right) to set aside.
    { id: 'empilo-soft', label: '↓', ariaLabel: 'Descente lente', size: 56, placement: 'right', mode: 'hold', repeatMs: 55 },
];
export interface EmpiloHook {
    performance(): { frames: number; gameMs: number };
    advance(ms: number): void;
    hudText(): string;
    usefulArea(): { x: number; y: number; width: number; height: number };
    fingerReceipts: ReturnType<typeof fingerReceipts>;
    read(): ReturnType<Engine['snapshot']> & { fingerInput: { paused: boolean; down: boolean }; cumulativeScore: number; progression: string; character: ReturnType<GameCharacter['snapshot']>; specialUses: number; specialTicks: number };
    loadLevel(index: number, seed?: number): void;
    records(): Records;
    scenario(name: 'finish' | 'blocked' | 'reserve'): void;
    /** What the last frame drew for the stratum rules (pass 402). */
    marks(): { previews: number; riseLeft: number | null; blast: { x: number; y: number; width: number } | null; belts: number };
}
declare global { interface Window { __EMPILO_TEST__?: EmpiloHook } }
export class EmpiloScene extends Phaser.Scene {
    private engine = new Engine();
    private hero = new GameCharacter();
    private storage = browserStorage();
    private progress = new Progression(readSave(this.storage, 'empilo', LEVELS.length), LEVELS.length);
    private records = readRecords(this.storage, 'empilo', this.progress.save, LEVELS.length);
    private run: { mode: 'campaign'; preset: Preset } | { mode: 'daily'; day: number } |
        { mode: 'marathon'; depth: number; total: number } = { mode: 'campaign', preset: 'normal' };
    private elapsed = 0;
    private finished = false;
    private inputs = new Inputs();
    private selecting = false;
    private testManual = false;
    private testAdvancing = false;
    private graphics?: Phaser.GameObjects.Graphics;
    /** Static scenery layer, repainted only when its key changes (level, board): software rendering stays fast. */
    private scenery?: SceneryLayer;
    /** Gem blocks baked once per colour and size, shown as reused images (no per-frame arcs). */
    private blocks?: BlockPool;
    private hud?: Phaser.GameObjects.Text;
    private flash = 0;
    private down = false;
    private labels: Phaser.GameObjects.Text[] = [];
    private lastPiece = '';
    private drawn: ReturnType<EmpiloHook['marks']> = { previews: 0, riseLeft: null, blast: null, belts: 0 };
    constructor(private session = new PlaySession(true)) { super('empilo'); }
    private panels(): void {
        const run = this.run;
        const campaign = run.mode === 'campaign';
        const total = run.mode === 'marathon' ? run.total + this.engine.state.score : campaign ? this.progress.total : this.engine.state.score;
        renderPanels(this.engine.status, campaign ? this.progress.state : 'playing', this.engine.level, this.engine.state.score, total, this.selecting);
        if (!campaign && this.engine.status !== 'playing') {
            const title = document.querySelector('#result-title');
            if (title) title.textContent = run.mode === 'daily'
                ? (this.engine.status === 'won' ? 'Défi du jour réussi' : 'Défi du jour perdu')
                : `Marathon · profondeur ${String(run.depth)}`;
        }
    }
    private loadRun(spec: { level: number; seed?: number; stratum: ReturnType<typeof stratum> }): void {
        this.testManual = false;
        this.elapsed = 0;
        this.finished = false;
        this.engine.loadLevel(spec.level, spec.seed, spec.stratum);
        this.selecting = false;
        this.panels();
    }
    private start(index: number, seed?: number, fresh = false): void {
        const preset = this.records.preset ?? 'normal';
        this.run = { mode: 'campaign', preset };
        this.progress.start(index, fresh);
        this.loadRun(empiloReplay.difficulty.tune({ level: index, seed, stratum: stratum(index) }, preset));
    }
    private startDaily(day: number): void {
        this.run = { mode: 'daily', day };
        this.loadRun(empiloReplay.daily(dailySeed('empilo', day)));
    }
    private startMarathon(depth = 1, total = 0): void {
        this.run = { mode: 'marathon', depth, total };
        this.loadRun(empiloReplay.endless.level(depth));
    }
    private finish(status: 'won' | 'lost'): void {
        this.finished = true;
        const run = this.run, engine = this.engine;
        const result: ReplayResult = { level: engine.level, score: engine.state.score, ms: this.elapsed, moves: engine.state.locked };
        const won = status === 'won';
        const stars = won ? empiloReplay.stars(result) : 0;
        sound.playEffect(status);
        if (run.mode === 'campaign') {
            this.progress.finish(status, result.score, result);
            writeSave(this.storage, this.progress.save, 'empilo');
            if (won) recordWin(this.records, result.level, { stars, value: result.score, preset: run.preset }, empiloReplay.record.better);
        } else if (run.mode === 'daily') {
            recordDaily(this.records, run.day, { stars, value: result.score, won });
        } else {
            const total = run.total + result.score;
            recordEndless(this.records, { depth: run.depth, value: total, preset: 'normal' });
            writeRecords(this.storage, 'empilo', this.records);
            if (won) this.startMarathon(run.depth + 1, total);
            return;
        }
        writeRecords(this.storage, 'empilo', this.records);
    }
    create(): void {
        const receipts = fingerReceipts(this.inputs);
        document.body.classList.add('empilo');
        const cleanup = (): void => { this.inputs.dispose(); document.querySelector('#replay-panel')?.remove(); document.body.classList.remove('empilo'); delete window.__EMPILO_TEST__; sound.stop(); };
        this.events.once('shutdown', cleanup); this.events.once('destroy', cleanup);
        this.scenery = new SceneryLayer(this, 'empilo');
        this.graphics = this.add.graphics().setDepth(1);
        this.blocks = new BlockPool(this, 0);
        for (const [x, y, text] of [[316, 28, 'SUIVANT'], [316, RESERVE_TILE.y + 4, 'RÉSERVE']] as const) this.labels.push(this.add.text(x, y, text, { fontFamily: 'system-ui', fontSize: '11px', fontStyle: 'bold', color: '#e5f3ff' }).setOrigin(.5, 0).setDepth(2));
        this.hud = this.add.text(18, 568, '', { fontFamily: 'system-ui', fontSize: '12px', color: '#e5f3ff', lineSpacing: 4 }).setDepth(2);
        const act = (action: Action): void => {
            if (this.session.state === 'ready') this.session.send('start');
            if (this.session.paused || this.selecting || this.engine.status !== 'playing') return;
            const before = this.engine.state.lines;
            if (action === 'left' || action === 'right') this.hero.move(action === 'left' ? -1 : 1);
            if (action === 'drop') this.hero.move(0, true);
            if (this.engine.input(action)) { sound.playEffect(action === 'drop' ? 'drop' : action === 'soft' ? 'soft' : action.includes('clockwise') ? 'rotate' : 'move'); this.flash = action === 'drop' ? 0.5 : 0; }
            if (this.engine.state.lines > before) { sound.playEffect('clear'); this.flash = 1; this.hero.animation = 'celebration'; this.hero.moving = 650; }
            this.landing();
            // Redraw at once: what the marks report is what the player sees right after the input.
            this.draw();
        };
        renderTouchControls(this.inputs, empiloButtons, (id, held) => { if (held) act(id.replace('empilo-', '') as Action); });
        const keys: Record<string, Action> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'soft', ArrowUp: 'clockwise', KeyX: 'clockwise', KeyW: 'clockwise', KeyZ: 'counterclockwise', KeyC: 'counterclockwise', Space: 'drop', ShiftLeft: 'special', KeyV: 'special' };
        this.inputs.on(document, 'keydown', event => {
            const e = event as KeyboardEvent, action = keys[e.code];
            if (!action || this.selecting) return;
            e.preventDefault(); if (!e.repeat || ['left', 'right', 'soft'].includes(action)) act(action);
        });
        const area = document.querySelector<HTMLElement>('#game');
        let gesture: { id: number; x: number; y: number; time: number; moved: boolean; dropped: boolean } | null = null;
        this.inputs.on(area, 'pointerdown', event => {
            const e = event as PointerEvent; if (gesture) return;
            e.preventDefault(); area?.setPointerCapture(e.pointerId); this.down = true;
            gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now(), moved: false, dropped: false };
        });
        this.inputs.on(area, 'pointermove', event => {
            const e = event as PointerEvent; if (!gesture || e.pointerId !== gesture.id || gesture.dropped) return;
            const dx = e.clientX - gesture.x;
            if (e.clientY - gesture.y >= 60 && performance.now() - gesture.time < 350) { act('drop'); gesture.dropped = true; gesture.moved = true; return; }
            const steps = Math.floor(Math.abs(dx) / 30);
            for (let i = 0; i < steps; i++) act(dx > 0 ? 'right' : 'left');
            if (steps) { gesture.x += Math.sign(dx) * steps * 30; gesture.moved = true; }
        });
        this.inputs.on(area, 'pointerup', event => {
            const e = event as PointerEvent;
            if (gesture?.id !== e.pointerId) return;
            if (!gesture.moved) act(this.onReserve(e.clientX, e.clientY) ? 'special' : 'clockwise');
            gesture = null; this.down = false;
        });
        for (const type of ['pointercancel', 'lostpointercapture']) this.inputs.on(area, type, () => { gesture = null; this.down = false; });
        const choose = (): void => {
            this.selecting = !this.selecting;
            if (this.selecting) {
                renderLevels(LEVELS, this.progress.save, index => { this.start(index, undefined, true); });
                const panel = document.querySelector('#level-select');
                if (panel) panel.scrollTop = 0;
                renderReplayPanel(empiloReplay, LEVELS, this.records, dayKey(new Date()), {
                    preset: preset => {
                        this.records.preset = preset;
                        writeRecords(this.storage, 'empilo', this.records);
                    },
                    daily: () => { this.startDaily(dayKey(new Date())); },
                    endless: () => { this.startMarathon(); },
                });
            }
            this.panels();
        };
        for (const id of ['levels', 'result-levels', 'close-levels']) this.inputs.on(document.querySelector(`#${id}`), 'click', choose);
        this.inputs.on(document.querySelector('#next-level'), 'click', () => { if (this.run.mode === 'campaign' && this.progress.state === 'won') this.start(this.engine.level + 1); });
        const retry = (): void => {
            if (this.run.mode === 'daily') this.startDaily(dayKey(new Date()));
            else if (this.run.mode === 'marathon') this.startMarathon();
            else { this.progress.retry(); this.start(this.engine.level, this.engine.seed); }
        };
        for (const id of ['retry-level', 'replay-level', 'restart']) this.inputs.on(document.querySelector(`#${id}`), 'click', retry);
        this.game.canvas.setAttribute('aria-label', 'Empilo : puits de cristaux, glisser pour déplacer, tap pour tourner');
        if (new URLSearchParams(location.search).get('test') === '1') window.__EMPILO_TEST__ = {
            ...fingerProof,
            advance: ms => { this.advanceTest(ms); },
            hudText: () => this.hud?.text ?? '',
            usefulArea: () => ({ x: 0, y: 0, width: 360, height: 640 }),
            performance: () => ({ frames: this.game.loop.frame, gameMs: this.hero.time }),
            fingerReceipts: receipts,
            read: () => ({ fingerInput: { paused: this.session.paused, down: this.down }, ...this.engine.snapshot(), character: this.hero.snapshot(), specialUses: this.engine.specialUses, specialTicks: this.engine.specialTicks, cumulativeScore: this.progress.total, progression: this.progress.state }),
            loadLevel: (index, seed) => { this.start(index, seed, true); },
            marks: () => structuredClone(this.drawn),
            records: () => structuredClone(this.records),
            scenario: name => {
                if (name !== 'finish' || this.run.mode === 'campaign') this.start(0, 456, true);
                const rules = this.engine.currentStratum;
                const board = emptyBoard();
                if (name === 'reserve') {
                    board[15] = [1, 1, 1, 0, 0, 0, 1, 1, 1];
                    const top = board[0]; if (top) top[6] = 1;
                    this.engine.loadState({ ...this.engine.state, board, reserve: 0, next: [7, 2, 3], lines: 4, active: { id: 1, cells: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }], x: 3, y: 8 } }); return;
                }
                if (name === 'finish') board[15] = [rules.objective === 'gems' ? TILE.gem : 1, 1, 1, 0, 0, 0, 1, 1, 1];
                else board[0] = [1, 1, 1, 1, 1, 1, 1, 1, 0];
                this.engine.loadState({ ...this.engine.state, board, active: { id: 0, cells: structuredClone([...(SHAPES[0] ?? [])]), x: 3, y: name === 'finish' ? 4 : 14 }, lines: name === 'finish' && rules.objective === 'lines' ? rules.goal - 1 : 0, gems: name === 'finish' && rules.objective === 'gems' ? rules.goal - 1 : 0, score: name === 'finish' ? 400 : 0 });
            },
        };
        this.start(0);
        this.scale.refresh(); this.draw();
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
    updatePaused(): void { this.tick(0); }
    update(_time: number, delta: number): void {
        this.tick(this.testManual ? 0 : delta);
    }
    private tick(delta: number): void {
        const before = this.engine.state.lines;
        if (!this.session.paused && !this.selecting && this.engine.status === 'playing') {
            this.elapsed += delta;
            this.engine.step(delta);
        }
        if (this.engine.state.lines > before) { sound.playEffect('clear'); this.flash = 1; this.hero.animation = 'celebration'; this.hero.moving = 650; }
        this.landing();
        const piece = JSON.stringify(this.engine.state.active);
        if (piece !== this.lastPiece && this.engine.state.active.y === 0) sound.playEffect('lock');
        this.lastPiece = piece;
        if (this.engine.status === 'lost' && !this.finished) this.hero.impact = 500;
        this.hero.advance(delta, this.session.paused || this.selecting, this.engine.status, this.engine.specialTicks > 0);
        if (this.engine.status !== 'playing' && !this.finished) this.finish(this.engine.status);
        this.flash = Math.max(0, this.flash - delta / 400);
        if (this.testAdvancing) return;
        this.scale.refresh(); this.panels(); this.draw();
    }
    /** Sounds and flashes for the last landing's mechanism events, once each. */
    private landing(): void {
        for (const event of this.engine.events) {
            if (event === 'bomb' || event === 'gem' || event === 'key' || event === 'rise') sound.playEffect(event);
            if (event === 'bomb' || event === 'key') this.flash = 1;
        }
        this.engine.events = [];
    }
    private crystal(c: Cell, color: number, alpha = 1, sealed = false): void {
        const g = this.graphics; if (!g) return;
        const x = 32 + c.x * 28, y = 48 + c.y * 28;
        this.blocks?.block(x - 13, y - 13, 26, color, alpha);
        if (sealed) { g.lineStyle(3, 0xffffff); g.strokeCircle(x, y, 5); }
    }
    /** A screen point on the reserve tile. */
    private onReserve(clientX: number, clientY: number): boolean {
        const r = this.game.canvas.getBoundingClientRect(), x = (clientX - r.left) * 360 / r.width, y = (clientY - r.top) * 640 / r.height, t = RESERVE_TILE;
        return x >= t.x && x <= t.x + t.width && y >= t.y && y <= t.y + t.height;
    }
    private draw(): void {
        const g = this.graphics; if (!g) return;
        const colors = PIECE_COLORS;
        const world = worldOf(this.engine.level), layer = this.scenery, sg = layer?.g;
        g.clear(); this.blocks?.begin();
        if (layer && sg && layer.stale(this.engine.level)) {
            // The well: stone frame around a dark shaft, so vivid blocks stay readable over the scenery.
            wellScenery(sg, world);
            layer.commit();
        }
        const l = this.engine.currentStratum;
        this.drawn = { previews: 0, riseLeft: null, blast: null, belts: l.conveyors.length };
        // Conveyor rows: chevrons in the gutter on the side they push towards.
        for (const belt of l.conveyors) {
            const y = 48 + belt.y * 28, x = belt.direction > 0 ? 276 : 12;
            g.fillStyle(0x5fb3ff, 0.9); g.fillTriangle(x + belt.direction * 5, y, x - belt.direction * 4, y - 7, x - belt.direction * 4, y + 7);
            g.fillStyle(0x5fb3ff, 0.08); g.fillRect(18, 34 + belt.y * 28, 252, 28);
        }
        this.engine.state.board.forEach((row, y) => { row.forEach((v, x) => {
            if (!v) return;
            if (v === TILE.gem) { this.crystal({ x, y }, 0x6fa5b4); g.fillStyle(0xff5fa2); g.fillCircle(32 + x * 28, 48 + y * 28, 6); g.fillStyle(0xffffff, 0.8); g.fillCircle(30 + x * 28, 46 + y * 28, 2); return; }
            if (v === TILE.lock) { g.fillStyle(0x7b6a52); g.fillRoundedRect(20 + x * 28, 36 + y * 28, 24, 24, 4); g.lineStyle(2, 0xffd166); g.strokeCircle(32 + x * 28, 44 + y * 28, 5); g.fillStyle(0xffd166); g.fillRect(26 + x * 28, 46 + y * 28, 12, 9); return; }
            if (v === TILE.key) { this.crystal({ x, y }, 0x6fa5b4); g.lineStyle(3, 0xffd166); g.strokeCircle(28 + x * 28, 48 + y * 28, 4); g.lineBetween(32 + x * 28, 48 + y * 28, 40 + x * 28, 48 + y * 28); g.lineBetween(38 + x * 28, 48 + y * 28, 38 + x * 28, 52 + y * 28); return; }
            // Settled crystals keep vivid world colours, varied by position like a brick wall.
            this.crystal({ x, y }, settledColor(v, x, y, world), 1, v === TILE.sealed);
        }); });
        if (l.rise) {
            const left = l.rise - ((this.engine.state.locked ?? 0) % l.rise); this.drawn.riseLeft = left;
            for (let i = 0; i < l.rise; i++) { g.fillStyle(i < left ? 0x3a5566 : 0xff8a5c); g.fillRect(18 + i * (252 / l.rise), 485, 252 / l.rise - 3, 5); }
        }
        const active = this.engine.state.active;
        const ghost = { ...active }; while (this.engine.fits({ ...ghost, y: ghost.y + 1 })) ghost.y++;
        if (this.engine.status === 'playing') {
            for (const c of ghost.cells) this.crystal({ x: c.x + ghost.x, y: c.y + ghost.y }, colors[active.id] ?? 0xffffff, 0.18);
            if (active.id === BOMB) {
                // Blast preview around the ghost, then the bomb itself.
                const blast = { x: 18 + (ghost.x - 1) * 28, y: 34 + (ghost.y - 1) * 28, width: 84 }; this.drawn.blast = blast;
                g.lineStyle(2, 0xff8a5c, 0.6); g.strokeRect(blast.x, blast.y, blast.width, blast.width);
                g.fillStyle(0x2b2b33); g.fillCircle(32 + active.x * 28, 48 + active.y * 28, 11); g.fillStyle(0xff8a5c); g.fillCircle(38 + active.x * 28, 40 + active.y * 28, 3);
            } else for (const c of active.cells) this.crystal({ x: c.x + active.x, y: c.y + active.y }, colors[active.id] ?? 0xffffff);
        }
        // Next pieces at the top right, against the well.
        this.engine.state.next.slice(0, l.preview).forEach((id, i) => {
            this.drawn.previews++;
            for (const c of SHAPES[id] ?? []) this.blocks?.block(292 + c.x * 13, 46 + i * 30 + c.y * 13, 12, colors[id] ?? 0xffffff);
        });
        // The reserve tile: touched to set the falling piece aside (once per piece).
        const tile = RESERVE_TILE, ready = this.engine.specialUses > 0 && this.engine.status === 'playing';
        g.fillStyle(0x10202f, .82); g.fillRoundedRect(tile.x, tile.y, tile.width, tile.height, 10);
        g.lineStyle(2, ready ? 0x80e9dc : 0x526174); g.strokeRoundedRect(tile.x, tile.y, tile.width, tile.height, 10);
        if (this.flash) { g.fillStyle(0xdefcff, this.flash * 0.16); g.fillRect(18, 34, 252, 448); }
        this.hero.draw(g, 274, 330, 84);
        if (this.engine.reserve !== null) for (const c of SHAPES[this.engine.reserve] ?? []) this.blocks?.block(292 + c.x * 13, tile.y + 30 + c.y * 13, 12, colors[this.engine.reserve] ?? 0xffffff);
        const s = this.engine.state, goal = l.objective === 'gems' ? `GEMMES ${String(s.gems ?? 0)}/${String(l.goal)}` : `LIGNES ${String(s.lines)}/${String(l.goal)}`;
        const timer = l.timeMs ? ` · ⏱ ${String(Math.ceil((s.timeLeft ?? 0) / 1000))} s` : '';
        const ending = this.engine.status === 'lost' ? ({ top: 'Le puits déborde !', time: 'Temps écoulé !', rise: 'La marée déborde !' })[this.engine.reason ?? 'top'] + ' On réessaie ?' : this.engine.status === 'won' ? 'Bravo, strate terminée !' : s.resets >= 15 ? 'Ancrage imminent' : strataTip(this.engine.level);
        this.blocks?.end();
        const mode = this.run.mode === 'marathon' ? `MARATHON ${String(this.run.depth)} · ` : this.run.mode === 'daily' ? 'DÉFI · ' : '';
        this.hud?.setText(`${mode}STRATE ${String(this.engine.level + 1)} · ${l.name.toUpperCase()} · ${l.gravity.toFixed(1)} c/s\n${goal}   SCORE ${String(s.score)}${timer}\nRÉSERVE ${String(this.engine.specialUses)}/1 · ${this.engine.reserve === null ? 'vide' : 'à droite'}\n${ending}`);
        const status = document.querySelector('#status'); if (status) status.textContent = `Score : ${String(this.engine.state.score)} · ${this.engine.status === 'playing' ? 'En jeu' : this.engine.status === 'won' ? 'Victoire' : 'Défaite'}`;
    }
}
