export interface DrawSlot { n: number; want: number; w: number; h: number; mines: number; starts: readonly number[]; drawing: ReadonlySet<number> }
export interface DrawOptions { start: { x: number; y: number }; drawing: ReadonlySet<number>; attempts: number }
export function drawsOf(n: number, want: number): number;
export function drawBoards<B, C>(slot: DrawSlot, generate: (w: number, h: number, mines: number, seed: number, options: DrawOptions) => B | null, accept: (board: B) => C | null): C[];
export interface SlotDefinition { w: number; h: number; mines: number; drawing?: string; at?: readonly [number, number]; need?: readonly string[]; forbid?: readonly string[] }
export function drawingCells(slot: SlotDefinition, drawings: Readonly<Record<string, readonly string[]>>): Set<number>;
export function slotKey(slot: SlotDefinition, drawings: Readonly<Record<string, readonly string[]>>): string;
export function exclusionKey(seen: ReadonlySet<string>): string;
export function candidatesOf(n: number, slot: Pick<SlotDefinition, 'drawing'>, tries: number): number;
export const MAX_CLIMB_STEPS: number;
export function hasDrawing(layout: readonly string[], cells: ReadonlySet<number>): boolean;
