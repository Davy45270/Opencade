export type Preset = 'detente' | 'normal' | 'expert';
export type Better = 'higher' | 'lower';

export interface ReplayResult {
    level: number;
    score: number;
    ms: number;
    moves?: number;
    lives?: number;
    helps?: number;
}

export interface LevelSpec {
    level: number;
    seed?: number;
}

export interface ReplayDefinition<Spec extends LevelSpec = LevelSpec> {
    stars(result: ReplayResult): 1 | 2 | 3;
    record: { metric: 'score' | 'ms' | 'moves' | 'depth'; better: Better; label: string };
    difficulty?: {
        params: readonly { name: string; harder: 'up' | 'down' }[];
        tune(spec: Spec, preset: Preset): Spec;
    };
    daily?: (seed: number) => Spec;
    endless?: { level(depth: number): Spec };
}
