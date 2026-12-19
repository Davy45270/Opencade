import { required } from './access';
import { Random } from '../shared/random';
import { at, createTrack, difficulty, nearest, type Track } from './track';
import { physics, resolveContacts, type Input, type Kart } from './physics';
import { aiInput, aiSpeed, rival, stalled, missedCheckpoint } from './ai';
import { checkpoint, ranking, recover, unstick, Cup, KART_COUNT, pointsFor } from './race';
import { updateItems, useItem, type Crate, type Puddle } from './items';
export { LEVELS, difficulty } from './track';
export const FIXED_MS = 1000 / 60;
export class Engine {
    lapStartFrame = 0;
    lapPenaltyStartMs = 0;
    lapTimesMs: number[] = [];
    bestLapMs: number | null = null;
    lastLapDeltaMs: number | null = null;
    level = 0;
    seed = 28;
    track!: Track;
    karts: Kart[] = [];
    crates: Crate[] = [];
    puddles: Puddle[] = [];
    time = 0;
    frames = 0;
    remainder = 0;
    status: 'playing' | 'won' | 'lost' = 'playing';
    score = 0;
    /** Times the player was put back on the road this race. */
    recoveries = 0;
    cup = new Cup(this.kartCount);
    private random = new Random(28);
    private cupBefore = { races: 0, scores: Array.from({ length: this.kartCount }, () => 0) };
    private controls: Input = { steer: 0, drift: false, bonus: false };
    constructor(level = 0, seed = 28) { this.loadLevel(level, seed); }
    /** Karts on the grid: the five mascots. The six-kart historical oracles (tests) override it. */
    protected get kartCount(): number { return KART_COUNT; }
    /** The frozen historical oracles (tests) race with the tree margin they were recorded with, before Z46. */
    protected get legacyTrees(): boolean { return false; }
    /** The frozen historical oracles (tests) race against the rivals they were recorded with: one line, one speed, items used at once. */
    protected get legacyAi(): boolean { return false; }
    /** Rivals put back on the road after stopping (diagnostic, outside replayable state). */
    unsticks = 0;
    loadLevel(level: number, seed = 28, fresh = false): void {
        if (!Number.isInteger(level) || level < 0 || level > 29)
            throw new RangeError('Niveau invalide');
        const next = level === this.level + 1 && this.status !== 'playing' && level % 4 !== 0;
        if (fresh || level >= 28 || (level !== this.level && !next))
            this.cup = new Cup(this.kartCount);
        else if (level === this.level) {
            this.cup.races = this.cupBefore.races;
            this.cup.scores = [...this.cupBefore.scores];
        }
        this.cupBefore = { races: this.cup.races, scores: [...this.cup.scores] };
        this.level = level;
        this.seed = seed;
        this.random = new Random(seed);
        this.track = createTrack(level, seed, undefined, this.legacyTrees);
        this.lapStartFrame = 0;
        this.lapPenaltyStartMs = 0;
        this.lapTimesMs = [];
        this.bestLapMs = null;
        this.lastLapDeltaMs = null;
        this.time = 0;
        this.frames = 0;
        this.remainder = 0;
        this.status = 'playing';
        this.score = 0;
        this.recoveries = 0;
        this.unsticks = 0;
        this.puddles = [];
        this.controls = { steer: 0, drift: false, bonus: false };
        // On wide roads start in the pack, with two opponents to pass.
        const slots = this.legacyAi ? [] : grids[this.track.circuit.name]?.slots
            ?? (Math.min(...this.track.widths) >= 16 ? [2, 0, 1, 3, 4] : []);
        this.karts = Array.from({ length: this.kartCount }, (_, id) => {
            const { x, y, angle } = gridSlot(this.track, slots[id] ?? id, this.legacyAi);
            return { id, x, y, angle, vx: 0, vy: 0, lap: 0, gate: 1, passed: 0, driftMs: 0, boostMs: 0, jumpMs: 0, slipMs: 0, shield: false, item: null, finishMs: null, hits: 0, penaltyMs: 0, missedGates: 0, noticeMs: 0, jumpHeight: 0, slalomPassed: [] };
        });
        this.crates = [16, 40, 64, 88].map(i => ({ ...required(this.track.points[i]), cooldown: 0 }));
    }
    /** One independent 800 ms impulse per lap, including the opening lap. */
    special(id = 0): boolean {
        const k = this.karts[id];
        if (this.status !== 'playing' || !k || k.finishMs !== null || k.specialLap === k.lap) return false;
        k.specialLap = k.lap; k.specialMs = 800;
        return true;
    }
    advance(ms: number): void { this.step(ms); }
    input(input: Input): void {
        if (!Number.isFinite(input.steer) || (input.heading !== undefined && !Number.isFinite(input.heading)))
            throw new RangeError('Commande invalide');
        this.controls = { ...input, steer: Math.max(-1, Math.min(1, input.steer)), bonus: this.controls.bonus || input.bonus };
    }
    step(ms: number): void {
        if (!Number.isFinite(ms) || ms < 0 || ms > 3_600_000)
            throw new RangeError('Temps invalide');
        if (this.status !== 'playing')
            return;
        // Subtract once per call to avoid drift across long advances.
        const total = this.remainder + ms;
        const steps = Math.floor((total + 1e-8) / FIXED_MS);
        this.remainder = total - steps * FIXED_MS;
        if (Math.abs(this.remainder) < 1e-8) this.remainder = 0;
        for (let step = 0; step < steps && this.status === 'playing'; step++) {
            const active = this.legacyAi ? this.karts : this.karts.filter(k => k.finishMs === null);
            this.frames++;
            this.time = this.frames * FIXED_MS;
            const previous = this.karts.map(k => ({ x: k.x, y: k.y }));
            // Rivals see earlier karts after motion and later karts before motion.
            // Invalidate each projection as soon as its kart moves.
            const sections = this.karts.map(k => nearest(this.track, k));
            for (const k of active) {
                // Controls, target speed and physics inspect the same position.
                // Items change timers only; collisions/movement occur afterwards.
                const section = required(sections[k.id]);
                const noise = k.id === 0 ? 0 : this.random.next() * 2 - 1;
                const plan = k.id === 0 || this.legacyAi ? null : rival(k, this.karts, this.track, this.level, noise, FIXED_MS, section, sections);
                const input = k.id === 0 ? this.controls : plan ? plan.input : aiInput(k, this.track, this.level, noise, section);
                // Deterministic straight-line policy, no extra random draw.
                if (k.id > 0 && k.passed + 2 < (this.karts[0]?.passed ?? 0) && Math.abs(input.steer) < 0.12 && Math.hypot(k.vx, k.vy) > 16) this.special(k.id);
                if (input.bonus)
                    useItem(k, this.puddles);
                physics(k, input, this.track, FIXED_MS / 1000, difficulty(this.level).grassGrip, k.id === 0 ? 24 : plan ? plan.speed : aiSpeed(k, this.track, this.level, section), section);
                if (!this.legacyAi && k !== active.at(-1)) sections[k.id] = nearest(this.track, k);
            }
            this.controls.bonus = false;
            resolveContacts(active, this.track);
            for (const k of active) {
                const lap = k.lap;
                checkpoint(k, required(previous[k.id]), this.track, this.time);
                // After lap counting: the next step starts from the recovered point, so no gate line is crossed by the move.
                const afterContacts = nearest(this.track, k);
                const recovered = recover(k, this.track, FIXED_MS, afterContacts);
                if (recovered && k.id === 0) this.recoveries++;
                else if (!this.legacyAi && k.finishMs === null && (k.id > 0 || (this.controls.assist && this.controls.heading !== undefined))) {
                    const section = recovered ? nearest(this.track, k) : afterContacts;
                    if (missedCheckpoint(k, this.track, section)) {
                        unstick(k, this.track, (required(this.track.gates[k.gate]) + 95) % 96);
                        if (k.id === 0) this.recoveries++; else this.unsticks++;
                    } else if (k.id > 0 && stalled(k, this.track, FIXED_MS, section)) { unstick(k, this.track); this.unsticks++; }
                }
                if (k.id === 0 && k.lap > lap) {
                    const elapsed = (this.frames - this.lapStartFrame) * FIXED_MS + (k.penaltyMs ?? 0) - this.lapPenaltyStartMs;
                    this.lapPenaltyStartMs = k.penaltyMs ?? 0;
                    this.lastLapDeltaMs = this.bestLapMs === null ? null : elapsed - this.bestLapMs;
                    this.lapTimesMs.push(elapsed);
                    this.bestLapMs = Math.min(this.bestLapMs ?? Infinity, elapsed);
                    this.lapStartFrame = this.frames;
                }
            }
            const order = ranking(this.karts, this.track);
            updateItems(this.legacyAi ? active : active.filter(k => k.finishMs === null), this.crates, this.puddles, order, this.random, FIXED_MS);
            if (required(this.karts[0]).finishMs !== null) {
                const place = order.indexOf(0);
                this.score = pointsFor(place);
                this.status = place < 3 ? 'won' : 'lost';
                this.remainder = 0;
                if ((this.level < 28 || this.legacyAi) && this.cup.races < 4)
                    this.cup.record(order);
            }
        }
    }
    /** Read-only timing consumers can retain the immutable track reference. */
    snapshot(cloneTrack = true) {
        const value = { level: this.level, seed: this.seed, status: this.status, score: this.score, time: this.time, timing: { raceMs: this.time + (required(this.karts[0]).penaltyMs ?? 0), currentLapMs: required(this.karts[0]).finishMs === null ? (this.frames - this.lapStartFrame) * FIXED_MS + (required(this.karts[0]).penaltyMs ?? 0) - this.lapPenaltyStartMs : 0, lapTimesMs: this.lapTimesMs, bestLapMs: this.bestLapMs, lastLapDeltaMs: this.lastLapDeltaMs }, frames: this.frames, remainder: this.remainder, random: this.random.state, controls: this.controls, track: this.track, karts: this.karts, crates: this.crates, puddles: this.puddles, order: ranking(this.karts, this.track), cup: { races: this.cup.races, scores: this.cup.scores, order: this.level < 28 ? this.cup.standings() : [] } };
        return cloneTrack ? structuredClone(value) : { ...structuredClone({ ...value, track: undefined }), track: this.track };
    }
}

// Setback from the line, slots by driver, and optional outward toe (radians).
// Keep the two columns and pitch fixed. On tight approaches put rivals in
// their preferred lanes and aim past boost pads in the last bend.
interface Grid {
    lead: number;
    slots?: readonly [number, number, number, number, number];
    outward?: number;
    tilted?: readonly number[];
}
const lanes = [0, 2, 1, 4, 3] as const;
const grids: Partial<Record<string, Grid>> = {
    'Le Rocher': { lead: 14, slots: [2, 0, 1, 4, 3] },
    'Le Ruban plié': { lead: 15 },
    'Les Coudes de cuivre': { lead: 12, slots: [2, 0, 3, 4, 1] },
    'La Grande ellipse': { lead: 9, slots: [2, 0, 3, 4, 1] },
    'Le Bol incliné': { lead: 9 },
    'L’Anneau des vents': { lead: 10, slots: [2, 0, 3, 1, 4] },
    'Le Triangle arrondi': { lead: 14 },
    'La Côte des Ardennes': { lead: 11, slots: lanes },
    'La Clairière brisée': { lead: 10, slots: lanes, outward: .08 },
    'Feuilles Folles': { lead: 23, slots: lanes },
    'Les Pavés du levant': { lead: 9, slots: [0, 4, 1, 2, 3] },
    'La Terrasse des quais': { lead: 10, slots: lanes, outward: .12 },
    'Le Passage des halles': { lead: 15, slots: lanes },
    'Les Balcons de pierre': { lead: 25.75, slots: lanes },
    'La Combe des échos': { lead: 7, slots: lanes, outward: .14 },
    'Le Serpent des joncs': { lead: 16, slots: lanes, outward: .14 },
    'Volcan Turbo': { lead: 8, slots: [0, 2, 1, 3, 4] },
    'Les Sept lacets': { lead: 7, slots: lanes, outward: .12, tilted: [3] },
    'La Descente en ruban': { lead: 15, slots: lanes, outward: .12, tilted: [1, 4] },
    'Le Petit guidon': { lead: 9, slots: lanes, outward: .08 },
};

/** Follow the bend behind the line, including on the tight slalom starts. */
export function gridSlot(track: Track, id: number, historical = false) {
    // Clear the finish line and leave room for the full top-view silhouettes.
    const grid = historical ? undefined : grids[track.circuit.name];
    const pitch = track.circuit.theme.kart ? 11 : 10, lead = grid?.lead ?? pitch - 3;
    const along = historical ? -3 - Math.floor(id / 2) * 4 : -lead - id * pitch;
    const p = at(track, along), next = at(track, along + (historical ? 4 : 1));
    const angle = Math.atan2(next.y - p.y, next.x - p.x);
    const offset = (id % 2 === 0 ? -1 : 1) * (historical ? 2 : 3.43);
    const toe = id && (grid?.tilted?.includes(id) ?? true) ? grid?.outward ?? 0 : 0;
    return { x: p.x - Math.sin(angle) * offset, y: p.y + Math.cos(angle) * offset, angle: angle + Math.sign(offset)*toe };
}
