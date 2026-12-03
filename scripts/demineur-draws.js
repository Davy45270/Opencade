// Bounded draws of one Démineur slot for scripts/search-demineur.js: the seeded generator is called a counted number of
// times (never a time limit), so the search gives the same output on any machine; and the identity of a slot in the
// search caches. Kept apart so that tests count the calls with a stand-in generator (DM01j) and check the keys (DM01k).
import { createHash } from 'node:crypto';
import { Random } from '../src/engines/shared/random.ts';

/** The cells of a slot's drawing (its '#' mask placed at `at`), as indices in the w × h board. */
export function drawingCells(slot, drawings) {
    const { w, drawing: name, at = [0, 0] } = slot, cells = new Set();
    if (name) drawings[name].forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') cells.add((y + at[1]) * w + x + at[0]); }));
    return cells;
}
/** Fingerprint of everything that defines a slot for the search (size, mines, drawing mask and place, rounds required or
 * forbidden), part of its cache keys: a slot defined otherwise never reads another's cache. */
export function slotKey(slot, drawings) {
    const { w, h, mines, drawing = null, at = [0, 0], need = [], forbid = [] } = slot;
    const mask = drawing ? drawings[drawing] : null;
    return createHash('sha256').update(JSON.stringify({ w, h, mines, drawing, mask, at, need, forbid })).digest('hex').slice(0, 12);
}
/** Fingerprint of the excluded layouts, independent of their insertion order. */
export function exclusionKey(seen) {
    return createHash('sha256').update([...seen].sort().join('|')).digest('hex').slice(0, 12);
}

/** Candidate target for a slot, with extra candidates for drawings from grid 131 on. */
export function candidatesOf(n, slot, tries) { return n >= 130 && slot.drawing ? 3 * tries : tries; }

/** Maximum number of mine moves tried from each starting board. */
export const MAX_CLIMB_STEPS = 600;

/** True when the drawing mines ('#') of a layout are exactly the slot's drawing cells. */
export function hasDrawing(layout, cells) {
    const marks = layout.join('').split('').flatMap((c, i) => c === '#' ? [i] : []);
    return marks.length === cells.size && marks.every(i => cells.has(i));
}

/** From grid 131 on (n ≥ 130, the boards are large): at most 1500 calls to the generator per slot, each drawing at most
 * 30 mine layouts (45 000 layouts). Before, 60 calls per candidate aimed at. */
export function drawsOf(n, want) { return n >= 130 ? Math.min(want * 60, 1500) : want * 60; }

/** Calls `generate(w, h, mines, seed, { start, drawing, attempts })` until `want` boards are accepted or the bound is
 * reached; `accept(board)` returns the candidate kept, or null. The openings are drawn among the twelve first `starts`. */
export function drawBoards({ n, want, w, h, mines, starts, drawing }, generate, accept) {
    const random = new Random(4527 + n * 31), candidates = [], draws = drawsOf(n, want);
    for (let t = 0; t < draws && candidates.length < want; t++) {
        const s = starts[Math.floor(random.next() * Math.min(starts.length, 12))] ?? 0;
        const c = generate(w, h, mines, 1000 * (n + 1) + t, { start: { x: s % w, y: Math.floor(s / w) }, drawing, attempts: 30 });
        if (!c) continue;
        const kept = accept(c);
        if (kept) candidates.push(kept);
    }
    return candidates;
}
