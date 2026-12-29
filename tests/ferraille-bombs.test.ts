import type Phaser from 'phaser';
import { expect, it, vi } from 'vitest';
import { DT, Engine } from '../src/engines/ferraille/engine';
import { bombMarks } from '../src/games/ferraille/bomb-marks';
import { FIELD_HEIGHT, WORLD_SCALE, ferraillePlan, fieldFrame, paintedPlan, portraitArena } from '../src/games/ferraille/plan';

const formats = [[844, 390], [740, 360], [1024, 768], [1180, 820], [1280, 800], [390, 676]] as const;

it.each(formats)('suit les trois chutes du largage à la disparition en %i × %i', (width, height) => {
    const graphics = { fillStyle() {}, fillRect() {}, fillCircle() {}, fillTriangle: vi.fn<(...points: number[]) => void>() };
    const shake = { x: 4, y: -3 };
    let arrows = 0;
    for (const painted of [false, true]) for (const index of [14, 29]) for (const x of [0, -1, 1]) for (const jump of [false, true]) {
        const engine = new Engine();
        engine.loadLevel(index, 28);
        const s = engine.state, b = s.boss;
        if (!b) throw new Error('Gardien absent');
        s.hero.x = b.x - 150;
        s.enemies = [];
        s.shield = true;
        b.hp = 1;
        b.clock = 590;
        const p = ferraillePlan(width, height, true);
        const controls = p.overlay ? { left: 136, leftTop: height - 136, right: width - 88, rightTop: height - 216 } : undefined;
        for (let frame = 0; frame < 40; frame++) {
            engine.input({ x, jump, y: 0, fire: false });
            engine.step(DT);
            const bombs = s.shots.filter(a => a.kind === 'bomb');
            if (!frame) expect(bombs).toHaveLength(3);
            if (!bombs.length) break;
            const top = painted && p.overlay ? paintedPlan(p, true, 0, s, 3) : undefined;
            const view = painted && !p.overlay ? portraitArena(p, s, 3) : fieldFrame(p, s.hero, s.columns * 16, x < 0 ? 1 : 0);
            const row = top ?? view.top;
            graphics.fillTriangle.mockClear();
            bombMarks(graphics as unknown as Phaser.GameObjects.Graphics, s.shots, p, view.camera, row, shake, controls);
            const triangles = graphics.fillTriangle.mock.calls.filter((_, i) => !(i % 2));
            expect(triangles).toHaveLength(bombs.length);
            for (const [i, points] of triangles.entries()) {
                const bomb = bombs[i];
                if (!bomb) throw new Error('Bombe absente');
                const target = (bomb.x + bomb.w / 2 - view.camera) * WORLD_SCALE * p.zoom - shake.x * p.zoom;
                const ys = points.filter((_, j) => j % 2).map(y => (y - 112 - FIELD_HEIGHT / 2 - shake.y) * p.zoom + p.field.h / 2);
                const xs = points.filter((_, j) => !(j % 2)).map(u => (u - shake.x) * p.zoom);
                const bottom = Math.max(...ys);
                expect(Math.min(...ys)).toBeGreaterThanOrEqual(p.overlay ? 98 : 0);
                expect(bottom).toBeLessThan(p.field.h);
                if (controls && Math.min(...xs) <= controls.left) expect(bottom).toBeLessThan(controls.leftTop);
                if (controls && Math.max(...xs) >= controls.right) expect(bottom).toBeLessThan(controls.rightTop);
                if (target < 0 || target > p.field.w) {
                    arrows++;
                    expect(xs[0]).toBeCloseTo(target < 0 ? 2 : p.field.w - 2);
                    expect(xs[1]).toBeCloseTo(xs[2] ?? NaN);
                } else {
                    expect(xs[0]).toBeCloseTo(target);
                    expect(ys[0]).toBeCloseTo(bottom);
                    const floor = ((256 - row) * WORLD_SCALE - FIELD_HEIGHT / 2 - shake.y) * p.zoom + p.field.h / 2;
                    if (!controls || target > controls.left + 13 && target < controls.right - 13) {
                        expect(bottom).toBeCloseTo(Math.min(floor, p.field.h - 3));
                    }
                }
            }
        }
    }
    if (width === 390) expect(arrows).toBeGreaterThan(0);
});
