import type { FingerProof, FingerState, FingerTarget } from '../finger-receipts';

interface FingerInput {
    paused:boolean;
    thumb:{x:number;y:number;dx:number;dy:number}|null;
    drift:boolean;
    bonus:number;
    special:number;
}
function fingerReceived(selector: string, before: FingerState, after: FingerState, target?: FingerTarget): boolean {
    const scene = after.fingerInput as FingerInput | undefined;
    const previous = before.fingerInput as FingerInput | undefined;
    const near = (a: unknown, b: number, tolerance = 1.5) => typeof a === 'number' && Math.abs(a - b) < tolerance;
    if (selector === '#resume') return true;
    if (selector.endsWith('-drift')) return scene?.drift===true;
    for(const action of ['special','bonus'] as const)
        if(selector.endsWith('-'+action)) return (scene?.[action] ?? 0)>(previous?.[action] ?? 0);
    if (selector.includes('canvas') && target && scene?.thumb) return near(scene.thumb.x + scene.thumb.dx, target.screenX) && near(scene.thumb.y + scene.thumb.dy, target.screenY);
    return false;
}

function fingerReleased(selectors: string[], before: FingerState, after: FingerState): boolean {
    const scene = after.fingerInput as FingerInput;
    if (selectors.includes('#resume')) return (after.fingerInput as { paused?: boolean } | undefined)?.paused === false;
    if(selectors.some(id=>id.endsWith('-drift')) && scene.drift) return false;
    return !selectors.some(id=>id.includes('canvas')) || scene.thumb===null;
}

export const fingerProof = { fingerReceived, fingerReleased } satisfies FingerProof;
