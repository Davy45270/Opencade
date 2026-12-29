import { art } from './frames';
import { DT, GRAVITY, fanY, type Boss, type Input, type Shot } from '../../engines/ferraille/engine';
import type { Lot, Pose } from './lot';

export const DESTRUCTION_MS = 965;
export const BOSS_CHARGE = 120;
export const SHOOTER_CHARGE = 450;
export const DRONE_CHARGE = 640;

export const WAVE_Y = 250;

export function droneBomb(shot: Shot): boolean {
    // Undo gravity. Drone bombs start at 40 units/s.
    return shot.vy - GRAVITY * (2400 - shot.life) / 1000 < 90;
}

export function hostileFrame(shot: Shot, boss: Boss | null): string {
    const age = (2400 - shot.life) / 1000;
    if (shot.kind === 'bomb') {
        if (droneBomb(shot)) return art.direct.mBombe;
        return boss?.pattern === 'reactor' ? art.reacteur.reacteurBombe : art.direct.mBombe;
    }
    if (boss && Math.abs(shot.x - shot.vx * age - boss.x) < .01) {
        const y = shot.y - shot.vy * age;
        if (boss.pattern === 'sweep' && Math.abs(y - boss.y - 14) < .01) return art.faucheuse.faucheuseLame;
        if (Math.abs(y - WAVE_Y) < .01 && !shot.vy) return boss.pattern === 'reactor' ? art.reacteur.reacteurOnde : art.pilon.pilonOnde;
        if (Math.abs(y - fanY(boss)) < .01) return boss.pattern === 'reactor' ? art.reacteur.reacteurPlasma : art.direct.mSalve;
    }
    if (boss?.pattern === 'crossfire' && !shot.vy) return art.direct.mArc;
    return art.direct.missile;
}

/** The engine stops at victory. Only the wreck animation uses the scene's final elapsed time. */
export class Guardian {
    action: 'idle' | 'warning' | 'attack' | 'hit' | 'plates' | 'destruction' = 'idle';
    private hp = 0;
    private phase = 1;
    private hit = -Infinity;
    private change = -Infinity;
    private readonly cycles: string[] = [];
    private readonly hits: string[] = [];
    private readonly breaks: string[] = [];
    private readonly destruction: string;
    readonly gun: string;
    readonly otherGun: string;
    readonly plate: string;
    constructor(private lot: Lot, name: string) {
        for (let n = 1; n <= 3; n++) {
            this.cycles[n] = name + '/cycle' + String(n);
            this.hits[n] = name + '/impact' + String(n);
            this.breaks[n] = name + '/touche' + String(n);
        }
        this.destruction = name + '/destruction';
        this.gun = name + '-arme';
        this.otherGun = name + '-arme-d';
        this.plate = name + '-plaque';
    }
    reset(): void {
        this.hp = 0;
        this.phase = 1;
        this.hit = this.change = -Infinity;
    }
    pose(b: Boss, ticks: number, elapsed: number, reduced: boolean): Pose | undefined {
        const now = ticks * DT;
        if (b.hp < this.hp) this.hit = now;
        if (b.phase > this.phase) this.change = now;
        this.hp = b.hp;
        this.phase = b.phase;
        let key = this.cycles[b.phase], t = b.clock;
        this.action = b.pattern === 'sweep' && t < 1200 ? t < 200 ? 'warning' : 'attack'
            : t >= 300 && t < 600 ? 'warning' : t >= 600 && t < 760 ? 'attack' : 'idle';
        if (b.hp <= 0) {
            this.action = 'destruction';
            key = this.destruction;
            t = reduced ? DESTRUCTION_MS : elapsed;
        } else if (now - this.change < 180) {
            this.action = 'plates';
            key = this.breaks[b.phase];
            t = reduced ? 0 : now - this.change;
        } else if (now - this.hit < 180) {
            this.action = 'hit';
            key = this.hits[b.phase];
            t = reduced ? 0 : now - this.hit;
        } else if (reduced) {
            if (t < 300) t = 0;
            if (t >= 1200) t = 1200;
        }
        if (!key) return;
        const list = this.lot.poses.get(key), durations = this.lot.cadence[key]?.ms;
        if (!list || !durations) return;
        let i = 0;
        while (i < list.length - 1) {
            const duration = typeof durations === 'number' ? durations : durations[i];
            if (!duration || t < duration) break;
            t -= duration;
            i++;
        }
        return list[i];
    }
}

/** Ordinary controls for the live test scenario, driven by the attack clock. */
export function duelControls(b: Boss, heroX: number): Input {
    const t = b.clock;
    let x = b.pattern === 'sweep' && heroX < b.x - 80 ? 1 : 0;
    if (b.pattern === 'bombs' || b.pattern === 'reactor' && b.phase === 3) {
        if (t > 900 && t < 1180 || t >= 2300 && t < 2330) x = 1;
        else if (t >= 2000 && t < 2300) x = -1;
    }
    return { x, y: 0, fire: true, jump: b.pattern === 'crossfire' && t > 1100 && t < 1500 };
}
