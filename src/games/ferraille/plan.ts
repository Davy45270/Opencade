import { SHOOTER_CHARGE } from './guardian';
import type { State } from '../../engines/ferraille/engine';

/** Canvas pixels are CSS pixels. Span is in drawing units, anchor in engine units. */
export interface Rect { x: number; y: number; w: number; h: number }
export interface FerraillePlan {
    width: number; height: number; hud: Rect; hudZoom: number; hudFont: number;
    field: Rect; zoom: number; span: number; anchor: number; leftAnchor: number; decorHeight: number; overlay: boolean; reducedMotion?: boolean; vertical?: number; fighterZoom?: number; arena?: number; releaseRoom?: number;
}
export const HUD_BAND = { width: 360, height: 112 } as const;
export const FIELD_HEIGHT = 528;
export const MIN_SPAN = 360, MAX_SPAN = 8192;
export const WORLD_SCALE = 2.6;
export const BLEED = 6; // Shake reaches five drawing units.
const PAUSE_CORNER = 60;

/** A short portrait canvas can itself be wider than tall after reserving the controls.
 * The scene therefore passes the orientation of the window explicitly. */
export function ferraillePlan(width: number, height: number, touch = false,
    overlay = touch ? width > height : width >= 600, safe = { left: 0, right: 0, top: 0 }, crossfire = false): FerraillePlan {
    const w = Number.isFinite(width) ? Math.min(16384, Math.max(240, width)) : 240;
    const h = Number.isFinite(height) ? Math.min(16384, Math.max(overlay ? 1 : 200, height)) : 200;
    if (overlay) {
        const hudFont = Math.max(16, Math.min(22, 16 + (w - 900) / 170));
        // Reserve the maximum panel width, independent of changes to its text.
        const hud = { x: safe.left + 8, y: safe.top + 6, w: Math.min(20.5 * hudFont, (w - safe.left - safe.right) * .46), h: 0 };
        const left = touch ? Math.max(16, safe.left) + 120 : 0;
        const right = w - (touch ? Math.max(16, safe.right) + 72 : 0);
        // Keep both approaches open even mid-pan. Crossfire starts at ±110, with a 7-unit radius.
        const behind = (crossfire ? 115 : 42) * WORLD_SCALE + BLEED;
        const ahead = (crossfire ? 115 : 107) * WORLD_SCALE + BLEED;
        const panel = hud.x + hud.w, wagon = 74 - 6 * WORLD_SCALE + BLEED + 2;
        const pan = 64;
        const zoom = Math.max(w / MAX_SPAN, Math.min(h / FIELD_HEIGHT,
            (right - left) / (behind + pan + ahead), (right - panel) / (wagon + pan + ahead)));
        const span = w / zoom;
        const start = Math.ceil(Math.max(left / zoom + behind, panel / zoom + wagon, .32 * span) / WORLD_SCALE);
        const end = Math.floor((right / zoom - ahead) / WORLD_SCALE);
        const anchor = Math.min(start, end);
        const leftAnchor = Math.min(end, Math.max(anchor + 24, .6 * span / WORLD_SCALE));
        return { width: w, height: h, hud, hudZoom: 1, hudFont, field: { x: 0, y: 0, w, h }, zoom, span,
            anchor, leftAnchor, decorHeight: h / zoom, overlay };
    }
    const hudZoom = Math.min(1.6, (w - (touch ? PAUSE_CORNER : 0)) / HUD_BAND.width);
    const hud = { x: 0, y: 0, w: HUD_BAND.width * hudZoom, h: HUD_BAND.height * hudZoom };
    const zoom = Math.min((h - hud.h) / FIELD_HEIGHT, w / MIN_SPAN);
    const span = Math.min(2048, w / zoom);
    const field = { x: (w - span * zoom) / 2, y: hud.h, w: span * zoom, h: FIELD_HEIGHT * zoom };
    return { width: w, height: h, hud, hudZoom, hudFont: 10 * hudZoom, field, zoom, span, anchor: 42, leftAnchor: 42, decorHeight: FIELD_HEIGHT, overlay };
}

// The camera stays centred on the original field even when a duel changes
// the zoom. Portrait stretches the terrain vertically about the ground line.
export function worldBottom(p: FerraillePlan, top: number, vertical = WORLD_SCALE): number {
    return 256 + ((FIELD_HEIGHT + p.field.h / p.zoom) / 2 - (256 - top) * WORLD_SCALE) / vertical;
}

function followFall(p: FerraillePlan, top: number, feet: number, vertical = WORLD_SCALE): number {
    // Include shake and the part of the sprite extending below its anchor.
    const margin = BLEED + 18;
    return top + Math.max(0, (feet - worldBottom(p, top, vertical)) * vertical + margin) / WORLD_SCALE;
}

/** Camera origin in engine units. Only the portrait view stops at the level edges. */
export function fieldFrame(p: FerraillePlan, hero: { x: number; y: number }, levelWidth: number, look = 0, frame = { camera: 0, top: 0 }) {
    if (!p.overlay) {
        frame.camera = Math.max(0, Math.min(Math.max(levelWidth, hero.x + (p.releaseRoom ?? 0)) - p.span / WORLD_SCALE, hero.x - p.anchor));
        frame.top = Math.max(88, hero.y - 146);
        return frame;
    }
    // Keep y=80 in view for falling bombs and leave room for the entire jumping sprite.
    const extra = (p.decorHeight - FIELD_HEIGHT) / 2;
    const y = Math.max(90, Math.min(160 * WORLD_SCALE, (hero.y - 74) * WORLD_SCALE));
    frame.camera = hero.x - p.anchor - look * (p.leftAnchor - p.anchor);
    frame.top = followFall(p, hero.y - (y + extra * .25) / WORLD_SCALE, hero.y + 22);
    return frame;
}

export function lookLeft(current: number, facing: number, vx: number, delta: number, reduced: boolean): number {
    const target = facing < 0 || vx < 0 ? 1 : 0;
    return reduced ? target : target + (current - target) * Math.exp(-Math.min(delta, 40) / 160);
}

/** Painted landscape only. Keep the approach clear of the right-hand controls. */
export function junglePlan(p: FerraillePlan, touch: boolean, right: number): void {
    if (!p.overlay) return;
    const available = p.width - (touch ? Math.max(16, right) + 72 : 0);
    // Allow a closing speed of 233 units/s plus body widths and room for the telegraph.
    const ahead = 194;
    const rear = Math.min(200, available * .36);
    p.zoom = Math.max(p.width / MAX_SPAN, Math.min(p.height / 350, (available - rear) / (WORLD_SCALE * ahead)));
    p.span = p.width / p.zoom;
    p.decorHeight = p.height / p.zoom;
    const units = available / (WORLD_SCALE * p.zoom);
    p.anchor = Math.min(units * .34, units - ahead);
    p.leftAnchor = Math.max(p.anchor, p.span / WORLD_SCALE * .52);
}

/** Follow the soles (including on the lift), independent of crouch and frame rate.
 * Keep the landing in shot while the hero rises through the upper part of the jump. */
export function jungleTop(p: FerraillePlan, feet: number): number {
    const height = p.decorHeight / WORLD_SCALE;
    const ground = 256 - height * .82;
    const follow = ground + (feet - 256) * .46;
    return Math.min(follow, feet - height * .41) - (FIELD_HEIGHT - p.decorHeight) / (2 * WORLD_SCALE);
}

// The first turret is only 33 ticks away at full speed.
export const JUNGLE_PREVIEW_MS = 200;

/** Pan towards incoming fire even if the hero is still pressing forward. */
export function jungleLook(current: number, s: State, delta: number, reduced: boolean): number {
    for (const e of s.enemies) {
        if (e.x < s.hero.x && s.hero.x - e.x < 130 && (e.kind === 'turret' || (e.kind === 'shooter' && e.clock >= SHOOTER_CHARGE))) {
            return lookLeft(current, -1, 0, delta, reduced);
        }
    }
    for (const shot of s.shots) {
        if (!shot.friendly && shot.vx > 0 && shot.x < s.hero.x && shot.y > s.hero.y - 90) {
            return lookLeft(current, -1, 0, delta, reduced);
        }
    }
    return lookLeft(current, s.facing, s.hero.vx, delta, reduced);
}

export function previewMs(s: State): number {
    return s.vehicle ? 450 : JUNGLE_PREVIEW_MS;
}

export const ARENA_ENTRY = 350;

// The clock freezes on retreat, including while the armour is open.
// A bullet can travel 280 × 2.4 units, plus the muzzle and contact box.
// Keep following a volley already in flight even when the shooter retreats.
export function rangedDuel(s: State): boolean {
    const b = s.boss;
    if (!b?.exposed) return false;
    if (b.x - s.hero.x <= 700 || b.hp <= 0) return true;
    for (const shot of s.shots) if (shot.friendly && b.x - shot.x <= shot.life * .28 + (shot.kind === 'grenade' ? 64 : 4)) return true;
    return false;
}

// A viewport owns its history. A new hero, a rewind or a different pose
// at the same tick is a fresh view. Repainting a paused tick is idempotent.
interface Lens {
    hero: State['hero']; lives: number; tick: number; x: number; y: number;
    zoom: number; anchor: number; leftAnchor: number; top: number; opened: number;
}
const lenses = new WeakMap<FerraillePlan, Lens>();
const LONG_SHOT = 700, APPROACH = 1100, ZOOM_STEP = 1.0099;

function previous(p: FerraillePlan, s: State) {
    const last = lenses.get(p);
    if (!last || last.hero !== s.hero || last.lives !== s.lives || last.tick > s.ticks) return;
    if (last.tick === s.ticks && (last.x !== s.hero.x || last.y !== s.hero.y)) return;
    return last;
}

function track(value: number, target: number, step: number): number {
    return Math.max(value - step, Math.min(value + step, target));
}

// Take the approach in log space. Reserve 38 ticks of zoom before the reveal.
function lens(p: FerraillePlan, s: State, normal: number, fit: number, distant: number, distance: number) {
    const last = previous(p, s);
    const reserve = distant * 1.45;
    const closed = p.overlay && !s.boss?.exposed;
    const approach = Math.max(0, distance - LONG_SHOT);
    const wide = (closed ? reserve : distant) * Math.exp(Math.min(5, approach / 260));
    let goal = (approach || (closed && distance > ARENA_ENTRY)) && !rangedDuel(s) ? Math.min(normal, wide) : fit;
    if (p.reducedMotion) {
        // Start guardian stages already wide. Keep the same lens up to
        // the reveal, including the checkpoint after a lost life.
        goal = p.overlay ? Math.min(distant, goal) : Math.min(goal, reserve);
    }
    if (!last) return goal;
    const factor = ZOOM_STEP ** (s.ticks - last.tick);
    // Leave room for both launch points across consecutive crossfire cycles.
    if (!approach && !p.overlay && s.boss?.pattern === 'crossfire') goal = Math.min(goal, Math.max(reserve, last.zoom));
    // Do not chase a brief retreat or a volley that has just disappeared.
    if (approach && (s.grace > 0 || s.ticks - last.opened < 90)) goal = Math.min(goal, last.zoom);
    const smooth = Math.max(last.zoom / factor, Math.min(last.zoom * factor, goal));
    return distance <= (p.overlay ? ARENA_ENTRY : LONG_SHOT) || rangedDuel(s) ? Math.min(fit, smooth) : smooth;
}

function remember(p: FerraillePlan, s: State, top: number, maxAnchor = Infinity): number {
    const last = previous(p, s);
    if (last) {
        const ticks = s.ticks - last.tick, step = 6 * ticks;
        p.anchor = track(last.anchor, p.anchor, p.overlay && p.reducedMotion ? ticks : step);
        p.leftAnchor = track(last.leftAnchor, p.leftAnchor, step);
        if (p.overlay) top = track(last.top, top, step);
    }
    // Both ends of the look interpolation must leave the entire arm visible.
    p.anchor = Math.min(maxAnchor, p.anchor);
    p.leftAnchor = p.reducedMotion ? p.anchor : Math.min(maxAnchor, p.leftAnchor);
    if (p.overlay) {
        // The rotated head can rise 350 source pixels above the soles.
        const crown = (s.hero.y + s.hero.h - top) * WORLD_SCALE - (s.vehicle ? 108 : 350 * landscapeBodyScale(p));
        top -= Math.max(0, (FIELD_HEIGHT - p.decorHeight) / 2 + BLEED - crown) / WORLD_SCALE;
    }
    const opened = last && p.zoom < last.zoom ? s.ticks : last?.opened ?? -Infinity;
    lenses.set(p, { hero: s.hero, lives: s.lives, tick: s.ticks, x: s.hero.x, y: s.hero.y, zoom: p.zoom,
        anchor: p.anchor, leftAnchor: p.leftAnchor, top, opened });
    return top;
}

/** Widen progressively before the first active tick at 330 units.
 * Reserve both launch points for the pincer attack and the full bomb column. */
export function paintedPlan(p: FerraillePlan, touch: boolean, right: number, s: State, dpr = 1, controls?: { left: number; right: number }): number {
    junglePlan(p, touch, right);
    p.fighterZoom = undefined;
    const feet = s.hero.y + s.hero.h;
    const b = s.boss;
    const distance = b ? b.x - s.hero.x : Infinity;
    if (!b && p.reducedMotion) {
        // With no look pan, reserve both warning distances throughout the run.
        const left = touch ? controls?.left ?? 136 : 0;
        const limit = touch ? controls?.right ?? p.width - Math.max(16, right) - 72 : p.width;
        p.fighterZoom = p.zoom;
        p.zoom = Math.max(p.width / MAX_SPAN, Math.min(p.zoom, (limit - left) / (WORLD_SCALE * (118 + 194))));
        p.span = p.width / p.zoom;
        p.decorHeight = p.height / p.zoom;
        p.anchor = p.leftAnchor = left / (p.zoom * WORLD_SCALE) + 118;
        return remember(p, s, followFall(p, jungleTop(p, feet), feet));
    }
    if (!b || (!p.reducedMotion && distance >= APPROACH && (previous(p, s)?.zoom ?? p.zoom) === p.zoom)) {
        // Keep a charging runner in view even with a shooter behind the hero.
        let rear = 0, front = 0;
        for (const e of s.enemies) if (e.kind === 'kamikaze') {
            const dx = e.x - s.hero.x;
            if (dx < 0 && dx > -150 && e.facing === 1) rear = Math.max(rear, Math.min(95, 150 + dx) * 1.15);
            if (dx > 0 && dx < 220 && e.facing !== 1) front = Math.min(176, (220 - dx) * 5);
        }
        for (const shot of s.shots) if (!shot.friendly && shot.vx > 0 && shot.x < s.hero.x && shot.y > s.hero.y - 90) {
            rear = Math.max(rear, Math.min(102, (160 + shot.x - s.hero.x) * 2));
        }
        for (const shot of s.shots) if (!shot.friendly && shot.vx < 0 && shot.x > s.hero.x + 65) {
            p.leftAnchor = Math.min(p.leftAnchor, p.anchor + 16);
        }
        const scale = p.zoom * WORLD_SCALE;
        const max = (p.width - (touch ? Math.max(16, right) + 72 : 0)) / scale - front;
        const min = Math.min(max, (touch ? 136 : 0) / scale + rear);
        p.anchor = Math.min(max, Math.max(min, p.anchor));
        p.leftAnchor = Math.min(max, Math.max(min, p.leftAnchor));
        const offset = (FIELD_HEIGHT - p.decorHeight) / (2 * WORLD_SCALE);
        return remember(p, s, followFall(p, Math.max(jungleTop(p, feet), 262 - p.decorHeight / WORLD_SCALE - offset), feet));
    }
    const blend = Math.min(1, Math.max(0, (APPROACH - distance) / (APPROACH - LONG_SHOT)));
    const cross = b.pattern === 'crossfire';
    const bombs = b.pattern === 'bombs' || b.pattern === 'reactor';
    const rear = Math.max(cross ? 114 : bombs ? 70 : 88, 24 - distance);
    const ahead = Math.max(cross ? 124 : 100, Math.min(330, distance) + b.w);
    const left = touch ? (controls?.left ?? Math.max(16, p.hud.x - 8) + 120) + (cross ? 1 : 10) : 10;
    const limit = touch ? (controls?.right ?? p.width - Math.max(16, right) - 72) - (cross ? 1 : 10) : p.width - 10;
    // 507 source pixels from soles to crown. Keep both the atlas and hero proportions.
    const scale = Math.max(p.width * WORLD_SCALE / MAX_SPAN, Math.min(p.zoom * WORLD_SCALE, (limit - left) / (rear + ahead),
        507 / (b.h * dpr), p.height * .184 * 2.7 / b.h,
        bombs ? (p.height - 110) / 195 : p.height / 160));
    p.fighterZoom = p.zoom + (scale / WORLD_SCALE - p.zoom) * blend;
    const launchRoom = cross ? Math.max(rear, 108 + (64 * .26 + BLEED) / WORLD_SCALE) : rear;
    const arm = 34; // 72 units from the centre, including the raised weapon.
    const fit = (d: number) => Math.min(scale, (limit - left) / (launchRoom + Math.max(ahead, d + b.w + arm))) / WORLD_SCALE;
    p.zoom = Math.max(p.width / MAX_SPAN, lens(p, s, p.zoom, fit(distance), fit(LONG_SHOT), distance));
    p.span = p.width / p.zoom;
    p.decorHeight = p.height / p.zoom;
    const pan = p.reducedMotion || rangedDuel(s) ? 1 : blend;
    p.anchor += (left / (p.zoom * WORLD_SCALE) + launchRoom - p.anchor) * pan;
    p.leftAnchor += (p.anchor - p.leftAnchor) * pan;
    const offset = (FIELD_HEIGHT - p.decorHeight) / (2 * WORLD_SCALE);
    const normal = jungleTop(p, feet) + offset;
    const height = p.decorHeight / WORLD_SCALE;
    const arena = Math.max(264 - height, Math.min(normal, bombs ? 80 - 90 / scale : b.y - 112 / scale));
    const maxAnchor = distance <= ARENA_ENTRY || rangedDuel(s)
        ? limit / (p.zoom * WORLD_SCALE) - distance - b.w - arm : Infinity;
    return remember(p, s, followFall(p, normal + (arena - normal) * blend - offset, feet), maxAnchor);
}

export function landscapeBodyScale(p: FerraillePlan): number {
    const pose = Math.max(46.1 / 304, .36 * (p.fighterZoom ?? p.zoom));
    return Math.min(pose, p.height * .184 / 304) / p.zoom;
}

const FRAMING_HEIGHT = 55.1, MAX_BODY_RATIO = 1.95;

/** The fighter has a separate scale from the terrain, anchored at the soles. */
function framingScale(p: FerraillePlan): number {
    return Math.max(.29 + .06 * (p.arena ?? 0), FRAMING_HEIGHT / 304 / p.zoom);
}

// Keep the lens independent of the atlas trim. At rest the five heads
// and boots lose at most three opaque rows out of 304. In a wide duel
// the painted pose must still fit twice the projected collision height.
export function portraitBodyScale(p: FerraillePlan): number {
    const duel = framingScale(p);
    const standing = Math.max(duel, 56.1 / 301 / p.zoom);
    return standing + (duel - standing) * (p.arena ?? 0);
}

/** Keep the portrait viewport and controls fixed while fitting the duel inside it. */
export function portraitArena(p: FerraillePlan, s: State, dpr: number, target?: { camera: number; top: number }, painted = true) {
    const b = s.boss;
    const zoom = Math.min(p.field.h / FIELD_HEIGHT, p.field.w / MIN_SPAN);
    const distance = b ? b.x - s.hero.x : Infinity;
    // A full rear approach plus the forward warning distance, independent
    // of the lifetime of any individual shot or enemy.
    const normalZoom = Math.min(zoom, p.field.w / (304 * WORLD_SCALE));
    const cross = b?.pattern === 'crossfire';
    // A rear shot travelling at 104 units/s needs 73 units plus its width
    // and a frame of margin, including when a rotation starts close to the boss.
    const rear = cross ? Math.min(118, 81 + b.clock / 3) : 81;
    const minimum = FRAMING_HEIGHT / (22 * MAX_BODY_RATIO);
    const available = p.field.w - 72 * minimum;
    const fit = (d: number) => {
        const back = Math.max(cross && d >= LONG_SHOT ? 118 : rear, 44 - d);
        const scale = p.field.w / (Math.max(cross ? 122 : 92, d + 110) + back);
        const room = scale < minimum && available > 28
            ? Math.min(available / Math.max(1, d + 38 + back), (available - 28) / Math.max(1, d + 38)) : scale;
        return Math.min(zoom, scale / WORLD_SCALE, room / WORLD_SCALE, 507 / ((b?.h ?? 36) * dpr * WORLD_SCALE));
    };
    p.zoom = b ? Math.max(p.field.w / MAX_SPAN, lens(p, s, normalZoom, fit(distance), fit(LONG_SHOT), distance)) : normalZoom;
    const blend = rangedDuel(s) ? 1 : Math.min(1, Math.max(0, (APPROACH - distance) / (APPROACH - LONG_SHOT)));
    p.arena = blend;
    const scale = p.zoom * WORLD_SCALE;
    p.anchor = Math.max(108 + (rear - 108) * blend, 44 - distance, 28 / scale);
    p.releaseRoom = b ? Math.max(cross ? 122 : 92, (rangedDuel(s) ? distance : Math.min(LONG_SHOT, distance)) + 38 + 72 * minimum / scale) * blend : 0;
    // A wide duel compresses horizontal distances. Keep the vertical projection
    // of the standing collision box at least half the 304px reference pose.
    p.vertical = Math.max(WORLD_SCALE, framingScale(p) * 304 / (22 * MAX_BODY_RATIO));
    p.span = p.field.w / p.zoom;
    p.decorHeight = p.field.h / p.zoom;
    const frame = target ?? { camera: 0, top: 0 };
    frame.top = 256 - (FIELD_HEIGHT / 2 + .3 * p.decorHeight) / WORLD_SCALE;
    const last = previous(p, s);
    if (last) frame.top = track(last.top, frame.top, 6 * (s.ticks - last.tick));
    const feet = s.hero.y + s.hero.h;
    if (painted) {
        // Reserve the rotated head above the soles, even at the widest duel zoom.
        const crown = (256 - frame.top) * WORLD_SCALE + (feet - 256) * p.vertical - 350 * framingScale(p);
        frame.top -= Math.max(0, (FIELD_HEIGHT - p.decorHeight) / 2 + BLEED - crown) / WORLD_SCALE;
    }
    frame.top = followFall(p, frame.top, feet, painted ? p.vertical : WORLD_SCALE);
    p.leftAnchor = p.anchor;
    // During a resize the temporary field can be narrower than the two sprites.
    const maxAnchor = blend === 1 ? Math.max(28 / scale, (p.span - 72 * p.vertical) / WORLD_SCALE - distance - 38) : Infinity;
    const top = remember(p, s, frame.top, maxAnchor);
    fieldFrame(p, s.hero, s.columns * 16, 0, frame);
    frame.top = top;
    return frame;
}

/** Leave the celebration beside the centred 320px result panel. Prefer
 * the left side so that the wreck can stay on the right. */
export function victoryCamera(p: FerraillePlan, camera: number, heroCenter: number, touch: boolean, progress: number): number {
    const wing = (p.field.w - 320) / 2;
    const radius = Math.min(304 * .36 * p.zoom, p.height * .184) * .8;
    const left = touch ? 136 : 0;
    const right = touch ? 88 : 0;
    const scale = p.zoom * WORLD_SCALE;
    const x = (heroCenter - camera) * scale;
    if (wing < Math.min(left, right) + 2 * radius) return camera;
    const target = wing >= left + 2 * radius ? Math.min(wing - radius, Math.max(left + radius, x))
        : p.field.w - (wing + right) / 2;
    return camera + (x - target) / scale * progress;
}
