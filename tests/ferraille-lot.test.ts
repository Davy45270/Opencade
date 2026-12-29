import { hashes as published } from '../src/games/ferraille/manifest';
import { resolveObjectURL } from 'node:buffer';
import { createHash } from 'node:crypto';
import { hashes } from './ferraille-manifest';
import { DESTRUCTION_MS, Guardian, hostileFrame } from '../src/games/ferraille/guardian';
import type Phaser from 'phaser';
import { ids } from '../src/characters/model';
import { JungleHud } from '../src/games/ferraille/jungle-hud';
import { Jungle, hostileLift, shotLift } from '../src/games/ferraille/jungle';
import { Impacts } from '../src/games/ferraille/impacts';
import anchors from '../public/ferraille/lot4/ancres.json';
import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Engine, DT, MAX_SHOTS, overlaps } from '../src/engines/ferraille/engine';
import { LevelArt, paintings } from '../src/games/ferraille/lot';
import { Aim, pose, soleDepth } from '../src/games/ferraille/pose';
import { WORLD_SCALE, victoryCamera, portraitBodyScale, portraitArena, paintedPlan, fieldFrame, ferraillePlan, junglePlan, jungleTop, FIELD_HEIGHT } from '../src/games/ferraille/plan';

const pilots = { panda: 'boubou', pandaroux: 'caliroux', dragon: 'pestouille', singe: 'tutu', licorne: 'lumi' } as const;

afterEach(() => { vi.unstubAllGlobals(); Object.assign(published, hashes); });
function setup(missing = '') {
    vi.stubGlobal('Image', class {
        src = '';
        naturalWidth = 2048;
        naturalHeight = 2048;
        removeAttribute() { this.src = ''; }
        async decode() {
            if (!missing) return;
            const blob = resolveObjectURL(this.src);
            if (!blob) throw new Error(this.src);
            const hash = createHash('sha256').update(await blob.bytes()).digest('hex');
            if (Object.entries(hashes).some(([file, value]) => file.includes(missing) && value === hash)) throw new Error(missing);
        }
    });
    vi.stubGlobal('fetch', vi.fn((file: string) => new Response(readFileSync('public/' + file))));
    const textures = { addAtlas: vi.fn().mockReturnValue({}), remove: vi.fn() };
    return { art: new LevelArt(textures), textures };
}

it('décrit les trente parcours et remplace toutes les pages en changeant de niveau', async () => {
    expect(paintings.map(p => p.index + 1)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    const { art, textures } = setup();
    let previous: string[] = [];
    for (const [index, level] of paintings.entries()) {
        vi.mocked(fetch).mockClear();
        const id = ids[index % ids.length] ?? 'panda';
        const signature = 'lot4/' + pilots[id];
        const loading = art.enter(index, id);
        expect(art.pending).toBe(true);
        expect(textures.remove.mock.calls).toEqual(previous.map(key => [key]));
        const first = vi.mocked(fetch).mock.invocationCallOrder[0] ?? 0;
        expect(textures.remove.mock.invocationCallOrder.every(call => call < first)).toBe(true);
        expect(vi.mocked(fetch).mock.calls).toHaveLength(2 * level.pages.length + 4 + (level.thirdLot ? 6 : 4));
        await loading;
        expect(vi.mocked(fetch).mock.calls.filter(([url]) => typeof url === 'string' && /lot4.*webp/.test(url))).toEqual([
            ['./ferraille/' + signature + '.webp', expect.anything()],
        ]);
        previous = [...level.pages, signature].map(name => 'ferraille-' + name);
        expect(textures.addAtlas.mock.calls.map(call => String(call[0]))).toEqual(previous);
        expect(art.lot?.level).toBe(level);
        textures.remove.mockClear();
        textures.addAtlas.mockClear();
    }
});

it('revient au rendu classique sur page absente ou installation partielle', async () => {
    const { art, textures } = setup('atlas1');
    await art.enter(13);
    expect(art.pending).toBe(false);
    expect(art.lot).toBeUndefined();
    expect(textures.addAtlas).not.toHaveBeenCalled();
    const second = setup();
    second.textures.addAtlas.mockReturnValueOnce({}).mockReturnValueOnce(null);
    await second.art.enter(13);
    expect(second.textures.remove).toHaveBeenCalledWith('ferraille-lot1/atlas0');
    expect(second.art.lot).toBeUndefined();
});

it('ignore un décodage tardif après changement de niveau', async () => {
    const { art, textures } = setup();
    await Promise.all([art.enter(13), art.enter(5)]);
    expect(art.lot?.level.index).toBe(5);
    expect(textures.addAtlas).toHaveBeenCalledTimes(6);
});

it('choisit les poses physiques avant la pose de tir', () => {
    const { state: s } = new Engine();
    expect(pose(s, false)).toBe('attente');
    s.input.fire = true; s.hero.vx = 120;
    expect(pose(s, false)).toBe('course-tir');
    s.grounded = false; s.hero.vy = -10;
    expect(pose(s, false)).toBe('montee');
    s.hero.vy = 10;
    expect(pose(s, false)).toBe('descente');
    s.grounded = true; s.crouched = true;
    expect(pose(s, false)).toBe('accroupi');
});

it('place la bouche sur la droite du projectile réel dans les deux sens', () => {
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
        const engine = new Engine();
        engine.loadLevel(13);
        engine.input({ x, y, fire: true, jump: false });
        engine.step(DT);
        const s = engine.state, h = s.hero, shot = s.shots[0];
        if (!shot) throw new Error('Tir absent');
        const aim = new Aim();
        aim.update(s, .25, 195, -17);
        const dx = (shot.x + 2 - h.x - h.w / 2) * WORLD_SCALE - aim.x * s.facing;
        const dy = (shot.y + 2 - h.y - h.h) * WORLD_SCALE - aim.y;
        expect(dx * shot.vy - dy * shot.vx).toBeCloseTo(0);
    }
});

class Sprite {
    name = '';
    x = 0; y = 0; sx = 0; sy = 0; angle = 0; px = 0; py = 0;
    visible = false;
    setTexture(_key: string, name: string) { this.name = name; return this; }
    setDisplayOrigin(x: number, y: number) { this.px = x; this.py = y; return this; }
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
    setScale(x: number, y: number) { this.sx = x; this.sy = y; return this; }
    setRotation(a: number) { this.angle = a; return this; }
    alpha = 1;
    bottomAlpha = 1;
    setAlpha(alpha: number, _right?: number, bottom = alpha) { this.alpha = alpha; this.bottomAlpha = bottom; return this; }
    setTintMode() { return this; }
    tint = 0;
    setTint(tint: number) { this.tint = tint; return this; }
    setVisible(v: boolean) { this.visible = v; return this; }
    destroy() { this.visible = false; }
}

function drawing(lot: ConstructorParameters<typeof Jungle>[1], id: typeof ids[number], type = 2) {
    const sprites: Sprite[] = [];
    const scene = { game: { renderer: { type } }, add: { image: () => { const sprite = new Sprite(); sprites.push(sprite); return sprite; } } };
    expect(lot.friend).toBe(pilots[id]);
    const renderer = new Jungle(scene as unknown as Phaser.Scene, lot, { ignore: vi.fn() } as unknown as Phaser.Cameras.Scene2D.Camera);
    return { renderer, sprites };
}

it('pose les semelles au sol et aligne le canon dessiné des cinq amis, sans recréer de sprite', async () => {
    const { art } = setup();
    const engine = new Engine();
    engine.loadLevel(13);
    const s = engine.state, h = s.hero;
    const plan = ferraillePlan(844, 390, true);
    const effects = new Impacts();
    for (const id of ids) {
        await art.enter(13, id);
        if (!art.lot) throw new Error('Lot absent');
        const name = `v4-${pilots[id]}-arme` as const;
        const { renderer, sprites } = drawing(art.lot, id);
        const reserve = sprites.length;
        for (const facing of [-1, 1]) for (const dpr of [1, 3, 5]) {
            s.facing = facing;
            renderer.draw(s, plan, 0, 74, dpr, false, false, effects);
            const visible = sprites.filter(sprite => sprite.visible);
            expect(visible.every(sprite => Math.max(Math.abs(sprite.sx), sprite.sy) * dpr * plan.zoom <= 1.000001)).toBe(true);
            const boots = visible.filter(sprite => sprite.name === 'tibia');
            expect(boots).toHaveLength(2);
            for (const boot of boots) expect(boot.y + (78 - boot.py) * boot.sy).toBeCloseTo(112 + (h.y + h.h - 74) * WORLD_SCALE);
            const gun = visible.find(sprite => sprite.name === name);
            if (!gun) throw new Error('Canon absent');
            const mouth = anchors.images[name].bouche;
            expect(gun.y + ((mouth[1] ?? 0) - gun.py) * gun.sy).toBeCloseTo(112 + (h.y + 8 - 74) * WORLD_SCALE, 0);
            s.crouched = true; h.y += 8; h.h -= 8;
            renderer.draw(s, plan, 0, 74, dpr, false, false, effects);
            for (const boot of boots) expect(boot.y + soleDepth(boot.angle * facing) * boot.sy).toBeCloseTo(112 + (256 - 74) * WORLD_SCALE);
            s.crouched = false; h.y -= 8; h.h += 8;
            expect(sprites.length).toBe(reserve);
        }
        renderer.destroy();
        expect(sprites.some(sprite => sprite.visible)).toBe(false);
    }
});

it('respecte les budgets du lot, métadonnées et surfaces du HUD comprises', () => {
    let bytes = 0, pixels = 900 * 156 + 4 * 219 ** 2 + 128 ** 2;
    for (const name of ['ancres', 'montage', 'atlas0', 'atlas1', 'atlas2']) {
        const base = 'public/ferraille/lot1/' + name;
        const data = readFileSync(base + '.json');
        bytes += data.length;
        if (name.startsWith('atlas')) {
            const { meta } = JSON.parse(data.toString()) as { meta: { size: { w: number; h: number } } };
            pixels += meta.size.w * meta.size.h;
            bytes += readFileSync(base + '.webp').length;
        }
    }
    expect(bytes).toBeLessThanOrEqual(2_600_000);
    expect(4 * pixels).toBeLessThanOrEqual(60_000_000);
});

it.each(ids)('mesure la silhouette opaque de %s après le cadrage portrait', async id => {
    const { art } = setup();
    await art.enter(0, id);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, id);
    const engine = new Engine();
    engine.loadLevel(0);
    for (const [w, h] of [[390, 676], [412, 747]] as const) for (const dpr of [1, 2, 3, 4]) {
        const p = ferraillePlan(w, h, true);
        const { camera, top } = portraitArena(p, engine.state, dpr);
        renderer.draw(engine.state, p, camera, top, dpr, false, false, new Impacts());
        const head = sprites.find(a => a.visible && a.name === pilots[id] + '-tete' && a.tint !== 0xfff4cd);
        if (!head) throw new Error('Tête absente');
        // Atlas alpha 255, exclusive bottom row 77 on the boots.
        const trim = id === 'pandaroux' || id === 'licorne' ? 2 : 1;
        const crown = head.y - (head.py - trim) * head.sy;
        const feet = Math.max(...sprites.filter(a => a.visible && a.name === 'tibia' && a.tint !== 0xfff4cd)
            .map(a => a.y + (77 - a.py) * a.sy));
        expect((feet - crown) * p.zoom).toBeGreaterThanOrEqual(56);
    }
});

it('fige seulement la démonstration de la presse en mouvements réduits', async () => {
    const { art } = setup();
    await art.enter(1);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const engine = new Engine();
    engine.loadLevel(1);
    const s = engine.state, p = ferraillePlan(390, 676, true);
    const { camera, top } = portraitArena(p, s, 3);
    const row = (ticks: number, reduced: boolean) => {
        s.ticks = ticks;
        renderer.draw(s, p, camera, top, 3, reduced, false, new Impacts());
        const head = sprites.find(a => a.visible && a.name === 'm-presse' && a.alpha === .55);
        if (!head) throw new Error('Presse absente');
        return head.y;
    };
    const open = row(99, false);
    expect(row(100, false)).toBeGreaterThan(open);
    expect(row(145, false)).toBe(open);
    for (const tick of [99, 100, 144, 145]) expect(row(tick, true)).toBe(open);
});

it('cadre le dessin debout, raccorde la chaîne et garde la fumée derrière le héros', async () => {
    const { art } = setup();
    await art.enter(13);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const engine = new Engine();
    engine.loadLevel(13);
    const s = engine.state, effects = new Impacts();
    for (const [w, h, touch, dpr, expected] of [
        [844, 390, true, 3, 72], [1024, 768, true, 3, 101], [1024, 768, true, 2, 141], [1280, 696, false, 1, 128], [390, 676, true, 3, 96],
    ] as const) {
        const plan = ferraillePlan(w, h, touch);
        const original = structuredClone(plan);
        junglePlan(plan, touch, 0);
        if (!plan.overlay) expect(plan).toEqual(original);
        const top = plan.overlay ? jungleTop(plan, 256) : 88;
        const sky = { fillTriangle: vi.fn(), fillCircle: vi.fn(), fillStyle: vi.fn<(color: number) => void>(), fillRect: vi.fn() };
        renderer.draw(s, plan, 0, top, dpr, false, false, effects, sky as unknown as Phaser.GameObjects.Graphics);
        const head = sprites.find(a => a.visible && a.name === 'boubou-tete');
        if (!head) throw new Error('Tête absente');
        const size = (112 + (256 - top) * WORLD_SCALE - head.y + head.py * head.sy) * plan.zoom;
        expect(Math.round(size)).toBe(expected);
        if (!plan.overlay) expect(new Set(sky.fillStyle.mock.calls.map(call => String(call[0]))).size).toBeGreaterThan(32);
        renderer.draw(s, plan, 540, top, dpr, false, false, effects);
        const links = sprites.filter(a => a.visible && a.name === 'chaine');
        expect(links.length).toBeGreaterThan(1);
        let edge = 112 + ((s.platforms.find(a => a.originX === 576)?.y ?? Infinity) - top) * WORLD_SCALE;
        for (const link of links) {
            expect(link.y).toBeGreaterThanOrEqual(edge);
            edge = link.y - link.py * link.sy;
        }
        expect(edge).toBeLessThan(112 + (FIELD_HEIGHT - plan.decorHeight) / 2);
    }
    const plan = ferraillePlan(844, 390, true);
    junglePlan(plan, true, 0);
    effects.bursts.push({ kind: 'scrap', x: 40, y: 242, age: 312, life: 520 });
    engine.input({ x: 1, y: 0, jump: false, fire: true });
    engine.step(DT);
    renderer.draw(s, plan, 0, jungleTop(plan, 256), 3, false, false, effects);
    const visible = sprites.filter(a => a.visible);
    const smoke = visible.findIndex(a => a.name === 'explosion6');
    expect(smoke).toBeGreaterThanOrEqual(0);
    expect(smoke).toBeLessThan(visible.findIndex(a => a.name === 'tibia'));
    expect(visible[smoke]?.alpha).toBeLessThan(.35);
    expect(visible.some(a => a.name === 'flash-single')).toBe(true);
    expect(visible.filter(a => a.name === 'tir-single')).toHaveLength(1);
});

it('borne les quatre lots et les surfaces décodées par parcours, commandes comprises', () => {
    const sizes = new Map<string, number>();
    let bytes = 0, firstLots = 0;
    for (const page of new Set(paintings.flatMap(p => p.pages))) {
        const path = 'public/ferraille/' + page;
        const data = readFileSync(path + '.json');
        const size = data.length + readFileSync(path + '.webp').length;
        if (!page.startsWith('lot3/')) firstLots += size;
        bytes += size;
        const { meta } = JSON.parse(data.toString()) as { meta: { size: { w: number; h: number } } };
        sizes.set(page, meta.size.w * meta.size.h);
    }
    for (const lot of ['lot1', 'lot2', 'lot3']) for (const name of ['ancres', 'montage']) {
        const size = readFileSync('public/ferraille/' + lot + '/' + name + '.json').length;
        if (lot !== 'lot3') firstLots += size;
        bytes += size;
    }
    expect(firstLots).toBeLessThanOrEqual(4_800_000);
    const icons = readFileSync('public/ferraille/niveaux.webp');
    expect(icons.length - 18_378).toBeLessThanOrEqual(60_000);
    expect(icons.toString('ascii', 12, 16)).toBe('VP8X');
    const width = icons.readUIntLE(24, 3) + 1, height = icons.readUIntLE(27, 3) + 1;
    expect([width / 10, height]).toEqual([128, 96]);
    const previews = icons.length + readFileSync('public/ferraille/vignette.webp').length;
    const metadata = readFileSync('public/ferraille/lot4/ancres.json').length + readFileSync('public/ferraille/lot4/montage.json').length;
    bytes += metadata;
    for (const friend of Object.values(pilots)) {
        const path = 'public/ferraille/lot4/' + friend;
        const image = readFileSync(path + '.webp');
        const size = image.length + readFileSync(path + '.json').length;
        expect(metadata + size).toBeLessThanOrEqual(160_000);
        bytes += size;
        expect(image.toString('ascii', 12, 16)).toBe('VP8X');
        const pixels = (image.readUIntLE(24, 3) + 1) * (image.readUIntLE(27, 3) + 1);
        expect(4 * pixels).toBeLessThanOrEqual(2_200_000);
        sizes.set(friend, pixels);
    }
    expect(bytes + previews).toBeLessThanOrEqual(7_000_000);
    for (const level of paintings) {
        // HUD and controls use the same atlas pages as the world.
        for (const friend of Object.values(pilots)) {
            const pixels = level.pages.reduce((sum, page) => sum + (sizes.get(page) ?? Infinity), sizes.get(friend) ?? Infinity);
            expect(4 * (pixels + width * height)).toBeLessThanOrEqual(60_000_000);
            if (level.thirdLot) expect(4 * (pixels + width * height)).toBeLessThanOrEqual(58_000_000);
        }
    }
});

it.each([[4, 'eventreur', 'm-salve'], [14, 'scarabombe', 'm-bombe'], [24, 'tenaille', 'm-arc']] as const)(
    'synchronise les poses, les plaques et les tirs du gardien %i', async (index, name, projectile) => {
        const { art } = setup();
        await art.enter(index);
        const engine = new Engine();
        engine.loadLevel(index);
        const s = engine.state, b = s.boss, lot = art.lot;
        if (!b || !lot) throw new Error(name);
        expect(lot.level.guardian).toBe(name);
        const animator = new Guardian(lot, name);
        for (const [clock, frame] of [[0, 0], [160, 1], [300, 2], [600, 3], [760, 4], [1200, 5], [1800, 6]] as const) {
            b.clock = clock;
            expect(animator.pose(b, 1, 0, false)).toBe(lot.poses.get(name + '/cycle1')?.[frame]);
        }
        for (const phase of [2, 3]) {
            b.hp--;
            const tick = phase * 60;
            expect(animator.pose(b, tick, 0, false)).toBe(lot.poses.get(name + '/impact' + String(phase - 1))?.[0]);
            b.phase = phase;
            expect(animator.pose(b, tick + 1, 0, false)).toBe(lot.poses.get(name + '/touche' + String(phase))?.[0]);
            expect(animator.pose(b, tick + 9, 0, false)).toBe(lot.poses.get(name + '/touche' + String(phase))?.[2]);
            expect(animator.pose(b, tick + 13, 0, false)).toBe(lot.poses.get(name + '/cycle' + String(phase))?.[6]);
        }
        b.hp = 0;
        expect(animator.pose(b, 200, 0, false)).toBe(lot.poses.get(name + '/destruction')?.[0]);
        expect(animator.pose(b, 200, DESTRUCTION_MS, false)).toBe(lot.poses.get(name + '/destruction')?.[4]);
        expect(animator.pose(b, 200, 0, true)).toBe(lot.poses.get(name + '/destruction')?.[4]);
        b.hp = b.maxHp;
        s.hero.x = b.x - 150;
        b.clock = 590;
        engine.step(DT);
        const shots = s.shots.filter(a => !a.friendly);
        expect(shots).toHaveLength(index === 24 ? 2 : 3);
        for (const shot of shots) expect(hostileFrame(shot, b)).toBe(projectile);
    });

it.each(['ÉVENTREUR', 'PILON', 'SCARABOMBE', 'FAUCHEUSE', 'TENAILLE', 'RÉACTEUR'].map((name, i) => [i, name] as const))(
    'affiche la découverte et les compteurs du gardien %i', async (order, name) => {
        const index = order * 5 + 4;
        const { art } = setup();
        await art.enter(index);
        if (!art.lot) throw new Error('Lot absent');
        const engine = new Engine();
        engine.loadLevel(index);
        const s = engine.state;
        function element() {
            const children: HTMLElement[] = [];
            return { children, style: {}, dataset: {}, hidden: false, classList: { add() {} }, setAttribute() {},
                append: (...nodes: HTMLElement[]) => children.push(...nodes),
                replaceChildren: (...nodes: HTMLElement[]) => children.splice(0, children.length, ...nodes) };
        }
        vi.stubGlobal('document', { createElement: element, querySelector: () => null });
        vi.stubGlobal('window', { devicePixelRatio: 2 });
        const overlay = element();
        const hud = new JungleHud(art.lot, overlay as unknown as HTMLDivElement, 'boubou-tete');
        const [panel, line, , pointer, health] = overlay.children;
        if (!panel || !line || !pointer || !health || !s.boss) throw new Error('Bandeau incomplet');
        for (const ticks of [0, 119]) {
            s.ticks = ticks;
            hud.draw(s, '', true);
            expect(line.hidden).toBe(false);
            expect(line.className).not.toBe('sr-only');
            expect(line.textContent).toContain(name);
            expect(line.textContent).toContain(art.lot.level.discovery);
            expect(pointer.hidden).toBe(false);
            expect(pointer.textContent).toContain('→');
        }
        hud.draw(s, 'Chute', true);
        // A hit during the announcement hides neither.
        expect(line.textContent).toContain(art.lot.level.discovery);
        expect(line.textContent).toMatch(/\nChute · Super (prêt|\d+ s)$/);
        s.ticks = 120;
        hud.draw(s, 'Chute', true);
        expect(line.textContent).toMatch(/^Chute\n/);
        s.ticks = 119;
        expect(health.hidden).toBe(false);
        expect(health.style.backgroundSize).toBe('100% 100%');
        s.boss.hp = s.boss.maxHp / 2;
        s.ticks = 120;
        s.lives = 2;
        s.score = 12300;
        hud.draw(s, '', false);
        expect(line.textContent).not.toContain(art.lot.level.discovery);
        expect(line.textContent).toContain(name + ' · P1');
        expect(pointer.hidden).toBe(true);
        expect(health.style.backgroundSize).toBe('50% 100%');
        expect(panel.hidden).toBe(false);
        const icons = Array.from(panel.children, node => node as HTMLElement).filter(node => !node.hidden).map(node => node.dataset.frame);
        expect(icons.filter(frame => frame === 'coeur')).toHaveLength(2);
        expect(icons.slice(-6).join('')).toBe('012300');
        for (const plan of [ferraillePlan(390, 676, true), ferraillePlan(844, 390, true)]) {
            hud.layout(plan);
            const width = panel.style.width;
            expect(parseFloat(width)).toBeGreaterThan(0);
            for (const message of ['Touché par un tir ennemi', 'Reprise au point de contrôle', 'Bonus bouclier', 'Niveau terminé', '']) {
                hud.draw(s, message, false);
                expect(overlay.children.slice(0, 2)).toEqual([panel, line]);
                expect(panel.hidden).toBe(false);
                expect(panel.style.width).toBe(width);
                expect(line.hidden).toBe(false);
                expect(line.textContent.startsWith(message || name)).toBe(true);
                const frames = Array.from(panel.children, node => node as HTMLElement).filter(node => !node.hidden).map(node => node.dataset.frame);
                expect(frames.filter(frame => frame === 'panneau')).toHaveLength(3);
                expect(frames.filter(frame => frame === 'coeur')).toHaveLength(2);
                expect(frames.slice(-8).join('')).toBe(String(index + 1).padStart(2, '0') + '012300');
            }
        }
    });

it.each([4, 9, 14, 19, 24, 29])('cadre la silhouette, son annonce et la zone exposée en 844 × 390, index %i', async index => {
    const { art } = setup();
    await art.enter(index);
    const engine = new Engine();
    engine.loadLevel(index);
    const s = engine.state, b = s.boss, lot = art.lot;
    if (!lot || !b || !lot.level.guardian) throw new Error('Gardien absent');
    const { renderer, sprites } = drawing(lot, 'panda');
    const plan = ferraillePlan(844, 390, true), effects = new Impacts();
    const prefix = lot.level.guardian + '-';
    const marks = { fillRect: vi.fn(), fillStyle: vi.fn(), fillCircle: vi.fn(), strokeRect: vi.fn() };
    s.hero.x = b.x - 164;
    const coreAlpha = (ticks: number, still: boolean) => {
        s.ticks = ticks;
        b.exposed = true;
        const top = paintedPlan(plan, true, 0, s, 3);
        const { camera } = fieldFrame(plan, s.hero, s.columns * 16, 1);
        renderer.draw(s, plan, camera, top, 3, still, false, effects);
        return sprites.find(a => a.visible && a.tint !== 0xfff4cd && a.name === 'm-coeur')?.alpha;
    };
    expect([0, 12, 24].map(t => coreAlpha(t, false))).toEqual([1, .5, 1]);
    expect([36, 48].map(t => coreAlpha(t, true))).toEqual([1, 1]);
    for (const distance of [349, 340, 330, 295, 164, 90, 12, -48]) for (const feet of [256, 200]) for (const clock of [0, 310, 610, 1200]) {
        s.hero.x = b.x - distance;
        s.hero.y = feet - s.hero.h;
        b.clock = clock;
        b.exposed = clock >= 1200;
        const top = paintedPlan(plan, true, 0, s, 3);
        const { camera } = fieldFrame(plan, s.hero, s.columns * 16, 1);
        marks.fillCircle.mockClear();
        marks.fillStyle.mockClear();
        renderer.draw(s, plan, camera, top, 3, false, false, effects, undefined, 0, marks as unknown as Phaser.GameObjects.Graphics);
        if (b.exposed) expect(marks.fillStyle).toHaveBeenCalledWith(0xffcc53, .09);
        const visible = sprites.filter(a => a.visible);
        const parts = visible.filter(a => a.name.startsWith(prefix) || a.name === 'etincelle');
        expect(parts.length).toBeGreaterThan(6);
        if (clock === 310) expect(parts.some(a => a.name === 'etincelle')).toBe(true);
        for (const part of parts) {
            const f = lot.frames.get(part.name);
            if (!f) throw new Error(part.name);
            for (const u of [-f.px, f.w - f.px]) for (const v of [-f.py, f.h - f.py]) {
                const x = (part.x + part.sx * (u * Math.cos(part.angle) - v * Math.sin(part.angle))) * plan.zoom;
                const y = (part.y - 112 - (FIELD_HEIGHT - plan.decorHeight) / 2 + part.sy * (u * Math.sin(part.angle) + v * Math.cos(part.angle))) * plan.zoom;
                if (x < 136 || x > 756 || y < (x < 330 ? 80 : 0) || y > 390) throw new Error(JSON.stringify({ distance, clock, part: part.name, x, y }));
            }
        }
        const heart = visible.find(a => a.tint !== 0xfff4cd && a.name === 'm-coeur');
        if (b.exposed) {
            expect(heart?.x).toBeCloseTo((b.x + b.w / 2 - camera) * WORLD_SCALE);
            expect(heart?.y).toBeCloseTo(112 + (b.y + b.h * (1 - 312 / 507) - top) * WORLD_SCALE);
            expect(marks.fillCircle).toHaveBeenCalledTimes(3);
            expect(marks.strokeRect).not.toHaveBeenCalled();
        } else {
            expect(heart).toBeUndefined();
            expect(marks.strokeRect).not.toHaveBeenCalled();
        }
    }
});

it('se replie aussi quand la page du gardien manque', async () => {
    const { art, textures } = setup('tenaille');
    await art.enter(24);
    expect(art.lot).toBeUndefined();
    expect(textures.addAtlas).not.toHaveBeenCalled();
});

it('alterne les ruines, joint les rouleaux et appuie les tourelles sur les tours', async () => {
    const { art } = setup();
    for (const index of [0, 13, 5, 15]) {
        await art.enter(index);
        const lot = art.lot;
        if (!lot) throw new Error('Peinture absente');
        const { renderer, sprites } = drawing(lot, 'panda');
        const engine = new Engine();
        engine.loadLevel(index);
        const s = engine.state, plan = ferraillePlan(844, 390, true);
        const top = paintedPlan(plan, true, 0, s, 3);
        const motifs = new Map<number, string>();
        for (let camera = 0; camera <= 1700; camera += 80) {
            renderer.draw(s, plan, camera, top, 3, false, false, new Impacts());
            const visible = sprites.filter(a => a.visible);
            for (const part of visible) {
                // Shelters share the landmark texture but scroll at ground speed.
                if (s.modules?.some(m => m.kind === 'hut' && part.x === (m.x + 44 - camera) * WORLD_SCALE)) continue;
                if (lot.level.motifs.includes(part.name)) motifs.set(Math.round(part.x + camera * WORLD_SCALE * .39), part.name);
            }
            if (camera) continue;
            if (index === 0) {
                const belt = visible.filter(a => a.name === 'm-convoyeur');
                expect(belt.length).toBeGreaterThan(1);
                let edge = 128 * WORLD_SCALE;
                for (const tile of belt) {
                    expect(tile.x - tile.px * tile.sx).toBeLessThanOrEqual(edge);
                    edge = tile.x + tile.px * tile.sx;
                }
                expect(edge).toBeGreaterThanOrEqual(224 * WORLD_SCALE);
            } else if (index === 13) {
                const base = visible.find(a => a.name === 'tour');
                const turret = visible.find(a => a.name === 'tourelle-repos' && a.x === base?.x);
                if (!base || !turret) throw new Error('Tour absente');
                expect(base.y - base.py * base.sy).toBeLessThan(turret.y);
            }
        }
        const order = [...motifs.entries()].sort(([a], [b]) => a - b).map(([, name]) => name);
        expect(new Set(order)).toEqual(new Set(lot.level.motifs));
        expect(order.every((name, i) => name !== order[i + 1])).toBe(true);
        renderer.destroy();
    }
});

it.each([4, 9, 14, 19, 24, 29])('mesure les silhouettes du duel et les raccords du toit, index %i', async index => {
    const { art } = setup();
    await art.enter(index);
    const lot = art.lot;
    if (!lot?.level.guardian) throw new Error('Gardien absent');
    const { renderer, sprites } = drawing(lot, 'panda');
    const e = new Engine();
    e.loadLevel(index, 28);
    const s = e.state, b = s.boss;
    if (!b) throw new Error('Gardien absent');
    s.hero.x = b.x - 110;
    s.enemies = [];
    s.shield = true;
    const marks = { fillRect: vi.fn(), fillStyle: vi.fn(), fillCircle: vi.fn(), strokeCircle: vi.fn(), lineStyle: vi.fn() };
    for (const [w, h, touch, dpr] of [[390, 676, true, 3], [844, 390, true, 3], [1024, 768, true, 3], [1280, 696, false, 1]] as const) {
        const p = ferraillePlan(w, h, touch);
        const top = p.overlay ? paintedPlan(p, touch, 0, s, dpr) : portraitArena(p, s, dpr).top;
        const { camera } = fieldFrame(p, s.hero, s.columns * 16);
        const sky = { fillTriangle: vi.fn(), fillCircle: vi.fn(), fillStyle: vi.fn(), fillRect: vi.fn<(x: number, y: number, w: number, h: number) => void>(), lineStyle: vi.fn(), lineBetween: vi.fn() };
        renderer.draw(s, p, camera, top, dpr, false, false, new Impacts(), sky as unknown as Phaser.GameObjects.Graphics, 0, marks as unknown as Phaser.GameObjects.Graphics);
        const visible = sprites.filter(a => a.visible);
        if (lot.level.thirdLot) {
            expect(visible.filter(a => a.tint === 0xfff4cd && a.name === 'boubou-tete')).toHaveLength(4);
            if (!p.overlay) {
                expect(visible.some(a => a.name === 'zenith-fondu' && a.alpha === 0 && a.bottomAlpha === 1)).toBe(true);
                expect(visible.some(a => a.name === 'zenith-bas')).toBe(true);
            }
        }
        if (w === 844) {
            let pixels = 0;
            for (const [, y, , height] of sky.fillRect.mock.calls) {
                const topEdge = (y - 112 - (FIELD_HEIGHT - p.decorHeight) / 2) * p.zoom;
                pixels += w * Math.max(0, Math.min(h, topEdge + height * p.zoom) - Math.max(0, topEdge));
            }
            for (const a of visible) {
                const f = lot.frames.get(a.name);
                if (!f) throw new Error(a.name);
                const xs = [], ys = [];
                for (const u of [-f.px, f.w - f.px]) for (const v of [-f.py, f.h - f.py]) {
                    xs.push((a.x + u * a.sx * Math.cos(a.angle) - v * a.sy * Math.sin(a.angle)) * p.zoom);
                    ys.push((a.y - 112 - (FIELD_HEIGHT - p.decorHeight) / 2 + u * a.sx * Math.sin(a.angle) + v * a.sy * Math.cos(a.angle)) * p.zoom);
                }
                const area = Math.max(0, Math.min(w, Math.max(...xs)) - Math.max(0, Math.min(...xs)))
                    * Math.max(0, Math.min(h, Math.max(...ys)) - Math.max(0, Math.min(...ys)));
                pixels += area;
            }
            expect(pixels / w / h).toBeLessThanOrEqual(4);
            expect(visible.length + sky.fillRect.mock.calls.length).toBeLessThan(260);
        }
        const head = visible.find(a => a.tint !== 0xfff4cd && a.name === 'boubou-tete');
        const crown = visible.find(a => a.tint !== 0xfff4cd && a.name.endsWith(index === 19 ? '-cri' : '-calme'));
        const foot = visible.find(a => a.tint !== 0xfff4cd && a.name.endsWith('-pied') && a.sx > 0 && a.sy === 94 * WORLD_SCALE / 507);
        if (!head || !crown || !foot) throw new Error('Pose absente');
        const floor = 112 + (256 - top) * WORLD_SCALE;
        const hero = (floor - head.y + head.py * head.sy) * p.zoom;
        const giant = (floor - crown.y + crown.py * crown.sy) * p.zoom;
        expect(foot.y + (index % 10 === 9 ? 88 : 85) * foot.sy).toBeCloseTo(floor);
        expect(giant).toBeCloseTo(b.h * WORLD_SCALE * p.zoom);
        expect(giant / hero).toBeGreaterThanOrEqual(2.2);
        expect(giant / hero).toBeLessThanOrEqual(2.8);
        expect(visible.every(a => Math.max(Math.abs(a.sx), Math.abs(a.sy)) * dpr * p.zoom <= 1.000001)).toBe(true);
        const door = visible.find(a => a.name === 'porte');
        if (door) expect(door.x - door.px * door.sx).toBeGreaterThan((b.x + b.w - camera) * WORLD_SCALE);
        if (!p.overlay && s.theme === 'factory') {
            const ceiling = 112 + (FIELD_HEIGHT - p.decorHeight) / 2;
            expect(visible.some(a => a.name === 'verriere-0' && a.sy > 0 && a.alpha < 1)).toBe(true);
            expect(sky.lineBetween).toHaveBeenCalled();
            expect(sky.fillRect.mock.calls.some(([, y]) => y <= ceiling)).toBe(true);
            // Centre the hanging ladle even when it is offscreen at the start of this duel.
            const ladle = lot.level.motifs.indexOf('u-poche');
            const scale = Math.min(1 / (dpr * p.zoom), (p.decorHeight + 12) / 1110);
            const scroll = ((ladle + .5) * 780 * scale - p.span / 2) / .39;
            renderer.draw(s, p, scroll / WORLD_SCALE, top, dpr, false, false, new Impacts());
            expect(sprites.some(a => a.visible && a.name === 'chaine' && a.y - a.py * a.sy <= ceiling)).toBe(true);
            expect(sprites.some(a => a.visible && a.name === 'chaine' && a.tint === 0xd9f4f3 && a.alpha === .59)).toBe(true);
        }
        expect(marks.strokeCircle).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), expect.any(Number));
        expect(visible.length).toBeLessThan(1024);
    }
});

it.each([4, 9, 14, 19, 24, 29])('dessine les deux armes à chaque pose du duel %i, jusque sur l’épave', async index => {
    const { art } = setup();
    await art.enter(index);
    const lot = art.lot;
    const engine = new Engine();
    engine.loadLevel(index);
    const s = engine.state, b = s.boss;
    if (!lot?.level.guardian || !b) throw new Error('Gardien absent');
    s.hero.x = b.x - 110;
    const { renderer, sprites } = drawing(lot, 'panda');
    const p = ferraillePlan(844, 390, true);
    const top = paintedPlan(p, true, 0, s, 3);
    const { camera } = fieldFrame(p, s.hero, s.columns * 16);
    const gun = lot.level.guardian + '-arme';
    const draw = (elapsed = 0) => {
        renderer.draw(s, p, camera, top, 3, false, !b.hp, new Impacts(), undefined, elapsed);
        for (const name of [gun, gun + '-d']) {
            const arms = sprites.filter(a => a.visible && a.tint !== 0xfff4cd && a.name === name && a.alpha > 0);
            expect(arms).toHaveLength(1);
            expect(arms[0]?.sx).toBeGreaterThan(.30);
        }
    };
    for (const phase of [1, 2, 3]) {
        b.phase = phase;
        s.ticks += 20;
        draw();
        s.ticks += 20;
        for (const clock of [0, 160, 310, 410, 610, 770, 810, 1010, 1200, 1810]) {
            b.clock = clock;
            draw();
            const arm = sprites.find(a => a.visible && a.tint !== 0xfff4cd && a.name === gun);
            if (!arm) throw new Error(gun);
            if (index === 29) expect(sprites.filter(a => a.visible && a.tint !== 0xfff4cd && a.name === 'ecrou')).toHaveLength(phase);
            if (clock === 310) expect(arm.angle).toBeGreaterThan(0);
            if (clock === 0) expect(arm.x - 170 * arm.sx).toBeLessThan((b.x - camera) * WORLD_SCALE);
            if (clock === 610 && index === 4) expect(arm.x - 165 * arm.sx).toBeCloseTo((b.x + 2 - camera) * WORLD_SCALE);
        }
        b.hp--;
        for (let i = 0; i < 11; i++) { s.ticks++; draw(); }
    }
    b.hp = 0;
    for (let elapsed = 0; elapsed <= DESTRUCTION_MS; elapsed += 16) draw(elapsed);
});

it('garde les deux annonces puis les ondes de Tenaille visibles au moins 700 ms en portrait', () => {
    let minimum = Infinity;
    for (const direction of [-1, 0, 1]) {
        const engine = new Engine();
        engine.loadLevel(24, 28);
        const s = engine.state, b = s.boss;
        if (!b) throw new Error('Tenaille absente');
        s.hero.x = b.x - 180;
        s.enemies = [];
        s.grace = 0;
        const p = ferraillePlan(390, 676, true);
        let start = Infinity;
        for (let frame = 0; frame < 110; frame++) {
            const { camera, top } = portraitArena(p, s, 3);
            const scale = p.zoom * WORLD_SCALE;
            expect(304 * portraitBodyScale(p) * p.zoom).toBeGreaterThanOrEqual(p.arena ? 55.09 : 56);
            const inside = (x: number, y: number) => {
                expect((x - camera) * scale).toBeGreaterThanOrEqual(0);
                expect((x + 4 - camera) * scale).toBeLessThanOrEqual(p.field.w);
                const row = (y - top) * scale + (p.field.h - FIELD_HEIGHT * p.zoom) / 2;
                expect(row).toBeGreaterThanOrEqual(0);
                expect(row + 4 * scale).toBeLessThanOrEqual(p.field.h);
            };
            if (b.clock >= 120 && b.clock < 600) {
                start = Math.min(start, frame);
                for (const dx of [-110, 110]) inside(s.hero.x + dx, s.hero.y + 6);
            }
            if (b.clock >= 600) {
                engine.input({ x: direction, y: 0, fire: false, jump: false });
                for (const shot of s.shots) if (!shot.friendly && shot.vx * direction <= 0) inside(shot.x, shot.y);
            }
            engine.step(DT);
            if (engine.hurt) { minimum = Math.min(minimum, (frame + 1 - start) * DT); break; }
        }
        expect(engine.hurt?.cause).toBe('shot');
    }
    expect(minimum).toBeGreaterThanOrEqual(700);
});

it('ramène le cœur de Tenaille dans le champ en portrait pendant son ouverture', () => {
    const engine = new Engine();
    engine.loadLevel(24);
    const s = engine.state, b = s.boss;
    if (!b) throw new Error('Tenaille absente');
    s.hero.x = b.x - 110;
    b.clock = 1500;
    const p = ferraillePlan(390, 676, true);
    const { camera } = portraitArena(p, s, 3);
    expect((b.x + b.w - camera) * p.zoom * WORLD_SCALE).toBeLessThan(p.field.w);
});

it.each([
    [9, 1, 'pilon-onde', 2], [19, 1, 'faucheuse-lame', 1],
    [29, 1, 'reacteur-plasma', 3], [29, 2, 'reacteur-onde', 2], [29, 3, 'reacteur-bombe', 3],
] as const)('conserve le tir du gardien %i en phase %i après changement de phase', (level, phase, frame, count) => {
    const engine = new Engine();
    engine.loadLevel(level);
    const s = engine.state, b = s.boss;
    if (!b) throw new Error('Gardien absent');
    s.hero.x = b.x - 110;
    s.enemies = [];
    b.clock = 590;
    b.hp = Math.floor(b.maxHp * (4 - phase) / 3);
    engine.step(DT);
    expect(b.phase).toBe(phase);
    expect(s.shots).toHaveLength(count);
    b.phase = phase % 3 + 1;
    for (const shot of s.shots) {
        expect(hostileFrame(shot, b)).toBe(frame);
        if (shot.kind === 'bomb') expect(hostileFrame({ ...shot, vy: 55 }, b)).toBe('m-bombe');
    }
});

it.each([4, 9, 14, 19, 24, 29])('garde le duel peint en portrait à l’arrêt, en approche et au recul maximal, index %i', async index => {
    const { art } = setup();
    await art.enter(index);
    const engine = new Engine();
    engine.loadLevel(index, 28);
    const s = engine.state, b = s.boss, lot = art.lot;
    if (!lot?.level.guardian || !b) throw new Error('Gardien absent');
    s.enemies = [];
    const { renderer, sprites } = drawing(lot, 'panda');
    const p = ferraillePlan(390, 676, true), effects = new Impacts();
    for (const [distance, speed] of [[110, 0], [240, 120], [330, -120], [70, 120], [12, 0], [-48, 0]] as const) {
        s.hero.x = b.x - distance;
        s.hero.vx = speed;
        s.facing = speed < 0 ? -1 : 1;
        s.grounded = true;
        for (const phase of [1, 2, 3] as const) for (const clock of [0, 150, 300, 450, 590, 610, 900, 1250, 2200]) {
            b.phase = phase;
            if (clock === 0) {
                renderer.reset();
                // Start after the detached plate has flown away.
                renderer.guardian?.pose(b, 0, 0, false);
            }
            b.clock = clock;
            b.exposed = clock >= 1200;
            s.ticks = 30 + Math.round(clock / DT);
            const { camera, top } = portraitArena(p, s, 3);
            renderer.draw(s, p, camera, top, 3, false, false, effects);
            const visible = sprites.filter(a => a.visible && a.tint !== 0xfff4cd);
            const head = visible.find(a => a.name === 'boubou-tete');
            if (!head) throw new Error('Héros absent');
            const height = (112 + (256 - top) * WORLD_SCALE - head.y + head.py * head.sy) * p.zoom;
            expect(height).toBeGreaterThanOrEqual(46);
            expect((b.x + b.w - camera) * WORLD_SCALE * p.zoom).toBeLessThanOrEqual(390.001);
            const names = visible.map(a => a.name);
            expect(names).toContain(lot.level.guardian + '-arme');
            expect(names).toContain(b.exposed ? 'm-coeur' : lot.level.guardian + '-plaque');
            expect(names.some(n => /-(calme|cri|panique)$/.test(n))).toBe(true);
            if (clock === 150) {
                expect(names).toContain('etincelle');
                const flashes = names.filter(name => name === 'flash-fan');
                if (b.pattern === 'crossfire') expect(flashes).toHaveLength(2);
                if (b.pattern === 'bombs' || b.pattern === 'reactor' && phase === 3) expect(flashes).toHaveLength(3);
            }
            for (const a of visible) {
                if (!a.name.startsWith(lot.level.guardian + '-') && !['etincelle', 'flash-fan', 'm-coeur', 'boubou-tete'].includes(a.name)) continue;
                const f = lot.frames.get(a.name);
                if (!f) throw new Error(a.name);
                for (const u of [-f.px, f.w - f.px]) for (const v of [-f.py, f.h - f.py]) {
                    const x = (a.x + u * a.sx * Math.cos(a.angle) - v * a.sy * Math.sin(a.angle)) * p.zoom;
                    const y = (a.y - 112 - (FIELD_HEIGHT - p.decorHeight) / 2 + u * a.sx * Math.sin(a.angle) + v * a.sy * Math.cos(a.angle)) * p.zoom;
                    if (x < 0 || x > 390 || y < 0 || y > p.field.h) throw new Error(JSON.stringify({ distance, clock, part: a.name, x, y }));
                }
            }
        }
    }
});

it.each([[740, 360, true], [844, 390, true], [1024, 768, true], [1280, 696, false]] as const)(
    'laisse la victoire visible à côté du résultat en %i × %i', (width, height, touch) => {
        const engine = new Engine();
        engine.loadLevel(24);
        const s = engine.state;
        if (!s.boss) throw new Error('Tenaille absente');
        s.hero.x = s.boss.x - 110;
        const p = ferraillePlan(width, height, touch);
        paintedPlan(p, touch, 0, s, 3);
        const center = s.hero.x + s.hero.w / 2;
        const scale = p.zoom * WORLD_SCALE;
        const camera = center - width / (2 * scale);
        expect(victoryCamera(p, camera, center, touch, 0)).toBe(camera);
        const x = (center - victoryCamera(p, camera, center, touch, 1)) * scale;
        const radius = Math.min(304 * .36 * p.zoom, height * .184) * .8;
        expect(Math.abs(x - width / 2) - radius).toBeGreaterThanOrEqual(159.999);
        expect(x - radius).toBeGreaterThanOrEqual(touch ? 136 : 0);
        expect(x + radius).toBeLessThanOrEqual(width - (touch ? 88 : 0));
    });

it.each([5, 9, 15, 19, 29])('fond le zénith sans marche ni trou sur tablette et en portrait, index %i', async index => {
    const { art } = setup();
    await art.enter(index);
    const lot = art.lot;
    if (!lot) throw new Error('Décor absent');
    const { renderer, sprites } = drawing(lot, 'panda', 1);
    const engine = new Engine();
    engine.loadLevel(index, 28);
    const s = engine.state;
    if (s.boss) s.hero.x = s.boss.x - 110;
    for (const [w, h] of [[390, 676], [1024, 768], [1180, 820]] as const) for (const dpr of [2, 3]) {
        const p = ferraillePlan(w, h, true);
        const top = p.overlay ? paintedPlan(p, true, 0, s, dpr) : portraitArena(p, s, dpr).top;
        const sky = { fillTriangle: vi.fn(), fillCircle: vi.fn(), fillStyle: vi.fn(), fillRect: vi.fn() };
        renderer.draw(s, p, 0, top, dpr, false, false, new Impacts(), sky as unknown as Phaser.GameObjects.Graphics);
        const bands = sprites.filter(a => a.visible && a.name.startsWith('zenith-') && a.x === 0);
        if (w === 390 && dpr === 2) {
            const cap = sprites.find(a => a.visible && a.name.endsWith('-zenith'));
            expect(cap?.y).toBeLessThanOrEqual(112 + (FIELD_HEIGHT - p.decorHeight) / 2);
            continue;
        }
        expect(bands[0]?.alpha).toBe(0);
        expect(bands.at(-1)?.name).toBe('zenith-bas');
        expect(bands.at(-1)?.alpha).toBe(1);
        for (const [i, band] of bands.entries()) {
            const next = bands[i + 1];
            if (!next) break;
            expect(next.alpha - band.alpha).toBeGreaterThanOrEqual(0);
            expect(next.alpha - band.alpha).toBeLessThan(.04);
            expect(band.y + (lot.frames.get(band.name)?.h ?? 0) * band.sy).toBeCloseTo(next.y);
        }
        expect(new Set(sky.fillStyle.mock.calls.map(call => String(call[0]))).size).toBeGreaterThan(16);
    }
});

it.each([0, 6, 11, 12, 14, 17])('creuse les fosses entre les deux vraies rives, index %i', async index => {
    const { art } = setup();
    await art.enter(index);
    if (!art.lot) throw new Error('Décor absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const engine = new Engine();
    engine.loadLevel(index, 28);
    const s = engine.state;
    const floor = s.tiles.slice(19 * s.columns);
    const first = floor.indexOf(false), last = floor.indexOf(true, first);
    expect(first).toBeGreaterThan(0);
    s.hero.x = first * 16 - 16;
    for (const [w, h] of [[390, 676], [740, 360], [844, 390], [1024, 768], [1180, 820], [1280, 696]] as const) {
        const p = ferraillePlan(w, h, w !== 1280);
        const top = p.overlay ? paintedPlan(p, w !== 1280, 0, s, 3) : portraitArena(p, s, 3).top;
        const camera = first * 16 - 32, left = 32 * WORLD_SCALE;
        const width = (last - first) * 16 * WORLD_SCALE;
        const ground = 112 + (256 - top) * WORLD_SCALE;
        const bands: number[] = [], edges = new Set<number>();
        let color = 0;
        const sky = {
            fillStyle(c: number) { color = c; },
            fillRect(x: number, y: number, span: number) {
                if (Math.abs(x - left) < .001 && Math.abs(span - width) < .001 && y >= ground) bands.push(color);
            },
            fillTriangle(x: number, y: number) { if (y === ground) edges.add(x); },
            fillCircle() {}, lineBetween() {}, lineStyle() {},
        };
        renderer.draw(s, p, camera, top, 3, true, false, new Impacts(), sky as unknown as Phaser.GameObjects.Graphics);
        expect(edges.has(left)).toBe(true);
        expect(edges.has(left + width)).toBe(true);
        expect(new Set(bands).size).toBeGreaterThan(7);
        expect(Math.min(...bands)).toBeLessThan(0x101020);
        const faces = sprites.filter(a => a.visible && a.y > ground && a.x > left && a.x < left + width);
        expect(faces.some(a => a.angle > 0)).toBe(true);
        expect(faces.some(a => a.angle < 0)).toBe(true);
        expect(faces.some(a => a.name === 'm-lave')).toBe(s.modules?.some(m => m.kind === 'lava'));
    }
});

it('distingue la marche du pont d’essai et la chute du second pont au niveau 13', async () => {
    const { art } = setup();
    await art.enter(12);
    if (!art.lot) throw new Error('Décor absent');
    const { renderer } = drawing(art.lot, 'panda');
    const engine = new Engine();
    engine.loadLevel(12, 28);
    const s = engine.state;
    const plan = ferraillePlan(844, 390, true);
    for (const x of [128, 352]) {
        s.hero.x = x;
        for (let i = 0; i < 36; i++) engine.step(DT);
        const top = paintedPlan(plan, true, 0, s, 2);
        const sky = { fillStyle() {}, fillTriangle: vi.fn(), fillCircle() {}, fillRect: vi.fn() };
        renderer.draw(s, plan, x, top, 2, true, false, new Impacts(), sky as unknown as Phaser.GameObjects.Graphics);
        const left = 32 * WORLD_SCALE;
        const rows = sky.fillRect.mock.calls.filter(([u]) => u === left);
        expect(rows.length).toBeGreaterThan(7);
        const ground = 112 + (256 - top) * WORLD_SCALE;
        expect(sky.fillTriangle.mock.calls.some(([u, v]) => u === left && v === ground)).toBe(x === 352);
    }
});

it('annule le délai même si le décodage précédent ne répond plus', async () => {
    vi.useFakeTimers();
    try {
        const { art, textures } = setup();
        const gate = Promise.withResolvers<undefined>();
        vi.stubGlobal('Image', class {
            src = '';
            naturalWidth = 2048;
            naturalHeight = 2048;
            removeAttribute() { this.src = ''; }
            decode() { return gate.promise; }
        });
        const pending = art.enter(29);
        expect(vi.getTimerCount()).toBe(1);
        art.leave();
        expect(vi.getTimerCount()).toBe(0);
        gate.resolve(undefined);
        await pending;
        expect(art.pending).toBe(false);
        expect(textures.addAtlas).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
});

it.each([14, 29])('borne le duel même pendant le redimensionnement, index %i', index => {
    const engine = new Engine();
    engine.loadLevel(index);
    const s = engine.state;
    s.hero.x = (s.boss?.x ?? 0) - 125;
    for (const height of [111, 110, 109, 0, NaN, Infinity, 360]) {
        const p = ferraillePlan(1280, height, false, true);
        const top = paintedPlan(p, false, 0, s);
        expect([top, p.zoom, p.span, p.anchor, p.decorHeight].every(Number.isFinite)).toBe(true);
        expect(p.zoom).toBeGreaterThan(0);
        expect(p.span).toBeGreaterThan(0);
        expect(p.span).toBeLessThanOrEqual(8192);
    }
});

it.each([14, 24, 29])('dessine chaque départ fixe en paysage sans mouvement, index %i', async index => {
    const { art } = setup();
    await art.enter(index);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, ids[0]);
    const engine = new Engine();
    engine.loadLevel(index);
    const s = engine.state, b = s.boss;
    if (!b) throw new Error('Gardien absent');
    s.hero.x = b.x - 180;
    b.phase = 3; b.clock = 450;
    const p = ferraillePlan(844, 390, true);
    const top = paintedPlan(p, true, 0, s);
    const { camera } = fieldFrame(p, s.hero, s.columns * 16);
    renderer.draw(s, p, camera, top, 2, true, false, new Impacts());
    for (const dx of index === 24 ? [-110, 110] : [-70, 0, 70]) {
        const x = (s.hero.x + dx + 2 - camera) * WORLD_SCALE;
        expect(sprites.some(f => f.visible && f.name === 'flash-fan' && f.x === x)).toBe(true);
    }
});

it('annule les WebP en décodage si un JSON manque', async () => {
    const { art } = setup();
    const cancelled: string[] = [];
    const decoding = Promise.withResolvers<string>();
    vi.stubGlobal('Image', class {
        src = '';
        removeAttribute() { cancelled.push(this.src); }
        decode() { decoding.resolve(this.src); return new Promise<void>(() => {}); }
    });
    const read = fetch;
    vi.stubGlobal('fetch', async (file: string) => {
        if (!file.endsWith('/atlas0.json')) return read(file);
        await decoding.promise;
        return new Response(null, { status: 404 });
    });
    await art.enter(0);
    expect(cancelled).toContain(await decoding.promise);
    for (const url of cancelled) expect(resolveObjectURL(url)).toBeUndefined();
});

const tapes = JSON.parse(readFileSync('tests/fixtures/ferraille-levels-103.json', 'utf8')) as {
    level: number; seed: number; special: boolean; commands: [number, Engine['state']['input']][];
}[];

it.each(paintings)('dessine le héros et les tirs à chaque pas sur écran étroit, index $index', async level => {
    const { art } = setup();
    await art.enter(level.index);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, ids[0]);
    const tape = tapes.find(t => t.level === level.index && t.seed === 28 && !t.special);
    if (!tape) throw new Error('Rejeu absent');
    const inputs = tape.commands.flatMap(([n, input]) => Array<typeof input>(n).fill(input));
    const effects = new Impacts();
    for (const [w, h] of [[600, 580], [390, 676], [480, 460]] as const) {
        const engine = new Engine();
        engine.loadLevel(level.index, 28);
        const s = engine.state, p = ferraillePlan(w, h, true);
        const stop = level.index === 24 ? 790 : level.index === 19 ? 794 : level.index === 29 ? 867 : Infinity;
        for (let i = 0; i < (stop === Infinity ? inputs.length : stop + 650) && engine.status === 'playing'; i++) {
            const input = inputs[i];
            engine.input(i < stop && input ? input : { x: 0, y: 0, fire: level.index !== 24, jump: false });
            engine.step(DT);
            const top = p.overlay ? paintedPlan(p, true, 0, s, 2) : portraitArena(p, s, 3).top;
            const { camera } = fieldFrame(p, s.hero, s.columns * 16);
            renderer.draw(s, p, camera, top, p.overlay ? 2 : 3, false, false, effects);
            const visible = (name: string, x?: number, y?: number) => sprites.some(f => f.visible && f.alpha > 0 && f.tint !== 0xfff4cd &&
                f.name === name && (x === undefined || Math.abs(f.x - x) < .001) && (y === undefined || Math.abs(f.y - y) < .001));
            if (s.boss?.exposed && s.boss.hp > 0 && s.boss.x - s.hero.x <= 700) {
                const core = (s.boss.x + s.boss.w / 2 - camera) * WORLD_SCALE;
                if (core < 0 || core > p.span || !visible('m-coeur', core)) throw new Error('Cœur absent ' + [w, i + 1].join('/'));
            }
            if (!visible('tibia')) throw new Error('Héros absent ' + [w, i + 1].join('/'));
            for (const enemy of s.enemies) {
                const x = (enemy.x + enemy.w / 2 - camera) * WORLD_SCALE;
                if (x < 0 || x > p.span) continue;
                const prefix = { drone: 'drone', armored: 'blinde', turret: 'tourelle', crawler: 'rampant', shooter: 'tireur', kamikaze: 'kamikaze' }[enemy.kind];
                if (!sprites.some(f => f.visible && f.name.startsWith(prefix + '-') && Math.abs(f.x - x) < .001)) {
                    throw new Error(prefix + ' absent ' + [w, i + 1].join('/'));
                }
            }
            for (const shot of s.shots) {
                const x = (shot.x + shot.w / 2 - camera) * WORLD_SCALE;
                if (x < 0 || x > p.span) continue;
                const name = shot.friendly ? 'tir-' + (shot.kind ?? 'single') : hostileFrame(shot, s.boss);
                const y = 112 + (256 - top) * WORLD_SCALE + (shot.y + shot.h / 2 - 256) * (p.vertical ?? WORLD_SCALE);
                const physical = shot.friendly || shot.y + shot.h > s.hero.y || !shot.vx || shot.life >= 2400 - DT;
                const dpr = p.overlay ? 2 : 3;
                const lift = physical ? 0 : shotLift(hostileLift(p, dpr, s.vehicle ? renderer.friend : undefined),
                    p.vertical ?? WORLD_SCALE, shot, s.hero, 1 / (dpr * p.zoom));
                // From a vehicle, the shot leaves the drawn muzzle and joins its real path.
                if (shot.friendly && s.vehicle) {
                    if (!sprites.some(a => a.visible && a.name === name && Math.abs(a.x - x) < .01 && a.y <= y + .01 && a.y >= y - 70 * WORLD_SCALE - .01)) throw new Error(name + ' absent ' + [w, i + 1].join('/'));
                } else if (!visible(name, x, y - lift)) throw new Error(name + ' absent ' + [w, i + 1].join('/'));
            }
        }
        if (level.index === 19 || level.index === 29) {
            expect(engine.status).toBe('won');
            expect(s.ticks).toBe(level.index === 19 ? 1145 : 1412);
        }
    }
});

it.each([4, 9, 14, 19, 24, 29])('suit le cœur ouvert même en reculant après activation, index %i', index => {
    const engine = new Engine();
    engine.loadLevel(index);
    const s = engine.state, b = s.boss;
    if (!b) throw new Error('Gardien absent');
    s.hero.x = b.x - 320;
    s.enemies = [];
    s.shield = true;
    b.clock = 1500;
    for (let i = 0; i < 80; i++) {
        engine.input({ x: -1, y: 0, fire: false, jump: false });
        engine.step(DT);
        const p = ferraillePlan(390, 676, true);
        const { camera } = portraitArena(p, s, 3);
        if (b.exposed) expect((b.x + b.w - camera) * p.zoom * WORLD_SCALE).toBeLessThanOrEqual(p.field.w);
    }
});

it.each(paintings)('sature le décor sans perdre un seul des 48 tirs, index $index', async level => {
    const { art } = setup();
    await art.enter(level.index);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, ids[0]);
    // The accepted ceiling: 2,688 images on the last levels, 2,176 before.
    expect(sprites).toHaveLength(level.thirdLot ? 2688 : 2176);
    const engine = new Engine();
    engine.loadLevel(level.index, 28);
    const s = engine.state, effects = new Impacts();
    if (s.boss) {
        s.hero.x = s.boss.x - 180;
        s.boss.clock = 450;
        s.boss.phase = 3;
    }
    const p = ferraillePlan(480, 460, true);
    const top = paintedPlan(p, true, 0, s, 2);
    const { camera } = fieldFrame(p, s.hero, s.columns * 16);
    for (let i = 0; i < MAX_SHOTS; i++) {
        s.shots.push({ friendly: i < MAX_SHOTS - 1, x: s.hero.x + i, y: 180, vx: -1, vy: 0, w: 4, h: 4, life: 2200, kind: 'single' });
    }
    // More debris alone than the entire pool can draw.
    const capacity = sprites.length;
    effects.bursts = Array.from({ length: capacity }, () => ({ kind: 'blast', x: s.hero.x, y: 180, age: 0, life: 100 }));
    renderer.draw(s, p, camera, top, 2, false, false, effects);
    const frames = sprites.filter(f => f.visible);
    expect(sprites).toHaveLength(capacity);
    expect(frames.some(f => f.name === 'tibia')).toBe(true);
    expect(frames.some(f => f.name === 'explosion0')).toBe(true);
    const guardian = level.guardian;
    if (guardian) expect(frames.some(f => f.name === guardian + '-arme')).toBe(true);
    for (const shot of s.shots) {
        const name = shot.friendly ? 'tir-single' : hostileFrame(shot, s.boss);
        expect(frames.some(f => f.name === name && f.x === (shot.x + 2 - camera) * WORLD_SCALE)).toBe(true);
    }
});

it.each([4, 9, 14, 19, 24, 29])('cadre aussi le blindage à portée du premier tir en portrait, index %i', index => {
    const engine = new Engine();
    engine.loadLevel(index, 28);
    const s = engine.state, b = s.boss;
    if (!b) throw new Error('Gardien absent');
    s.hero.x = b.x - 670;
    const p = ferraillePlan(390, 676, true);
    const { camera } = portraitArena(p, s, 3);
    expect((b.x + b.w - camera) * p.zoom * WORLD_SCALE).toBeLessThanOrEqual(p.field.w);
});

const rides = ids.flatMap(id => [11, 16, 22, 27].map(index => ({ id, index })));
it.each(rides)('garde $id et son véhicule à 56 px au moins en portrait, index $index', async ({ id, index }) => {
    const { art } = setup();
    await art.enter(index, id);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, id);
    const engine = new Engine();
    engine.loadLevel(index, 28);
    const s = engine.state;
    for (const [w, h] of [[360, 520], [390, 676], [412, 747]] as const) for (const dpr of [1, 2, 3, 4]) {
        const p = ferraillePlan(w, h, true);
        const { camera, top } = portraitArena(p, s, dpr);
        renderer.draw(s, p, camera, top, dpr, false, false, new Impacts());
        const head = sprites.find(a => a.visible && a.name === pilots[id] + '-tete' && a.tint !== 0xfff4cd);
        if (!head) throw new Error('Tête absente');
        const crown = head.y - (head.py - 2) * head.sy;
        const hull = sprites.find(a => a.visible && a.name === 'v4-' + pilots[id] + '-coque' && a.tint !== 0xfff4cd);
        if (!hull) throw new Error('Véhicule absent');
        // Exclusive bottom opaque row of each 330 × 235 hull.
        const bottom = { panda: 226, pandaroux: 229, dragon: 223, singe: 228, licorne: 195 }[id];
        expect((hull.y + (bottom - hull.py) * hull.sy - crown) * p.zoom).toBeGreaterThanOrEqual(56);
        expect(head.sy * p.zoom * dpr).toBeLessThanOrEqual(1);
    }
});

it.each(rides)('place $id aux commandes du véhicule, index $index', async ({ id, index }) => {
    const { art } = setup();
    await art.enter(index, id);
    const prefix = 'v4-' + pilots[id];
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, id);
    const engine = new Engine();
    engine.loadLevel(index, 28);
    const s = engine.state;
    s.hero.x = 300; s.weapon = 'bounce'; s.ammo = 36;
    engine.input({ x: 0, y: 0, fire: true, jump: false });
    engine.step(150);
    const near = { x: s.hero.x + 14, y: 242, w: 8, h: 8, vx: 0, vy: 0 };
    s.bonuses = [{ ...near, kind: 'shield' }];
    s.enemies = [{ ...near, kind: 'turret', clock: 400, originY: 242, hp: 1, phase: 0 }];
    s.shots = [{ ...near, friendly: true, life: 2000, kind: 'bounce' }, { ...near, friendly: false, life: 2000 }];
    const [factor, margin, gap] = ({
        panda: [1.65, 9, 0], pandaroux: [1.7, 6, 0], dragon: [1.8, 11, 11], singe: [1.65, 7, 0], licorne: [2, 39, 14],
    } as const)[id];
    for (const p of [ferraillePlan(390, 676, true), ferraillePlan(844, 390, true)]) {
        junglePlan(p, true, 0);
        for (const dpr of [2, 3, 4]) for (const facing of [-1, 1]) {
            s.facing = facing;
            renderer.draw(s, p, 220, 74, dpr, false, false, new Impacts());
            const visible = sprites.filter(f => f.visible && f.tint !== 0xfff4cd);
            const wagon = visible.find(f => f.name === prefix + '-coque');
            const torso = visible.find(f => f.name.startsWith('torse-'));
            if (!wagon || !torso) throw new Error('Véhicule ou pilote absent');
            const scale = Math.min(.2 * factor, 1 / (dpr * p.zoom));
            expect(wagon.sx).toBeCloseTo(facing * scale);
            expect(wagon.sy).toBeCloseTo(scale);
            expect(wagon.x).toBeCloseTo((s.hero.x + s.hero.w / 2 - 220) * WORLD_SCALE);
            expect(wagon.y - margin * scale).toBeCloseTo(112 + (s.hero.y + s.hero.h - 74) * WORLD_SCALE - gap * scale);
            const boots = visible.filter(f => f.name === 'tibia');
            expect(boots).toHaveLength(2);
            for (const boot of boots) expect(visible.indexOf(boot)).toBeLessThan(visible.indexOf(wagon));
            expect(torso.y).toBeLessThan(wagon.y - 120 * scale);
            for (const name of [prefix + '-arme', 'bouclier', 'tourelle-repos', 'tir-bounce', 'missile']) {
                expect(visible.findIndex(f => f.name === name), name).toBeGreaterThan(visible.indexOf(wagon));
            }
            expect(visible.every(f => Math.max(Math.abs(f.sx), f.sy) * dpr * p.zoom <= 1.000001)).toBe(true);
        }
    }
});

it.each(ids)('garde la portée du super-tir de %s à pied, dans les deux sens', async id => {
    const { art } = setup();
    await art.enter(29, id);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, id);
    const engine = new Engine();
    engine.loadLevel(29);
    const s = engine.state;
    s.hero.x = 150;
    s.weapon = 'grenade';
    const prefix = 'v4-' + pilots[id];
    const plan = ferraillePlan(844, 390, true);
    for (const dir of [-1, 1]) {
        s.facing = dir;
        const effects = new Impacts();
        const center = s.hero.x + s.hero.w / 2;
        effects.superShot(center, s.hero.y + s.hero.h / 2, dir);
        renderer.draw(s, plan, 0, 74, 3, false, false, effects);
        expect(sprites.some(f => f.visible && f.name === prefix + '-arme')).toBe(true);
        const cells = sprites.filter(f => f.visible && f.name === prefix + '-super');
        expect(cells.length).toBeGreaterThan(0);
        const edges = cells.flatMap(f => {
            expect(Math.sign(f.sx)).toBe(dir);
            const x = (f.x / WORLD_SCALE - center) * dir;
            const radius = 343 * Math.abs(f.sx) / (2 * WORLD_SCALE);
            return [x - radius, x + radius];
        });
        expect(Math.min(...edges)).toBeCloseTo(0);
        expect(Math.max(...edges)).toBeCloseTo(80);
    }
});

it('fait tourner les roues du wagonnet et dessine le faisceau du Super-tir', async () => {
    const { art } = setup();
    await art.enter(11);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const engine = new Engine();
    engine.loadLevel(11, 28);
    const s = engine.state, effects = new Impacts();
    const p = ferraillePlan(390, 676, true);
    const { camera, top } = portraitArena(p, s, 3);
    const wheels = (ticks: number) => {
        s.ticks = ticks;
        renderer.draw(s, p, camera, top, 3, false, false, effects);
        return sprites.filter(f => f.visible && f.name === 'v4-boubou-galet' && f.tint !== 0xfff4cd).map(f => f.angle);
    };
    expect(wheels(0)).toEqual([0, 0, 0]);
    effects.superShot(s.hero.x + 6, s.hero.y + 11, 1);
    expect(wheels(4)).toEqual([Math.PI / 4, Math.PI / 4, Math.PI / 4]);
    expect(sprites.some(f => f.visible && f.alpha === 1 && f.name === 'v4-boubou-super')).toBe(true);
});

it.each(['missile', 'm-bombe', 'm-arc', 'm-salve', 'plateforme', 'm-conduit', 'flash-fan', 'reacteur-plasma', 'n3-acier', 'super-tir', 'trou-gauche', 'm-lave', 'impact'])('refuse la substitution de %s à cardinalité constante', async name => {
    const { art, textures } = setup();
    const read = fetch;
    const mutations = new Map<string, string>();
    for (const page of paintings[29]?.pages ?? []) {
        const file = 'ferraille/' + page + '.json';
        const data = JSON.parse(readFileSync('public/' + file, 'utf8')) as { frames: Record<string, unknown> };
        if (!data.frames[name]) continue;
        data.frames['j-pierre'] = data.frames[name];
        Reflect.deleteProperty(data.frames, name);
        const body = JSON.stringify(data);
        published[file] = createHash('sha256').update(body).digest('hex');
        mutations.set('./' + file, body);
    }
    const changed = vi.fn((url: string) => new Response(mutations.get(url)));
    vi.stubGlobal('fetch', (url: string) => mutations.has(url) ? changed(url) : read(url));
    await art.enter(29);
    expect(changed).toHaveBeenCalled();
    expect(art.lot === undefined).toBe(true);
    expect(textures.addAtlas).not.toHaveBeenCalled();
});

function approach(index: number, stop: number) {
    const tape = tapes.find(t => t.level === index && t.seed === 28 && !t.special);
    if (!tape) throw new Error('Rejeu absent');
    const engine = new Engine();
    engine.loadLevel(index, 28);
    for (const [n, input] of tape.commands) {
        engine.input(input);
        for (let i = 0; i < n; i++) {
            engine.step(DT);
            if (engine.state.ticks === stop) return engine;
        }
    }
    throw new Error('Arrêt absent');
}

it.each([[600, 580, 16], [480, 320, 16], [600, 580, 42], [480, 320, 28]])(
    'annonce les deux pinces hors des commandes à %i × %i, marge %i', async (w, h, inset) => {
        const { art } = setup();
        await art.enter(24);
        if (!art.lot) throw new Error('Lot absent');
        const { renderer, sprites } = drawing(art.lot, 'panda');
        const engine = approach(24, 790);
        engine.input({ x: 0, y: 0, fire: false, jump: false });
        const s = engine.state;
        while (s.ticks < 811) engine.step(DT);
        expect((s.boss?.x ?? 0) - s.hero.x).toBeGreaterThan(300);
        const p = ferraillePlan(w, h, true, true, { left: inset, right: inset, top: 0 }, true);
        for (const reduced of [false, true]) {
            const top = paintedPlan(p, true, inset, s, 2);
            const { camera } = fieldFrame(p, s.hero, s.columns * 16);
            renderer.draw(s, p, camera, top, 2, reduced, false, new Impacts());
            for (const dx of [-108, 112]) {
                const x = (s.hero.x + dx - camera) * WORLD_SCALE;
                const y = 112 + (s.hero.y + 8 - top) * WORLD_SCALE;
                const flash = sprites.find(f => f.visible && f.alpha > 0 && f.name === 'flash-fan' && Math.abs(f.x - x) < .001 && Math.abs(f.y - y) < .001);
                expect(flash).toBeDefined();
                const radius = 64 * Math.abs(flash?.sx ?? NaN) + 5;
                expect((x - radius) * p.zoom).toBeGreaterThan(inset + 120);
                expect((x + radius) * p.zoom).toBeLessThan(w - inset - 72);
            }
        }
    });

const shotViews = ([[390, 844], [412, 915], [844, 390], [915, 412], [568, 320], [667, 375]] as const)
    .flatMap(([w, h]) => [false, true].map(reduced => ({ w, h, reduced })));

it.each(paintings)('sépare le tir rasant du contact debout ou accroupi, index $index', async ({ index }) => {
    const { art } = setup();
    await art.enter(index);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const engine = new Engine();
    engine.loadLevel(index, 28);
    const s = engine.state, hero = s.hero;
    if (s.boss) hero.x = s.boss.x - 240;
    for (const { w, h, reduced } of shotViews) {
        const p = ferraillePlan(w, w > h ? h : h - 168, true);
        p.reducedMotion = reduced;
        for (const crouched of [false, true]) {
            s.crouched = crouched;
            hero.h = crouched ? 14 : 22;
            hero.y = 256 - hero.h;
            const top = p.overlay ? paintedPlan(p, true, 0, s, 3) : portraitArena(p, s, 3).top;
            const { camera } = fieldFrame(p, hero, s.columns * 16);
            const feet = 112 + (256 - top) * WORLD_SCALE;
            // A fixed shot can change from contact to overflight when ducking.
            s.shots = [230.5, hero.y - 4.1, hero.y - 3.9, 255.9].map((y, i) => ({
                x: hero.x + i * 2, y, w: 4, h: 4, vx: -104, vy: 0, friendly: false, life: 2200,
            }));
            renderer.draw(s, p, camera, top, 3, reduced, false, new Impacts());
            const head = sprites.find(f => f.visible && f.name.startsWith('boubou-') && f.tint !== 0xfff4cd);
            if (!head) throw new Error('Tête absente');
            const crown = head.y - head.py * head.sy;
            for (const [i, shot] of s.shots.entries()) {
                const x = (shot.x + 2 - camera) * WORLD_SCALE;
                const f = sprites.find(a => a.visible && a.name === hostileFrame(shot, s.boss) && a.x === x && a.tint !== 0xfff4cd);
                if (!f) throw new Error('Tir absent');
                // At the soles a grazing hit may overlap only the top of the luminous core.
                expect(f.y >= crown && f.y - 2 * (p.vertical ?? WORLD_SCALE) <= feet, JSON.stringify({ w, reduced, crouched, i })).toBe(overlaps(hero, shot));
                const physical = feet + (shot.y + 2 - 256) * (p.vertical ?? WORLD_SCALE);
                expect(f.y).toBeCloseTo(overlaps(hero, shot) ? physical : Math.min(physical, crown - 1 / (3 * p.zoom)));
            }
        }
    }
});

it('raccorde un tir horizontal haut sans rebond et laisse le tir plongeant toucher sa cible', () => {
    const engine = new Engine();
    engine.loadLevel(0);
    const { hero } = engine.state;
    const plan = ferraillePlan(390, 676, true);
    portraitArena(plan, engine.state, 3);
    const vertical = plan.vertical ?? WORLD_SCALE;
    const lift = hostileLift(plan, 3), pixel = 1 / (3 * plan.zoom);
    let previous = 0;
    for (let frame = 1; frame <= 65; frame++) {
        const shot = { x: hero.x + 120 - 2 * frame, y: hero.y - 10, w: 4, h: 4,
            vx: -120, vy: 0, friendly: false, life: 2400 - frame * DT };
        const delta = shotLift(lift, vertical, shot, hero, pixel);
        if (frame <= 20) expect(delta).toBe(0);
        expect(delta).toBeGreaterThanOrEqual(previous);
        expect(delta - previous).toBeLessThan(3);
        previous = delta;
        const diving = { ...shot, vy: 12, y: hero.y - 10 + frame * .2 };
        expect(shotLift(lift, vertical, diving, hero, pixel)).toBe(0);
    }
    expect(previous).toBeGreaterThan(0);
});

it.each(shotViews)('projette la première rafale de la tourelle depuis le canon en $w × $h, réduit $reduced', async ({ w, h, reduced }) => {
    const { art } = setup();
    await art.enter(0);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const engine = new Engine();
    engine.loadLevel(0);
    const s = engine.state, p = ferraillePlan(w, w > h ? h : h - 168, true);
    p.reducedMotion = reduced;
    while (s.ticks < 120) engine.step(DT);
    expect(s.shots).toHaveLength(3);
    const marks = { fillRect: vi.fn(), fillStyle: vi.fn(), fillCircle: vi.fn() };
    for (let tick = 120; tick <= 132; tick++) {
        const top = p.overlay ? paintedPlan(p, true, 0, s, 3) : portraitArena(p, s, 3).top;
        const { camera } = fieldFrame(p, s.hero, s.columns * 16);
        marks.fillCircle.mockClear();
        renderer.draw(s, p, camera, top, 3, reduced, false, new Impacts(), undefined, 0, marks as unknown as Phaser.GameObjects.Graphics);
        for (const shot of s.shots) {
            const x = (shot.x + 2 - camera) * WORLD_SCALE;
            const y = 112 + (256 - top) * WORLD_SCALE + (shot.y + 2 - 256) * (p.vertical ?? WORLD_SCALE);
            expect(sprites.some(f => f.visible && f.name === 'missile' && f.x === x && Math.abs(f.y - y) < .001)).toBe(true);
            expect(marks.fillCircle).toHaveBeenCalledWith(x, expect.closeTo(y), 2 * WORLD_SCALE);
        }
        engine.step(DT);
    }
});

it.each(shotViews)('garde la salve haute du Réacteur au-dessus de toute la tête de Boubou en $w × $h, réduit $reduced', async ({ w, h, reduced }) => {
    const { art } = setup();
    await art.enter(29);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const engine = approach(29, 867), s = engine.state;
    engine.input({ x: 0, y: 0, fire: true, jump: false });
    const p = ferraillePlan(w, w > h ? h : h - 168, true);
    p.reducedMotion = reduced;
    let crossings = 0;
    while (s.ticks < 1040) {
        engine.step(DT);
        const top = p.overlay ? paintedPlan(p, true, 0, s, 3) : portraitArena(p, s, 3).top;
        const { camera } = fieldFrame(p, s.hero, s.columns * 16);
        renderer.draw(s, p, camera, top, 3, reduced, false, new Impacts());
        const head = sprites.find(f => f.visible && f.name.startsWith('boubou-') && f.tint !== 0xfff4cd);
        if (!head) throw new Error('Tête absente');
        const crown = head.y - head.py * head.sy;
        const height = 112 + (s.hero.y + s.hero.h - top) * WORLD_SCALE - crown;
        expect(height * p.zoom).toBeGreaterThanOrEqual(46);
        if (!p.overlay) expect(height / (s.hero.h * (p.vertical ?? WORLD_SCALE))).toBeLessThanOrEqual(2);
        if (s.ticks < 1031 || s.ticks > 1034) continue;
        const shot = s.shots.find(a => !a.friendly && Math.abs(a.y + a.h / 2 - 198.56) < 3);
        if (!shot) throw new Error('Salve absente');
        const x = (shot.x + shot.w / 2 - camera) * WORLD_SCALE;
        const plasma = sprites.find(f => f.visible && f.name === 'reacteur-plasma' && f.tint !== 0xfff4cd && f.x === x);
        if (!plasma) throw new Error('Plasma absent');
        expect(plasma.y).toBeLessThan(crown);
        const physical = 112 + (256 - top) * WORLD_SCALE + (shot.y + 2 - 256) * (p.vertical ?? WORLD_SCALE);
        expect(plasma.y).toBeCloseTo(Math.min(physical, crown - 1 / (3 * p.zoom)));
        expect((crown - plasma.y) * p.zoom).toBeGreaterThanOrEqual(.3333);
        crossings++;
    }
    expect(crossings).toBe(4);
});

it('peint la porte à la sortie du premier parcours', async () => {
    const { art } = setup();
    await art.enter(0);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const engine = new Engine();
    engine.loadLevel(0, 28);
    const s = engine.state, p = ferraillePlan(390, 676, true);
    s.hero.x = s.door - 14;
    const { camera, top } = portraitArena(p, s, 3);
    renderer.draw(s, p, camera, top, 3, false, false, new Impacts());
    expect(sprites.find(f => f.visible && f.alpha > 0 && f.name === 'porte')?.x).toBeCloseTo((s.door - camera) * WORLD_SCALE + 35);
});

it('borne les deux axes en portrait pendant une rotation très courte', () => {
    const engine = new Engine();
    engine.loadLevel(29, 28);
    const s = engine.state;
    s.hero.x = (s.boss?.x ?? 0) - 330;
    for (const width of [320, 390, 600, 1024]) {
        const p = ferraillePlan(width, 1, true, false);
        const { camera, top } = portraitArena(p, s, 3);
        expect([camera, top, p.anchor, p.zoom, p.vertical].every(Number.isFinite)).toBe(true);
        expect((s.hero.x - camera) * WORLD_SCALE * p.zoom).toBeGreaterThanOrEqual(0);
        expect(p.zoom).toBeGreaterThan(0);
    }
});

it('cadre les pieds à 362 au seuil de chute sur les trente parcours, y compris en duel', () => {
    const engine = new Engine();
    for (const { index } of paintings) {
        engine.loadLevel(index, 28);
        const s = engine.state;
        s.hero.y = 340;
        for (const x of [s.hero.x, s.door - 120]) {
            s.hero.x = x;
            for (const [w, h, touch, overlay] of [[320, 400, true], [360, 262, true], [360, 262, true, false], [360, 320, true, false], [390, 844, true, false], [390, 676, true], [768, 856, true],
                [740, 360, true], [844, 390, true], [1024, 768, true], [600, 216, false], [1280, 696, false],
                [1280, 800, false], [1920, 1080, false], [2560, 1440, false]] as const) {
                for (const painted of [true, false]) {
                    const p = ferraillePlan(w, h, touch, overlay);
                    const top = !p.overlay && (painted || s.boss) ? portraitArena(p, s, 3, undefined, painted).top
                        : painted ? paintedPlan(p, touch, 0, s, 3) : fieldFrame(p, s.hero, s.columns * 16).top;
                    const bottom = (FIELD_HEIGHT + p.field.h / p.zoom) / 2;
                    const feet = (256 - top) * WORLD_SCALE + (362 - 256) * (painted ? p.vertical ?? WORLD_SCALE : WORLD_SCALE);
                    expect(bottom - feet, JSON.stringify({ index, x, w, h, painted })).toBeGreaterThanOrEqual(5);
                }
            }
        }
    }
});

it('réserve la cabane à palmier à la jungle et garde un abri derrière chaque cage', async () => {
    const { art } = setup();
    const engine = new Engine();
    for (const { index, theme } of paintings) {
        engine.loadLevel(index, 28);
        const s = engine.state, hut = s.modules?.find(m => m.kind === 'hut');
        if (!hut) continue;
        await art.enter(index);
        if (!art.lot) throw new Error('Lot absent');
        const { renderer, sprites } = drawing(art.lot, 'panda');
        const shelter = { jungle: 'cabane', desert: 'd3-fort', night: 'n3-usine', factory: 'u-four' }[theme];
        for (const camera of [hut.x, hut.x - 80]) {
            renderer.draw(s, ferraillePlan(844, 390, true), camera, 74, 1, false, false, new Impacts());
            const visible = sprites.filter(a => a.visible);
            expect(visible.some(a => a.name === 'cabane')).toBe(theme === 'jungle');
            expect(visible.some(a => a.name === shelter && a.x === (hut.x + 44 - camera) * WORLD_SCALE)).toBe(true);
            expect(visible.some(a => a.name === 'cage')).toBe(true);
        }
    }
});

it.each(['atlas2.json', 'atlas2.webp', 'montage.json', 'pose vide'])('rejette une mutation de %s avant installation', async target => {
    const { art, textures } = setup();
    const file = 'ferraille/lot1/' + (target === 'pose vide' ? 'montage.json' : target);
    let bytes = readFileSync('public/' + file);
    if (target === 'atlas2.json') {
        const data = JSON.parse(bytes.toString()) as { frames: { missile: { frame: object } } };
        Object.assign(data.frames.missile.frame, { x: 1690, y: 175 });
        bytes = Buffer.from(JSON.stringify(data));
    } else if (target === 'pose vide') {
        const data = JSON.parse(bytes.toString()) as Record<string, { pieces: unknown[] }[]>;
        for (const pose of data['boubou/attente'] ?? []) pose.pieces = [];
        bytes = Buffer.from(JSON.stringify(data));
        published[file] = createHash('sha256').update(bytes).digest('hex');
    } else bytes = Buffer.concat([bytes, Buffer.from(' ')]);
    const read = fetch;
    vi.stubGlobal('fetch', (url: string) => url === './' + file ? new Response(bytes) : read(url));
    await art.enter(13);
    expect(textures.addAtlas).not.toHaveBeenCalled();
    expect(art.lot).toBeUndefined();
});

it('dessine un centre lumineux sans texture au missile du niveau 14', async () => {
    const { art } = setup();
    await art.enter(13);
    if (!art.lot) throw new Error('Lot absent');
    const engine = new Engine();
    engine.loadLevel(13, 28);
    for (let i = 0; i < 140; i++) engine.step(DT);
    const s = engine.state, p = ferraillePlan(390, 676, true, false);
    const { camera, top } = portraitArena(p, s, 3);
    const marks = { fillRect: vi.fn(), fillStyle: vi.fn(), fillCircle: vi.fn() };
    const { renderer, sprites } = drawing(art.lot, ids[0]);
    renderer.draw(s, p, camera, top, 3, false, false, new Impacts(), undefined, 0, marks as unknown as Phaser.GameObjects.Graphics);
    const missile = sprites.find(f => f.visible && f.name === 'missile' && f.tint !== 0xfff4cd);
    if (!missile) throw new Error('Missile absent');
    expect(marks.fillCircle).toHaveBeenCalledWith(missile.x, missile.y, 2 * WORLD_SCALE);
});

const portraits = [[360, 262], [360, 320], [390, 676], [390, 844]] as const;
const portraitReplays = paintings.flatMap(({ index }) => portraits.map(([w, h]) => ({ index, w, h })));
it.each(portraitReplays)('projette la couronne, les semelles et les annonces en $w × $h, index $index', async ({ index, w, h }) => {
    const { art } = setup();
    await art.enter(index);
    const lot = art.lot;
    const tape = tapes.find(t => t.level === index && t.seed === 28 && !t.special);
    if (!lot || !tape) throw new Error('Rejeu absent');
    const engine = new Engine(), effects = new Impacts();
    engine.loadLevel(index, 28);
    const s = engine.state;
    const p = ferraillePlan(w, h, true, false);
    const { renderer, sprites } = drawing(lot, 'panda');
    const check = (still: boolean) => {
        const b = s.boss;
        const charge = b && b.hp > 0 && b.x - s.hero.x < 350 && (b.pattern === 'sweep' ? b.clock < 200 : b.clock >= 300 && b.clock < 600);
        const bombs = b?.pattern === 'bombs' || b?.pattern === 'reactor' && b.phase === 3;
        const { camera, top } = portraitArena(p, s, 3);
        renderer.draw(s, p, camera, top, 3, still, false, effects);
        let heads = 0, legs = 0, flashes = 0, sparks = 0;
        for (const a of sprites) {
            if (!a.visible || a.tint === 0xfff4cd || !a.alpha) continue;
            if (a.name.startsWith('boubou-')) heads++;
            else if (a.name === 'tibia') legs++;
            else if (charge && a.name === 'flash-fan') flashes++;
            else if (charge && a.name === 'etincelle' && a.x === (b.x + b.w / 2 - camera) * WORLD_SCALE) sparks++;
            else continue;
            const f = lot.frames.get(a.name);
            if (!f) throw new Error(a.name);
            for (const u of [-a.px, f.w - a.px]) for (const v of [-a.py, f.h - a.py]) {
                const y = (a.y - 112 - (FIELD_HEIGHT - p.decorHeight) / 2 + u * a.sx * Math.sin(a.angle) + v * a.sy * Math.cos(a.angle)) * p.zoom;
                if (y < 0 || y > p.field.h) throw new Error(JSON.stringify({ tick: s.ticks, h: p.height, still, part: a.name, y, bottom: p.field.h }));
            }
        }
        if (!heads || legs !== 2 || (charge && (!sparks || flashes < (bombs ? 3 : b.pattern === 'crossfire' ? 2 : 0)))) {
            throw new Error(JSON.stringify({ tick: s.ticks, heads, legs, flashes, sparks, still }));
        }
    };
    for (const [n, input] of tape.commands) for (let i = 0; i < n; i++) {
        engine.input(input);
        engine.step(DT);
        check(false);
        if (s.boss && s.boss.x - s.hero.x < 350) check(true);
    }
    s.hero.x = s.door - 120;
    s.hero.y = 340;
    s.grounded = false;
    s.hero.vy = 120;
    check(false);
    art.leave();
});

it('joue avec les seules pages du niveau en cache puis revient au classique après réparation hors ligne', async () => {
    const { art } = setup();
    vi.stubGlobal('__BUILD_DATE__', '2026-01-01T00:00:00Z');
    const entries = new Map<string, Response>();
    const remove = vi.fn((url: string) => entries.delete(url));
    const cache = {
        match: (url: string) => entries.get(url)?.clone(),
        delete: remove,
        put: (url: string, value: Response) => entries.set(url, value.clone()),
    };
    let name = '';
    vi.stubGlobal('caches', {
        open(key: string) { name = key; return cache; },
        keys: () => [name, 'foreign'],
        delete(key: string) { expect(key).toBe(name); entries.clear(); },
    });
    const target = './ferraille/lot1/atlas2.json';
    entries.set(target, Response.json({ frames: {} }));
    const network = fetch;
    await art.enter(0);
    expect(art.lot).toBeDefined();
    expect(remove).toHaveBeenCalledWith(target);
    expect(name).toMatch(/^opencade-paintings-ferraille-v1767225600000-[a-f0-9]+$/);
    expect(entries.size).toBe(18);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('hors ligne')));
    await art.enter(0);
    expect(art.lot).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
    const { clearAppWorker } = await import('../src/shell/pwa-utils');
    await clearAppWorker({ unregister: () => Promise.resolve(true) }, caches);
    expect(entries.size).toBe(0);
    await art.enter(0);
    expect(art.lot).toBeUndefined();
    vi.stubGlobal('fetch', network);
    await art.enter(0);
    expect(art.lot).toBeDefined();
    expect(entries.size).toBe(18);
    art.leave();
});

it.each([0, 13, 23])('peint le terrain dès le premier instant, index %i', async index => {
    const { art } = setup();
    await art.enter(index, 'panda');
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const e = new Engine();
    e.loadLevel(index, 28);
    const p = ferraillePlan(390, 676, true), { camera, top } = portraitArena(p, e.state, 3);
    const names = () => sprites.filter(a => a.visible).length;
    renderer.draw(e.state, p, camera, top, 3, false, false, new Impacts());
    const first = names();
    e.step(DT);
    renderer.draw(e.state, p, camera, top, 3, false, false, new Impacts());
    expect(e.state.ticks).toBe(1);
    expect(first).toBeGreaterThan(names() * .8);
});

it('montre le rayon réel de la grenade, distinct des débris', async () => {
    const { art } = setup();
    await art.enter(0, 'panda');
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const e = new Engine();
    e.loadLevel(0, 28);
    const p = ferraillePlan(390, 676, true), { camera, top } = portraitArena(p, e.state, 2);
    const ellipses: number[][] = [];
    const marks = new Proxy({}, { get: (_t, name) => (...args: number[]) => { if (name === 'strokeEllipse') ellipses.push(args); } }) as Phaser.GameObjects.Graphics;
    const width = (kind: 'blast' | 'scrap') => {
        const effects = new Impacts();
        ellipses.length = 0;
        effects.bursts = [{ kind, x: 150, y: 220, age: 45, life: 100 }];
        renderer.draw(e.state, p, camera, top, 2, false, false, effects, undefined, 0, marks);
        const fire = sprites.find(a => a.visible && a.name === 'explosion4');
        if (!fire) throw new Error('Explosion absente');
        return 430 * fire.sx;
    };
    expect(width('blast')).toBeGreaterThan(2 * 64 * WORLD_SCALE * .98);
    expect(ellipses.some(([x, , w, h]) => Math.abs((x ?? 0) - (150 - camera) * WORLD_SCALE) < .01 && w === 128 * WORLD_SCALE && h === 128 * (p.vertical ?? WORLD_SCALE))).toBe(true);
    expect(width('scrap')).toBeCloseTo(430 * .33);
    expect(ellipses).toHaveLength(0);
});

it('étire la portée de la grenade comme le terrain face à un gardien en portrait', async () => {
    const { art } = setup();
    await art.enter(24, 'panda');
    if (!art.lot) throw new Error('Lot absent');
    const { renderer } = drawing(art.lot, 'panda');
    const e = new Engine();
    e.loadLevel(24, 28);
    const s = e.state;
    if (!s.boss) throw new Error('Gardien absent');
    s.hero.x = s.boss.x - 300;
    const p = ferraillePlan(390, 680, true), { camera, top } = portraitArena(p, s, 3);
    expect(p.vertical).toBeGreaterThan(WORLD_SCALE);
    const ellipses: number[][] = [], colors: unknown[] = [];
    const marks = new Proxy({}, { get: (_t, name) => (...args: number[]) => { if (name === 'strokeEllipse') ellipses.push(args); if (name === 'fillStyle') colors.push(args[0]); } }) as Phaser.GameObjects.Graphics;
    const effects = new Impacts();
    effects.bursts = [{ kind: 'blast', x: s.hero.x + 60, y: 220, age: 45, life: 100 }];
    s.shots = [];
    renderer.draw(s, p, camera, top, 3, false, false, effects, undefined, 0, marks);
    expect(ellipses.some(([, , w, h]) => w === 128 * WORLD_SCALE && h === 128 * (p.vertical ?? 0))).toBe(true);
    expect(colors).not.toContain(0xff537b);
    s.shots = [{ x: s.hero.x + 80, y: 230, w: 4, h: 4, vx: -90, vy: 0, friendly: false, life: 900 }];
    renderer.draw(s, p, camera, top, 3, false, false, effects, undefined, 0, marks);
    expect(colors).toContain(0xff537b);
});

it('ne déplace aucun tir déjà parti quand le canon du véhicule se lève', async () => {
    const { art } = setup();
    await art.enter(11, 'panda');
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const e = new Engine();
    e.loadLevel(11, 28);
    const s = e.state, p = ferraillePlan(390, 676, true);
    const { camera, top } = portraitArena(p, s, 3);
    e.input({ x: 1, y: 0, fire: true, jump: false });
    e.step(DT);
    const shot = s.shots.find(a => a.friendly);
    if (!shot) throw new Error('Tir absent');
    let previous = Infinity;
    for (let i = 0; i < 12 && s.shots.includes(shot); i++) {
        if (i === 4) e.input({ x: 0, y: -1, fire: false, jump: false });
        renderer.draw(s, p, camera, top, 3, false, false, new Impacts());
        const drawn = sprites.find(a => a.visible && a.name === 'tir-single' && Math.abs(a.x - (shot.x + 2 - camera) * WORLD_SCALE) < .01);
        if (!drawn) throw new Error('Tir non dessiné');
        const gap = 112 + (shot.y + 2 - top) * WORLD_SCALE - drawn.y;
        if (!i) expect(gap).toBeGreaterThan(10);
        expect(gap).toBeLessThanOrEqual(previous + .01);
        previous = gap;
        e.step(DT);
    }
});

it.each(ids)('aligne le canon de %s sur les six tirs réels en véhicule', async id => {
    const { art } = setup();
    await art.enter(22, id);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, id);
    for (const weapon of ['single', 'fan', 'burst', 'flame', 'bounce', 'grenade'] as const) for (const x of [1, -1]) {
        const e = new Engine();
        e.loadLevel(22, 28);
        const s = e.state;
        s.weapon = weapon;
        s.ammo = 2;
        e.input({ x, y: 0, fire: true, jump: false });
        e.step(DT);
        const shot = s.shots.find(a => a.friendly && a.kind === weapon && (weapon === 'grenade' || !a.vy));
        if (!shot || !s.vehicle || s.facing !== 1) throw new Error('Tir en véhicule absent');
        const p = ferraillePlan(390, 676, true);
        renderer.draw(s, p, 0, 74, 3, false, false, new Impacts());
        const gun = sprites.find(a => a.visible && a.name === 'v4-' + pilots[id] + '-arme');
        if (!gun) throw new Error('Canon absent');
        expect(Math.sign(Math.cos(gun.angle) * gun.sx)).toBe(Math.sign(shot.vx));
        expect(Math.sin(gun.angle)).toBeCloseTo(weapon === 'grenade' ? -260 / Math.hypot(260, 170) : 0);
        const projectile = sprites.find(a => a.visible && a.name === 'tir-' + weapon && a.alpha === 1 && Math.abs(a.x - (shot.x + 2) * WORLD_SCALE) < .001 && Math.abs(Math.sin(a.angle) - shot.vy / Math.hypot(shot.vx, shot.vy)) < .001);
        // The line of the drawn shot goes through the drawn muzzle.
        const mount = art.lot.poses.get(pilots[id] + '/renforcee')?.[0], arm = mount?.pieces.find(a => a[0] === gun.name);
        if (!projectile || !mount?.bouche || !arm) throw new Error('Bouche absente');
        const k = Math.abs(gun.sx) / arm[4], bx = (mount.bouche[0] - arm[1]) * k, by = (mount.bouche[1] - arm[2]) * k;
        const flip = Math.sign(gun.sx), turn = gun.angle * flip;
        const my = gun.y + bx * Math.sin(turn) + by * Math.cos(turn);
        if (weapon !== 'grenade') expect(Math.abs(projectile.y - my)).toBeLessThan(1.5);
        else expect(projectile.y).toBeLessThanOrEqual(112 + (shot.y + 2 - 74) * WORLD_SCALE);
        // Further on, the drawing is back on the physical path.
        if (weapon !== 'grenade') {
            const start = shot.x;
            shot.x += Math.sign(shot.vx) * 260;
            renderer.draw(s, p, shot.x - 40, 74, 3, false, false, new Impacts());
            expect(sprites.some(a => a.visible && a.name === 'tir-' + weapon && Math.abs(a.y - (112 + (shot.y + 2 - 74) * WORLD_SCALE)) < .001)).toBe(true);
            shot.x = start;
            renderer.draw(s, p, 0, 74, 3, false, false, new Impacts());
        }
        // The companion's painting trails every weapon, behind the shot and along its path.
        const trail = sprites.filter(a => a.visible && a.name === 'v4-' + pilots[id] + '-super');
        const mine = trail.find(a => a.angle === projectile.angle && Math.abs(a.y - projectile.y + Math.sin(a.angle) * a.sx * 120) < .001);
        if (!mine) throw new Error('Motif absent');
        expect((projectile.x - mine.x) * Math.cos(mine.angle)).toBeGreaterThan(0);
        expect(sprites.indexOf(mine)).toBeLessThan(sprites.indexOf(projectile));
        expect(Math.sign(Math.cos(projectile.angle))).toBe(x);
    }
});

it.each([[false, 1, 0], [false, -1, 0], [true, 1, 0], [false, 1, 1000]] as const)('garde le lance-grenades levé pour la dernière grenade (véhicule %s, côté %i, bouclier %i)', async (vehicle, x, grace) => {
    const { art } = setup();
    await art.enter(22, 'panda');
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const e = new Engine();
    e.loadLevel(22, 28);
    const s = e.state;
    if (!vehicle) s.vehicle = false;
    s.weapon = 'grenade';
    s.ammo = 1;
    s.grace = grace;
    e.input({ x, y: 0, fire: true, jump: false });
    e.step(DT);
    expect(s.weapon).toBe('single');
    expect(s.shots.some(a => a.friendly && a.kind === 'grenade')).toBe(true);
    const name = vehicle ? 'v4-boubou-arme' : art.lot.poses.get('arme/grenade')?.[0]?.pieces[0]?.[0];
    const plan = ferraillePlan(390, 676, true);
    const gun = () => {
        renderer.draw(s, plan, Math.max(0, s.hero.x - 100), 74, 3, false, false, new Impacts());
        return sprites.find(a => a.visible && a.name === name);
    };
    const raised = gun();
    expect(Math.sin(raised?.angle ?? NaN) * Math.sign(raised?.sx ?? NaN)).toBeCloseTo(-260 / Math.hypot(260, 170));
    e.input({ x: 0, y: 0, fire: false, jump: false });
    // No second muzzle flash when the delay passes under that of the basic weapon.
    const flash = () => sprites.some(a => a.visible && a.name === 'flash-single');
    while (s.fireClock > DT) {
        s.grace = 900; // No hit may empty the hand during the check.
        e.step(DT);
        if (s.fireClock <= 0) break;
        expect(Math.abs(Math.sin(gun()?.angle ?? NaN))).toBeCloseTo(260 / Math.hypot(260, 170));
        if (s.fireClock < 240 && !vehicle) expect(flash()).toBe(false);
    }
    while (s.fireClock > 0) e.step(DT);
    if (vehicle) expect(Math.sin(gun()?.angle ?? NaN)).toBeCloseTo(0);
    else expect(gun()).toBeUndefined();
    // Holding fire: the next ordinary shot lowers the barrel at once.
    const aim = new Aim();
    s.bonuses = []; // The wagon would roll over new grenades.
    s.weapon = 'grenade';
    s.ammo = 1;
    e.input({ x, y: 0, fire: true, jump: false });
    let kinds = '';
    for (let i = 0; i < 60; i++) {
        s.grace = 900;
        e.step(DT);
        const held = aim.held(s);
        if (!kinds.endsWith(held)) kinds += ' ' + held;
    }
    expect(kinds).toBe(' grenade single');
    // A lost life empties the hand, and its leftover delay draws no shot.
    s.fireClock = 600;
    s.grace = 0;
    expect(aim.held(s)).toBe('grenade');
    expect(aim.idle).toBe(false);
    s.grace = 1800;
    for (s.fireClock = 483; s.fireClock > 0; s.fireClock -= DT) {
        expect(aim.held(s)).toBe('single');
        expect(aim.idle).toBe(true);
    }
    s.fireClock = 240;
    expect(aim.held(s)).toBe('single');
    expect(aim.idle).toBe(false);
    // Alone, the beam ignores the aimed direction, like its damage.
    s.input.y = -1;
    s.weapon = 'grenade';
    aim.update(s, .25, 195, -17, WORLD_SCALE, 'beam');
    expect(aim.angle).toBeCloseTo(0);
    // An ordinary shot fired under the beam still leaves the barrel.
    e.loadLevel(0, 28);
    e.step(DT);
    const u = e.state;
    u.specialTicks = 17;
    u.fireClock = 0;
    e.input({ x: 0, y: -1, fire: true, jump: false });
    e.step(DT);
    expect(u.shots.some(a => a.friendly && !a.vx && a.vy < 0)).toBe(true);
    const beaming = new Impacts();
    beaming.superShot(u.hero.x, u.hero.y, 1);
    renderer.draw(u, plan, Math.max(0, u.hero.x - 100), 74, 3, false, false, beaming);
    const barrel = sprites.find(a => a.visible && a.name === 'v4-boubou-arme');
    expect(Math.sin(barrel?.angle ?? NaN)).toBeCloseTo(-1);
});

it('cale la cabine sur le plateau à chaque hauteur et le drapeau sur le point de contrôle', async () => {
    const { art } = setup();
    await art.enter(10);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const e = new Engine();
    e.loadLevel(10, 28);
    const s = e.state, m = s.modules?.find(a => a.kind === 'lift');
    const platform = s.platforms.find(a => m && a.originX === m.x - 32);
    if (!platform) throw new Error('Plateau absent');
    const plan = ferraillePlan(390, 676, true);
    for (const tick of [0, 110, 220, 330]) {
        while (s.ticks < tick) e.step(DT);
        const camera = platform.x - 10;
        renderer.draw(s, plan, camera, 74, 4, tick === 220, false, new Impacts());
        const cabin = sprites.find(a => a.visible && a.name === 'ascenseur');
        expect(cabin?.x).toBeCloseTo((platform.x + platform.w / 2 - camera) * WORLD_SCALE);
        expect(cabin?.y).toBeCloseTo(112 + (platform.y - 74) * WORLD_SCALE);
    }
    expect(s.checkpoints.length).toBeGreaterThan(0);
    for (const x of s.checkpoints) {
        renderer.draw(s, plan, x - 40, 74, 3, false, false, new Impacts());
        expect(sprites.find(a => a.visible && a.name === 'drapeau')?.x).toBeCloseTo(40 * WORLD_SCALE);
    }
});

it('couvre toute la presse fermée sans agrandir les sources, même au tick 280', async () => {
    const { art } = setup();
    await art.enter(1);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const e = new Engine();
    e.loadLevel(1, 28);
    const s = e.state;
    while (s.ticks < 280) {
        e.input({ x: s.hero.x < 330 ? 1 : 0, y: 0, fire: true, jump: false });
        e.step(DT);
    }
    const m = s.modules?.find(a => a.kind === 'piston' && !a.preview);
    if (!m || !m.value) throw new Error('Presse absente');
    for (const [w, h, touch] of [[320, 480, true], [390, 676, true], [844, 390, true], [768, 1024, true],
        [1280, 800, false], [1920, 1080, false], [2560, 1440, false], [3840, 2160, false]] as const) {
        for (const dpr of [1, 1.5, 2, 2.5, 3, 4]) {
            const p = ferraillePlan(w, h, touch);
            const top = p.overlay ? paintedPlan(p, touch, 0, s, dpr) : portraitArena(p, s, dpr, undefined, true).top;
            const bottom = 112 + (256 - top) * WORLD_SCALE, height = 78 * (p.vertical ?? WORLD_SCALE);
            const left = (m.x + 16 - 288) * WORLD_SCALE, width = 64 * WORLD_SCALE;
            for (const tick of [279, 280, 324, 325]) {
                s.ticks = tick;
                const marks = { fillStyle() {}, fillRect: vi.fn<(x: number, y: number, w: number, h: number) => void>(), fillCircle() {} };
                renderer.draw(s, p, 288, top, dpr, tick >= 324, false, new Impacts(), undefined, 0, marks as unknown as Phaser.GameObjects.Graphics);
                const visible = sprites.filter(a => a.visible);
                expect(visible.every(a => Math.max(Math.abs(a.sx), Math.abs(a.sy)) * dpr * p.zoom <= 1.000001)).toBe(true);
                const heads = visible.filter(a => a.name === 'm-presse').sort((a, b) => a.x - b.x);
                expect(heads.length).toBeGreaterThan(0);
                const closed = tick === 280 || tick === 324;
                let edge = left;
                for (const head of heads) {
                    expect(head.x - head.px * head.sx).toBeCloseTo(edge);
                    edge = head.x + head.px * head.sx;
                    if (!closed) { expect(head.y).toBeLessThan(bottom - height * .4); continue; }
                    expect(head.y).toBeCloseTo(bottom);
                    const parts = visible.filter(a => a.x === head.x && ['m-tige', 'm-piston', 'm-presse'].includes(a.name)).sort((a, b) => b.y - a.y);
                    let y = bottom;
                    for (const part of parts) {
                        expect(part.y).toBeGreaterThanOrEqual(y - .001);
                        y = Math.min(y, part.y - part.py * part.sy);
                    }
                    expect(y).toBeCloseTo(bottom - height);
                }
                expect(edge).toBeCloseTo(left + width);
                expect(marks.fillRect.mock.calls.some(([x, y, a, b]) => Math.abs(x - left) < .001 && Math.abs(y - bottom + height) < .001
                    && Math.abs(a - width) < .001 && Math.abs(b - height) < .001)).toBe(closed);
            }
        }
    }
});

it.each([['gate', 'm-grille', 18], ['secret', 'm-mur', 30]] as const)(
    'couvre 82 unités avant ouverture de %s dans le lot peint', async (kind, name, limit) => {
    const { art } = setup();
    await art.enter(10);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const e = new Engine();
    e.loadLevel(10, 28);
        const m = e.state.modules?.find(a => a.kind === kind && !a.preview);
        if (!m) throw new Error(kind);
        for (let value = 0; value <= limit; value++) {
            m.value = value;
            renderer.draw(e.state, ferraillePlan(390, 676, true), m.x, 74, 4, true, false, new Impacts());
            const wall = sprites.find(a => a.visible && a.name === name);
            expect(Boolean(wall)).toBe(value < limit);
            if (wall) {
                expect(wall.x - wall.px * wall.sx).toBeCloseTo(45 * WORLD_SCALE);
                const bottom = 112 + (256 - 74) * WORLD_SCALE;
                expect(wall.y).toBeCloseTo(bottom);
                const tiles = sprites.filter(a => a.visible && a.name === name && Math.abs(a.x - a.px * a.sx - 45 * WORLD_SCALE) < .001).sort((a, b) => b.y - a.y);
                let edge = bottom;
                for (const tile of tiles) {
                    expect(tile.y).toBeCloseTo(edge);
                    edge = tile.y - tile.py * tile.sy;
                }
                expect(edge).toBeCloseTo(bottom - 82 * WORLD_SCALE);
            }
        }
    });

it('borne la lave à sa surface et distingue le pas 101 de la démonstration', async () => {
    const { art } = setup();
    await art.enter(24);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer, sprites } = drawing(art.lot, 'panda');
    const e = new Engine();
    e.loadLevel(24, 28);
    const s = e.state;
    const p = ferraillePlan(390, 676, true);
    for (const m of s.modules ?? []) {
        if (m.kind !== 'lava') continue;
        for (const clock of [100, 101, 200]) for (const dpr of [1, 2, 3, 4]) {
            s.ticks = m.clock = clock;
            m.active = true;
            m.value = clock * .4;
            const marks = { fillStyle() {}, fillRect: vi.fn<(x: number, y: number, w: number, h: number) => void>(), fillCircle() {} };
            renderer.draw(s, p, m.x, 74, dpr, false, false, new Impacts(), undefined, 0, marks as unknown as Phaser.GameObjects.Graphics);
            const lava = sprites.filter(a => a.visible && a.name === 'm-lave');
            const surface = 112 + (296 - m.value - 74) * WORLD_SCALE;
            expect(Math.min(...lava.map(a => a.y - a.py * a.sy))).toBeCloseTo(surface);
            const hot = !m.preview && clock > 100;
            expect(lava.every(a => a.alpha === 1)).toBe(hot);
            expect(marks.fillRect.mock.calls.some(([x, y, w, h]) => x === 0 && Math.abs(y - surface) < .001
                && w === m.w * WORLD_SCALE && y + h >= 112 + (340 - 74) * WORLD_SCALE)).toBe(hot);
        }
    }
});

it('ne promet aucun appui dans les trous et aligne les seize mécanismes sur le terrain', async () => {
    const { art } = setup();
    const seen = new Set<string>();
    const e = new Engine();
    const names = { conveyor: 'm-convoyeur', piston: 'm-presse', bridge: 'm-pont', lift: 'ascenseur', chain: 'chaine',
        gate: 'm-grille', secret: 'm-mur', crate: 'caisse', tower: 'tour', hut: 'cage', spotlight: 'm-faisceau',
        rails: 'm-rail', wind: 'ventilateur', lava: 'm-lave', tunnel: 'm-conduit', spring: 'm-tremplin' };
    for (const index of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 24]) {
        await art.enter(index);
        if (!art.lot) throw new Error('Lot absent');
        const { renderer, sprites } = drawing(art.lot, 'panda');
        e.loadLevel(index, 28);
        const s = e.state, m = s.modules?.find(a => !a.preview);
        if (!m) throw new Error('Module absent');
        seen.add(m.kind);
        const p = ferraillePlan(390, 676, true);
        for (const dpr of [1, 2, 3, 4]) {
            renderer.draw(s, p, m.x - 24, 74, dpr, true, false, new Impacts());
            const parts = sprites.filter(a => a.visible && a.name === names[m.kind]);
            expect(parts.length, m.kind).toBeGreaterThan(0);
            if (m.kind === 'crate') {
                expect(Math.min(...parts.map(a => a.x - a.px * a.sx))).toBeCloseTo(48 * WORLD_SCALE);
                expect(Math.max(...parts.map(a => a.x + a.px * a.sx))).toBeCloseTo(72 * WORLD_SCALE);
            }
            const centers: Partial<Record<typeof m.kind, number>> = { lift: 0, chain: 0, tower: 97, hut: 44, wind: 80 };
            for (const a of parts) {
                const u = a.x / WORLD_SCALE - 24;
                const center = centers[m.kind];
                if (center !== undefined) expect(u, m.kind).toBeCloseTo(center);
                if (m.kind === 'tunnel') {
                    expect(a.y).toBeLessThanOrEqual(112 + (240 - 74) * WORLD_SCALE + .001);
                    expect(a.y - a.py * a.sy).toBeGreaterThanOrEqual(112 + (224 - 74) * WORLD_SCALE - .001);
                }
                if ((m.kind === 'rails' || m.kind === 'spring') && a.alpha === 1) {
                    for (const sign of [-1, 1]) {
                        const col = Math.floor((m.x + u + sign * (a.px * a.sx / WORLD_SCALE - .001)) / 16);
                        expect(s.tiles[16 * s.columns + col]).toBe(true);
                    }
                }
            }
        }
        renderer.destroy();
    }
    expect(seen.size).toBe(16);
});

it('marque les contacts des six ennemis et des tirs hostiles à haute densité', async () => {
    const { art } = setup();
    await art.enter(13);
    if (!art.lot) throw new Error('Lot absent');
    const { renderer } = drawing(art.lot, 'panda');
    const e = new Engine();
    e.loadLevel(13, 28);
    const s = e.state;
    s.hero.x = 300;
    const p = ferraillePlan(2560, 1440, false);
    const top = paintedPlan(p, false, 0, s, 4);
    s.enemies = (['crawler', 'turret', 'drone', 'armored', 'shooter', 'kamikaze'] as const).map((kind, i) =>
        ({ kind, x: 310 + i * 20, y: 242, w: 14, h: 14, vx: 0, vy: 0, phase: 0, originY: 242, hp: 1, clock: 0 }));
    s.shots = (['single', 'bomb'] as const).map((kind, i) =>
        ({ kind, x: 310 + i * 20, y: 210, w: 4, h: 4, vx: 0, vy: 40, friendly: false, life: 2400 }));
    const marks = { fillRect: vi.fn(), fillStyle() {}, fillCircle() {} };
    renderer.draw(s, p, 300, top, 4, false, false, new Impacts(), undefined, 0, marks as unknown as Phaser.GameObjects.Graphics);
    for (const a of [...s.enemies, ...s.shots]) {
        expect(marks.fillRect).toHaveBeenCalledWith((a.x - 300) * WORLD_SCALE,
            expect.closeTo(112 + (a.y - top) * WORLD_SCALE), a.w * WORLD_SCALE, a.h * WORLD_SCALE);
    }
});

it.each([[4, 721], [8, 824], [22, 306]] as const)(
    'cadre la tête peinte avec secousse, index %i au pas %i', async (index, tick) => {
        const { art } = setup();
        await art.enter(index);
        const lot = art.lot;
        if (!lot) throw new Error('Lot absent');
        const { renderer, sprites } = drawing(lot, 'panda');
        const s = approach(index, tick).state;
        for (const [w, h] of [[390, 676], [412, 747], [844, 390], [915, 412], [568, 320], [667, 375]] as const) {
            const p = ferraillePlan(w, h, true);
            const top = p.overlay ? paintedPlan(p, true, 0, s, 3) : portraitArena(p, s, 3).top;
            const { camera } = fieldFrame(p, s.hero, s.columns * 16);
            renderer.draw(s, p, camera, top, 3, false, false, new Impacts());
            const head = sprites.find(a => a.visible && a.name === 'boubou-tete' && a.tint !== 0xfff4cd);
            const frame = lot.frames.get('boubou-tete');
            if (!head || !frame) throw new Error('Tête absente');
            if (s.boss) expect(304 * head.sy * p.zoom).toBeGreaterThanOrEqual(p.overlay ? 46 : p.arena ? 55.09 : 56);
            for (const u of [-head.px, frame.w - head.px]) for (const v of [-head.py, frame.h - head.py]) {
                const y = head.y - 112 + u * head.sx * Math.sin(head.angle) + v * head.sy * Math.cos(head.angle);
                expect((y - 5 - FIELD_HEIGHT / 2) * p.zoom + p.field.h / 2).toBeGreaterThanOrEqual(0);
            }
        }
    });
