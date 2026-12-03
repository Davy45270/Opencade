export interface DrawSlot { n: number; want: number; w: number; h: number; mines: number; starts: readonly number[]; drawing: ReadonlySet<number> }
export interface DrawOptions { start: { x: number; y: number }; drawing: ReadonlySet<number>; attempts: number }
export function drawsOf(n: number, want: number): number;
export function drawBoards<B, C>(slot: DrawSlot, generate: (w: number, h: number, mines: number, seed: number, options: DrawOptions) => B | null, accept: (board: B) => C | null): C[];
