import { behaviors, diversity, campaign, terrain } from './ferraille-behavior';
import { pilot } from '../src/engines/ferraille/pilot';
import { describe, it, expect } from 'vitest';
import { Engine, DT, TILE, SPEED, JUMP, GRAVITY, MAX_SHOTS, generate, difficulty, traversable, jumpEnvelope, move, solid, type Enemy } from '../src/engines/ferraille/engine';
function flat(): Engine {
    const e = new Engine(), s = e.state;
    s.tiles.fill(false); for (let x = 0; x < s.columns; x++) for (let y = 16; y < 20; y++) s.tiles[y * s.columns + x] = true;
    s.modules = []; s.enemies = []; s.bonuses = []; s.platforms = []; s.boss = null; return e;
}
function frames(e: Engine, n: number): void { for (let i = 0; i < n; i++) e.step(DT); }
function enemy(kind: Enemy['kind'], x = 100): Enemy { return { kind, x, y: 242, w: 14, h: 14, vx: 20, vy: 0, hp: 1, clock: 0, originY: 190, phase: 0 }; }
it('ne crédite plus un gardien déjà vaincu par le Super-tir', () => {
    const e = new Engine();
    e.loadLevel(4, 28);
    const s = e.state, b = s.boss;
    if (!b) throw new Error('Gardien absent');
    s.checkpoints = [];
    s.bonuses = [];
    const hit = (hp: number) => {
        s.hero.x = b.x - 180;
        b.clock = 1300;
        s.grace = 900;
        b.hp = hp;
        const before = s.score;
        s.shots = [{ x: b.x + b.w / 2, y: b.y + b.h / 2, w: 4, h: 4, vx: 0, vy: 0, friendly: true, life: 1000, kind: 'single' }];
        e.step(DT);
        return s.score - before;
    };
    expect(hit(5)).toBe(20);
    expect(b.hp).toBe(4);
    expect(hit(0)).toBe(500);
    expect(b.hp).toBe(0);
});
describe('Ferraille', () => {
    it('F01 gravité, hauteur variable, coyote 100 ms et tampon 100 ms', () => {
        const long = flat(), short = flat();
        long.input({ jump: true }); short.input({ jump: true }); frames(long, 1); frames(short, 1);
        expect(long.state.hero.vy).toBe(-JUMP + GRAVITY / 60);
        short.input({ jump: false }); frames(long, 10); frames(short, 10); expect(long.state.hero.y).toBeLessThan(short.state.hero.y - 20);
        for (const age of [83, 117]) { const e = flat(); e.state.grounded = false; e.state.coyote = 100; e.state.hero.y = 170; frames(e, Math.floor(age / DT)); e.input({ jump: true }); e.step(DT); expect(e.state.hero.vy < 0).toBe(age < 100); }
        const buffered = flat(); buffered.state.hero.y = 229; buffered.state.hero.vy = 100; buffered.state.grounded = false; buffered.state.coyote = 0; buffered.input({ jump: true }); frames(buffered, 6); expect(buffered.state.hero.vy).toBeLessThan(-200);
        const expired = flat(); expired.state.hero.y = 150; expired.state.grounded = false; expired.state.coyote = 0; expired.input({ jump: true }); frames(expired, 40); expect(expired.state.hero.y).toBe(234);
    });
    it('F02 AABB axe par axe, mur, plafond, sol et grande vitesse', () => {
        const e = flat(), s = e.state;
        for (let y = 0; y < 16; y++) s.tiles[y * s.columns + 5] = true;
        expect(move(s, s.hero, 'x', 1000)).toBe(true); expect(s.hero.x + s.hero.w).toBe(80);
        s.hero.y = 100; expect(move(s, s.hero, 'y', 1000)).toBe(true); expect(s.hero.y + s.hero.h).toBe(256);
        s.tiles[10 * s.columns + 4] = true; expect(move(s, s.hero, 'y', -200)).toBe(true); expect(s.hero.y).toBe(176);
        e.input({ x: 1 }); frames(e, 120); expect(s.hero.x + s.hero.w).toBeLessThanOrEqual(80);
        e.input({ y: 1 }); e.step(DT); expect(s.hero.h).toBe(14); e.input({ y: 0 }); e.step(DT); expect(s.hero.h).toBe(22);
    });
    it('F03 huit directions au sol, quatre en vol et plafond de projectiles', () => {
        for (const [x, y] of [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1]]) {
            const e = flat(); e.input({ x, y, fire: true }); e.step(DT); const shot = e.state.shots[0]; expect(shot).toBeDefined(); expect(Math.sign(shot?.vx ?? 0)).toBe(x); expect(Math.sign(shot?.vy ?? 0)).toBe(x && (y ?? 0) > 0 ? 0 : y);
        }
        const e = flat(); e.state.hero.y = 100; e.state.grounded = false; e.input({ x: 1, y: -1, fire: true }); e.step(DT); expect(e.state.shots[0]?.vy).toBe(0);
        e.state.weapon = 'fan'; e.state.fireClock = 0; e.state.shots = Array.from({ length: MAX_SHOTS }, () => ({ x: 50, y: 100, w: 4, h: 4, vx: 0, vy: 0, friendly: true, life: 1000 })); e.step(DT); expect(e.state.shots).toHaveLength(MAX_SHOTS);
    });
    it('F04 rampant se retourne au bord et devant un mur', () => {
        const e = flat(), c = enemy('crawler', 66); e.state.enemies = [c]; e.state.tiles[16 * e.state.columns + 5] = false; e.step(DT); expect(c.vx).toBe(-20);
        c.x = 96; c.vx = 20; e.state.tiles[15 * e.state.columns + 7] = true; e.step(DT); expect(c.vx).toBe(-20);
    });
    it('F05 tourelle vise réellement le héros et respecte sa cadence', () => {
        const e = flat(), t = enemy('turret', 160); e.state.enemies = [t]; frames(e, 119); expect(e.state.shots).toHaveLength(0); e.step(DT); expect(e.state.shots).toHaveLength(3);
        const p = e.state.shots[1]; expect(p?.friendly).toBe(false); expect(p?.vx).toBeLessThan(0); expect(p?.vy).toBeLessThan(0); frames(e, 20); expect(t.clock).toBeCloseTo(20 * DT);
    });
    it('F06 drone suit une sinusoïde déterministe', () => {
        const e = flat(), d = enemy('drone', 200); e.state.enemies = [d]; frames(e, 30); expect(d.x).toBeCloseTo(210); expect(d.y).toBeCloseTo(190 + Math.sin(500 / 400) * 22);
    });
    it('F07 bouclier, invulnérabilité et trois vies', () => {
        const e = flat(); e.state.shield = true; e.state.enemies = [enemy('turret', 32)]; e.step(DT); expect(e.state.shield).toBe(false); expect(e.state.lives).toBe(3); frames(e, 20); expect(e.state.lives).toBe(3);
        e.state.grace = 0; e.step(DT); expect(e.state.lives).toBe(2); expect(e.state.grace).toBeGreaterThan(0);
        for (let i = 0; i < 2; i++) { e.state.grace = 0; e.state.hero.y = 234; e.step(DT); } expect(e.status).toBe('lost'); expect(e.state.lives).toBe(0);
    });
    it('F08 chute ignore le bouclier et restaure au point sûr', () => {
        const e = flat(); e.state.shield = true; e.state.grace = 500; e.state.hero.y = 350; e.step(DT); expect(e.state.lives).toBe(2); expect(e.state.hero.x).toBe(32); expect(e.state.shield).toBe(false);
    });
    it('F09 activation du point de contrôle puis réapparition', () => {
        const e = flat(); e.state.checkpoints = [80]; e.state.hero.x = 81; e.step(DT); expect(e.state.checkpoint).toBe(80); expect(e.state.score).toBe(50); e.state.hero.y = 350; e.step(DT); expect(e.state.hero.x).toBe(80);
    });
    it('F10 caisses éventail, rafale, bouclier et emplacements sûrs', () => {
        for (const kind of ['fan', 'burst', 'shield'] as const) { const e = flat(); e.state.bonuses = [{ ...e.state.hero, kind }]; e.step(DT); expect(e.state.bonuses).toHaveLength(0); expect(kind === 'shield' ? e.state.shield : e.state.weapon).toBe(kind === 'shield' ? true : kind); e.input({ fire: true }); e.step(DT); expect(e.state.shots).toHaveLength(kind === 'fan' ? 3 : 1); if (kind === 'burst') expect(e.state.fireClock).toBe(90); }
        for (let seed = 0; seed < 12; seed++) { const s = generate(29, seed); expect(s.bonuses).toHaveLength(2); for (const b of s.bonuses) { expect(solid(s, b.x / TILE, 16)).toBe(true); expect(solid(s, b.x / TILE, 15)).toBe(false); expect(s.bonuses.filter(other => other.x === b.x)).toHaveLength(1); } }
    });
    it('F11 boss tous les cinq niveaux, phases, tirs et victoire par dégâts', () => {
        for (let level = 0; level < 30; level++) expect(Boolean(generate(level, 1).boss)).toBe((level + 1) % 5 === 0);
        const e = flat(); e.loadLevel(4, 1); const b = e.state.boss; if (!b) throw new Error('Boss absent'); e.state.hero.x = b.x - 100; e.state.enemies = []; e.state.hero.y = 234;
        for (const [hp, phase] of [[b.maxHp, 1], [Math.floor(b.maxHp / 2), 2], [1, 3]]) { b.hp = hp ?? 1; e.step(DT); expect(b.phase).toBe(phase); }
        b.clock = 590; e.step(DT); expect(e.state.shots.some(p => !p.friendly)).toBe(true);
        b.clock = 1300; e.state.shots = [{ x: b.x - 1, y: b.y + 10, w: 4, h: 4, vx: 280, vy: 0, friendly: true, life: 100 }]; e.step(DT); expect(e.status).toBe('won'); expect(b.hp).toBe(0);
    });
    it('F12 enveloppe de chaque bloc sur trente niveaux et plusieurs graines', () => {
        expect(jumpEnvelope(500)).toBe(false); expect(jumpEnvelope(10, 100)).toBe(false);
        for (let level = 0; level < 30; level++) for (let seed = 1; seed <= 12; seed++) { const s = generate(level, seed); expect(traversable(s)).toBe(true); expect(s.columns).toBe((5 + 2) * 16); }
    });
    for (const level of [0, 14, 29]) it(`F12 politique réelle niveau ${String(level + 1)} sur trois graines`, () => {
        let wins = 0;
        for (const seed of [1, 2, 3]) {
            const e = new Engine(); e.loadLevel(level, seed);
            for (let frame = 0; frame < 30000 && e.status === 'playing'; frame++) {
                pilot(e);
                e.step(DT);
            }
            if (e.status === 'won') wins++;
        }
        expect(wins).toBeGreaterThanOrEqual(1);
    });
    it('F13 chaque paramètre croît dans son sens', () => {
        const first = difficulty(0), last = difficulty(29);
        for (const key of Object.keys(first) as (keyof typeof first)[]) { for (let i = 1; i < 30; i++) expect(difficulty(i)[key], key).toBeGreaterThanOrEqual(difficulty(i - 1)[key]); expect(last[key], key).toBeGreaterThanOrEqual(first[key]); }
        expect(SPEED).toBe(120);
    });
    it('F14 snapshots sérialisables et pas fixes indépendants des lots', () => {
        const a = new Engine(), b = new Engine(); a.loadLevel(8, 17); b.loadLevel(8, 17);
        for (let i = 0; i < 40; i++) { const input = { x: 1, jump: i % 4 === 0, fire: true }; a.input(input); b.input(input); a.step(DT * 3); frames(b, 3); }
        expect(a.snapshot()).toEqual(b.snapshot()); expect(JSON.parse(JSON.stringify(a.snapshot()))).toEqual(a.snapshot()); expect(generate(5, 1)).not.toEqual(generate(5, 2));
    });
});

describe('Ferraille diversité passe 51', () => {
    for (const [name, run] of Object.entries(behaviors)) it(name, () => { run(Engine); });
    it('F-DIV-01 générateur réel et snapshots', () => { diversity(); });
    it('F-TERRAIN emplacements et respirations', () => { terrain(); });
    for (const seed of [460, 28]) it(`F-PILOT trente victoires bornées graine ${String(seed)}`, () => { campaign(Engine, seed); });
});

describe('plan plein écran', () => {
    it('bandeau séparé en portrait tactile, superposé en grand écran, terrain au moins aussi large que l’ancien monde', async () => {
        const { ferraillePlan, FIELD_HEIGHT, MIN_SPAN, MAX_SPAN } = await import('../src/games/ferraille/plan');
        for (const [w, h] of [[360, 250], [390, 480], [390, 680], [844, 226], [820, 1016], [1280, 700]] as const) for (const pause of [false, true]) {
            const p = ferraillePlan(w, h, pause), { hud, field } = p;
            if (pause && w <= h || w < 600 && !pause) expect(hud.y + hud.h).toBeLessThanOrEqual(field.y + .01);
            else expect(field).toEqual({ x: 0, y: 0, w, h });
            expect(field.x).toBeGreaterThanOrEqual(-0.01); expect(field.x + field.w).toBeLessThanOrEqual(w + 0.01);
            expect(field.y + field.h).toBeLessThanOrEqual(h + 0.01);
            expect(field.h).toBeCloseTo((p.overlay ? p.decorHeight : FIELD_HEIGHT) * p.zoom); expect(field.w).toBeCloseTo(p.span * p.zoom);
            expect(p.span).toBeGreaterThanOrEqual(MIN_SPAN); expect(p.span).toBeLessThanOrEqual(MAX_SPAN);
            if (pause && w < 600) expect(hud.x + hud.w).toBeLessThanOrEqual(w - 60 + 0.01);
        }
    });
});

it.each([[844, 390, true], [740, 360, true], [932, 430, true], [1280, 800, false], [1920, 1080, false], [2560, 1080, false]] as const)('champ bord à bord %i × %i', async (w, h, touch) => {
    const { ferraillePlan, MAX_SPAN, fieldFrame } = await import('../src/games/ferraille/plan');
    const p = ferraillePlan(w, h, touch);
    expect(p.field).toEqual({ x: 0, y: 0, w, h });
    expect(p.span * p.zoom).toBeCloseTo(w);
    expect(p.span).toBeLessThanOrEqual(MAX_SPAN);
    expect(p.hud.x + p.hud.w).toBeLessThanOrEqual(w - 60);
    expect(p.hudFont).toBeGreaterThanOrEqual(16);
    for (const x of [32, 800, 1520]) for (const y of [234, 172, 92, 340]) {
        const frame = fieldFrame(p, { x, y }, 1600);
        const left = (x - frame.camera) * 2.6, top = (y - frame.top) * 2.6 + (p.decorHeight - 528) / 2;
        expect((left - 5) * p.zoom).toBeGreaterThan(touch ? 136 : 0);
        expect((left - 65) * p.zoom).toBeGreaterThan(p.hud.x + p.hud.w);
        expect(top - 5).toBeGreaterThan(0);
        expect((top + 22 * 2.6 + 5) * p.zoom).toBeLessThan(h);
        expect((w - (touch ? 88 : 0)) / p.zoom - left - 5).toBeGreaterThanOrEqual(360 - 32 * 2.6);
    }
});

it.each([
    [390, 724, [0, 103, 390, 572], [9, 7, 312, 90], [118, 514, 34, 62]],
    [360, 620, [0, 93, 360, 527], [8, 7, 283, 82], [109, 472, 31, 57]],
] as const)('portrait tactile %i × %i figé', async (w, h, field, hud, hero) => {
    const { ferraillePlan, fieldFrame } = await import('../src/games/ferraille/plan');
    const p = ferraillePlan(w, h, true);
    expect(Object.values(p.field).map(Math.round)).toEqual(field);
    expect([10, 8, 340, 98].map(n => Math.round(n * p.hudZoom))).toEqual(hud);
    const scale = 2.6 * p.zoom;
    const frame = fieldFrame(p, { x: 300, y: 234 }, 1600);
    expect([(300 - frame.camera) * scale, p.field.y + (234 - frame.top) * scale, 12 * scale, 22 * scale].map(Math.round)).toEqual(hero);
});

it.each([[740, 360, true], [844, 390, true], [1024, 768, true], [1180, 820, true], [600, 1200, false], [600, 200, false], [1920, 190, false], [2560, 1336, false]] as const)('both approaches and full sprite %i × %i', async (w, h, touch) => {
    const { ferraillePlan, fieldFrame, WORLD_SCALE: k } = await import('../src/games/ferraille/plan');
    for (const cross of [false, true]) {
        const p = ferraillePlan(w, h, touch, true, undefined, cross);
        const z = p.zoom;
        expect(p.height).toBe(h);
        expect((p.anchor * k - 6 - (touch ? 136 : 0) / z) / k).toBeGreaterThanOrEqual(cross ? 114 : 42);
        expect(((w - (touch ? 88 : 0)) / z - p.leftAnchor * k - 6) / k).toBeGreaterThanOrEqual(cross ? 114 : 107);
        expect(p.leftAnchor).toBeGreaterThan(p.anchor);
        expect((p.anchor * k - 65) * z).toBeGreaterThan(p.hud.x + p.hud.w);
        expect(p.decorHeight).toBeGreaterThanOrEqual(h / z);
        for (const y of [92, 172, 234, 340]) {
            const frame = fieldFrame(p, { x: 100, y }, 1600);
            const top = (y - frame.top) * k - (528 - h / z) / 2;
            expect(top - 86).toBeGreaterThan(0);
            expect(top + 83).toBeLessThan(h / z);
            if (y === 234) expect(top - 154 * k).toBeGreaterThan(12);
        }
    }
});

it('phone and desktop HUD bounds', async () => {
    const { ferraillePlan } = await import('../src/games/ferraille/plan');
    expect(ferraillePlan(844, 390, true).hud.w).toBeLessThanOrEqual(337);
    expect(ferraillePlan(740, 360, true).hud.w).toBeLessThanOrEqual(340);
    expect(ferraillePlan(1920, 976).hudFont).toBeCloseTo(22);
});

it('turning pans gradually unless motion is reduced', async () => {
    const { lookLeft } = await import('../src/games/ferraille/plan');
    const moving = lookLeft(0, -1, 0, 16, false);
    expect(moving).toBeGreaterThan(0);
    expect(moving).toBeLessThan(.2);
    expect(lookLeft(0, 1, -120, 16, true)).toBe(1);
    expect(lookLeft(1, 1, 0, 16, true)).toBe(0);
});

it('a falling bomb clears the HUD on tablets', async () => {
    const { ferraillePlan } = await import('../src/games/ferraille/plan');
    const p = ferraillePlan(1024, 768, true);
    expect((p.anchor * 2.6 - 13) * p.zoom).toBeGreaterThan(p.hud.x + p.hud.w);
});

it('tall fields have a full-height backdrop', async () => {
    const { ferraillePlan } = await import('../src/games/ferraille/plan');
    const p = ferraillePlan(600, 1200);
    expect(p.decorHeight * p.zoom).toBeGreaterThanOrEqual(1200);
});

it.each([4, 9, 14, 19, 24, 29])('agrandit le contact et la cible sans déplacer une sauvegarde du niveau index %i', level => {
    const e = new Engine();
    e.loadLevel(level);
    const s = e.state, b = s.boss;
    if (!b) throw new Error('Gardien absent');
    expect(b).toMatchObject({ w: 76, h: 94, y: 162 });
    s.hero.x = b.x - 60;
    b.exposed = true;
    const hp = b.hp;
    expect(e.special()).toBe(true);
    expect(b.hp).toBe(hp - 3);
    Object.assign(b, { x: s.door - 48, y: 220, w: 30, h: 36, clock: 1300 });
    e.loadState(s);
    expect(e.state.boss).toEqual(b);
    e.step(DT);
    expect(e.state.boss?.clock).toBeGreaterThan(1300);
});
