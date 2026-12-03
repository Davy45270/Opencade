import type { LevelSpec, Preset, ReplayDefinition, ReplayResult } from '../../shell/replay';
import { STRATA, stratum, type Stratum } from './engine';

interface EmpiloSpec extends LevelSpec { stratum: Stratum }

export function tune(rules: Stratum, preset: Preset): Stratum {
    if (preset === 'normal') return rules;
    if (preset === 'detente') return { ...rules, gravity: rules.gravity * .7, preview: Math.max(3, rules.preview), timeMs: rules.timeMs * 1.3 };
    return { ...rules, gravity: rules.gravity * 1.25, preview: Math.max(1, rules.preview - 1), timeMs: rules.timeMs * .8 };
}

// Campaign policy at seed 456, locked × 1.1 rounded up.
export const PARS: readonly number[] = [
    16, 18, 24, 16, 15, 32, 32, 17, 51, 13,
    32, 22, 32, 11, 22, 27, 46, 13, 30, 26,
    20, 62, 47, 28, 39, 29, 57, 40, 41, 33,
];

export function stars(result: ReplayResult): 1 | 2 | 3 {
    const par = PARS[result.level] ?? 0;
    const pieces = result.moves ?? Infinity;
    return pieces <= par ? 3 : pieces <= 1.5 * par ? 2 : 1;
}

export function daily(seed: number) {
    const level = seed % STRATA.length;
    return { level, seed, stratum: stratum(level) };
}

export function marathon(depth: number): EmpiloSpec {
    const level = (depth - 1) % STRATA.length;
    return { level, stratum: { ...stratum(level), gravity: Math.min(8, 1 + .1 * depth), timeMs: 0 } };
}

export const empiloReplay = {
    stars,
    record: { metric: 'score', better: 'higher', label: 'points' },
    difficulty: {
        params: [{ name: 'gravity', harder: 'up' }, { name: 'preview', harder: 'down' }, { name: 'timeMs', harder: 'down' }],
        tune: (spec, preset) => ({ ...spec, stratum: tune(spec.stratum, preset) }),
    },
    daily,
    endless: { level: marathon },
} satisfies ReplayDefinition<EmpiloSpec>;
