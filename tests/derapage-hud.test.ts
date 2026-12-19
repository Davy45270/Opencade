import { describe, expect, it } from 'vitest';
import { cupOrder, portraitCupBadge } from '../src/games/derapage/hud';

describe('Dérapage portrait HUD', () => {
    it('shows the cup round, the player points and the cumulative order of the five drivers', () => {
        expect(portraitCupBadge(1, 12, [0, 2, 1, 4, 3])).toBe('COUPE 1/4 · 12 pts · 1›3›2›5›4');
        expect(portraitCupBadge(4, 0)).toBe('COUPE 4/4 · 0 pts');
        expect(cupOrder([3, 0, 1, 2, 4])).toBe('4›1›2›3›5');
    });
});
