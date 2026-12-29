import type { State } from '../../engines/ferraille/engine';
import { WORLD_SCALE } from './plan';

export function pose(s: State, won: boolean): string {
    if (won) return 'victoire';
    if (s.grace > 1500) return 'touche';
    if (s.crouched) return 'accroupi';
    if (!s.grounded) return s.hero.vy < 0 ? 'montee' : 'descente';
    if (s.hero.vx) return s.input.fire ? 'course-tir' : 'course';
    if (s.input.y) return s.input.y < 0 ? 'haut' : 'bas';
    return s.fireClock > 0 ? 'recul' : 'attente';
}

/** Local coordinates in drawing units, reflected around the centre of the soles.
 * The engine spawns a 4×4 shot inside the body. Project the muzzle onto its
 * centre line, keeping the barrel in front of the shoulder. */
export class Aim {
    x = 0;
    y = 0;
    angle = 0;
    /** The delay left by a lost life belongs to no shot. */
    idle = false;
    private launching = false;
    private clock = 0;
    private grace = 0;
    /** The engine empties the hand with the last grenade. The delay rises at each shot, and
     * only a grenade exceeds the 240 ms of the basic weapon: keep its launcher until the next one. */
    held(s: State): State['weapon'] {
        if (s.grace > this.grace && s.grace > 1000) {
            this.launching = false;
            this.idle = true;
        } else if (s.fireClock > this.clock) {
            this.launching = s.weapon === 'single' && s.fireClock > 240;
            this.idle = false;
        }
        this.clock = Math.max(0, s.fireClock);
        this.grace = s.grace;
        return this.launching && s.weapon === 'single' && s.fireClock > 0 ? 'grenade' : s.weapon;
    }
    update(s: State, scale: number, reach: number, rise: number, vertical = WORLD_SCALE, weapon: State['weapon'] | 'beam' = s.weapon): void {
        const beam = weapon === 'beam';
        let dx = beam ? 0 : Math.sign(s.input.x), dy = beam ? 0 : Math.sign(s.input.y);
        if (!dx && !dy) dx = s.facing;
        if ((!s.grounded || s.crouched) && dx && dy) dy = 0;
        if (weapon === 'grenade') {
            // The wagon keeps rolling forward even when firing backwards.
            const launch = Math.atan2(-260 * vertical / WORLD_SCALE, 170);
            this.angle = (dx || 1) * s.facing < 0 ? -Math.PI - launch : launch;
        } else this.angle = Math.atan2(dy * vertical / WORLD_SCALE, dx * s.facing);
        const length = Math.hypot(reach, rise) * scale;
        this.x = length * Math.cos(this.angle);
        this.y = ((dy > 0 ? 4 : 8) - s.hero.h) * vertical + length * Math.sin(this.angle);
    }
}

// Lower outline of the painted boot at alpha >= 130, relative to its pivot.
// Project the opaque sole, not the transparent corners of the rotated frame.
const sole = [-16,61, -13,62, -7,63, 10,65, 21,65, 28,64, 32,63, 35,62, 37,61, 39,59, 39,52];
export function soleDepth(angle: number): number {
    const sin = Math.sin(angle), cos = Math.cos(angle);
    let depth = 0;
    for (let i = 0; i < sole.length; i += 2) {
        depth = Math.max(depth, (sole[i] ?? 0) * sin + (sole[i + 1] ?? 0) * cos);
    }
    return depth + 1;
}
