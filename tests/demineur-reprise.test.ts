import { describe, expect, test } from 'vitest';
import { Engine, type RunSave } from '../src/engines/demineur/engine';
import { LEVELS } from '../src/engines/demineur/levels';

/** Resume of a saved run: the clock and the consistency of the saved cells (spec "Persistance"). */
function covered(e: Engine): { x: number; y: number } {
    const c = e.state.cells.find(cell => !cell.revealed && cell.mark === 'none');
    if (!c) throw new Error('aucune case couverte');
    return { x: c.x, y: c.y };
}
function safeCovered(e: Engine): { x: number; y: number } {
    const c = e.state.cells.find(cell => !cell.revealed && !cell.mine && cell.mark === 'none');
    if (!c) throw new Error('aucune case sûre couverte');
    return { x: c.x, y: c.y };
}
const curatedIndexes = LEVELS.map((level, i) => (level.generation.type === 'curated' ? i : -1)).filter(i => i >= 0);
const sample = [...new Set([curatedIndexes[0], curatedIndexes[29], curatedIndexes[133], curatedIndexes.at(-1)])].filter((i): i is number => i !== undefined);

describe('Démineur : reprise d’une partie sauvegardée', () => {
    test('DR01 un drapeau posé avant de creuser ne démarre pas le chrono à la reprise', () => {
        expect(sample.length).toBeGreaterThan(0);
        for (const index of sample) {
            const e = new Engine();
            e.loadLevel(index);
            const c = covered(e);
            expect(e.flag(c.x, c.y)).toBe(true);
            e.advance(5000);
            expect(e.clock).toBe(false);
            expect(e.elapsedMs).toBe(0);
            const back = Engine.restore(JSON.parse(JSON.stringify(e.serialize())));
            expect(back, LEVELS[index]?.name).not.toBeNull();
            back?.advance(5000);
            expect(back?.clock, LEVELS[index]?.name).toBe(false);
            expect(back?.elapsedMs, LEVELS[index]?.name).toBe(0);
            // The clock starts at the first cell the player reveals, as before the save.
            const s = back ? safeCovered(back) : c;
            expect(back?.reveal(s.x, s.y)).toBe(true);
            back?.advance(1000);
            expect(back?.elapsedMs).toBe(1000);
        }
    });
    test('DR02 une reprise juste après avoir creusé garde le chrono en marche', () => {
        for (const index of sample) {
            const e = new Engine();
            e.loadLevel(index);
            const s = safeCovered(e);
            expect(e.reveal(s.x, s.y)).toBe(true);
            if (e.status !== 'playing') continue;
            const back = Engine.restore(JSON.parse(JSON.stringify(e.serialize())));
            back?.advance(2000);
            expect(back?.clock, LEVELS[index]?.name).toBe(true);
            expect(back?.elapsedMs, LEVELS[index]?.name).toBe(2000);
        }
    });
    test('DR03 une sauvegarde de progression sans l’ouverture révélée est refusée', () => {
        for (const index of sample) {
            const e = new Engine();
            e.loadLevel(index);
            const save = e.serialize() as RunSave;
            expect(Engine.restore(save), LEVELS[index]?.name).not.toBeNull();
            expect(Engine.restore({ ...save, revealed: '0'.repeat(save.revealed.length) }), LEVELS[index]?.name).toBeNull();
            // One cell of the opening hidden again: still inconsistent.
            const first = save.revealed.indexOf('1');
            const partial = `${save.revealed.slice(0, first)}0${save.revealed.slice(first + 1)}`;
            expect(Engine.restore({ ...save, revealed: partial }), LEVELS[index]?.name).toBeNull();
        }
    });
    test('DR04 des marques « ? » sont refusées dans un mode qui ne les permet pas', () => {
        for (const index of sample) {
            const e = new Engine();
            e.loadLevel(index);
            expect(e.level.rules.questionMarks).toBe(false);
            const save = e.serialize() as RunSave;
            const i = save.revealed.indexOf('0');
            const marks = `${save.marks.slice(0, i)}?${save.marks.slice(i + 1)}`;
            expect(Engine.restore({ ...save, marks }), LEVELS[index]?.name).toBeNull();
            const all = save.revealed.split('').map(r => (r === '1' ? '.' : '?')).join('');
            expect(Engine.restore({ ...save, marks: all }), LEVELS[index]?.name).toBeNull();
        }
    });
    test('DR05 une partie classique commencée sans sa première case révélée est refusée', () => {
        const e = new Engine();
        e.loadClassic('beginner', 77);
        expect(e.reveal(4, 4)).toBe(true);
        if (e.status !== 'playing') return;
        const save = e.serialize() as RunSave;
        expect(Engine.restore(save)).not.toBeNull();
        expect(Engine.restore({ ...save, revealed: '0'.repeat(save.revealed.length) })).toBeNull();
    });
    test('DR06 un champ invalide rend la sauvegarde illisible', () => {
        const index = sample[0] as number;
        const e = new Engine();
        e.loadLevel(index);
        const c = covered(e);
        expect(e.flag(c.x, c.y)).toBe(true);
        const save = e.serialize() as RunSave;
        expect(Engine.restore(save)).not.toBeNull();
        const hidden = save.revealed.indexOf('0', save.marks.indexOf('F') + 1);
        const bad: Array<[string, Record<string, unknown>]> = [
            ['marque inconnue', { marks: `${save.marks.slice(0, hidden)}x${save.marks.slice(hidden + 1)}` }],
            ['révélation inconnue', { revealed: `${save.revealed.slice(0, hidden)}2${save.revealed.slice(hidden + 1)}` }],
            ['statut fini', { status: 'won' }],
            ['statut absent', { status: undefined }],
            ['premier clic hors grille', { firstClick: { x: -1, y: -1 } }],
            ['premier clic déplacé', { firstClick: { x: (save.firstClick?.x ?? 0) + 1, y: save.firstClick?.y ?? 0 } }],
            ['temps non numérique', { elapsedMs: 'abc' }],
            ['temps négatif', { elapsedMs: -1 }],
            ['aides non numériques', { hints: 'x' }],
            ['tour négatif', { turn: -1 }],
        ];
        for (const [label, patch] of bad) expect(Engine.restore({ ...save, ...patch }), label).toBeNull();
        const classic = new Engine();
        classic.loadClassic('beginner', 77);
        const ready = classic.serialize() as RunSave;
        expect(Engine.restore(ready)).not.toBeNull();
        expect(Engine.restore({ ...ready, status: 'playing' }), 'classique prêt marqué en cours').toBeNull();
        expect(classic.reveal(4, 4)).toBe(true);
        const started = classic.serialize() as RunSave;
        expect(Engine.restore({ ...started, status: 'ready' }), 'classique commencé marqué prêt').toBeNull();
        expect(Engine.restore({ ...started, firstClick: { x: -1, y: -1 } }), 'classique hors grille').toBeNull();
    });
    test('DR07 un temps compté avant la première case révélée repart de zéro', () => {
        for (const index of sample) {
            const e = new Engine();
            e.loadLevel(index);
            const save = { ...(e.serialize() as RunSave), elapsedMs: 5000 };
            const back = Engine.restore(save);
            expect(back, LEVELS[index]?.name).not.toBeNull();
            expect(back?.clock).toBe(false);
            expect(back?.elapsedMs, LEVELS[index]?.name).toBe(0);
            const s = back ? safeCovered(back) : { x: 0, y: 0 };
            expect(back?.reveal(s.x, s.y)).toBe(true);
            back?.advance(1000);
            expect(back?.elapsedMs, LEVELS[index]?.name).toBe(1000);
        }
    });
    test('DR08 une seule case cachée suffit à refuser la sauvegarde', () => {
        for (const index of sample) {
            const e = new Engine();
            e.loadLevel(index);
            const save = e.serialize() as RunSave;
            const last = save.revealed.lastIndexOf('1');
            const partial = `${save.revealed.slice(0, last)}0${save.revealed.slice(last + 1)}`;
            expect(Engine.restore({ ...save, revealed: partial }), LEVELS[index]?.name).toBeNull();
        }
        const c = new Engine();
        c.loadClassic('beginner', 77);
        expect(c.reveal(4, 4)).toBe(true);
        expect(c.status).toBe('playing');
        const save = c.serialize() as RunSave;
        expect(save.revealed.split('1').length - 1).toBeGreaterThan(1);
        const i = 4 * c.width + 4;
        const partial = `${save.revealed.slice(0, i)}0${save.revealed.slice(i + 1)}`;
        expect(Engine.restore({ ...save, revealed: partial })).toBeNull();
    });
    test('DR09 le chrono du défi du jour continue après la reprise', () => {
        const e = new Engine();
        e.loadDaily(20261203);
        const s = safeCovered(e);
        expect(e.reveal(s.x, s.y)).toBe(true);
        if (e.status !== 'playing') return;
        e.advance(3000);
        expect(e.clock).toBe(true);
        const back = Engine.restore(JSON.parse(JSON.stringify(e.serialize())));
        expect(back).not.toBeNull();
        back?.advance(2000);
        expect(back?.clock).toBe(true);
        expect(back?.elapsedMs).toBe(5000);
    });
    test('DR10 graine et compteurs doivent être ceux que la sauvegarde écrit', () => {
        const e = new Engine();
        e.loadLevel(sample[0] as number);
        const save = e.serialize() as RunSave;
        expect(Engine.restore({ ...save, turn: 0.5 }), 'tour fractionnaire').toBeNull();
        expect(Engine.restore({ ...save, hints: 0.5 }), 'aides fractionnaires').toBeNull();
        const c = new Engine();
        c.loadClassic('beginner', 77);
        expect(c.reveal(4, 4)).toBe(true);
        const started = c.serialize() as RunSave;
        expect(Engine.restore(started)).not.toBeNull();
        expect(Engine.restore({ ...started, seed: '77' as unknown as number }), 'graine texte').toBeNull();
        expect(Engine.restore({ ...started, seed: undefined as unknown as number }), 'graine absente').toBeNull();
        expect(Engine.restore({ ...started, seed: 7.5 }), 'graine fractionnaire').toBeNull();
    });
    test('DR11 toute ouverture sauvegardée reste rechargeable', () => {
        // A covered safe cell next to a revealed zero is a legal state (a flag stops the flood and may be lifted later),
        // so the save cannot be checked for closed cascades; every real opening must still load.
        for (let index = 0; index < LEVELS.length; index++) {
            const e = new Engine();
            e.loadLevel(index);
            expect(Engine.restore(JSON.parse(JSON.stringify(e.serialize()))), LEVELS[index]?.name).not.toBeNull();
        }
        for (const kind of ['beginner', 'intermediate', 'expert'] as const) {
            for (const seed of [1, 77, 2026]) {
                const g = new Engine();
                g.loadClassic(kind, seed);
                expect(g.reveal(Math.floor(g.width / 2), Math.floor(g.height / 2))).toBe(true);
                if (g.status !== 'playing') continue;
                expect(Engine.restore(JSON.parse(JSON.stringify(g.serialize()))), `${kind} ${String(seed)}`).not.toBeNull();
            }
        }
    });
});
