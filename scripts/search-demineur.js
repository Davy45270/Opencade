/* global console, process */
// Offline search of the Démineur progression grids (never run by the tests). For each slot of SLOTS (size, mine
// count, optional drawing made of mines, techniques allowed), draws seeded candidates and openings, keeps those that
// the solver proves without guessing (generator.noGuessBoard → proveBoard), then picks the candidate whose difficulty is
// nearest a rising target (2 + 0.8 per slot for the first 30, then 0.3 per slot from 25.4, then SLOPE per slot from grid
// 130's 56.1, each new grid strictly harder than the one before it). Writes
// src/engines/demineur/grids.ts (frozen layouts). `--from=N` keeps the first N frozen grids as they are (players' saved
// progress stays valid) and searches only the slots after them.
// `--only=14,19` searches only those grids (1-based) and keeps every other frozen grid; it is refused unless the run
// has the provenance grids.ts states (--from, --tries and the versions), which it would write on all the grids.
// Every grid kept must be solved by one or two numbers at a time, as the independent checker of tests/demineur-oracles.ts sees it: no grid of the
// progression needs every placement of a group, nor the mine counter (a hint must explain it in a sentence or two).
// `--cache=<dir>` keeps each slot's candidates in <dir> (outside the repository): `--prefill` with `--only` computes and
// stores them without picking, so several processes can fill the slots side by side; the picks, made in order by a
// last run with the same --tries, are the same with or without the cache.
//   node --import ./scripts/ts-loader.js scripts/search-demineur.js [--tries=40] [--from=30] [--only=14,19] [--cache=<dir> [--prefill]]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { noGuessBoard } from '../src/engines/demineur/generator.ts';
import { difficulty } from '../src/engines/demineur/solver.ts';
import { neighbours, initialState, applyAction, GENERATOR_VERSION } from '../src/engines/demineur/rules.ts';
import { hint, proveBoard } from '../src/engines/demineur/solver.ts';
import { curated } from '../src/engines/demineur/generator.ts';
import { Random } from '../src/engines/shared/random.ts';
import { SLOTS, DRAWINGS } from '../src/engines/demineur/slots.ts';
import { GRIDS, PROVENANCE } from '../src/engines/demineur/grids.ts';
import { checkGrid } from '../tests/demineur-oracles.ts';
import { drawBoards } from './demineur-draws.js';

// 150 candidates aimed at per slot (450 with a drawing from grid 131 on), as GAME_SPEC.md states: the default, so the
// documented command (--from=130) searches with it.
const tries = Number(process.argv.find(a => a.startsWith('--tries='))?.slice(8) ?? 150);
/** The player's path: following only the live hint (one cell at a time, flags included) must win the board, as
 * validate-demineur.js checks with the real engine. A proof found by the batch solver is not always reachable that way. */
function wonByHints(level) {
    let state = initialState(level);
    for (let k = 0; k < 4000 && state.status === 'playing'; k++) {
        const h = hint(level, state.cells);
        if (h.status === 'unknown') return false;
        const [type, cells] = h.status === 'safe_move' ? ['REVEAL', [h.cells[0] ?? 0]] : ['FLAG', h.cells.filter(c => state.cells[c]?.mark !== 'flag')];
        for (const c of cells) state = applyAction(level, state, { type, x: c % level.width, y: Math.floor(c / level.width) }).state;
    }
    return state.status === 'won';
}
const from = Number(process.argv.find(a => a.startsWith('--from='))?.slice(7) ?? 0);
const out = GRIDS.slice(0, from).map(g => ({ layout: [...g.layout], start: { x: g.start[0], y: g.start[1] }, difficulty: g.difficulty }));
const only = new Set((process.argv.find(a => a.startsWith('--only='))?.slice(7) ?? '').split(',').filter(Boolean).map(k => Number(k) - 1));
// Only the grids before the one searched: a run with or without cache sees the same exclusions (the frozen grids after
// --from never hide themselves from their own search).
const seen = new Set(out.map(g => g.layout.join('/')));
/** Version of the search, part of every cache key with the board generator's and the constraints' versions: a cache
 * from another version of any of them is never read. */
const GEN = 'g4';
/** Version of the admission constraints of a board (below), written with the grids: change it with any of them. */
const CONSTRAINTS = 'c1';
/** The exclusions a search sees, as part of its cache keys: a choice made with other exclusions is never read back. */
const excluded = () => createHash('sha256').update([...seen].sort().join('|')).digest('hex').slice(0, 12);
const frozen = g => ({ layout: [...g.layout], start: { x: g.start[0], y: g.start[1] }, difficulty: g.difficulty });
const cache = process.argv.find(a => a.startsWith('--cache='))?.slice(8), prefill = process.argv.includes('--prefill');
/** Grids 131 on: 0.15 more per grid than grid 130 (56.1), the boards growing to 16 × 30 (see climb). */
const SLOPE = 0.15;
/** Every board of a slot that the solver proves without guessing, from a 3 × 3 opening clear of the drawing, that
 * leaves most of the work and that the independent checker solves one or two numbers at a time. Depends only on the
 * slot and --tries: cached as is. */
function candidatesFor(n, slot) {
    // From grid 131 on, a drawing slot gets three times the tries: its fixed mines leave fewer hard boards to draw from.
    const want = n >= 130 && slot.drawing ? 3 * tries : tries;
    const file = cache && `${cache}/${GEN}-${GENERATOR_VERSION}-${CONSTRAINTS}-slot-${String(n + 1)}-${String(slot.w)}x${String(slot.h)}m${String(slot.mines)}-t${String(want)}-x${excluded()}.json`;
    if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
    const { w, h, mines, drawing: name, at = [0, 0], need = [], forbid = [] } = slot;
    const drawing = new Set();
    if (name) DRAWINGS[name].forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') drawing.add((y + at[1]) * w + x + at[0]); }));
    // Openings: cells whose 3 × 3 block stays clear of the drawing, nearest the centre first.
    const starts = Array.from({ length: w * h }, (_, i) => i)
        .filter(i => ![i, ...neighbours(w, h, i)].some(j => drawing.has(j)))
        .sort((a, b) => Math.hypot(a % w - w / 2, Math.floor(a / w) - h / 2) - Math.hypot(b % w - w / 2, Math.floor(b / w) - h / 2));
    // Bounded work per slot (scripts/demineur-draws.js): from grid 131 on, 1500 calls at most, 30 layouts each.
    const candidates = drawBoards({ n, want, w, h, mines, starts, drawing }, noGuessBoard, c => {
        const r = c.proof.rounds;
        if (need.some(k => r[k] === 0) || forbid.some(k => r[k] > 0) || r.enumeration > 0 || r.count > 0) return null;
        // The opening shows the way but leaves most of the work: at most 55 % of the safe cells, three rounds at least.
        const opened = initialState(curated('x', 'learning', c.layout, c.start, 0)).revealedSafeCount;
        if (opened > 0.55 * (w * h - mines) || r.simple + r.pair + r.enumeration + r.count < 3 || seen.has(c.layout.join('/'))) return null;
        const v = checkGrid(curated('x', 'learning', c.layout, c.start, 0));
        if (v.status !== 'solved' || (v.hardest !== 'single' && v.hardest !== 'two')) return null;
        return { layout: c.layout, start: c.start, rounds: r, score: difficulty(c.proof, w * h) };
    });
    if (file) { mkdirSync(cache, { recursive: true }); writeFileSync(file, JSON.stringify(candidates)); }
    return candidates;
}
/** Grids 131 on: each slot aims at an exact difficulty, 56.2 + 0.15 per grid rounded to a tenth. When the search falls
 * short of a target, two neighbouring grids may tie (seven do, 135 to 220): the criterion is a rank gap under five. Proven boards that hard are rare draws, so a seeded local search
 * moves one mine at a time from the nearest candidates (the drawing and the opening never move) and keeps a move only
 * when the board stays proven without guessing, solved one or two numbers at a time by the independent checker, with
 * most of the work left after the opening, and when it brings the difficulty nearer the target. At most 600 moves per
 * seed and three seeds: bounded work, the same on every machine. The board kept must also be won by the live hint. */
const targetOf = n => Math.round(10 * (56.2 + SLOPE * (n - 130))) / 10;
function climb(n, slot, candidates) {
    const file = cache && `${cache}/${GEN}-${GENERATOR_VERSION}-${CONSTRAINTS}-pick-${String(n + 1)}-${String(slot.w)}x${String(slot.h)}m${String(slot.mines)}-t${String(tries)}-x${excluded()}.json`;
    const { w, h, mines, drawing: name, at = [0, 0] } = slot, target = targetOf(n);
    const drawing = new Set();
    if (name) DRAWINGS[name].forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') drawing.add((y + at[1]) * w + x + at[0]); }));
    const measure = (layout, start) => {
        const level = curated('x', 'learning', layout, start, 0), proof = proveBoard(level), r = proof.rounds;
        if (proof.status !== 'solvable' || r.enumeration > 0 || r.count > 0 || r.simple + r.pair < 3) return null;
        if (initialState(level).revealedSafeCount > 0.55 * (w * h - mines) || seen.has(layout.join('/'))) return null;
        const v = checkGrid(level);
        if (v.status !== 'solved' || (v.hardest !== 'single' && v.hardest !== 'two')) return null;
        return { layout, start, rounds: r, score: difficulty(proof, w * h) };
    };
    // A cached pick is measured again like a fresh one (proof, checker, opening, exclusions, live hint): it is kept only
    // when the search without cache could have kept it.
    if (file && existsSync(file)) {
        const kept = JSON.parse(readFileSync(file, 'utf8'));
        const again = measure(kept.layout, kept.start);
        if (again && again.score === kept.score && wonByHints(curated('x', 'learning', kept.layout, kept.start, 0))) return again;
    }
    const random = new Random(77003 + n * 131);
    const seeds = [...candidates].sort((a, b) => Math.abs(a.score - target) - Math.abs(b.score - target)).slice(0, 3);
    let best = null;
    for (const seed of seeds) {
        let cur = seed;
        const zone = new Set([seed.start.y * w + seed.start.x, ...neighbours(w, h, seed.start.y * w + seed.start.x)]);
        for (let step = 0; step < 600 && cur.score !== target; step++) {
            const cells = cur.layout.join('').split(''), placed = [], empty = [];
            cells.forEach((c, i) => { if (c === '*') placed.push(i); else if (c === '.' && !zone.has(i)) empty.push(i); });
            const from = placed[Math.floor(random.next() * placed.length)] ?? 0, to = empty[Math.floor(random.next() * empty.length)] ?? 0;
            cells[from] = '.'; cells[to] = '*';
            const layout = Array.from({ length: h }, (_, y) => cells.slice(y * w, y * w + w).join(''));
            const next = measure(layout, cur.start);
            if (next && Math.abs(next.score - target) < Math.abs(cur.score - target)) cur = next;
        }
        if ((!best || Math.abs(cur.score - target) < Math.abs(best.score - target)) && wonByHints(curated('x', 'learning', cur.layout, cur.start, 0))) best = cur;
        if (best?.score === target) break;
    }
    if (file && best) { mkdirSync(cache, { recursive: true }); writeFileSync(file, JSON.stringify(best)); }
    return best;
}
/** Writes the grids found so far: an interrupted search resumes with --from=<grids written>. */
function write() {
    const body = out.map(g => `    { start: [${g.start.x}, ${g.start.y}], difficulty: ${g.difficulty}, layout: [\n${g.layout.map(r => `        '${r}',`).join('\n')}\n    ] },`).join('\n');
    writeFileSync('src/engines/demineur/grids.ts', `// Generated by scripts/search-demineur.js (seeded, offline): the ${out.length} progression boards, frozen.
// '.' safe, '*' mine, '#' mine of the drawing; \`start\` is the opening revealed before the first touch; \`difficulty\` is
// the solver's measure when the board was frozen (validate-demineur.js recomputes it).
// Provenance of the grids from \`from\` on (the earlier ones are frozen, fingerprint in tests/demineur.test.ts): search
// version, board generator version, constraints version (opening at most 55 % of the safe cells, three rounds at least,
// no enumeration nor count, independent checker one or two numbers at a time, won by the hint alone), tries and slope.
export const PROVENANCE = { from: ${from}, search: '${GEN}', generatorVersion: '${GENERATOR_VERSION}', constraints: '${CONSTRAINTS}', tries: ${tries}, slope: ${SLOPE} } as const;
export const GRIDS: readonly { start: readonly [number, number]; difficulty: number; layout: readonly string[] }[] = [
${body}
];
`);
}
// --only keeps every other grid as it is frozen: refused unless this run has the provenance grids.ts states (start,
// search, board generator and constraints versions, tries, slope), which write() would otherwise put on all of them.
if (only.size && !prefill) {
    const wanted = { from, search: GEN, generatorVersion: GENERATOR_VERSION, constraints: CONSTRAINTS, tries, slope: SLOPE };
    const differ = Object.keys(wanted).filter(k => PROVENANCE[k] !== wanted[k]);
    if (differ.length) {
        console.error(`--only refusé : ${differ.map(k => `${k} ${String(wanted[k])} au lieu de ${String(PROVENANCE[k])}`).join(', ')} (provenance de grids.ts). Relancer toute la suite sans --only.`);
        process.exit(2);
    }
}
/** The candidates a slot is chosen from, in the one order every path uses (prefill or not): the grids already chosen
 * left out, easiest first. climb() breaks ties in this order, so a pick never depends on the path that made it. */
function poolFor(n, slot) {
    return candidatesFor(n, slot).filter(c => !seen.has(c.layout.join('/'))).sort((a, b) => a.score - b.score);
}
for (const [n, slot] of SLOTS.entries()) {
    if (n < from) continue;
    if (only.size && !only.has(n)) { if (prefill) continue; const g = GRIDS[n]; if (!g) throw new Error(`Grille ${String(n + 1)} absente`); out.push(frozen(g)); seen.add(g.layout.join('/')); continue; }
    if (prefill) {
        const pool = poolFor(n, slot), p = n >= 130 ? climb(n, slot, pool) : null;
        console.log(`${String(n + 1)} candidats ${String(pool.length)}${n >= 130 ? ` cible ${String(targetOf(n))} retenue ${String(p?.score)}` : ''}`);
        continue;
    }
    const { w, h, mines, drawing: name } = slot;
    const candidates = poolFor(n, slot);
    if (!candidates.length) throw new Error(`Aucune grille prouvée pour la case ${String(n + 1)}`);
    // Target curve: from 2 to about 26, a gentle slope that the drawing slots (whose hardest boards are milder) can follow;
    // then 0.3 per grid up to about 55 on the larger boards.
    // From grid 31 on: won by the live hint, and not far under the four previous grids (at most 0.5 under the hardest
    // of them, at most 1 under the target), so that no grid falls back among easier ones.
    const target = n < 30 ? 2 + 0.8 * n : n < 130 ? 25.4 + 0.3 * (n - 29) : targetOf(n);
    const floor = n < 30 ? -Infinity : Math.min(target - 1, Math.max(...out.slice(-4).map(g => g.difficulty)) - 0.5);
    const ranked = [...candidates].sort((a, b) => Math.abs(a.score - target) - Math.abs(b.score - target));
    const won = c => wonByHints(curated('x', 'learning', c.layout, c.start, 0));
    const pick = n >= 130 ? climb(n, slot, candidates)
        : ranked.find(c => c.score >= floor && c.score <= target + 1.5 && won(c)) ?? ranked.find(c => c.score >= floor && won(c)) ?? ranked.find(won);
    if (!pick) throw new Error(`Aucune grille retenue pour la case ${String(n + 1)}`);
    out.push({ layout: pick.layout, start: pick.start, difficulty: pick.score, rounds: pick.rounds }); seen.add(pick.layout.join('/'));
    if (!only.size) write();
    console.log(`${String(n + 1).padStart(2)} ${w}×${h} ${mines} ${name ?? '-'} candidats ${candidates.length} difficulté ${pick.score} ${JSON.stringify(pick.rounds)} (min ${candidates[0].score}, max ${candidates.at(-1).score})`);
}
if (prefill) process.exit(0);
if (only.size) write();
const scores = out.map(g => g.difficulty), ranks = scores.map(v => scores.filter(u => u < v).length);
console.log('Écarts de rang :', ranks.map((r, i) => r - i).join(' '));
