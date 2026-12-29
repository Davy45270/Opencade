import { art, modules, bonuses, shots } from './frames';
import type Phaser from 'phaser';
import { DT, fanY, TILE, type Enemy, type Shot, type State } from '../../engines/ferraille/engine';
import { pistonBox, pistonClosed, type TerrainModule } from '../../engines/ferraille/modules';
import { BEAM_REACH, BEAM_HALF_HEIGHT, BLAST_RADIUS, type Impacts } from './impacts';
import { Guardian, WAVE_Y, BOSS_CHARGE, hostileFrame, SHOOTER_CHARGE, DRONE_CHARGE } from './guardian';
import { dawn, glass, type Lot } from './lot';
import { Aim, pose, soleDepth } from './pose';
import { rangedDuel, landscapeBodyScale, portraitBodyScale, ARENA_ENTRY, BLEED, FIELD_HEIGHT, WORLD_SCALE as Z, type FerraillePlan } from './plan';
import { VIEW } from './world-art';

// Phaser 4 TintModes, kept local so the renderer can also run headless.
const MULTIPLY = 0, FILL = 1;
export const CHARGE_START = 1200;
const MIST = 0xd9f4f3, MIST_ALPHA = .48;
function mix(from: number, to: number, t: number): number {
    return (Math.round((from >> 16) * (1 - t) + (to >> 16) * t) << 16)
        | (Math.round(((from >> 8) & 255) * (1 - t) + ((to >> 8) & 255) * t) << 8)
        | Math.round((from & 255) * (1 - t) + (to & 255) * t);
}

// Distances from the 330 × 235 hull pivot, in source pixels. The two
// aircraft retain a small gap below the skids or lower wing.
const rides: Record<string, { factor: number; seat: number; offset: number }> = {
    boubou: { factor: 1.65, seat: 171, offset: 9 },
    caliroux: { factor: 1.7, seat: 130, offset: 6 },
    pestouille: { factor: 1.8, seat: 136, offset: 0 },
    tutu: { factor: 1.65, seat: 137, offset: 7 },
    lumi: { factor: 2, seat: 156, offset: 25 },
};

// In portrait the lens is wide: enlarge pilot and hull together, from the
// ground, until the drawing is at least 56 CSS pixels tall between its opaque rows.
function rideScale(plan: FerraillePlan, ride: { factor: number; seat: number; offset: number }): number {
    const height = (ride.seat - ride.offset) * ride.factor + 304 - 90;
    return plan.overlay ? Z / 13 : Math.max(Z / 13, 62 / (plan.zoom * height));
}

// Height of the painted crown above the standing collision box,
// measured from the centre of a grazing four-unit shot.
export function hostileLift(plan: FerraillePlan, dpr: number, vehicle?: string): number {
    const limit = 1 / (dpr * plan.zoom);
    const ride = vehicle ? rides[vehicle] : undefined;
    const height = ride
        ? (ride.seat - ride.offset) * Math.min(rideScale(plan, ride) * ride.factor, limit) + (304 - 90) * Math.min(rideScale(plan, ride), limit)
        : 304 * Math.min(plan.overlay ? landscapeBodyScale(plan) : portraitBodyScale(plan), limit);
    // A shot first overlaps from above when its centre is two units
    // above the box. Align that centre with the painted crown.
    const unit = plan.vertical ?? Z;
    return Math.max(0, height - 24 * unit);
}

// Only clear the painted head for a true overflight. The approach is
// linear, starting at the physical launch position at the earliest.
// A descending ray that enters the box is a hit, not an overflight.
export function shotLift(lift: number, vertical: number, shot: Shot, hero: State['hero'], pixel: number): number {
    const gap = hero.y - shot.y - shot.h;
    if (gap < 0 || !shot.vx || (!shot.vy && shot.y === WAVE_Y)) return 0;
    const dx = (hero.x + hero.w / 2 - shot.x - shot.w / 2) * Math.sign(shot.vx);
    const edge = (hero.w + shot.w) / 2;
    const speed = Math.abs(shot.vx);
    const slope = shot.vy / speed;
    const travel = speed * (2400 - shot.life - DT) / 1000;
    // Reject a muzzle still inside the first step, a ray born behind
    // the hero or one that reaches the box before clearing its far edge.
    if (travel <= 0 || dx + travel < -edge || dx - edge > speed * shot.life / 1000) return 0;
    if (gap < slope * Math.max(0, dx + edge)) return 0;
    // Join the crown along a straight segment. Once above it, keep
    // the minimum clearance until the physical ray clears it naturally.
    // The 187-wide head sits four source pixels off centre on the
    // 304-high standing pose. Use its extent even at the widest zoom.
    const radius = (lift + 24 * vertical) * 98 / (304 * Z);
    const distance = Math.max(0, dx - Math.max(edge, radius));
    const above = slope < 0 ? gap / -slope : travel;
    const approach = Math.min(48, distance + Math.min(travel, above));
    if (distance >= approach) return 0;
    // One device pixel separates the luminous centre from the crown.
    const target = lift + pixel - (gap - slope * distance) * vertical;
    return Math.max(0, target) * (1 - distance / approach);
}

const DEG = Math.PI / 180;
const pits = {
    factory: { lip: 0x413742, wall: 0x6a4140, edge: 0xffad48, glow: 0xbc4028, wallTile: art.factory.uCroix },
    jungle: { lip: 0x234144, wall: 0x415444, edge: 0xb9ed95, glow: 0x238989, wallTile: art.jungle.jPierre },
    desert: { lip: 0x632f30, wall: 0xa65733, edge: 0xffca73, glow: 0xc36d37, wallTile: art.desert.d3Gres },
    night: { lip: 0x332448, wall: 0x463867, edge: 0xbccaff, glow: 0x6641bc, wallTile: art.night.n3Croix },
};
const plants = ['j-fleurs', 'j-fougere', 'j-hibiscus'];
const explosions = Array.from({ length: 10 }, (_, i) => 'explosion' + String(i));
const weapons = { single: 'arme/single', bounce: 'arme/bounce', burst: 'arme/burst', flame: 'arme/flame', grenade: 'arme/grenade', fan: 'arme/fan' };
const emptyModules: NonNullable<State['modules']> = [];

/** One display list, in paint order. Only the page, transform and tint change. */
export class Jungle {
    private readonly outlined: boolean;
    private readonly canvas: boolean;
    private rim = 0;
    private pool: Phaser.GameObjects.Image[];
    private used = 0;
    private budget = 0;
    // 48 shots × (four outlines, colour and two trails), plus both fighters,
    // enemies and warning marks. Machines have a separate allowance.
    private readonly combat = 768;
    private readonly machinery = 384;
    private limit = 1;
    private rideScale = Z / 13;
    /** Drawn muzzle of the vehicle, or nothing on foot. */
    private muzzle?: { x: number; y: number };
    private zoom = 1;
    private vertical = Z;
    private left = 0;
    private top = 0;
    private span = 0;
    private height = 0;
    private lift = 0;
    private bodyScale = .29;
    private aim = new Aim();
    readonly friend: string;
    private readonly beam: string;
    private readonly actions = new Map<string, string>();
    constructor(scene: Phaser.Scene, readonly lot: Lot, hudCamera: Phaser.Cameras.Scene2D.Camera) {
        this.canvas = scene.game.renderer.type === 1; // Phaser.CANVAS lacks per-corner alpha.
        if (lot.level.guardian) this.guardian = new Guardian(lot, lot.level.guardian);
        this.friend = lot.friend;
        this.beam = 'v4-' + this.friend + '-super';
        const prefix = this.friend + '/';
        for (const key of lot.poses.keys()) if (key.startsWith(prefix)) this.actions.set(key.slice(prefix.length), key);
        this.outlined = lot.level.thirdLot;
        this.pool = Array.from({ length: (this.outlined ? 1536 : 1024) + this.combat + this.machinery }, () => scene.add.image(0, 0, '__WHITE').setVisible(false));
        hudCamera.ignore(this.pool);
    }
    images() {
        return this.pool.slice(0, this.used).filter(image => image.visible && image.alpha > 0)
            .map(image => ({ name: image.frame.name, x: image.x, y: image.y, width: image.displayWidth, bottom: image.getBounds().bottom,
                sole: image.frame.name === 'tibia' ? image.y + soleDepth(image.rotation) * image.scaleY : undefined }));
    }
    stats() {
        return { capacity: this.pool.length, used: this.used, visible: this.pool.slice(0, this.used).map(image => image.frame.name) };
    }
    reset(): void {
        this.values.clear();
        this.changes.clear();
        this.guardian?.reset();
    }
    destroy(): void { for (const image of this.pool) image.destroy(); }
    private x(u: number): number { return (u - this.left) * Z; }
    private y(v: number): number { return (256 - this.top) * Z + (v - 256) * this.vertical + VIEW.worldTop; }
    private put(name: string, x: number, y: number, sx: number, sy = sx, angle = 0, tone = 1, alpha = 1, mist = false): void {
        if (this.used >= this.budget) return;
        const f = this.lot.frames.get(name);
        if (!f) return;
        if (!angle && sx > 0 && (x + (f.w - f.px) * sx < -BLEED || x - f.px * sx > this.span + BLEED)) return;
        const radius = Math.max(f.w * Math.abs(sx), f.h * Math.abs(sy));
        if (x + radius < -BLEED || x - radius > this.span + BLEED) return;
        const image = this.pool[this.used];
        if (!image) return;
        this.used++;
        if (this.rim) {
            const offset = 4 / (3 * this.zoom);
            if (this.rim <= 2) x += this.rim === 1 ? offset : -offset;
            else y += this.rim === 3 ? offset : -offset;
            alpha *= .88;
        }
        image.setTexture(f.page.key, name).setDisplayOrigin(f.px, f.py).setPosition(x, y)
            .setScale(Math.sign(sx) * Math.min(this.limit, Math.abs(sx)), Math.sign(sy) * Math.min(this.limit, Math.abs(sy)))
            .setRotation(angle).setTintMode(this.rim || mist ? FILL : MULTIPLY)
            .setTint(this.rim ? 0xfff4cd : mist ? MIST : Math.round(255 * tone) * 0x010101).setAlpha(alpha).setVisible(true);
    }
    private box(name: string, x: number, y: number, w: number, h: number, facing = 1, alpha = 1): void {
        const f = this.lot.frames.get(name);
        if (f) this.put(name, x, y, facing * w / f.w, h / f.h, 0, 1, alpha);
    }
    private strip(name: string, y: number, scale: number, factor: number, mist = 0, opacity = 1, horizontal = scale, tone = 1): void {
        const f = this.lot.frames.get(name);
        if (!f) return;
        const width = Math.max(1, Math.floor(f.w * horizontal * this.zoom)) / this.zoom;
        const phase = this.scroll * factor;
        const first = Math.floor((phase - BLEED) / width) * width - phase;
        for (let x = first; x < this.span + BLEED; x += width) {
            const edge = Math.round(x * this.zoom) / this.zoom;
            const index = this.used;
            this.put(name, edge, y, width / f.w, scale, 0, tone, opacity);
            if (name === 'zenith-fondu' && index < this.used) this.pool[index]?.setAlpha(0, 0, 1, 1);
            if (mist) this.put(name, edge, y, width / f.w, scale, 0, 1, mist, true);
        }
    }
    private scroll = 0;
    private skyline(base: number, scale: number, ceiling: number, sky?: Phaser.GameObjects.Graphics): void {
        const night = this.lot.level.theme === 'night';
        const horizon = night ? 'n3-horizon' : 'd3-horizon';
        const zenith = night ? 'n3-zenith' : 'd3-zenith';
        const seam = base - 728 * scale;
        const upper = Math.min(this.limit, Math.max(0, seam - ceiling + 1) / 300);
        const top = seam - 300 * upper + 1;
        if (top > ceiling + 1) {
            const depth = dawn.bands.length * dawn.step * upper;
            // Let the extension show through the upper 160 rows of clouds.
            const cap = night ? 0x100d2b : 0x141941;
            const steps = 18;
            for (let i = 0; i < steps; i++) {
                const h = (top - ceiling + depth) / steps;
                sky?.fillStyle(mix(night ? 0x06061a : 0x090c29, cap, i / (steps - 1)));
                sky?.fillRect(-BLEED, ceiling + i * h, this.span + 2 * BLEED, h + 1);
            }
            if (!this.canvas) this.strip('zenith-fondu', top, upper, .15, 0, 1, scale);
            else for (let i = 0; i < dawn.bands.length; i++) {
                const t = i / (dawn.bands.length - 1);
                this.strip(dawn.bands[i] ?? '', top + i * dawn.step * upper, upper, .15, 0, t * t * (3 - 2 * t), scale);
            }
            this.strip('zenith-bas', top + depth, upper, .15, 0, 1, scale);
        } else if (upper) this.strip(zenith, top, upper, .15, 0, 1, scale);
        this.strip(horizon, seam, scale, .15, 0, 1, scale * 1140 / 1660);
        if (night) this.put('n3-lune', this.span * .69, ceiling + (base - ceiling) * .23, scale);
        const phase = this.scroll * .39, step = 670 * scale;
        for (let i = Math.floor((phase - BLEED) / step) - 1; i * step - phase < this.span + BLEED; i++) {
            const name = this.lot.level.motifs[(i % 3 + 3) % 3];
            if (name) this.put(name, (i + .5) * step - phase, base, scale);
        }
    }
    private landscape(base: number, scale: number, ceiling: number): void {
        const level = this.lot.level, factory = level.theme === 'factory';
        if (factory) {
            const roof = base - 960 * scale;
            if (roof <= ceiling + 2 * BLEED) this.strip('u-halle', roof, scale, .15);
            else {
                for (let i = 0; i < glass.bands.length; i++) {
                    this.strip(glass.bands[i] ?? '', roof + i * glass.step * scale, scale, .15, 0, (i + 1) / glass.bands.length);
                }
                this.strip('halle-basse', roof + glass.bands.length * glass.step * scale, scale, .15);
            }
        } else {
            this.strip('ciel', base - 1090 * scale, scale, .15);
            this.strip('cascade', base - 624 * scale, scale, .3, .24);
            this.strip('jungle', base - 650 * scale, scale, .39, MIST_ALPHA);
        }
        const phase = this.scroll * .39;
        const step = (factory ? 780 : 1785) * scale;
        for (let i = Math.floor((phase - BLEED) / step) - 1; i * step - phase < this.span + BLEED; i++) {
            const x = (i + (factory ? .5 : .6)) * step - phase;
            const name = level.motifs[(i % 3 + 3) % 3];
            if (!name) continue;
            const veil = factory ? .59 : MIST_ALPHA;
            if (name === 'u-poche') {
                const parts = this.lot.poses.get('usine/poche')?.[0]?.pieces;
                if (parts) for (const [part, dx, dy, angle, size] of parts) {
                    const k = scale * size;
                    if (part === art.direct.chaine && dy === -950) {
                        for (let bottom = base + (dy - 134) * scale; bottom > ceiling; bottom -= 134 * scale) {
                            this.put(part, x + dx * scale, bottom, k);
                            this.put(part, x + dx * scale, bottom, k, k, 0, 1, veil, true);
                        }
                    }
                    this.put(part, x + dx * scale, base + dy * scale, k, k, angle * DEG);
                    this.put(part, x + dx * scale, base + dy * scale, k, k, angle * DEG, 1, veil, true);
                }
            } else {
                this.put(name, x, base, scale);
                this.put(name, x, base, scale, scale, 0, 1, veil, true);
            }
        }
    }
    private pits(s: State, first: number, last: number, ground: number, end: number, sky: Phaser.GameObjects.Graphics): void {
        if (end <= ground) return;
        const row = 16 * s.columns;
        const style = pits[s.theme];
        const unit = TILE * Z;
        // A collapsed bridge changes the last row in place. A shallow recess
        // in row 16 alone still has a floor and must never look lethal.
        let col = Math.max(0, first);
        while (col < Math.min(last, s.columns)) {
            if (s.tiles[row + col]) { col++; continue; }
            const shallow = s.tiles[row + s.columns + col];
            const depth = Math.min(shallow ? TILE * this.vertical : Infinity, end - ground);
            const visible = Math.max(depth * .7, depth - BLEED);
            let start = col;
            while (start > 0 && !s.tiles[row + start - 1] && s.tiles[row + s.columns + start - 1] === shallow) start--;
            while (col < s.columns && !s.tiles[row + col] && s.tiles[row + s.columns + col] === shallow) col++;
            const left = this.x(start * TILE), width = (col - start) * unit;
            const bottom = this.lot.level.lava ? 0xf35519 : style.glow;
            const bands = Math.min(64, Math.max(16, Math.ceil(depth * this.zoom)));
            for (let i = 0; i < bands; i++) {
                const t = Math.min(1, i * depth / ((bands - 1) * visible));
                sky.fillStyle(shallow ? mix(style.lip, style.wall, t) : t < .58 ? mix(style.lip, 0x090816, t / .58) : mix(0x090816, bottom, ((t - .58) / .42) ** 2));
                sky.fillRect(left, ground + i * depth / bands, width, depth / bands + .5);
            }
            if (shallow) continue;
            // Stagger the lights independently of the overlapping banks of mist.
            for (let i = 0; i < 7; i++) {
                const x = left + (i + .25 + ((start + i * 7) % 5) / 8) * width / 7;
                const y = end - depth * (.18 + ((start + i * 5) % 7) * .045);
                const radius = Math.min(width * .18, visible * (.19 + ((start + i * 3) % 5) * .045));
                sky.fillStyle(bottom, .1);
                sky.fillCircle(Math.max(left + radius, Math.min(left + width - radius, x)), ground + visible, radius);
                sky.fillStyle(this.lot.level.lava ? 0xffc149 : style.edge, .55);
                sky.fillCircle(x, y, 1.2);
            }
            if (this.lot.level.lava) {
                const count = Math.ceil(width / (240 * this.limit));
                const h = Math.min(depth * .32, 162 * this.limit);
                for (let i = 0; i < count; i++) this.box(art.direct.mLave, left + (i + .5) * width / count, ground + visible + h * .12, width / count, h);
            }
            // Recess the fractured faces below the collision edge. The two
            // overgrown jungle corners have opposite silhouettes.
            const block = Math.min(unit, 128 * this.limit);
            for (let side = -1; side <= 1; side += 2) {
                const edge = side === 1 ? left : left + width;
                const lip = Math.min(width * .18, block * .5);
                sky.fillStyle(style.wall);
                sky.fillTriangle(edge, ground, edge + side * lip, ground + depth * .23, edge, end);
                sky.fillStyle(style.edge);
                sky.fillTriangle(edge, ground, edge + side * lip * .68, ground + block * .22, edge, ground + block * .47);
                for (let j = 0; j * block < depth; j++) {
                    const y = ground + j * block;
                    const w = lip * (.46 + ((start + j * 3 + side) & 3) * .12);
                    this.put(style.wallTile, edge + side * w * .42, y + block, w / 128, block / 128,
                        side * .1, .52 - .38 * (y - ground) / depth);
                }
                if (s.theme === 'jungle') {
                    this.box(side === 1 ? art.direct.trouDroite : art.direct.trouGauche, edge - side * block * .19, ground + block, block * .82, block);
                } else {
                    this.put(style.wallTile, edge, ground + block * .46, .52 * block / 128, .36 * block / 128, side * .52, .78);
                }
            }
        }
    }
    private terrain(s: State, p: FerraillePlan, still: boolean, sky?: Phaser.GameObjects.Graphics): void {
        const start = VIEW.worldTop + (FIELD_HEIGHT - p.decorHeight) / 2 - BLEED;
        const end = start + p.decorHeight + 2 * BLEED;
        const scale = Math.min(this.limit, (end - start) / 1110);
        const ground = this.y(256);
        const base = Math.min(end, Math.max(start + 740 * scale, ground));
        // Match the top edge of the painted sky without stretching a source pixel.
        const factory = this.lot.level.theme === 'factory';
        const gap = base - (factory ? 960 : 1090) * scale - start;
        this.scroll = still ? 0 : this.left * Z;
        if (this.outlined) {
            sky?.fillStyle(s.theme === 'night' ? 0x1d1728 : 0x42232b);
            sky?.fillRect(-BLEED, base - 1, this.span + 2 * BLEED, end - base + 1);
            this.skyline(base, scale, start, sky);
        } else if (sky) {
            // Both the hall and the 713-pixel sky are opaque. Only fill the uncovered rows.
            const bottom = base - (factory ? 0 : 377) * scale - 1;
            sky.fillStyle(0x5d9bcb);
            sky.fillRect(-BLEED, bottom, p.span + 2 * BLEED, end - bottom);
            if (factory && gap > 0 && gap <= 2 * BLEED) {
                sky.fillRect(-BLEED, start, p.span + 2 * BLEED, gap + 1);
            } else if (gap > 0) {
                const depth = gap + (factory ? glass.bands.length * glass.step * scale : 0);
                const bands = Math.min(64, Math.ceil(depth * p.zoom / 2));
                for (let i = 0; i < bands; i++) {
                    const t = (i + 1) / bands;
                    const rgb = factory
                        ? (Math.round(20 + 79 * t) << 16) | (Math.round(38 + 109 * t) << 8) | Math.round(61 + 121 * t)
                        : (Math.round(34 + 59 * t) << 16) | (Math.round(92 + 63 * t) << 8) | Math.round(160 + 40 * t);
                    sky.fillStyle(rgb);
                    sky.fillRect(-BLEED, start + depth * i / bands, p.span + 2 * BLEED, depth / bands + 1);
                }
                if (factory) {
                    const pitch = 420 * scale, edge = start + gap;
                    for (let x = -(this.scroll * .15 % pitch) - pitch; x < p.span; x += pitch) {
                        sky.lineStyle(26 * scale, 0x142438, .52);
                        sky.lineBetween(x, start, x + pitch * .72, edge);
                        sky.lineStyle(9 * scale, 0x22354c, .35);
                        sky.lineBetween(x + pitch, start + gap * .32, x + pitch * .72, edge);
                    }
                    sky.fillStyle(0x192f44, .68);
                    sky.fillRect(-BLEED, edge - 12 * scale, p.span + 2 * BLEED, 22 * scale);
                }
            }
        }
        if (!this.outlined) this.landscape(base, scale, start);
        const first = Math.floor((this.left - BLEED / Z) / TILE);
        const last = Math.ceil((this.left + (p.span + BLEED) / Z) / TILE);
        if (sky) this.pits(s, first, last, ground, end, sky);
        const divisions = Math.ceil(TILE * this.vertical / (128 * this.limit));
        const step = TILE * Z / divisions, rise = TILE * this.vertical / divisions;
        // Budget deep fill by column so the last ledge is as legible as the first.
        const depth = Math.floor((this.budget - this.used) / ((last - first) * divisions * divisions * (this.outlined ? 1 : 2)));
        for (let col = first; col < last; col++) {
            const outside = col < 0 || col >= s.columns;
            if (outside && !p.overlay && !p.releaseRoom) continue;
            let solid = false;
            for (let row = 0; this.y(row * TILE) < end; row++) {
                const filled = outside ? row >= 16 : s.tiles[Math.min(row, 19) * s.columns + col];
                if (!filled) { solid = false; continue; }
                if (row >= 20 && row >= 16 + depth) {
                    sky?.fillStyle(pits[s.theme].lip);
                    sky?.fillRect(this.x(col * TILE), this.y(row * TILE), TILE * Z + .5, end - this.y(row * TILE));
                    break;
                }
                for (let j = 0; j < divisions; j++) {
                    const y = this.y(row * TILE) + j * rise;
                    if (y + rise >= start) for (let i = 0; i < divisions; i++) {
                        const x = this.x(col * TILE) + (i + .5) * step;
                        const surface = !solid && !j;
                        const name = s.theme === 'night' ? surface ? col % 5 === 1 ? art.night.n3Passerelle : art.night.n3Acier : art.night.n3Croix
                            : s.theme === 'desert' ? surface ? col % 5 === 1 ? art.desert.d3Passerelle : art.desert.d3Gres : art.desert.d3Croix
                            : factory ? surface ? col % 6 === 1 ? art.factory.uDanger : art.factory.uPonton : art.factory.uCroix
                            : surface ? art.jungle.jDalle : col % 5 === 1 ? art.jungle.jLierre : art.jungle.jPierre;
                        if (!surface && !this.outlined) this.put(art.direct.interieur, x, y + rise, step / 128, rise / 128, 0, .35);
                        this.put(name, x, y + rise, (step + (this.outlined ? .7 / p.zoom : 0)) / 128, (rise + (this.outlined ? .7 / p.zoom : 0)) / 128);
                    }
                }
                solid = true;
            }
        }
        if (this.outlined) this.strip(s.theme === 'night' ? 'n3-avant' : 'd3-avant', end - 136 * scale, scale, .8, 0, 1, scale, .76);
        else if (factory) this.strip('u-avant', end - 148 * scale, scale, .8);
        else for (let i = 0; i < plants.length; i++) {
            this.put(plants[i] ?? '', (i + .25) * this.span / 2.5, end + 45 * scale, scale, scale, 0, .68);
        }
    }
    private readonly changes = new Map<TerrainModule, number>();
    private readonly values = new Map<TerrainModule, number>();
    private group(key: string, frame: number, x: number, y: number, sx: number, sy = sx, alpha = 1): void {
        const parts = this.lot.poses.get(key)?.[frame]?.pieces;
        if (!parts) return;
        for (const [name, dx, dy, angle, size, tone] of parts) {
            this.put(name, x + dx * sx, y + dy * sy, sx * size, sy * size, Math.sign(sx) * angle * DEG, tone, alpha);
        }
    }
    // Bottom-centred pieces. Divide both axes before put() clamps the scale.
    private boxTiles(name: string, x: number, y: number, width: number, height: number, alpha = 1): void {
        const f = this.lot.frames.get(name);
        if (!f) return;
        const cols = Math.ceil(width / (f.w * this.limit)), rows = Math.ceil(height / (f.h * this.limit));
        const w = width / cols, h = height / rows;
        const offset = (f.px / f.w - .5) * w;
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
            this.box(name, x + (i + .5 - cols / 2) * w + offset, y - j * h, w, h, 1, alpha);
        }
    }
    // Light through the gaps between moving parts also marks the lethal edges.
    private danger(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
        const lip = Math.min(2 / this.zoom, w / 2, h / 2);
        g.fillStyle(0xff531e, .25);
        g.fillRect(x, y, w, h);
        g.fillStyle(0xffce58, .92);
        g.fillRect(x, y, w, lip);
        g.fillRect(x, y + h - lip, w, lip);
        g.fillRect(x, y, lip, h);
        g.fillRect(x + w - lip, y, lip, h);
    }
    private module(m: TerrainModule, s: State, time: number, marks?: Phaser.GameObjects.Graphics): void {
        const ticks = s.ticks;
        const left = this.x(m.x), width = m.w * Z, x = left + width / 2, y = this.y(m.y);
        if (m.value && this.values.get(m) !== m.value && (m.kind === 'spring' || m.kind === 'secret')) {
            this.values.set(m, m.value);
            this.changes.set(m, ticks);
        }
        if (left > this.span + 100 || left + width < -100) return;
        const age = time ? (ticks - (this.changes.get(m) ?? -Infinity)) * DT : Infinity;
        const scale = Math.min(this.limit, Z / 13);
        switch (m.kind) {
            case 'piston': {
                const box = pistonBox(m), start = this.x(box.x), top = this.y(box.y);
                const w = box.w * Z, h = box.h * this.vertical;
                const closed = pistonClosed(m.preview && !time ? 0 : ticks);
                const n = Math.ceil(w / (320 * this.limit));
                // The assembled head, rod and cylinder span 545 source pixels.
                // Keep the open press at the ceiling and the closed shoe on the floor.
                const sy = Math.min(this.limit, h / 545);
                const extra = Math.max(0, h - 545 * sy);
                const rows = Math.ceil(extra / (253 * this.limit));
                for (let i = 0; i < n; i++) {
                    const center = start + (i + .5) * w / n;
                    const sx = w / n / 320;
                    if (closed) for (let j = 0; j < rows; j++) {
                        this.put('m-piston', center, top + (j + 1) * extra / rows, sx, extra / rows / 253);
                    }
                    this.group('piston/cycle', closed ? 1 : 0, center, closed ? y : y - extra, sx, sy, m.preview ? .55 : 1);
                }
                if (closed && !m.preview && marks) this.danger(marks, start, top, w, h);
                break;
            }
            case 'gate': {
                const count = Math.ceil(19 * Z / (312 * this.limit));
                const step = 19 * Z / count;
                this.group('gate/etat', m.value >= 18 ? 1 : 0, left + 45 * Z + step / 2, y, step / 312, scale);
                if (m.value < 18) {
                    for (let i = 1; i < count; i++) {
                        this.box('m-grille', left + 45 * Z + (i + .5) * step, y, step, 274 * scale);
                    }
                    // Both barriers stop the hero even at the apex of a jump.
                    this.boxTiles('m-grille', left + 54.5 * Z, y - 274 * scale, 19 * Z, 82 * this.vertical - 274 * scale);
                }
                break;
            }
            case 'secret':
                if (m.value < 30) this.boxTiles(art.direct.mMur, left + 54.5 * Z, y, 19 * Z, 82 * this.vertical);
                else if (age < 270) this.group('secret/rupture', Math.floor(age / 90), left + 54.5 * Z, y, scale, scale, .5 * (1 - age / 270));
                break;
            case 'crate':
                this.boxTiles(art.direct.caisse, left + (36 + m.value) * Z, y, 24 * Z, 24 * this.vertical, m.value >= 48 ? .45 : 1);
                break;
            case 'spring': {
                const frame = age < 70 ? 0 : age < 125 ? 1 : 2;
                for (let i = 0; i < m.w / TILE; i++) {
                    if (s.tiles[16 * s.columns + Math.floor(m.x / TILE) + i]) {
                        this.group('spring/rebond', frame, left + (i + .5) * TILE * Z, y, Math.min(scale, TILE * Z / 197), scale);
                    }
                }
                break;
            }
            case 'spotlight': {
                const h = Math.min(64 * this.vertical, 240 * this.limit);
                const n = Math.ceil(width / (240 * this.limit));
                for (let i = 0; i < n; i++) this.box(art.direct.mFaisceau, left + (i + .5) * width / n, y - h, width / n, h, 1, m.value ? .85 : .12);
                this.put(art.direct.mProjecteur, x, y - h, scale);
                break;
            }
            case 'bridge':
                for (let i = 0; i < 6; i++) {
                    const falling = m.value && i >= 2 && i < 5;
                    const frame = falling ? 1 + Math.floor((m.clock - 36) * DT / 85) : 0;
                    if (frame < 3 && (!falling || time)) this.group('bridge/chute', frame, left + (i + .5) * width / 6, y + Math.min(22, 178 * this.limit), width / 6 / 264, .13, falling ? .4 : 1);
                }
                break;
            case 'rails':
                for (let i = 0; i < m.w / TILE; i++) {
                    // A rail painted over a missing tile would promise a landing.
                    if (!s.tiles[16 * s.columns + Math.floor(m.x / TILE) + i]) continue;
                    const u = left + (i + .5) * TILE * Z;
                    this.boxTiles(art.direct.mRail, u, y + 14, TILE * Z, 22);
                    if (i === 0) this.put(art.direct.mRail, u, y, scale, scale, -25 * DEG, 1, .55);
                }
                break;
            case 'lava': {
                const surface = this.y(296 - m.value);
                const hot = !m.preview && m.active && m.clock > 100;
                const depth = this.y(362) - surface;
                const n = Math.ceil(width / (240 * scale)), h = 162 * scale;
                // The luminous fill continues below the animated surface, even
                // when a very high pixel density leaves room for few textures.
                const rows = Math.min(5, Math.ceil(depth / (h * .7)));
                for (let i = 0; i < n; i++) {
                    const u = left + (i + .5) * width / n;
                    // Keep the crest on the collision line. Only submerged rows move.
                    for (let row = 0; row < rows; row++) {
                        const v = row * h * .7;
                        this.group('lava/remous', v ? Math.floor(time / 90) % 4 : 0, u, surface + v + h,
                            width / n / 240, scale, hot ? 1 : .48);
                    }
                }
                if (hot && marks) this.danger(marks, left, surface, width, depth);
                break;
            }
            case 'conveyor':
            case 'tunnel': {
                const n = Math.max(4, Math.ceil(width / (232 * this.limit)));
                const step = width / n;
                for (let i = 0; i < n; i++) {
                    const u = left + (i + .5) * step;
                    if (m.kind === 'conveyor') this.group('conveyor/roule', Math.floor(time / 50) % 8, u, y + Math.min(22, 129 * this.limit), (step + 1) / 256, .18);
                    else this.boxTiles(art.direct.mConduit, u, this.y(240), step, 16 * this.vertical);
                }
                break;
            }
        }
    }
    private machines(s: State, time: number, marks?: Phaser.GameObjects.Graphics): void {
        for (const m of s.modules ?? emptyModules) {
            if (m.kind === 'chain') continue;
            if (m.kind !== 'tower' && m.kind !== 'hut' && m.kind !== 'wind' && m.kind !== 'lift') { this.module(m, s, time, marks); continue; }
            const tower = m.kind === 'tower';
            const platform = m.kind === 'lift' ? s.platforms.find(p => p.originX === m.x - 32) : undefined;
            const anchor = platform ? platform.x + platform.w / 2 : m.x;
            const x = this.x(anchor + (tower ? 97 : m.kind === 'lift' ? 0 : m.kind === 'wind' ? 80 : 44));
            if (tower) {
                const height = 34 * this.vertical + 8.5, count = Math.ceil(height / (323 * this.limit));
                for (let i = 0; i < count; i++) this.box(modules.tower, x, this.y(m.y) - i * height / count, 78, height / count, 1, .74);
            } else this.box(m.kind === 'hut' ? art[s.theme].hut : modules[m.kind], x, this.y(platform?.y ?? m.y), 110, 138, 1, platform ? 1 : .74);
            if (m.kind === 'wind') {
                const phase = (time % 640) / 640;
                this.put(art.direct.pas0, x - 50 - phase * 120, this.y(238), .4, .4, 0, 1, 1 - phase);
            }
        }
        for (const p of s.platforms) {
            const x = this.x(p.x + p.w / 2), y = this.y(p.y);
            for (const m of s.modules ?? emptyModules) if ((m.kind === 'chain' || m.kind === 'lift') && p.originX === m.x - 32) {
                const height = Math.min(105, 292 * this.limit);
                const ceiling = VIEW.worldTop + (FIELD_HEIGHT - this.height) / 2 - BLEED;
                // The half-link at either end overlaps the following link.
                for (let bottom = y + 3; bottom > ceiling; bottom -= height * .88) this.box(art.direct.chaine, x, bottom, 28, height);
            }
            this.boxTiles(art.direct.plateforme, x, y + p.h * this.vertical, p.w * Z, p.h * this.vertical);
        }
        for (const x of s.checkpoints) this.put(art.direct.drapeau, this.x(x), this.y(256), .31, .31, 0, x <= s.checkpoint ? 1 : .65);
        const door = s.boss ? Math.max(s.door, s.boss.x + s.boss.w + 14) : s.door;
        this.box(art.direct.porte, this.x(door) + 35, this.y(256), 100, 40 * Z);
        for (const c of s.cages) {
            const x = this.x(c.x + c.w / 2), y = this.y(c.y + c.h);
            if (!c.rescued) this.put(time % 720 < 360 ? art.direct.captif0 : art.direct.captif1, x, y - 6, .29);
            this.box(c.rescued ? art.direct.cageOuverte : art.direct.cage, x, y, c.w * Z, c.h * this.vertical, 1, c.rescued ? .48 : 1);
            if (c.rescued) this.put(time % 720 < 360 ? art.direct.captif2 : art.direct.captif3, x, y, .32);
        }
    }
    private fighter(s: State, time: number, still: boolean, won: boolean, beamAge: number | undefined, marks?: Phaser.GameObjects.Graphics): void {
        const h = s.hero, dir = s.facing;
        const x = this.x(h.x + h.w / 2), ground = this.y(h.y + h.h);
        const physical = pose(s, won);
        const driving = s.vehicle && (physical === 'attente' || physical === 'recul' || physical.startsWith('course'));
        const action = driving ? 'conduite' : physical;
        const ride = s.vehicle ? rides[this.friend] : undefined;
        const crown = this.lift + (h.h + 2) * this.vertical;
        const scale = Math.min(ride ? this.rideScale : s.crouched ? crown / 264 : this.bodyScale, this.limit);
        const vehicleScale = ride ? Math.min(this.rideScale * ride.factor, this.limit) : 0;
        const pivot = ground + (ride?.offset ?? 0) * vehicleScale;
        const y = ride ? pivot - ride.seat * vehicleScale + (s.crouched ? 50 * scale + 8 * this.vertical : 90 * scale) : ground;
        const frame = Math.floor(time / 55) % 8;
        if (ride && s.grounded && !still) this.group(this.friend + '/poussiere', frame % 4, x, ground, dir * vehicleScale, vehicleScale);
        const key = this.actions.get(action);
        if (!key) return;
        const poses = this.lot.poses.get(key), cadence = this.lot.cadence[key];
        if (!poses || !cadence) return;
        const held = this.aim.held(s);
        const interval = held === 'burst' ? 90 : held === 'flame' ? 50 : held === 'grenade' ? 600 : 240;
        const age = still ? 0 : Math.max(0, interval - s.fireClock);
        let t = action === 'recul' ? age : action === 'touche' ? 1800 - s.grace : time;
        if (still) t = 0;
        const ms = cadence.ms;
        if (cadence.boucle) t %= typeof ms === 'number' ? ms * poses.length : poses.length * 62.5;
        let i = 0;
        let duration = typeof ms === 'number' ? ms : ms[0] ?? 1;
        while (t >= duration && i < poses.length - 1) {
            t -= duration; i++;
            if (typeof ms !== 'number') duration = ms[i] ?? 1;
        }
        const current = poses[i], next = poses[(i + 1) % poses.length];
        if (!current) return;
        const blend = action.startsWith('course') ? t / duration : 0;
        let contact = 0;
        if (action.startsWith('course')) {
            contact = -Infinity;
            for (let j = 0; j < current.pieces.length; j++) {
                const a = current.pieces[j], b = next?.pieces[j] ?? a;
                if (!a || !b || a[0] !== 'tibia') continue;
                const angle = (a[3] + blend * (b[3] - a[3])) * DEG;
                contact = Math.max(contact, a[2] + blend * (b[2] - a[2]) + soleDepth(angle));
            }
        }
        const fade = !still && s.grace && s.ticks % 8 < 3 ? .55 : 1;
        for (let j = 0; j < current.pieces.length; j++) {
            const a = current.pieces[j], b = next?.pieces[j] ?? a;
            // The driving montage embeds a small vehicle before the legs.
            // Use the animated vehicle group once, between legs and torso.
            if (!a || !b || a[0] === 'bras-arme' || a[0].startsWith('v4-')) continue;
            if (ride && a[0] === 'arriere') this.group(this.friend + '/vehicule', frame, x, pivot, dir * vehicleScale, vehicleScale);
            const px = a[1] + blend * (b[1] - a[1]), py = a[2] + blend * (b[2] - a[2]);
            const angle = a[3] + blend * (b[3] - a[3]);
            const anchoredY = s.crouched && a[0] === 'tibia' ? -soleDepth(angle * DEG) : py - contact;
            // Fix the crown to the collision boundary while the legs and
            // torso animate. The shouting frame has a different pivot.
            const partY = this.lift && !won && a[0].startsWith(this.friend + '-')
                ? ground - crown + (this.lot.frames.get(a[0])?.py ?? 147) * scale : y + anchoredY * scale;
            this.put(a[0], x + dir * px * scale, partY, dir * scale, scale, dir * angle * DEG, a[5], fade);
        }
        const firing = (s.fireClock > 0 && !this.aim.idle) || beamAge !== undefined;
        const gun = s.vehicle || beamAge !== undefined || held === 'single' ? this.friend + '/renforcee' : weapons[held];
        const weapon = this.lot.poses.get(gun)?.[firing && !still ? Math.min(3, Math.floor((beamAge ?? age) / 67)) : 3];
        if (!weapon?.bouche) return;
        const [u, v] = weapon.bouche;
        this.aim.update(s, scale, u + 20, v, this.vertical, beamAge === undefined || s.input.fire ? held : 'beam');
        const cosine = Math.cos(this.aim.angle), sine = Math.sin(this.aim.angle);
        if (current.epaule) {
            this.aim.x = (current.epaule[0] + u * cosine - v * sine) * scale;
            this.aim.y = (current.epaule[1] + u * sine + v * cosine) * scale;
        }
        if (ride) this.muzzle = { x: x + dir * this.aim.x, y: y + this.aim.y };
        for (const [name, ax, ay, angle, size, tone] of weapon.pieces) {
            const dx = ax - u, dy = ay - v;
            const pieceScale = scale * (name.startsWith('flash-') ? 1.35 : size);
            this.put(name, x + dir * (this.aim.x + (dx * cosine - dy * sine) * scale),
                y + this.aim.y + (dx * sine + dy * cosine) * scale, dir * pieceScale, pieceScale,
                dir * (this.aim.angle + angle * DEG), tone, fade);
        }
        if (s.shield && marks) {
            const radius = scale * 186, cy = y - scale * 148;
            marks.fillStyle(0x58dfff, .09);
            marks.fillCircle(x, cy, radius);
            marks.lineStyle(4, 0x37bfff, .52);
            marks.strokeCircle(x, cy, radius);
            marks.lineStyle(1.6, 0xcaffff, .9);
            marks.strokeCircle(x, cy, radius - 2);
            marks.fillStyle(0xf0ffff, .85);
            marks.fillCircle(x - .64 * radius, cy - .62 * radius, .055 * radius);
        }
    }
    // The gun of a vehicle sits above the physical shot. Draw the shot from the
    // muzzle, then bring it down to its real path over the next 120 units. The
    // gap is measured once: turning the gun moves no shot already in flight.
    private launches = new WeakMap<Shot, { x: number; y: number; ahead: number; gap: number }>();
    private raise(shot: Shot, x: number, y: number, angle: number, hero: State['hero']): number {
        const grenade = shot.kind === 'grenade', cos = Math.cos(angle), m = this.muzzle;
        let start = this.launches.get(shot);
        if (!start) {
            const straight = m && Math.abs(cos) >= .2;
            // A grenade falls: only its launch line tells how far below the muzzle it starts.
            const gap = !m ? 0 : grenade
                ? this.y(hero.y + 8) - Math.abs(m.x - this.x(hero.x + 6)) * 260 / 170 * this.vertical / Z - m.y
                : straight ? y + (m.x - x) * Math.tan(angle) - m.y : 0;
            const ahead = !m ? 0 : grenade ? (x - m.x) * Math.sign(cos) : (x - m.x) * cos + (y - m.y) * Math.sin(angle);
            start = { x: shot.x, y: shot.y, ahead: ahead / Z, gap: Math.max(0, Math.min(70 * Z, gap)) };
            this.launches.set(shot, start);
        }
        const travelled = start.ahead + Math.hypot(shot.x - start.x, grenade ? 0 : shot.y - start.y);
        return start.gap * Math.min(1, Math.max(0, 1 - travelled / 120));
    }
    private drawFighter(s: State, time: number, still: boolean, won: boolean, beamAge: number | undefined, marks?: Phaser.GameObjects.Graphics): void {
        for (this.rim = this.outlined ? 4 : 0; this.rim >= 0; this.rim--) this.fighter(s, time, still, won, beamAge, this.rim ? undefined : marks);
        this.rim = 0;
    }
    readonly guardian?: Guardian;
    private warning(name: string, x: number, y: number, size: number, alpha = 1): void {
        const f = this.lot.frames.get(name);
        if (!f) return;
        const top = VIEW.worldTop + (FIELD_HEIGHT - this.height) / 2;
        const scale = Math.abs(size);
        y = Math.max(top + BLEED + f.py * scale, Math.min(top + this.height - BLEED - (f.h - f.py) * scale, y));
        this.put(name, x, y, size, scale, 0, 1, alpha);
    }
    private core(guardian: Guardian, x: number, coreY: number, scale: number, exposed: boolean, alpha: number, bright: boolean, marks?: Phaser.GameObjects.Graphics): void {
        if (exposed) {
            if (!bright) alpha *= .5;
            this.put(art.direct.mCoeur, x, coreY, scale, scale, 0, 1, alpha);
            if (marks) {
                for (let i = 3; i > 0; i--) {
                    marks.fillStyle(0xffcc53, .09 * alpha);
                    marks.fillCircle(x, coreY, (60 + i * 22) * scale);
                }
            }
        } else if (!this.rim) this.put(guardian.plate, x, coreY, scale, scale, 0, 1, alpha);
    }
    private boss(s: State, overlay: boolean, still: boolean, elapsed: number, marks?: Phaser.GameObjects.Graphics): void {
        const b = s.boss, guardian = this.guardian;
        if (!b || !guardian) return;
        const distance = b.x - s.hero.x;
        const approaching = overlay && !rangedDuel(s);
        if (approaching && distance >= ARENA_ENTRY) return;
        const alpha = approaching && !still ? Math.min(1, (ARENA_ENTRY - distance) / (ARENA_ENTRY - 330)) : 1;
        const current = guardian.pose(b, s.ticks, elapsed, still);
        if (!current) return;
        const x = this.x(b.x + b.w / 2), y = this.y(b.y + b.h);
        const scale = b.h * this.vertical / 507;
        const facing = s.hero.x < b.x + b.w / 2 ? 1 : -1;
        const moving = !still && b.hp > 0;
        const breath = moving ? Math.sin(s.ticks / 12) * 1.4 : 0;
        const kick = moving && b.clock >= 600 ? Math.max(0, 1 - (b.clock - 600) / 160) : 0;
        const sweep = b.pattern === 'sweep';
        const fan = b.pattern === 'fan' || b.pattern === 'reactor' && b.phase === 1;
        const bomb = b.pattern === 'bombs' || b.pattern === 'reactor' && b.phase === 3;
        const warning = b.hp > 0 && (sweep ? b.clock < 200 : b.clock >= 300 && b.clock < 600);
        // The atlas already mirrors the right arm. Keep extended barrels behind the armour.
        const firing = b.hp > 0 && (sweep ? b.clock >= 200 && b.clock < 1200 : b.clock >= 600 && b.clock < 760);
        for (const [part, dx, dy, angle, size, tone] of current.pieces) {
            const near = part.endsWith('-arme');
            if (!near && !part.endsWith('-arme-d')) continue;
            if (near && firing && fan) continue;
            const k = scale * size * (near ? .84 : .69);
            const shoulder = Math.sign(dx) * (b.hp > 0 ? 154 - kick * 18 : Math.abs(dx));
            const ax = x + facing * shoulder * scale, ay = y + dy * scale + breath;
            const tilt = facing * angle * DEG;
            this.put(part, ax, ay, facing * k, k, tilt, tone * .87, alpha);
            if (warning || firing) {
                const tip = facing * Math.sign(dx) * (this.outlined ? 244 : 167) * k;
                const mx = ax + tip * Math.cos(tilt), my = ay + tip * Math.sin(tilt);
                this.warning(art.direct.etincelle, mx, my, warning ? .29 : .31);
                if (warning && !still && (bomb || b.pattern === 'crossfire')) {
                    // Carry the charge from each muzzle to the engine's remote release point.
                    const t = (b.clock - 300) / 300;
                    const target = this.x(s.hero.x + 2 + (near ? -1 : 1) * (bomb ? 70 : 110));
                    const row = bomb ? this.y(82) : this.y(s.hero.y + 8);
                    this.warning(art.direct.flashFan, mx + t * (target - mx), my + t * (row - my) - 48 * Math.sin(Math.PI * t), .24);
                    if (bomb && near) this.warning(art.direct.flashFan, mx + t * (this.x(s.hero.x + 2) - mx), my + t * (row - my), .24);
                }
            }
        }
        for (const [part, dx, dy, angle, size, tone] of current.pieces) {
            if (part === art.direct.mCoeur || (part === guardian.plate && dx === 0)
                || part.endsWith('-arme') || part.endsWith('-arme-d')) continue;
            if (part === art.reacteur.reacteurPlasma) continue;
            const flex = dy < -180;
            const recoil = flex ? kick * 3 : 0;
            const tremor = moving && warning && flex ? Math.sin(s.ticks * 2) * 1.5 : 0;
            const smoke = part === 'explosion7' || part === 'explosion9';
            const face = part.endsWith('-calme') || part.endsWith('-cri') || part.endsWith('-panique');
            const k = size * scale;
            this.put(part, x + facing * ((face ? dx - 46 : dx) * scale + recoil + tremor),
                y + (face && this.outlined ? dy - 21 : dy) * scale + (flex ? breath : 0), facing * k, k, facing * angle * DEG, tone, alpha * (smoke ? .24 : 1));
        }
        if (sweep && firing) this.warning(art.direct.etincelle, this.x(b.x + 2), this.y(b.y + 16), .3);
        if (firing && fan) {
            const k = .74 * scale, mouth = this.x(b.x + 2), height = this.y(fanY(b) + 2);
            this.put(guardian.gun, mouth + (this.outlined ? 265 : 165) * k, height, k);
            this.warning(art.direct.etincelle, mouth, height, .36);
        }
        if (b.hp <= 0 && current.pieces[0]?.[0].endsWith('-epave')) {
            this.put(guardian.gun, x - 134 * scale, y - 64 * scale, .75 * scale, .75 * scale, -.06, .65);
            this.put(guardian.otherGun, x + 134 * scale, y - 64 * scale, .75 * scale, .75 * scale, .06, .65);
        }
        if (b.hp <= 0) return;
        this.core(guardian, x, y - 312 * scale, scale, Boolean(b.exposed), alpha, still || s.ticks % 24 < 12, marks);
        if (!this.rim && b.pattern === 'reactor') {
            // One, two or three lit rivets remain readable in monochrome.
            for (let i = 0; i < b.phase; i++) this.put(art.direct.ecrou, x + (2 * i + 1 - b.phase) * 48 * scale, y - 219 * scale, .16 * scale, .16 * scale, 0, 1, alpha);
        }
        if (sweep ? b.clock < 1200 : b.clock >= BOSS_CHARGE && b.clock < 600) {
            if (bomb && (!overlay || still)) {
                for (let dx = -70; dx <= 70; dx += 70) this.warning(art.direct.flashFan, this.x(s.hero.x + dx + 2), this.y(82), warning ? .26 : .18);
            }
            if (b.pattern === 'crossfire') {
                const row = this.y(s.hero.y + 8);
                this.warning(art.direct.flashFan, this.x(s.hero.x - 108), row, warning ? .26 : .18);
                this.warning(art.direct.flashFan, this.x(s.hero.x + 112), row, warning ? -.26 : -.18);
            }
            const size = warning ? .34 : .22;
            this.warning(art.direct.etincelle, x, y - 545 * scale, size, alpha);
        }
    }
    private enemy(e: Enemy, time: number, alpha: number, firing: boolean, heroX: number): void {
        const x = this.x(e.x + e.w / 2), y = this.y(e.y + e.h);
        const charged = e.clock >= (e.kind === 'turret' ? CHARGE_START : e.kind === 'shooter' ? SHOOTER_CHARGE
            : e.kind === 'drone' ? DRONE_CHARGE : Infinity);
        if (charged) this.put(art.direct.etincelle, x, this.y(e.y - 4), .18, .18, 0, 1, time ? .65 + .35 * Math.sin(time / 55) : .8);
        if (e.kind === 'drone' || e.kind === 'armored') {
            const drone = e.kind === 'drone';
            const attack = drone ? firing || e.clock >= 1220 : Math.abs(heroX - e.x) < 38;
            const key = e.turned ? 'blinde/retourne' : drone ? attack ? 'drone/attaque' : 'drone/marche'
                : attack ? 'blinde/attaque' : 'blinde/marche';
            const frame = e.turned ? 0 : attack ? drone && !firing ? 0 : 1 : Math.floor(time / 95) % 4;
            const part = this.lot.poses.get(key)?.[frame]?.pieces[0];
            if (part) {
                const f = this.lot.frames.get(part[0]);
                if (!f) return;
                const flip = e.facing === 1 ? -1 : 1;
                this.put(part[0], x, e.turned ? this.y(e.y) : y, flip * e.w * Z / f.w,
                    e.h * this.vertical / f.h, flip * part[3] * DEG, part[5], alpha);
            }
            return;
        }
        const name = e.kind === 'turret' ? firing ? art.direct.tourelleAttaque : charged ? art.direct.tourellePeur : art.direct.tourelleRepos
            : e.kind === 'shooter' ? firing ? art.direct.tireurAttaque : charged ? art.direct.tireurPeur : art.direct.tireurRepos
            : e.kind === 'crawler' ? time % 360 < 180 ? art.direct.rampantRepos : art.direct.rampantAttaque
            : e.clock >= 950 ? art.direct.kamikazePeur : time % 320 < 160 ? art.direct.kamikazeRepos : art.direct.kamikazeAttaque;
        const flip = e.kind === 'turret' || e.kind === 'shooter' ? Math.cos(e.aim ?? Math.PI) > 0 : e.vx > 0;
        this.box(name, x, y, e.w * Z, e.h * this.vertical, flip ? -1 : 1, alpha);
    }
    draw(s: State, plan: FerraillePlan, camera: number, top: number, dpr: number, still: boolean, won: boolean, effects: Impacts, sky?: Phaser.GameObjects.Graphics, elapsed = 0, marks?: Phaser.GameObjects.Graphics): void {
        this.left = camera; this.top = top; this.span = plan.span;
        this.zoom = plan.zoom;
        this.vertical = plan.vertical ?? Z;
        this.height = plan.decorHeight;
        // The standing head reaches 304 source pixels above the soles.
        this.bodyScale = plan.overlay ? landscapeBodyScale(plan) : portraitBodyScale(plan);
        this.limit = 1 / (dpr * plan.zoom);
        const ride = rides[this.friend];
        if (ride) this.rideScale = rideScale(plan, ride);
        this.lift = hostileLift(plan, dpr, s.vehicle ? this.friend : undefined);
        const previous = this.used;
        this.used = 0;
        const time = still ? 0 : s.ticks * DT;
        this.budget = this.pool.length - this.combat - this.machinery;
        this.terrain(s, plan, still, sky);
        this.budget += this.machinery;
        this.machines(s, time, marks);
        // Fire and debris stay behind every actor. Fade the smoke out by 75%.
        for (const b of effects.bursts) {
            if (b.kind !== 'scrap' && b.kind !== 'blast') continue;
            const x = this.x(b.x), y = this.y(b.y), t = still ? .3 : b.age / b.life;
            if (t >= .75) continue;
            const alpha = t < .5 ? 1 : .35 * (.75 - t) / .25;
            // A grenade hits everything within its radius: show that radius, and nothing smaller.
            const blast = b.kind === 'blast', size = blast ? 2 * BLAST_RADIUS * Z / 430 : .33;
            this.put(explosions[Math.floor(t * 10)] ?? 'explosion7', x, y + 16, size, size, 0, 1, alpha);
            if (blast && marks) {
                marks.lineStyle(4, 0xfff4cf, 1 - t);
                // Facing a guardian in portrait, the field is stretched upwards: so is the reach.
                marks.strokeEllipse(x, y, 2 * BLAST_RADIUS * Z, 2 * BLAST_RADIUS * this.vertical);
            }
            if (!still) {
                if (t < .18) this.put(art.direct.etincelle, x, y, .48, .48, 0, 1, 1 - t / .18);
                this.put('ressort', x + t * 65, y - Math.sin(t * Math.PI) * 60, .15, .15, t * 8, 1, alpha);
                this.put('soupape', x - t * 54, y - Math.sin(t * Math.PI) * 42, .16, .16, -t * 6, 1, alpha);
            }
        }
        this.budget = this.pool.length;
        const beamAge = effects.bursts.find(b => b.kind === 'beam')?.age;
        // Nearby pickups, enemies and projectiles must stay in front of the hull.
        this.muzzle = undefined;
        if (s.vehicle) this.drawFighter(s, time, still, won, beamAge, marks);
        for (const b of s.bonuses) this.put(bonuses[b.kind], this.x(b.x + b.w / 2), this.y(b.y + b.h / 2), .34);
        // Complete each silhouette before painting any of its coloured parts.
        const passes = this.outlined ? 4 : 0;
        for (this.rim = passes; this.rim >= 0; this.rim--) this.boss(s, plan.overlay, still, elapsed, this.rim ? undefined : marks);
        this.rim = 0;
        for (const e of s.enemies) {
            let firing = false;
            if (e.clock < 140) for (const shot of s.shots) {
                if (!shot.friendly && shot.life > 2260 && Math.hypot(shot.x - e.x, shot.y - e.y) < 30) firing = true;
            }
            const preview = s.modules?.some(m => m.preview && e.x >= m.x && e.x < m.x + m.w);
            const dark = !e.opening && s.modules?.find(m => m.kind === 'spotlight' && e.x >= m.x - 100 && e.x < m.x + 180);
            const active = !preview && (!s.modules?.length || s.hero.x >= 256 || e.opening)
                && Math.abs(e.x - s.hero.x) <= 360 && (!dark || (dark.value && s.hero.x >= dark.x && s.hero.x < dark.x + dark.w));
            const alpha = !active ? .48 : effects.blink.has(e) ? .65 : 1;
            for (this.rim = passes; this.rim >= 0; this.rim--) this.enemy(e, time, alpha, firing, s.hero.x);
            if (marks && active) {
                marks.fillStyle(0xff923a, .16);
                marks.fillRect(this.x(e.x), this.y(e.y), e.w * Z, e.h * this.vertical);
            }
            this.rim = 0;
        }
        for (const shot of s.shots) {
            const x = this.x(shot.x + shot.w / 2), physical = this.y(shot.y + shot.h / 2);
            const angle = Math.atan2(shot.vy * this.vertical / Z, shot.vx);
            if (shot.friendly) {
                const y = physical - this.raise(shot, x, physical, angle, s.hero);
                const name = shots[shot.kind ?? 'single'];
                const size = Math.min(.31, this.limit);
                // The weapon stays in front; the painting behind it names the companion.
                const tail = Math.min(.24, this.limit), d = tail * 120;
                this.put(this.beam, x - Math.cos(angle) * d, y - Math.sin(angle) * d, tail, tail, angle, 1, still ? .7 : .9);
                for (this.rim = passes; this.rim >= 0; this.rim--) this.put(name, x, y, size, size, angle);
                this.rim = 0;
            }
        }
        // At foot level the firing arm covers the tail of a new shot.
        if (!s.vehicle) this.drawFighter(s, time, still, won, beamAge, marks);
        for (const shot of s.shots) {
            if (shot.friendly) continue;
            const lift = shotLift(this.lift, this.vertical, shot, s.hero, this.limit);
            const x = this.x(shot.x + shot.w / 2), y = this.y(shot.y + shot.h / 2) - lift;
            const name = hostileFrame(shot, s.boss);
            const wave = name.endsWith('-onde');
            const angle = wave ? 0 : Math.atan2(shot.vy * this.vertical / Z, shot.vx) + (shot.kind === 'bomb' ? -Math.PI / 2 : Math.PI);
            const size = name === art.direct.missile ? .21 : .34;
            for (this.rim = passes; this.rim >= 0; this.rim--) {
                this.put(name, x, y, wave && shot.vx > 0 ? -size : size, size, angle, 1, name === art.direct.missile ? 1 : .82);
            }
            this.rim = 0;
            // Hostile shots keep their pink, the friendly ones never carry it.
            marks?.fillStyle(0xff537b, .82);
            marks?.fillRect(this.x(shot.x), this.y(shot.y) - lift, shot.w * Z, shot.h * this.vertical);
            marks?.fillStyle(0xfff8cc);
            marks?.fillCircle(x, y, shot.w * Z / 2);
        }
        for (const b of effects.bursts) {
            const x = this.x(b.x), y = this.y(b.y), t = still ? .35 : b.age / b.life;
            if (b.kind === 'blade') {
                this.group('faucheuse/etincelles', Math.floor(t * 3), x, y, .28);
            } else if (b.kind === 'beam') {
                const dir = b.facing ?? 1;
                const length = BEAM_REACH * Z, height = BEAM_HALF_HEIGHT * this.vertical * 2;
                const cols = Math.ceil(length / (343 * this.limit)), rows = Math.ceil(height / (177 * this.limit));
                for (let col = 0; col < cols; col++) for (let row = 0; row < rows; row++) {
                    this.box(this.beam, x + dir * (col + .5) * length / cols, y + ((row + .5) / rows - .5) * height,
                        length / cols, height / rows, dir, 1 - t);
                }
            } else if (b.kind === 'score') {
                for (let i = 0; i < 3; i++) this.put(i ? '0' : '1', x + (i - 1) * 13, y - 18 - 40 * t, .16);
            } else if (b.kind === 'scrap' || b.kind === 'blast') {
                continue;
            } else this.put(b.kind === 'cause' ? 'impact' : art.direct.etincelle, x, y, .35);
        }
        for (let i = this.used; i < previous; i++) this.pool[i]?.setVisible(false);
    }
}
