import type Phaser from 'phaser';
import { actionArt, type FighterView } from '../../characters/arcade-art';
import type { CharacterId, Primitive } from '../../characters/model';
import { PALETTES } from '../../engines/ferraille/appearance';
import { BLEED, WORLD_SCALE } from './plan';
import { DecorCache } from './decor-cache';
import { scenery } from './scenery';
type G = Phaser.GameObjects.Graphics;
/** Drawing shared by the scene and the catalogue thumbnail (one source, no drift). */
export const VIEW = { scale: WORLD_SCALE, worldTop: 112, width: 360, height: 640 };
/** Six baked parallax parts per theme: the far plate, three skyline bands, the street, the foreground. */
export const DECOR_PARTS = 6;
export function decorWidth(part: number): number { return part >= 1 && part <= 3 ? (104 - (part - 1) * 12) * 2 : part === 5 ? 152 : 360; }
export function decorFactor(part: number): number { return part === 5 ? .7 : [.15, .3, .55][part - 1] ?? 0; }
/** Left edges of the repeated plates covering the field and its margins, at one scale for both axes. */
export function decorTiles(part: number, camera: number, span: number, margin: number, scale = 1): number[] {
    const width = decorWidth(part), phase = camera * decorFactor(part), edges: number[] = [];
    for (let x = Math.floor((phase - margin / scale) / width) * width - phase; x < (span + margin) / scale; x += width) edges.push(x * scale);
    return edges;
}
export function decorKey(theme: string, part: number, bleed = false): string { return `ferraille-118-${theme}-${String(part)}${bleed ? '-wide' : ''}`; }
export function decorPart(g: G, theme: string, part: number, bleed = false): void {
    if (part === 0) {
        g.fillStyle(PALETTES[theme === 'furnace' ? 'factory' : theme as keyof typeof PALETTES][0]);
        if (bleed) g.fillRect(0, VIEW.worldTop - BLEED, VIEW.width, VIEW.height - VIEW.worldTop + 2 * BLEED);
        else g.fillRoundedRect(0, 0, VIEW.width, VIEW.height, 16);
    }
    scenery(g, theme === 'furnace' ? 23 : 0, 0, 0, true, theme, part);
}
/** One solid tile; `cap` for the top row of a block. */
export function tileArt(g: G, palette: readonly [number, number, number], x: number, y: number, size: number, cap: boolean): void {
    g.fillStyle(cap ? palette[2] : palette[1]); g.fillRoundedRect(x, y, size - 1, size - 1, 3);
    g.fillStyle(0xb3d5c3); g.fillCircle(x + 5, y + 5, 1.5);
}
export function platformArt(g: G, x: number, y: number, width: number): void {
    g.fillStyle(0x283749); g.fillRoundedRect(x - 2, y - 2, width + 4, 16, 5);
    g.fillStyle(0xefd77c); g.fillRoundedRect(x, y, width, 12, 4);
}
/** Exit door; `scale` converts its 6-unit frame to screen pixels (the scene's VIEW.scale). */
export function doorArt(g: G, x: number, y: number, scale: number): void {
    g.fillStyle(0x67e9c8); g.fillRoundedRect(x, y, 28, 60, 8); g.fillStyle(0x132e3f); g.fillRect(x + 6, y + 6 * scale, 16, 45);
}
/** Shared art puts the held weapon after this hand. Keep the character, backpack and hand;
 * the live Graphics supplies the only barrel and flame. */
export function fighterBody(id: CharacterId, view: FighterView): Primitive[] {
    const list = actionArt[id].fighters[view];
    const hand = list.findIndex(p => p.kind === 'ellipse' && p.rx === 26 && p.ry === 16 && (p.x === 159 || p.x === 81));
    return hand < 0 ? list : list.slice(0, hand + 1);
}
/** Gait frame (0-3) of a running or shooting body: the feet step, the rest is the body above. */
export function fighterGait(id: CharacterId, view: 'marche' | 'gauche' | 'tir', frame: number): Primitive[] {
    const list = fighterBody(id, view === 'tir' ? 'marche' : view).map(p => {
        if (p.kind !== 'ellipse' || p.y < 170 || p.ry > 17) return p;
        const step = Math.sin(frame * Math.PI / 2 + (p.x < 115 ? 0 : Math.PI)) * 8;
        return { ...p, y: p.y + step, rotation: p.rotation + step / 40 };
    });
    if (view === 'tir') {
        const feet = list.filter(p => p.kind === 'ellipse' && p.y >= 162 && p.ry <= 17);
        list.splice(0, list.length, ...fighterBody(id, 'tir').filter(p => !(p.kind === 'ellipse' && p.y >= 162 && p.ry <= 17)), ...feet);
    }
    return list;
}

// The fallback owns its six baked layers until the next theme or painted level.
const current = new WeakMap<Phaser.Textures.TextureManager, { id: string; keys: string[] }>();
export class SceneryCache extends DecorCache {
    // A restart can reuse the baked layers, even after its image pool is gone.
    static release(manager: Phaser.Textures.TextureManager): void {
        for (const key of current.get(manager)?.keys ?? []) manager.remove(key);
        current.delete(manager);
    }
    reserve(span: number): void {
        let capacity = 0;
        for (let part = 0; part < DECOR_PARTS; part++) capacity += Math.ceil((span + 2 * BLEED) / decorWidth(part)) + 1;
        while (this.images.length < capacity) this.images.push(this.scene.add.image(0, 0, '__WHITE').setVisible(false));
    }
    prepare(theme: string, wide: boolean, zoom: number, dpr: number): string[] {
        const density = wide && zoom * dpr > 1 ? 2 : 1;
        const id = theme + String(wide) + String(density);
        const manager = this.scene.textures, previous = current.get(manager);
        if (previous?.id === id) return previous.keys;
        if (previous) {
            for (const image of this.images) image.setTexture('__WHITE');
            for (const key of previous.keys) manager.remove(key);
        }
        const keys = Array.from({ length: DECOR_PARTS }, (_, part) => {
            const plate = wide && part === 0;
            const key = decorKey(theme, part, plate) + '@' + String(density) + 'x';
            this.bake(key, decorWidth(part), VIEW.height + (plate ? BLEED : 0), g => { decorPart(g, theme, part, plate); }, density);
            return key;
        });
        current.set(manager, { id, keys });
        return keys;
    }
}
