import { expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { TREE_SPRITES, ambiance, drawnTrees, treeEssence, treePanel, treeShown, treeTop } from '../src/games/derapage/tree-sprites';
import { scenerySprites } from '../src/games/derapage/scenery';
import { circuits } from '../src/engines/derapage/circuits';
import { createTrack as buildTrack } from '../src/engines/derapage/track';

/** Width and height of a WebP with alpha (VP8X header). */
function webpSize(path: string): { w: number; h: number } {
    const b = readFileSync(path);
    expect(b.toString('ascii', 0, 4)).toBe('RIFF');
    expect(b.toString('ascii', 12, 16)).toBe('VP8X');
    return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
}

test('Z44 David\'s trees: one WebP with alpha per sprite, the size of the table, 120 kB in all at most', () => {
    let bytes = 0;
    for (const [key, size] of Object.entries(TREE_SPRITES)) {
        const path = `src/games/derapage/trees/${key}.webp`;
        expect(webpSize(path)).toEqual(size);
        bytes += readFileSync(path).length;
    }
    expect(readdirSync('src/games/derapage/trees').sort()).toEqual(Object.keys(TREE_SPRITES).map(key => `${key}.webp`).sort());
    expect(bytes).toBeLessThan(120_000);
});

test('Z44 the essences follow the ambiance of the circuit', () => {
    const essences = (name: string) => {
        const level = circuits.findIndex(c => c.name === name);
        return [...ambiance(buildTrack(level))].sort();
    };
    expect(essences('Les Sept lacets')).toEqual(['sapin']);
    expect(essences('Le Serpent des joncs')).toEqual(['sapin']);
    expect(essences('La Descente en ruban')).toEqual(['sapin']);
    expect(essences('La Côte des Ardennes')).toEqual(['feuillu', 'sapin']);
    expect(essences('Le Grand détour')).toEqual(['cerisier', 'feuillu']);
    expect(essences('Feuilles Folles')).toEqual(['erable']);
    expect(essences('Bambou Express')).toEqual(['bambou']);
    expect(essences('Volcan Turbo')).toEqual([]);
    expect(essences('Autour des Invalides')).toEqual([]);
});

test('Z44 every drawn tree has a stable essence of its ambiance; firs stay firs; bamboo has no top view', () => {
    for (let level = 0; level < circuits.length; level++) {
        const t = buildTrack(level), list = ambiance(t);
        for (const tree of drawnTrees(t)) expect(list).toContain(tree.essence);
        // The essence depends on the position only: a new track of the same circuit gives the same forest.
        expect(drawnTrees(buildTrack(level)).map(tree => tree.essence)).toEqual(drawnTrees(t).map(tree => tree.essence));
    }
    const ardennes = buildTrack(circuits.findIndex(c => c.name === 'La Côte des Ardennes'));
    expect(treeEssence(ardennes, { x: 1, y: 2 }, 'fir')).toBe('sapin');
    expect(new Set(drawnTrees(ardennes).map(tree => tree.essence))).toEqual(new Set(['sapin', 'feuillu']));
    // Screen pixels: the 64 px reduction is never enlarged more than twice.
    expect(treePanel('palmier', 129)).toBe('palmier_side');
    expect(treePanel('palmier', 128)).toBe('palmier_side_far');
    for (const zoom of [1.8, 3.956, 4.4]) expect(treeShown(500, zoom) * zoom / 160).toBeLessThanOrEqual(2 + 1e-9);
    expect(treeShown(40, 3.956)).toBe(40);
    expect(treePanel('palmier', 30)).toBe('palmier_side_far');
    expect(treeTop('sapin')).toBe('sapin_top');
    expect(treeTop('bambou')).toBeNull();
});

test.each([8, 9, 10, 11])('Z44 palmier seul en technique, niveau %i', level => {
    const track = buildTrack(level);
    expect(ambiance(track)).toEqual(['palmier']);
    expect(new Set(drawnTrees(track).map(tree => tree.essence))).toEqual(new Set(['palmier']));
});

test.each([12, 13, 14, 15])('Z44 aucun arbre sur les ovales, niveau %i', level => {
    const track = buildTrack(level);
    expect(ambiance(track)).toEqual([]);
    expect(drawnTrees(track)).toHaveLength(0);
    expect(scenerySprites(track).some(p => p.kind === 'tree' || p.kind === 'fir')).toBe(false);
});
