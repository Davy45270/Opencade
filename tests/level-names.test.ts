import { describe, expect, test } from 'vitest';
import { LEVELS as TRAVERSE } from '../src/engines/traverse/engine';
import { LEVELS as EMPILO } from '../src/engines/empilo/engine';
import { LEVELS as SERPENTIN } from '../src/engines/serpentin/engine';
import { LEVELS as PEPITES } from '../src/engines/pepites/engine';

/** The level list writes "N · name": a name that carries its own number shows it twice ("1 · 1. Premier gué"). */
describe('Listes de niveaux : un seul numéro par niveau', () => {
    const games = { traverse: TRAVERSE, empilo: EMPILO, serpentin: SERPENTIN, pepites: PEPITES };
    for (const [id, levels] of Object.entries(games)) {
        test(`LN01 ${id} : aucun nom ne commence par son numéro`, () => {
            expect(levels.length).toBe(30);
            for (const level of levels) {
                expect(level.name.trim().length, id).toBeGreaterThan(0);
                expect(level.name, id).not.toMatch(/^\s*\d+\s*[.·:-]/);
            }
        });
    }
});
