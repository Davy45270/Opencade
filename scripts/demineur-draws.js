// Bounded draws of one Démineur slot for scripts/search-demineur.js: the seeded generator is called a counted number of
// times (never a time limit), so the search gives the same output on any machine. Kept apart so that a test counts the
// calls with a stand-in generator (tests/demineur.test.ts, DM01i).
import { Random } from '../src/engines/shared/random.ts';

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
