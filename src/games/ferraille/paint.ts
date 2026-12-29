import type Phaser from 'phaser';
import { ActionPaint } from '../../characters/action-phaser';
import { actionArt, fighterViews, type CraftView, type FighterView } from '../../characters/arcade-art';
import { fighterBody, fighterGait } from './world-art';

const classic = new WeakMap<Phaser.Textures.TextureManager, string[]>();

/** Local body and gait textures, baked once, with a separately aimed weapon. */
export class FerraillePaint extends ActionPaint {
    clock = 0;
    running = false;
    reduced = false;
    firing = false;
    private readonly tutuCars = new Map<string, string>();
    private readonly bodies = new Map<FighterView, string>();
    private readonly gait = new Map<string, string>();
    constructor(scene: Phaser.Scene, budget: number) {
        const owned = classic.get(scene.textures) ?? [];
        classic.set(scene.textures, owned);
        super(scene, budget, owned);
        for (const view of fighterViews) this.bodies.set(view, this.paint.texture(`114-fighter-${this.id}-${view}`, fighterBody(this.id, view), 192));
        for (const view of ['marche', 'gauche', 'tir'] as const) for (let frame = 0; frame < 4; frame++) {
            this.gait.set(`${view}-${String(frame)}`, this.paint.texture(`114-gait-fighter-${this.id}-${view}-${String(frame)}`, fighterGait(this.id, view, frame), 192));
        }
        if (this.id === 'singe') for (const view of ['gauche', 'droite'] as const) {
            const list = [...actionArt.singe.vehicles[view]];
            // Roll cage and broad bonnet turn the shared small bike into Tutu's buggy.
            const point = (x: number, y: number): readonly [number, number] => [view === 'gauche' ? 240 - x : x, y];
            list.unshift(
                { kind: 'polygon', points: [point(38, 171), point(40, 137), point(198, 137), point(218, 171)], fill: '#ed67ae', stroke: '#63334e', width: 5 },
                { kind: 'line', points: [point(48, 143), point(61, 67), point(157, 67), point(185, 143)], fill: '', stroke: '#ffd263', width: 10 },
                { kind: 'polygon', points: [point(63, 75), point(151, 75), point(167, 119), point(57, 119)], fill: '#8ae1e9', stroke: '#f9c955', width: 3 },
            );
            this.tutuCars.set(view, this.paint.texture(`112-vehicles-singe-${view}`, list, 192));
        }
    }
    static release(manager: Phaser.Textures.TextureManager): void {
        for (const key of classic.get(manager) ?? []) manager.remove(key);
        classic.delete(manager);
    }
    override craft(kind: 'vehicles' | 'paddles' | 'ships', view: CraftView, x: number, y: number, width: number, height = width, rotation = 0): void {
        const car = kind === 'vehicles' ? this.tutuCars.get(view) : undefined;
        if (car) { this.paint.draw(car, x, y, width, rotation, 1, 2, height); return; }
        super.craft(kind, view, x, y, width, height, rotation);
    }
    override stats() { const stats = super.stats(); return { ...stats, textures: stats.textures + this.bodies.size + this.gait.size + this.tutuCars.size }; }
    override fighter(view: FighterView, x: number, y: number, size: number): void {
        if (this.running && !this.reduced && (view === 'marche' || view === 'gauche')) {
            const key = this.gait.get(`${this.firing && view === 'marche' ? 'tir' : view}-${String(Math.floor(this.clock / 6) % 4)}`);
            if (key) { this.paint.draw(key, x, y, size, 0, 1, 2); return; }
        }
        const key = this.bodies.get(this.firing && view === 'marche' ? 'tir' : view);
        if (key) this.paint.draw(key, x, y, size, 0, 1, 2);
    }
}
