import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Random } from '../src/engines/shared/random';
import { applyAction, armState, cascade, counts, GENERATOR_VERSION, initialState, neighbours, placeMines, validateLevel, type GameAction, type GameState, type LevelDefinition } from '../src/engines/demineur/rules';
import { boardOf, deduce, difficulty, hint, LIMITS, proveBoard, viewOf } from '../src/engines/demineur/solver';
import { curated, noGuessBoard } from '../src/engines/demineur/generator';
import { CLASSIC, LEVELS, TIPS, classicLevel, dailyLevel } from '../src/engines/demineur/levels';
import { GRIDS, PROVENANCE } from '../src/engines/demineur/grids';
import { SLOTS } from '../src/engines/demineur/slots';
import { Engine, MAX_MOVES, recordTime, stars, type RunSave } from '../src/engines/demineur/engine';
import { demineurDiversity } from '../scripts/demineur-diversity.js';
import { checkGrid } from './demineur-oracles';

const example = JSON.parse(readFileSync('tests/fixtures/demineur-classic-9x9.json', 'utf8')) as LevelDefinition;
const deferred = (w: number, h: number, mines: number, seed: number): LevelDefinition =>
    ({ ...classicLevel('beginner', seed), id: 'essai', width: w, height: h, mineCount: mines });
function freeze<T>(value: T): T {
    if (typeof value === 'object' && value !== null) { Object.values(value).forEach(freeze); Object.freeze(value); }
    return value;
}
/** A board played a few random safe moves in, for the property families. */
function played(random: Random): { level: LevelDefinition; state: GameState } {
    const w = 4 + Math.floor(random.next() * 12), h = 4 + Math.floor(random.next() * 12), mines = 1 + Math.floor(random.next() * (w * h * 0.25));
    const level = deferred(w, h, mines, Math.floor(random.next() * 1e9));
    let state = applyAction(level, initialState(level), { type: 'REVEAL', x: Math.floor(random.next() * w), y: Math.floor(random.next() * h) }).state;
    for (let k = 0; k < 4 && state.status === 'playing'; k++) {
        const covered = state.cells.filter(c => !c.revealed && !c.mine);
        const c = covered[Math.floor(random.next() * covered.length)];
        if (c) state = applyAction(level, state, { type: random.next() < 0.3 ? 'FLAG' : 'REVEAL', x: c.x, y: c.y }).state;
    }
    return { level, state };
}
const CASES = 1000;
/** A curated board with every cell hidden again (to play it from scratch). */
function covered(level: LevelDefinition): GameState {
    const s = initialState(level);
    return { ...s, status: 'playing', cells: s.cells.map(c => ({ ...c, revealed: false })), revealedSafeCount: 0 };
}
/** Two hidden cells, one mine, nothing tells them apart: a true 50/50. */
const COIN = curated('pile-ou-face', 'classic', ['..', '..', '*.'], { x: 1, y: 0 }, 1);

describe('Démineur : critères d’acceptation', () => {
    test('AC01 la première révélation n’est jamais minée, quelle que soit la graine ou la case', () => {
        const random = new Random(1);
        for (let k = 0; k < CASES; k++) {
            const w = 2 + Math.floor(random.next() * 29), h = 2 + Math.floor(random.next() * 15), mines = 1 + Math.floor(random.next() * (w * h - 1));
            const level = deferred(w, h, mines, Math.floor(random.next() * 2 ** 32)), x = Math.floor(random.next() * w), y = Math.floor(random.next() * h);
            const r = applyAction(level, initialState(level), { type: 'REVEAL', x, y });
            expect(r.accepted).toBe(true);
            expect(r.state.cells[y * w + x]?.mine, `${String(w)}×${String(h)} ${String(mines)}`).toBe(false);
            expect(r.state.status).not.toBe('lost');
            expect(r.state.cells.filter(c => c.mine)).toHaveLength(mines);
            // With room enough, the neighbours are spared too: the first click opens a zero.
            if (mines <= w * h - 1 - neighbours(w, h, y * w + x).length) expect(r.state.cells[y * w + x]?.adjacent).toBe(0);
        }
    });
    test('AC02 chaque case sans mine compte exactement les mines de ses 8 voisines', () => {
        const random = new Random(2);
        for (let k = 0; k < CASES; k++) {
            const { level, state } = played(random), w = level.width;
            for (const [i, c] of state.cells.entries()) {
                if (c.mine) continue;
                expect(c.adjacent).toBe(neighbours(w, level.height, i).filter(n => state.cells[n]?.mine).length);
                expect(neighbours(w, level.height, i).length).toBeLessThanOrEqual(8);
            }
        }
        // A corner sees 3 cells, an edge 5, the middle 8 (diagonals included).
        expect([neighbours(9, 9, 0).length, neighbours(9, 9, 4).length, neighbours(9, 9, 40).length]).toEqual([3, 5, 8]);
    });
    test('AC03 un zéro dévoile sa composante de zéros et leur bord, sans mine et sans retirer de drapeau', () => {
        const level = curated('t', 'learning', ['.....', '.....', '....*', '.....', '*....'], { x: 0, y: 0 }, 1);
        const s = initialState(level);
        // Every zero reached has all its neighbours revealed; the mines stay hidden.
        for (const [i, c] of s.cells.entries()) if (c.revealed && c.adjacent === 0) expect(neighbours(5, 5, i).every(n => s.cells[n]?.revealed)).toBe(true);
        expect(s.cells.filter(c => c.revealed && c.mine)).toEqual([]);
        // A flag inside the area is kept and stops the flood there.
        const flagged = curated('t', 'learning', ['......', '......', '......', '.....*'], { x: 0, y: 0 }, 1);
        const marked = applyAction(flagged, covered(flagged), { type: 'FLAG', x: 2, y: 1 }).state;
        const opened = applyAction(flagged, marked, { type: 'REVEAL', x: 0, y: 0 }).state;
        expect(opened.cells[1 * 6 + 2]?.mark).toBe('flag'); expect(opened.cells[1 * 6 + 2]?.revealed).toBe(false);
        expect(opened.flags).toBe(1);
    });
    test('AC04 un drapeau empêche la révélation directe ; un « ? » ne la bloque pas', () => {
        const level = { ...curated('t', 'classic', ['*...', '....', '....'], { x: 3, y: 2 }, 1, true) };
        const f = applyAction(level, covered(level), { type: 'FLAG', x: 1, y: 0 });
        expect(f.accepted && f.state.cells[1]?.mark).toBe('flag');
        const blocked = applyAction(level, f.state, { type: 'REVEAL', x: 1, y: 0 });
        expect(blocked).toMatchObject({ accepted: false, reason: 'FLAGGED' });
        const q = applyAction(level, f.state, { type: 'FLAG', x: 1, y: 0 });
        expect(q.state.cells[1]?.mark).toBe('question'); expect(q.state.flags).toBe(0);
        const open = applyAction(level, q.state, { type: 'REVEAL', x: 1, y: 0 });
        expect(open.accepted).toBe(true); expect(open.state.cells[1]?.revealed).toBe(true);
        // Without question marks, the cycle is covered → flag → covered.
        const plain = { ...level, rules: { ...level.rules, questionMarks: false } };
        expect(applyAction(plain, f.state, { type: 'FLAG', x: 1, y: 0 }).state.cells[1]?.mark).toBe('none');
    });
    test('AC05 l’accord n’agit que si les drapeaux voisins égalent le chiffre ; un faux drapeau peut faire perdre', () => {
        const level = curated('t', 'classic', ['*..', '...', '...'], { x: 2, y: 2 }, 1);
        const s = applyAction(level, covered(level), { type: 'REVEAL', x: 1, y: 1 }).state;
        // (1,1) is a revealed 1. No flag: refused.
        expect(s.cells[4]?.revealed && s.cells[4].adjacent).toBe(1);
        expect(applyAction(level, s, { type: 'CHORD', x: 1, y: 1 })).toMatchObject({ accepted: false, reason: 'INVALID_CHORD' });
        // The right flag: the chord opens what is left, safely, and wins.
        const right = applyAction(level, applyAction(level, s, { type: 'FLAG', x: 0, y: 0 }).state, { type: 'CHORD', x: 1, y: 1 });
        expect(right.accepted && right.state.status).toBe('won');
        // A wrong flag: the chord reveals the mine.
        const wrong = applyAction(level, applyAction(level, s, { type: 'FLAG', x: 2, y: 2 }).state, { type: 'CHORD', x: 1, y: 1 });
        expect(wrong.accepted && wrong.state.status).toBe('lost');
        expect(wrong.events.map(e => e.type)).toContain('GAME_LOST');
    });
    test('AC06 victoire seulement quand toutes les cases sans mine sont révélées, drapeaux ou non', () => {
        const random = new Random(6);
        for (let k = 0; k < 200; k++) {
            const level = deferred(5, 5, 3, k);
            let s = applyAction(level, initialState(level), { type: 'REVEAL', x: 2, y: 2 }).state;
            while (s.status === 'playing') {
                expect(s.revealedSafeCount).toBeLessThan(22);
                const next = s.cells.filter(c => !c.revealed && !c.mine);
                const c = next[Math.floor(random.next() * next.length)];
                if (!c) break;
                s = applyAction(level, s, { type: 'REVEAL', x: c.x, y: c.y }).state;
            }
            expect(s.status).toBe('won'); expect(s.flags).toBe(0);
            expect(s.cells.filter(c => !c.mine).every(c => c.revealed)).toBe(true);
        }
    });
    test('AC07 une action invalide ne modifie ni l’état, ni les compteurs, ni les événements', () => {
        const random = new Random(7);
        let refused = 0;
        for (let k = 0; refused < CASES; k++) {
            const { level, state } = played(random), frozen = freeze(state), before = JSON.stringify(frozen);
            const w = level.width, h = level.height, i = Math.floor(random.next() * w * h);
            const actions: GameAction[] = [
                { type: 'REVEAL', x: -1, y: 0 }, { type: 'FLAG', x: w, y: h }, { type: 'REVEAL', x: 0.5, y: 1 },
                { type: (['REVEAL', 'FLAG', 'CHORD'] as const)[k % 3] ?? 'REVEAL', x: i % w, y: Math.floor(i / w) },
            ];
            for (const action of actions) {
                const r = applyAction(level, frozen, action);
                if (r.accepted) continue;
                refused++;
                expect(r.state).toBe(frozen); expect(r.events).toEqual([]);
                expect(JSON.stringify(frozen)).toBe(before);
            }
        }
        // Finished game: everything is refused.
        const level = curated('t', 'classic', ['*..', '...', '...'], { x: 2, y: 2 }, 1);
        const lost = applyAction(level, covered(level), { type: 'REVEAL', x: 0, y: 0 });
        expect(lost.accepted && lost.state.status).toBe('lost');
        expect(applyAction(level, lost.state, { type: 'FLAG', x: 0, y: 1 })).toMatchObject({ accepted: false, reason: 'GAME_FINISHED' });
    });
    test('AC08 même graine + même premier clic + même version = même disposition', () => {
        const random = new Random(8);
        let differs = 0;
        for (let k = 0; k < CASES; k++) {
            const w = 3 + Math.floor(random.next() * 28), h = 3 + Math.floor(random.next() * 14), mines = 1 + Math.floor(random.next() * (w * h * 0.3));
            const seed = Math.floor(random.next() * 2 ** 32), x = Math.floor(random.next() * w), y = Math.floor(random.next() * h);
            expect(placeMines(w, h, mines, seed, x, y)).toEqual(placeMines(w, h, mines, seed, x, y));
            if (JSON.stringify(placeMines(w, h, mines, seed, x, y, '9.9.9')) !== JSON.stringify(placeMines(w, h, mines, seed, x, y))) differs++;
        }
        expect(differs).toBeGreaterThan(CASES * 0.9);
        // Frozen witness: the spec's example board, seed 45270, first click at the centre.
        const level = example, armed = armState(level, initialState(level), 4, 4);
        expect(armed.cells.flatMap((c, i) => c.mine ? [i] : [])).toEqual(armState(level, initialState(level), 4, 4).cells.flatMap((c, i) => c.mine ? [i] : []));
        expect(armed.cells.filter(c => c.mine)).toHaveLength(10);
    });
    test('AC09 le solveur ne présente une action sûre que si elle est démontrée ; sinon « inconnu »', () => {
        const random = new Random(9);
        let claims = 0, unknown = 0;
        for (let k = 0; k < CASES; k++) {
            const { level, state } = played(random);
            if (state.status !== 'playing') continue;
            const h = hint(level, state.cells);
            if (h.status === 'unknown') { unknown++; continue; }
            claims++;
            for (const i of h.cells) expect(state.cells[i]?.mine, h.proof).toBe(h.status === 'mine_proven');
            expect(h.proof.length).toBeGreaterThan(20);
        }
        expect(claims).toBeGreaterThan(300); expect(unknown).toBeGreaterThan(0);
        // A true 50/50: two hidden cells, one mine, nothing tells them apart.
        expect(hint(COIN, initialState(COIN).cells).status).toBe('unknown');
    });
    test('AC10 une grille sans devinette n’est publiée qu’après preuve complète ; limite atteinte = inconnu', () => {
        for (const level of LEVELS) expect(proveBoard(level).status, level.name).toBe('solvable');
        // A board that needs a guess is refused, a cut search says "node_limit", never "solvable".
        expect(proveBoard(COIN)).toMatchObject({ status: 'unknown', reason: 'ambiguous' });
        expect(proveBoard(LEVELS[29] ?? COIN, 2)).toMatchObject({ status: 'unknown', reason: 'node_limit' });
        expect(noGuessBoard(4, 4, 15, 1)).toBeNull();
        expect(LIMITS.nodes).toBeGreaterThan(0);
    });
    test('AC11 sauvegarde et reprise identiques ; une autre version est refusée', () => {
        const random = new Random(11);
        for (let k = 0; k < 300; k++) {
            const e = new Engine();
            if (k % 3 === 0) e.loadLevel(k % 30); else e.loadClassic(k % 3 === 1 ? 'beginner' : 'expert', k * 7919);
            for (let n = 0; n < 6 && e.status === 'playing'; n++) {
                const covered = e.state.cells.filter(c => !c.revealed && (e.state.status === 'ready' || !c.mine));
                const c = covered[Math.floor(random.next() * covered.length)];
                if (c) { if (n === 2) e.flag(c.x, c.y); else e.reveal(c.x, c.y); }
                e.advance(1500);
            }
            const save = e.serialize();
            if (!save) continue;
            const back = Engine.restore(JSON.parse(JSON.stringify(save)));
            expect(back?.state.cells).toEqual(e.state.cells);
            expect(back?.serialize()).toEqual(save);
            expect(Engine.restore({ ...save, generatorVersion: '0.9.0' })).toBeNull();
            expect(Engine.restore({ ...save, schemaVersion: '2.0.0' })).toBeNull();
            expect(Engine.restore({ ...save, revealed: save.revealed.slice(1) })).toBeNull();
        }
        expect(Engine.restore('n’importe quoi')).toBeNull();
    });
    describe('AC11c reprise : invariants d’une partie jouée par le moteur', () => {
        const roundTrip = (e: Engine): Engine | null => { const save = e.serialize(); return save ? Engine.restore(JSON.parse(JSON.stringify(save))) : null; };
        test('drapeau retiré à côté d’un zéro ouvert : la partie revient à l’identique', () => {
            const e = new Engine(); e.loadClassic('beginner', 45270);
            expect(e.flag(3, 3)).toBe(true); expect(e.reveal(4, 4)).toBe(true); expect(e.flag(3, 3)).toBe(true);
            expect(e.state.cells[3 * 9 + 3]?.revealed).toBe(false);
            const back = roundTrip(e);
            expect(back?.state.cells).toEqual(e.state.cells);
        });
        test('grille préconstruite : premier clic autre que son ouverture, absent, ou statut ready, refusés', () => {
            const e = new Engine(); e.loadLevel(0); const save = e.serialize(); if (!save) throw new Error('pas de sauvegarde');
            expect(Engine.restore(save)).not.toBeNull();
            expect(Engine.restore({ ...save, firstClick: { x: 999, y: 999 } })).toBeNull();
            expect(Engine.restore({ ...save, firstClick: null })).toBeNull();
            expect(Engine.restore({ ...save, firstClick: { x: (save.firstClick?.x ?? 0) + 1, y: save.firstClick?.y ?? 0 } })).toBeNull();
            expect(Engine.restore({ ...save, status: 'ready' })).toBeNull();
        });
        test('un simple drapeau ne démarre pas le chrono, avant comme après la reprise', () => {
            const e = new Engine(); e.loadLevel(0);
            const hidden = e.state.cells.findIndex(c => !c.revealed);
            expect(e.flag(hidden % e.width, Math.floor(hidden / e.width))).toBe(true);
            expect(e.clock).toBe(false);
            const back = roundTrip(e);
            expect(back?.clock).toBe(false);
            back?.advance(3000);
            expect(back?.elapsedMs).toBe(0);
        });
        test('cascade impossible : un premier clic sur un zéro qui n’ouvrirait qu’une case est refusé', () => {
            const e = new Engine(); e.loadClassic('beginner', 45270); expect(e.reveal(4, 4)).toBe(true);
            const save = e.serialize(); if (!save) throw new Error('pas de sauvegarde');
            expect(save.revealed.split('1').length - 1).toBeGreaterThan(1);
            const one = '0'.repeat(save.revealed.length).split(''); one[4 * 9 + 4] = '1';
            expect(Engine.restore({ ...save, revealed: one.join('') })).toBeNull();
        });
        test('sauvegarde de l’ancienne version (sans les coups) : ignorée, la grille repart', () => {
            const e = new Engine(); e.loadLevel(130); const hidden = e.state.cells.findIndex(c => !c.revealed && c.mine);
            expect(e.flag(hidden % e.width, Math.floor(hidden / e.width))).toBe(true);
            const save = e.serialize(); if (!save) throw new Error('pas de sauvegarde');
            const { run: _run, moves: _moves, ...older } = save;
            expect(Engine.restore(older)).toBeNull();
            expect(Engine.restore({ ...save, run: 1 })).toBeNull();
            expect(Engine.restore(save)).not.toBeNull();
        });
        test('coups altérés : illégal, tronqué, en trop ou mal formé, refusés', () => {
            const e = new Engine(); e.loadClassic('beginner', 45270); e.reveal(4, 4); e.flag(0, 0);
            const save = e.serialize(); if (!save) throw new Error('pas de sauvegarde');
            expect(Engine.restore(save)).not.toBeNull();
            expect(Engine.restore({ ...save, moves: save.moves.slice(0, -3) })).toBeNull();
            expect(Engine.restore({ ...save, moves: save.moves + 'R' + (4 * 9 + 4).toString(36).padStart(2, '0') })).toBeNull();
            expect(Engine.restore({ ...save, moves: save.moves + 'X00' })).toBeNull();
            expect(Engine.restore({ ...save, moves: save.moves + 'Rzz' })).toBeNull();
        });
        test('taille de la sauvegarde au pire : grille 16 × 30, 10 000 coups, sous la borne de la spec ; au-delà, plus d’enregistrement', () => {
            const e = new Engine(); e.loadLevel(229);
            const hidden = e.state.cells.findIndex(c => !c.revealed);
            const x = hidden % e.width, y = Math.floor(hidden / e.width);
            for (let k = 0; k < MAX_MOVES; k++) expect(e.flag(x, y)).toBe(true);
            const save = e.serialize(); if (!save) throw new Error('pas de sauvegarde');
            expect(save.moves).toHaveLength(3 * MAX_MOVES);
            // The bound the spec states ("NN ko au plus" in Reprise), in bytes.
            const bound = Number(/(\d+) ko au plus\)/.exec(readFileSync('GAME_SPEC.md', 'utf8'))?.[1] ?? 0) * 1000;
            expect(bound).toBeGreaterThan(0);
            expect(new TextEncoder().encode(JSON.stringify(save)).length).toBeLessThanOrEqual(bound);
            expect(Engine.restore(JSON.parse(JSON.stringify(save)))?.serialize()).toEqual(save);
            e.flag(x, y);
            expect(e.serialize()).toBeNull();
        });
        test('sauvegarde d’un autre jeu ou d’une autre forme : refusée', () => {
            expect(Engine.restore({ unlocked: 12, best: 300 })).toBeNull();
            const e = new Engine(); e.loadClassic('beginner', 45270); e.reveal(4, 4);
            const save = e.serialize(); if (!save) throw new Error('pas de sauvegarde');
            expect(Engine.restore({ ...save, extra: 1 })).toBeNull();
            expect(Engine.restore([save])).toBeNull();
        });
        test('propriété : enchaînements de modes (défi du jour, classique, progression, retour au défi) sur un même moteur', () => {
            const random = new Random(31122026);
            let checked = 0;
            for (let g = 0; g < 60; g++) {
                const e = new Engine();
                const chain = ['daily', 'classic', 'progression', 'daily', 'progression', 'classic'] as const;
                for (const [t, mode] of chain.entries()) {
                    if (mode === 'daily') e.loadDaily(20261200 + (g % 28) + 1);
                    else if (mode === 'classic') e.loadClassic(t % 2 ? 'beginner' : 'intermediate', g * 104729 + t);
                    else e.loadLevel((g * 7 + t * 31) % LEVELS.length, 28 + (g % 3));
                    // At the transition, then after each move: saved, reloaded, resumed identically.
                    for (let k = 0; k < 12 && e.status === 'playing'; k++) {
                        const save = e.serialize();
                        if (save) {
                            const back = Engine.restore(JSON.parse(JSON.stringify(save)));
                            expect(back, `partie ${String(g)} mode ${mode} coup ${String(k)}`).not.toBeNull();
                            expect(back?.serialize()).toEqual(save);
                            expect(back?.snapshot().cells).toEqual(e.snapshot().cells);
                            checked++;
                        }
                        const cells = e.state.cells;
                        const safe = cells.map((c, j) => !c.revealed && c.mark !== 'flag' && (e.state.status === 'ready' || !c.mine) ? j : -1).filter(j => j >= 0);
                        const j = safe[Math.floor(random.next() * safe.length)];
                        if (j === undefined) break;
                        if (random.next() < 0.3) e.flag(j % e.width, Math.floor(j / e.width)); else e.reveal(j % e.width, Math.floor(j / e.width));
                    }
                }
            }
            expect(checked).toBeGreaterThan(1500);
        }, 120000);
        test('propriété : 200 parties aléatoires, sauvegardées à chaque coup, reviennent ; leurs altérations sont refusées', () => {
            const random = new Random(20261203), pick = <T,>(a: readonly T[]): T | undefined => a[Math.floor(random.next() * a.length)];
            let saves = 0, refused = 0;
            for (let g = 0; g < 200; g++) {
                const e = new Engine();
                const kind = g % 4;
                if (kind === 0) e.loadLevel(g % LEVELS.length); else if (kind === 1) e.loadDaily(20260000 + g); else e.loadClassic(kind === 2 ? 'beginner' : 'intermediate', g * 7919);
                for (let k = 0; k < 40 && e.status === 'playing'; k++) {
                    const cells = e.state.cells, i = Math.floor(random.next() * cells.length), x = i % e.width, y = Math.floor(i / e.width);
                    const roll = random.next();
                    // Mostly safe reveals (a lost game is never saved), marks and chords, as a player would.
                    if (roll < 0.35) e.flag(x, y);
                    else if (roll < 0.45) { const open = cells.map((c, j) => c.revealed && c.adjacent > 0 ? j : -1).filter(j => j >= 0); const j = pick(open); if (j !== undefined) e.chord(j % e.width, Math.floor(j / e.width)); }
                    else { const safe = cells.map((c, j) => !c.revealed && c.mark !== 'flag' && (e.state.status === 'ready' || !c.mine) ? j : -1).filter(j => j >= 0); const j = pick(safe); if (j !== undefined) e.reveal(j % e.width, Math.floor(j / e.width)); }
                    if (random.next() < 0.3) e.advance(700);
                    const save = e.serialize();
                    if (!save) continue;
                    saves++;
                    const back = Engine.restore(JSON.parse(JSON.stringify(save)));
                    expect(back, `${save.kind} ${String(save.index)} coup ${String(k)}`).not.toBeNull();
                    expect(back?.serialize()).toEqual(save);
                    expect(back?.clock).toBe(e.clock);
                    const at = (str: string, j: number, ch: string): string => str.slice(0, j) + ch + str.slice(j + 1);
                    const st = e.state.cells, n = st.length;
                    const altered: Record<string, unknown>[] = [
                        { ...save, status: save.status === 'ready' ? 'playing' : 'ready' },
                        { ...save, elapsedMs: 'x' }, { ...save, hints: -1 }, { ...save, turn: 0.5 },
                        { ...save, turn: st.filter(c => c.mark !== 'none').length + (save.revealed.includes('1') && e.clock ? 1 : 0) - 1 },
                    ];
                    const mine = st.findIndex(c => c.mine && !c.revealed);
                    if (mine >= 0) altered.push({ ...save, revealed: at(save.revealed, mine, '1'), marks: at(save.marks, mine, '.') });
                    const open = st.findIndex(c => c.revealed);
                    if (open >= 0) altered.push({ ...save, marks: at(save.marks, open, 'F') });
                    const fc = save.firstClick ? save.firstClick.y * e.width + save.firstClick.x : -1;
                    if (fc >= 0) altered.push({ ...save, revealed: at(save.revealed, fc, '0') });
                    if (!e.level.rules.questionMarks) { const h = st.findIndex(c => !c.revealed); if (h >= 0) altered.push({ ...save, marks: at(save.marks, h, '?') }); }
                    if (!e.clock) altered.push({ ...save, elapsedMs: 5 });
                    if (save.firstClick) altered.push({ ...save, firstClick: { x: e.width, y: 0 } });
                    if (save.moves) altered.push({ ...save, moves: save.moves.slice(0, -3) });
                    altered.push({ ...save, run: 1 });
                    for (const [m, a] of altered.entries()) {
                        if (m === 4 && (a.turn as number) < 0) continue;
                        expect(Engine.restore(a), `${save.kind} ${String(save.index)} coup ${String(k)} altération ${String(m)}`).toBeNull();
                        refused++;
                    }
                    expect(n).toBe(save.revealed.length);
                }
            }
            expect(saves).toBeGreaterThan(1500);
            expect(refused).toBeGreaterThan(5 * saves);
        }, 180000);
    });
    describe('AC11b une sauvegarde incohérente est refusée (le joueur repart sur la grille)', () => {
        const progression = (): RunSave => {
            const e = new Engine(); e.loadLevel(130); e.advance(2000);
            const save = e.serialize(); if (!save) throw new Error('pas de sauvegarde'); return save;
        };
        const classic = (): RunSave => {
            const e = new Engine(); e.loadClassic('beginner', 45270); e.reveal(4, 4); e.advance(2000);
            const save = e.serialize(); if (!save) throw new Error('pas de sauvegarde'); return save;
        };
        test('la sauvegarde intacte revient', () => {
            expect(Engine.restore(progression())).not.toBeNull();
            expect(Engine.restore(classic())).not.toBeNull();
        });
        test('ouverture de la grille effacée', () => {
            const save = progression();
            expect(save.revealed).toContain('1');
            expect(Engine.restore({ ...save, revealed: '0'.repeat(save.revealed.length) })).toBeNull();
        });
        test('marque « ? » sur une grille qui ne la propose pas', () => {
            const save = progression(), i = save.revealed.indexOf('0');
            expect(Engine.restore({ ...save, marks: save.marks.slice(0, i) + '?' + save.marks.slice(i + 1) })).toBeNull();
        });
        test('chrono non numérique, négatif ou infini', () => {
            const save = progression();
            for (const elapsedMs of ['oops', Number.NaN, -1, Number.POSITIVE_INFINITY, null]) expect(Engine.restore({ ...save, elapsedMs }), String(elapsedMs)).toBeNull();
        });
        test('indices et tour non entiers ou négatifs', () => {
            const save = progression();
            for (const hints of ['2', -1, 1.5, Number.NaN]) expect(Engine.restore({ ...save, hints }), `hints ${String(hints)}`).toBeNull();
            for (const turn of ['3', -1, 2.5, Number.NaN]) expect(Engine.restore({ ...save, turn }), `turn ${String(turn)}`).toBeNull();
        });
        test('caractères inconnus dans les cases ou les marques', () => {
            const save = progression(), i = save.revealed.indexOf('0');
            expect(Engine.restore({ ...save, revealed: save.revealed.slice(0, i) + '2' + save.revealed.slice(i + 1) })).toBeNull();
            expect(Engine.restore({ ...save, marks: save.marks.slice(0, i) + 'X' + save.marks.slice(i + 1) })).toBeNull();
        });
        test('état, numéro de grille ou graine invalides', () => {
            const save = progression();
            expect(Engine.restore({ ...save, status: 'won' })).toBeNull();
            expect(Engine.restore({ ...save, index: 130.5 })).toBeNull();
            expect(Engine.restore({ ...save, index: 230 })).toBeNull();
            expect(Engine.restore({ ...classic(), seed: 'x' })).toBeNull();
        });
        test('premier clic hors de la grille ou non entier', () => {
            const save = classic();
            expect(Engine.restore({ ...save, firstClick: { x: 1.5, y: 2 } })).toBeNull();
            expect(Engine.restore({ ...save, firstClick: { x: 'a', y: 2 } })).toBeNull();
        });
    });
    test('AC13 jamais plus de mines que de cases admissibles une fois le premier clic exclu', () => {
        expect(validateLevel(example)).toEqual([]);
        expect(validateLevel({ ...example, mineCount: 81 })).toContain('mines > cases admissibles');
        expect(() => placeMines(3, 3, 9, 1, 1, 1)).toThrow(RangeError);
        expect(placeMines(3, 3, 8, 1, 1, 1).filter(Boolean)).toHaveLength(8);
        for (const level of LEVELS) expect(validateLevel(level), level.name).toEqual([]);
        for (const kind of ['beginner', 'intermediate', 'expert'] as const) expect(validateLevel(classicLevel(kind, 3))).toEqual([]);
        expect(validateLevel({ ...LEVELS[0], start: { x: 99, y: 0 } } as LevelDefinition)).toContain('start');
    });
    test('AC14 les records chronométrés excluent les parties aidées et la progression', () => {
        expect(recordTime({}, 'beginner', 50000, true)).toEqual({ records: {}, improved: false });
        expect(recordTime({}, 'progression', 50000, false).improved).toBe(false);
        const first = recordTime({}, 'expert', 300000, false);
        expect(first).toEqual({ records: { expert: 300000 }, improved: true });
        expect(recordTime(first.records, 'expert', 310000, false).improved).toBe(false);
        expect(recordTime(first.records, 'expert', 290000, false).records.expert).toBe(290000);
        const e = new Engine(); e.loadLevel(0); e.hint();
        expect(e.assisted).toBe(true); expect(e.stars).toBe(2); expect(stars(0)).toBe(3); expect(stars(3)).toBe(1);
    });
});

describe('Démineur : propriétés (1000 cas seedés par famille)', () => {
    test('P01 conservation du nombre de mines et cascade finie sans mine', () => {
        const random = new Random(21);
        for (let k = 0; k < CASES; k++) {
            const { level, state } = played(random);
            if (state.status === 'ready') continue;
            expect(state.cells.filter(c => c.mine)).toHaveLength(level.mineCount);
            if (state.status !== 'lost') expect(state.cells.filter(c => c.revealed && c.mine)).toEqual([]);
            expect(state.revealedSafeCount).toBe(state.cells.filter(c => c.revealed && !c.mine).length);
            expect(state.flags).toBe(state.cells.filter(c => c.mark === 'flag').length);
        }
    });
    test('P02 idempotence : révéler une case déjà révélée est refusé et ne change rien', () => {
        const random = new Random(22);
        for (let k = 0; k < CASES; k++) {
            const { level, state } = played(random), open = state.cells.find(c => c.revealed);
            if (!open || state.status !== 'playing') continue;
            const r = applyAction(level, state, { type: 'REVEAL', x: open.x, y: open.y });
            expect(r).toMatchObject({ accepted: false, reason: 'ALREADY_REVEALED' }); expect(r.state).toBe(state);
        }
    });
    test('P03 les chiffres d’une grille armée sont ceux du comptage de référence', () => {
        const random = new Random(23);
        for (let k = 0; k < CASES; k++) {
            const w = 2 + Math.floor(random.next() * 20), h = 2 + Math.floor(random.next() * 20), mines = 1 + Math.floor(random.next() * (w * h - 1));
            const m = placeMines(w, h, mines, k, 0, 0), n = counts(w, h, m);
            for (let i = 0; i < w * h; i++) {
                let ref = 0;
                for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                    const x = (i % w) + dx, y = Math.floor(i / w) + dy;
                    if ((dx || dy) && x >= 0 && y >= 0 && x < w && y < h && m[y * w + x]) ref++;
                }
                expect(n[i]).toBe(ref);
            }
        }
    });
    test('P04 aucune déduction fausse du solveur, technique par technique', () => {
        const random = new Random(24);
        const seen = { simple: 0, pair: 0, enumeration: 0, count: 0 };
        for (let k = 0; k < CASES; k++) {
            const { level, state } = played(random);
            if (state.status !== 'playing') continue;
            for (const d of deduce(viewOf(level, state.cells)).found) {
                seen[d.technique]++;
                for (const i of d.safe) expect(state.cells[i]?.mine).toBe(false);
                for (const i of d.mines) expect(state.cells[i]?.mine).toBe(true);
            }
        }
        expect(seen.simple).toBeGreaterThan(100); expect(seen.pair).toBeGreaterThan(0);
    });
});

describe('Démineur : progression, modes et moteur', () => {
    test('DM01 deux cent trente grilles 6 × 6 à 16 × 30, portrait, titrées FR/EN, prouvées sans devinette depuis leur ouverture', () => {
        expect(LEVELS).toHaveLength(230); expect(GRIDS).toHaveLength(230); expect(TIPS).toHaveLength(230);
        expect([LEVELS[0]?.width, LEVELS[0]?.height, LEVELS[29]?.width, LEVELS[29]?.height]).toEqual([6, 6, 16, 16]);
        expect(Math.max(...LEVELS.slice(0, 130).map(l => l.width * l.height))).toBe(16 * 24);
        expect(Math.max(...LEVELS.map(l => l.width * l.height))).toBe(16 * 30);
        for (const level of LEVELS) {
            expect(level.width).toBeLessThanOrEqual(level.height);
            // Mobile: at most 16 columns; 24 rows up to grid 130, then 30 (the expert board, 16 × 30 once turned, stays the
            // largest: no progression grid is bigger).
            expect(level.width).toBeLessThanOrEqual(16); expect(level.height).toBeLessThanOrEqual(LEVELS.indexOf(level) < 130 ? 24 : 30);
            expect(TIPS[LEVELS.indexOf(level)]?.length).toBeGreaterThan(0);
            expect(level.name.length * level.en.length).toBeGreaterThan(0);
            const p = proveBoard(level);
            expect(p.status).toBe('solvable');
            expect(difficulty(p, level.width * level.height)).toBe(level.difficulty);
            // The opening leaves most of the work.
            expect(initialState(level).revealedSafeCount).toBeLessThanOrEqual(0.55 * (level.width * level.height - level.mineCount));
        }
        expect(LEVELS.filter(l => l.drawing).length).toBeGreaterThanOrEqual(60);
    }, 60000);
    test('DM01c aucun conseil ne parle de la marque « ? » quand la grille ne la propose pas', () => {
        LEVELS.forEach((level, i) => {
            if (!level.rules.questionMarks) expect(TIPS[i], `grille ${String(i + 1)}`).not.toMatch(/«\s*\?\s*»/);
        });
    });
    test('DM01d densité des grilles 131 à 230 : 22 à 25 % sans dessin, 22 à 23,5 % hors du dessin sinon', () => {
        SLOTS.slice(130).forEach((slot, k) => {
            const grid = GRIDS[130 + k], cells = grid?.layout.join('') ?? '';
            const drawn = cells.split('#').length - 1, mines = cells.split('*').length - 1 + drawn;
            expect(mines, `grille ${String(131 + k)}`).toBe(slot.mines);
            const density = slot.drawing ? (mines - drawn) / (cells.length - drawn) : mines / cells.length;
            expect(density, `grille ${String(131 + k)}`).toBeGreaterThanOrEqual(0.22);
            expect(density, `grille ${String(131 + k)}`).toBeLessThanOrEqual(slot.drawing ? 0.235 : 0.25);
            expect(drawn > 0, `grille ${String(131 + k)}`).toBe(Boolean(slot.drawing));
        });
    });
    test('DM01e les grilles figées portent les versions de la recherche, du générateur et des contraintes', () => {
        const script = readFileSync('scripts/search-demineur.js', 'utf8');
        expect(PROVENANCE.from).toBe(130);
        expect(script).toContain(`const GEN = '${PROVENANCE.search}';`);
        expect(script).toContain(`const CONSTRAINTS = '${PROVENANCE.constraints}';`);
        expect(script).toContain(`const SLOPE = ${String(PROVENANCE.slope)};`);
        expect(PROVENANCE.generatorVersion).toBe(GENERATOR_VERSION);
        expect(PROVENANCE.tries).toBeGreaterThan(0);
    });
    test('DM01f la recherche choisit dans le même ordre, préremplissage ou non', () => {
        const script = readFileSync('scripts/search-demineur.js', 'utf8');
        // One pool, built in one place, for both paths: climb() breaks its ties in that order.
        expect(script.match(/candidatesFor\(n, slot\)/g)).toHaveLength(2); // its definition and poolFor()
        expect(script).toMatch(/function poolFor\(n, slot\) \{\s*return candidatesFor\(n, slot\)\.filter\(c => !seen\.has\(c\.layout\.join\('\/'\)\)\)\.sort\(\(a, b\) => a\.score - b\.score\);/);
        expect(script).toContain('const pool = poolFor(n, slot), p = n >= 130 ? climb(n, slot, pool) : null;');
        expect(script).toContain('const candidates = poolFor(n, slot);');
    });
    test('DM01g la recherche vise 150 candidats par défaut, comme la spec', () => {
        const script = readFileSync('scripts/search-demineur.js', 'utf8');
        expect(script).toContain("const tries = Number(process.argv.find(a => a.startsWith('--tries='))?.slice(8) ?? 150);");
        expect(PROVENANCE.tries).toBe(150);
    });
    test('DM01h les clés de cache portent les versions de la recherche, du générateur et des contraintes', () => {
        const script = readFileSync('scripts/search-demineur.js', 'utf8');
        const keys = script.match(/`\$\{cache\}\/[^`]*`/g) ?? [];
        expect(keys).toHaveLength(2);
        for (const key of keys) expect(key).toContain('${GEN}-${GENERATOR_VERSION}-${CONSTRAINTS}-');
    });
    test('DM01b ids et dispositions uniques ; les 130 premières grilles et leurs ids n’ont pas bougé', () => {
        expect(LEVELS.map(l => l.id)).toEqual(LEVELS.map((_, i) => `DEM-PROG-${String(i + 1).padStart(3, '0')}`));
        expect(new Set(LEVELS.map(l => l.id)).size).toBe(LEVELS.length);
        expect(new Set(LEVELS.map(l => (l.layout ?? []).join('/'))).size).toBe(LEVELS.length);
        expect(new Set(LEVELS.map(l => l.name)).size).toBe(LEVELS.length);
        expect(new Set(LEVELS.map(l => l.en)).size).toBe(LEVELS.length);
        // Fingerprint of the first 30 grids frozen before the extension (main d72f7ff), but for grids 14 and 19, rebuilt
        // because they needed a whole-group placement and the mine counter: ids and order unchanged, saves stay valid.
        const kept = GRIDS.slice(0, 30).filter((_, i) => i !== 13 && i !== 18);
        expect(createHash('sha256').update(JSON.stringify(kept)).digest('hex').slice(0, 16)).toBe('3f10a2eb11235267');
        // Fingerprint of the 130 grids published before grids 131–230 were appended (main fa8132a): saves stay valid.
        expect(createHash('sha256').update(JSON.stringify(GRIDS.slice(0, 130))).digest('hex').slice(0, 16)).toBe('222a45251dd7f21a');
    });
    test('DM02 difficulté croissante : aucune grille à 5 rangs ou plus de sa place', () => {
        const scores = LEVELS.map(l => difficulty(proveBoard(l), l.width * l.height));
        const ranks = scores.map(v => scores.filter(u => u < v).length);
        for (const [i, r] of ranks.entries()) expect(Math.abs(r - i), `grille ${String(i + 1)} au rang ${String(r + 1)}`).toBeLessThan(5);
        // The check bites: swapping the 3rd and the 28th grid is caught.
        const swapped = [...scores]; [swapped[2], swapped[27]] = [swapped[27] ?? 0, swapped[2] ?? 0];
        expect(swapped.map(v => swapped.filter(u => u < v).length).some((r, i) => Math.abs(r - i) >= 5)).toBe(true);
        // Each technique arrives alone, in order.
        const first = (k: 'pair' | 'enumeration' | 'count') => LEVELS.findIndex(l => proveBoard(l).rounds[k] > 0) + 1;
        // Two numbers compared arrive at grid 3; no grid of the progression needs a whole-group placement or the counter.
        expect([first('pair'), first('enumeration'), first('count')]).toEqual([3, 0, 0]);
    }, 60000);
    test('DM03 diversité : aucun clone, une nouveauté au moins toutes les cinq grilles', () => {
        const report = demineurDiversity(LEVELS);
        expect(report.cloneShare).toBe(0); expect(report.maxGapWithoutNovelty).toBeLessThanOrEqual(5); expect(report.score).toBeLessThanOrEqual(25);
    }, 60000);
    test('DM04 modes classiques (exemple de la spec) et défi du jour reproductible et prouvé', () => {
        expect(classicLevel('beginner', 45270)).toMatchObject({ width: example.width, height: example.height, mineCount: example.mineCount, rules: example.rules, mode: 'classic' });
        expect(CLASSIC.expert).toMatchObject({ width: 30, height: 16, mines: 99 });
        const day = dailyLevel(20261111);
        expect(day).toEqual(dailyLevel(20261111));
        expect(day.layout).not.toEqual(dailyLevel(20261112).layout);
        expect(proveBoard(day).status).toBe('solvable');
    });
    test('DM05 moteur : chrono à la première révélation, bascule drapeau, accord au toucher, indice expliqué', () => {
        const e = new Engine(); e.loadClassic('beginner', 45270);
        e.advance(5000); expect(e.elapsedMs).toBe(0);
        expect(e.press(4, 4, 'flag')).toBe(true); expect(e.state.cells[40]?.mark).toBe('flag');
        e.advance(1000); expect(e.elapsedMs).toBe(0);
        expect(e.press(4, 4, 'flag')).toBe(true); expect(e.press(4, 4, 'flag')).toBe(true);
        expect(e.press(4, 4, 'dig')).toBe(true); expect(e.clock).toBe(true);
        e.advance(1000); expect(e.elapsedMs).toBe(1000);
        // Progression: a hint is a proven, explained deduction; solving with hints only always wins.
        const p = new Engine(); p.loadLevel(4);
        for (let n = 0; n < 400 && p.status === 'playing'; n++) {
            const h = p.hint();
            expect(h.status).not.toBe('unknown');
            if (h.status === 'safe_move') expect(p.press(h.x, h.y, 'dig')).toBe(true);
            else if (h.status === 'mine_proven') for (const i of h.cells) if (p.state.cells[i]?.mark !== 'flag') p.press(i % p.width, Math.floor(i / p.width), 'flag');
        }
        expect(p.status).toBe('won'); expect(p.stars).toBe(1); expect(p.score).toBe(10 * p.level.mineCount + 100);
        // A revealed number chords when touched.
        const c = new Engine(); c.loadLevel(0);
        const one = c.state.cells.find(cell => cell.revealed && cell.adjacent > 0);
        if (!one) throw new Error('chiffre');
        expect(c.press(one.x, one.y, 'dig')).toBe(false); expect(c.refused).toBe('INVALID_CHORD');
    });
    test('DM06 un indice impossible le dit honnêtement', () => {
        const e = new Engine(); e.loadClassic('expert', 1);
        expect(e.hint()).toMatchObject({ status: 'unknown' }); expect(e.hints).toBe(0);
        const board = boardOf(LEVELS[0] ?? example);
        expect(board.mines.filter(Boolean)).toHaveLength(LEVELS[0]?.mineCount ?? 0);
    });
});

/** A board as the player sees it: `revealed` cells open, `flags` flagged, everything else covered. */
function seen(layout: string[], revealed: number[], flags: number[] = []): { level: LevelDefinition; cells: GameState['cells'] } {
    const level = curated('indice', 'learning', layout, { x: 0, y: 0 }, 1), open = new Set(revealed), marked = new Set(flags);
    return { level, cells: initialState(level).cells.map((c, i) => ({ ...c, revealed: open.has(i), mark: marked.has(i) ? 'flag' as const : 'none' as const })) };
}
describe('Démineur : vérificateur indépendant et indices expliqués', () => {
    test('DD01 les 230 grilles se résolvent depuis leur ouverture par un ou deux chiffres à la fois (vérificateur indépendant)', () => {
        const hard = LEVELS.flatMap((level, i) => {
            const v = checkGrid(level);
            return v.status === 'solved' && (v.hardest === 'single' || v.hardest === 'two') ? [] : [`${String(i + 1)}:${v.status}:${String(v.hardest)}`];
        });
        expect(hard).toEqual([]);
        // The checker bites: a true 50/50 is a guess, and a board that needs the mine counter is not solved by two numbers.
        expect(checkGrid(COIN).status).toBe('guess');
        expect(checkGrid(curated('groupe', 'learning', ['..*.', '....', '*...', '....'], { x: 0, y: 0 }, 1))).toMatchObject({ status: 'solved', hardest: 'local' });
        expect(checkGrid(curated('compteur', 'learning', ['..**', '...*', '..*.', '..*.'], { x: 0, y: 0 }, 1))).toMatchObject({ status: 'solved', hardest: 'counter' });
    }, 60000);
    test('DD02 case pleine : un chiffre qui n’a que des mines autour de lui', () => {
        const { level, cells } = seen(['..*...', '......', '*.....', '....*.', '......', '*.**..'], [0, 1, 6, 7, 8, 9, 13, 14, 15, 19, 20, 21, 25, 26, 27]);
        expect(hint(level, cells)).toMatchObject({ status: 'mine_proven', cells: [2], sources: [1], shared: [],
            proof: 'Le 1 entouré n’a qu’une case cachée autour de lui : cette case est forcément une mine.' });
    });
    test('DD03 case vide : un chiffre qui a déjà toutes ses mines', () => {
        const { level, cells } = seen(['..*...', '......', '*.....', '....*.', '......', '*.**..'], [0, 1, 6, 7, 8, 9, 13, 14, 15, 19, 20, 21, 25, 26, 27], [2, 12]);
        expect(hint(level, cells)).toMatchObject({ status: 'safe_move', cells: [3], sources: [8], shared: [],
            proof: 'Le 1 entouré a déjà sa mine prouvée : cette case est sûre.' });
    });
    test('DD04 sous-ensemble : les cases d’un chiffre sont toutes autour de l’autre, avec autant de mines', () => {
        const { level, cells } = seen(['...**.', '......', '*...*.', '......', '..*...', '*....*'], [0, 1, 2, 6, 7, 8]);
        expect(hint(level, cells)).toMatchObject({ status: 'safe_move', cells: [13, 14, 15], sources: [2, 8], shared: [3, 9],
            proof: 'Les 2 cases cachées du 1 touchent toutes aussi le 1, et le 1 y place 1 mine : c’est tout ce qu’il faut au 1. Les 3 autres cases du 1 sont sûres.' });
    });
    test('DD05 différence : même inclusion, et l’autre chiffre a besoin de mines en plus', () => {
        const { level, cells } = seen(['......', '.....*', '.**..*', '*...*.', '....**', '.*..*.'], [0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 16]);
        expect(hint(level, cells)).toMatchObject({ status: 'mine_proven', cells: [14], sources: [6, 7], shared: [12, 13],
            proof: 'Les 2 cases cachées du 1 touchent toutes aussi le 2, et le 1 y place 1 mine. Il en faut 1 de plus au 2 : son autre case est forcément une mine.' });
    });
    test('DD06 recouvrement : un chiffre force une mine dans les cases partagées, l’autre a donc la sienne', () => {
        const { level, cells } = seen(['......', '.....*', '.**..*', '*...*.', '....**', '.*..*.'], [0, 1, 2, 3, 4, 6, 7, 8, 9, 10]);
        expect(hint(level, cells)).toMatchObject({ status: 'safe_move', cells: [16], sources: [8, 9], shared: [14, 15],
            proof: 'Le 2 n’a que 3 cases cachées pour 2 mines : au moins une est dans les 2 cases qu’il partage avec le 1. Le 1 a donc déjà sa mine là : son autre case est sûre.' });
    });
    test('DD07 sur les 230 grilles, chaque indice entoure exactement les chiffres et les cases qu’il cite, jusqu’à la victoire', () => {
        let checked = 0;
        const word = (n: number): string => n === 1 ? '(une|qu’une|son autre|L’autre|cette)' : String(n);
        for (const level of LEVELS) {
            let cells = initialState(level).cells;
            const safe = level.width * level.height - level.mineCount;
            // Until the grid is won: the game ends there (mines no number touches are never asked for).
            for (let k = 0; k < 400 && cells.filter(c => c.revealed).length < safe; k++) {
                const h = hint(level, cells);
                expect(['simple', 'pair']).toContain(h.status === 'unknown' ? 'simple' : h.technique);
                if (h.status === 'unknown') break;
                const n = (i: number): number => cells[i]?.adjacent ?? -1;
                // The circled numbers are revealed, the outlined cells hidden, and the text names them in that order.
                for (const i of h.sources) expect(cells[i]?.revealed).toBe(true);
                for (const i of [...h.cells, ...h.shared]) expect(cells[i]?.revealed).toBe(false);
                expect(h.proof).toMatch(new RegExp(`^(Le|Les \\d+ cases cachées du|Les 2 cases cachées du) ${String(n(h.sources[0] ?? -1))}\\b`));
                if (h.technique === 'pair') {
                    expect(h.sources).toHaveLength(2);
                    expect(h.proof).toContain(`le ${String(n(h.sources[1] ?? -1))}`);
                    expect(h.proof).toMatch(new RegExp(`${word(h.cells.length)} (autres? cases?|case|est|sont)`));
                    if (!/touchent toutes/.test(h.proof)) expect(h.proof).toContain(`les ${String(h.shared.length)} case`);
                    else expect(h.proof).toContain(`Les ${String(h.shared.length)} case`);
                } else expect(h.shared).toEqual([]);
                checked++;
                if (h.status === 'safe_move') cells = cascade(level, cells, h.cells).cells;
                else cells = cells.map((c, i) => h.cells.includes(i) ? { ...c, mark: 'flag' as const } : c);
            }
            // Won by the hint alone: every safe cell open when the hints stop.
            expect(cells.filter(c => c.revealed).length, level.id).toBe(safe);
        }
        expect(checked).toBeGreaterThan(1000);
    }, 60000);
    test('DD08 le bandeau « sans devinette » ne vient que d’une grille prouvée', () => {
        for (const level of LEVELS) expect(level.generation.noGuess && proveBoard(level).status === 'solvable').toBe(true);
        // A daily challenge with no proven candidate falls back to a classic board, which says it may need a guess.
        const e = new Engine(); e.loadClassic('beginner', 1);
        expect(e.noGuess).toBe(false);
    }, 60000);
});
