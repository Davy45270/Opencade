import { preview } from './offline';
import { createDemo } from '../../engines/ferraille/demo';
import { PALETTES } from '../../engines/ferraille/appearance';
import { ids } from '../../characters/model';
import { TILE, type State } from '../../engines/ferraille/engine';
import { actionThemes, emblems, type FighterView } from '../../characters/arcade-art';
import { enemyArt, weaponArt } from './actors-art';
import { drawModule } from './modules-art';
import { sceneryMotion, sceneryTheme } from './scenery';
import { DECOR_PARTS, VIEW, decorFactor, decorKey, decorPart, decorWidth, doorArt, fighterBody, fighterGait, platformArt, tileArt } from './world-art';
import { bakeArt, canvasGraphics, sprite, thumbnailHero } from '../thumbnail-art';
import type { Thumbnail } from '../thumbnail';
export { createDemo };
// Small sheet assembled from four running poses per companion and the factory atlas.
// Keep the full-size level pages out of the catalogue.
function paintedPreview(c: CanvasRenderingContext2D, sheet: HTMLImageElement, s: State, row: number): void {
    const left = s.hero.x - 39, floor = 91 + Math.max(0, 234 - s.hero.y) * .35;
    const shift = Math.floor(left * .22) % 192;
    c.drawImage(sheet, 0, 480, 384, 192, -shift, 0, 192, floor + 1);
    c.drawImage(sheet, 0, 480, 384, 192, 192 - shift, 0, 192, floor + 1);
    c.fillStyle = '#42232b';
    c.fillRect(0, floor, 160, 120 - floor);
    for (let col = Math.floor(left / TILE); col * TILE < left + 160; col++) {
        for (let y = 10; y < 19; y++) if (s.tiles[y * s.columns + col]) {
            c.drawImage(sheet, y === 16 ? 0 : 96, 672, 96, 96, Math.floor(col * TILE - left), floor + (y - 16) * TILE, TILE, TILE);
        }
    }
    for (const p of s.platforms) c.drawImage(sheet, 0, 672, 96, 96, p.x - left, floor + p.y - 256, p.w, p.h);
    for (const e of s.enemies) c.drawImage(sheet, 192, 672, 96, 96, e.x - left - 7, floor + e.y + e.h - 285, 30, 30);
    for (const shot of s.shots) c.drawImage(sheet, 288, 672, 96, 96, shot.x - left, floor + shot.y - 265, 22, 22);
    const frame = s.grounded ? Math.floor(s.ticks / 7) % 4 : 1;
    // A 96 px pose never covers more than 192 physical pixels. Its soles, 10 px above
    // the bottom of the frame, keep the same height at every size.
    const size = Math.min(62, 192 / (globalThis.devicePixelRatio || 1));
    c.drawImage(sheet, frame * 96, row * 96, 96, 96, 52 - size / 2, floor + s.hero.y + s.hero.h - 312 + (62 - size) * 86 / 96, size, size);
}

const K = 160 / 360, WINDOW = 120 / K, RES = K * 2;
export function createThumbnail(seed = 1000): Thumbnail {
    const demo = createDemo(seed), hero = thumbnailHero(), motif = actionThemes[hero].primary;
    // Seed 1000 opens with a moving platform over a gap: start next to it.
    for (let i = 0; i < 280; i++) {
        const s = demo.engine.state;
        if (s.blocks.some(b => b.gap > 0 && (b.start + 7) * 16 > s.hero.x && (b.start + 7) * 16 < s.hero.x + 72)) break;
        demo.step();
    }
    let sheet: HTMLImageElement | undefined;
    let retryOnline = false;
    let framing = -1;
    return { step: () => { demo.step(); }, get restarts() { return demo.restarts; }, read: () => demo.engine.snapshot(), draw(c) {
        const e = demo.engine, s = e.state, h = s.hero, level = e.level;
        if ((!sheet || (retryOnline && navigator.onLine)) && typeof Image !== 'undefined') {
            retryOnline = false;
            const image = sheet = new Image();
            void preview('vignette.webp').then(src => { image.src = src; }).catch(() => { retryOnline = !navigator.onLine; });
        }
        if (sheet?.complete && sheet.naturalWidth) {
            paintedPreview(c, sheet, s, ids.indexOf(hero));
            return;
        }
        const camera = Math.max(0, Math.min(s.columns * TILE - VIEW.width / VIEW.scale, h.x - 42)), top = Math.max(88, h.y - 146);
        const xx = (x: number): number => (x - camera) * VIEW.scale, yy = (y: number): number => (y - top) * VIEW.scale + VIEW.worldTop;
        const feet = yy(h.y + h.h), target = Math.max(0, Math.min(640 - WINDOW, feet - WINDOW * .72));
        framing = framing < 0 ? target : framing + (target - framing) * .3;
        c.save(); c.scale(K, K); c.translate(0, -Math.round(framing));
        const theme = sceneryTheme(level, s.theme), palette = PALETTES[s.theme];
        for (let part = 0; part < DECOR_PARTS; part++) {
            const width = decorWidth(part), shift = camera * decorFactor(part) % width;
            for (let x = -shift; x < 360; x += width) bakeArt(c, decorKey(theme, part), x, 0, width, 640, RES, g => { decorPart(g, theme, part); });
        }
        const g = canvasGraphics(c);
        sceneryMotion(g, level, camera, s.ticks, false, s.theme);
        const size = TILE * VIEW.scale, first = Math.max(0, Math.floor(camera / TILE)), last = Math.min(s.columns, first + Math.ceil(VIEW.width / size) + 1);
        for (let y = 0; y < 20; y++) for (let x = first; x < last; x++) if (s.tiles[y * s.columns + x]) {
            const cap = y === 16 || !s.tiles[(y - 1) * s.columns + x];
            bakeArt(c, `ferraille-tile-${s.theme}-${cap ? 'cap' : 'body'}`, xx(x * TILE), yy(y * TILE), size, size, RES, b => { tileArt(b, palette, 0, 0, size, cap); });
        }
        for (const m of s.modules ?? []) {
            if (m.x + m.w < camera || m.x > camera + 280) continue;
            const platform = m.kind === 'lift' || m.kind === 'chain' ? s.platforms.find(p => p.originX === m.x - 32) : undefined;
            drawModule(g, platform ? { ...m, x: platform.x, y: platform.y, w: platform.w } : m, xx, yy, VIEW.scale, s.ticks, false);
        }
        for (const p of s.platforms) {
            const width = p.w * VIEW.scale;
            bakeArt(c, `ferraille-platform-${String(width)}`, xx(p.x) - 2, yy(p.y) - 2, width + 4, 16, RES, b => { platformArt(b, 2, 2, width); });
        }
        doorArt(g, xx(s.door), yy(216), VIEW.scale);
        for (const r of s.enemies) {
            if (r.x + r.w < camera || r.x > camera + VIEW.width / VIEW.scale) continue;
            bakeArt(c, `ferraille-enemy-${r.kind}`, xx(r.x) - 34, yy(r.y) - 26, 92, 76, RES, b => { enemyArt(b, r.kind, 24, 16); });
        }
        for (const p of s.shots) if (p.friendly) sprite(c, `emblem-${motif}`, () => emblems[motif], xx(p.x) - 6, yy(p.y) - 6, 17, RES);
        const running = Boolean(h.vx && s.grounded), stride = running ? Math.sin(s.ticks * .55) * 3 : 0;
        const view: FighterView = s.crouched ? s.facing < 0 ? 'accroupi-gauche' : 'accroupi' : !s.grounded ? s.facing < 0 ? 'saut-gauche' : 'saut' : h.vx ? s.facing < 0 ? 'gauche' : 'marche' : s.input.fire ? s.facing < 0 ? 'gauche' : 'tir' : s.input.y < 0 ? 'dos' : s.facing < 0 ? 'gauche' : 'droite';
        const cx = xx(h.x + h.w / 2), cy = feet - 48 + stride;
        if (running && (view === 'marche' || view === 'gauche')) {
            const gait = s.input.fire && view === 'marche' ? 'tir' : view, frame = Math.floor(s.ticks / 6) % 4;
            sprite(c, `ferraille-gait-${hero}-${gait}-${String(frame)}`, () => fighterGait(hero, gait, frame), cx - 64, cy - 64, 128, RES);
        } else {
            const body = s.input.fire && view === 'marche' ? 'tir' : view;
            sprite(c, `ferraille-body-${hero}-${body}`, () => fighterBody(hero, body), cx - 64, cy - 64, 128, RES);
        }
        if (!s.vehicle) weaponArt(g, hero, cx, feet - 37 + stride, s.facing, s.input.fire, s.ticks, false);
        c.restore();
    } };
}
