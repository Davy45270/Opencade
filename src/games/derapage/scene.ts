import { driverPage, meadowKey } from './meadow-atlas';
import { Meadow, MEADOW_HEIGHT, playerScale } from './meadow';
import { fallbackScenery } from './landscape';
import { pine } from './pine';
import { cupOrder, portraitCupBadge, PORTRAIT_FONT } from './hud';
import { gridSlot } from '../../engines/derapage/engine';
import { fingerProof } from './finger';
import { sceneryKinds, sceneryDrawing, type SceneryKind } from './scenery';
import { frameReport, gateMark, BEHIND, CAMERA_HEIGHT, FOCAL, HORIZON, setCameraHeight, chaseAngle, Cadence, draw3d, projectPoint, screenHeading, type RenderCost } from './view3d';
import { beginThumb, moveThumb, thumbDirection, thumbIntensity, acceptsThumb, type Thumb } from './joystick';
import { RoadLayer, inView } from './road';
import { Ground3d, groundShaderAvailable, type GroundMaterials } from './ground3d';
import { materials } from './terrain';
import { ground as groundCanvas } from './ground';
import { kartLandscape, kartRoadArt, kartTree } from './kart-art';
import { fingerReceipts } from '../finger-receipts';
import { others } from '../../characters/selection';
import { renderCharacter } from '../../characters/canvas';
import { GameCharacter } from '../../characters/game';
import { bonusEmblem, emblems, liveries, vehicleDrawing, type Emblem } from '../../characters/arcade-art';
import { drawList, ids, expressions, type CharacterId } from '../../characters/model';
import { ArcadePaint } from '../../characters/arcade-phaser';
import { bonusIcon, bonusTexture, pickupPanel, type BonusSpriteKey } from './bonus-sprites';
import { groundOf, horizonLeft, horizonOf, horizonTexture, horizonWidth, type Ground, type Horizon } from './horizon-sprites';
import { DECOR_SPRITES, RAMP_GROUND, RAMP_SPRITES, decorPanel, decorTexture, decorTop, drawnDecor, isDecor, rampTexture, rampTiles, type DecorSpriteKey, type RampSpriteKey } from './decor-sprites';
import { drawPodium, renderResult, resultLines, type RaceResult } from './result-panel';
import { PARIS_SPRITES, isParis, parisPanel, parisTexture, parisTop, type ParisSpriteKey } from './paris-sprites';
import { TREE_SPRITES, drawnTrees, treeCrown, treeEssence, treeHeight, treePanel, treeTexture, treeTop, type TreeSpriteKey } from './tree-sprites';
import { TOP_LENGTH, TOP_FALLBACK, KART_SPRITES, chaseView, chaseYaw, kartSprite, kartTexture, kartView, type KartSpriteKey, type KartView } from './kart-sprites';
import { required } from '../../engines/derapage/access';
import Phaser from 'phaser';
import { Engine, FIXED_MS, LEVELS } from '../../engines/derapage/engine';
import { analogSteer, assistedHeading } from '../../engines/derapage/physics';
import { circuitKey } from '../../engines/derapage/circuits';
import { KART_COUNT } from '../../engines/derapage/race';
import { nearest, at, boostStrip, type Vec } from '../../engines/derapage/track';
import { Inputs, renderTouchControls, type TouchButton } from '../../shell/input';
import { MOBILE_PLAY, nativeKeyTarget, PlaySession } from '../../shell/pause';
import { setHud } from '../../shell/hud';
import { Progression } from '../../shell/progression';
import { browserStorage, readSave, writeSave, recordCircuitLap, readValue, writeValue } from '../../shell/storage';
import { renderPanels } from '../../shell/panels';
import { renderLevels } from '../../shell/levels';
import { sound } from '../../shell/services';
export function rearView(preference?:'top'|'3d'):boolean {
    return preference!=='top';
}
export function formatTime(ms: number | null): string {
    if (ms === null) return '—';
    const cs = Math.floor(ms / 10);
    return `${String(Math.floor(cs / 6000)).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}
export const derapageButtons: readonly TouchButton[] = [
    { id: 'derapage-special', label: 'Élan', ariaLabel: 'Élan : mini turbo', size: 56, placement: 'center', mode: 'tap' },
    { id: 'derapage-drift', label: 'Dérapage', ariaLabel: 'Maintenir pour déraper', size: 88, placement: 'right', mode: 'hold' },
    { id: 'derapage-bonus', label: 'Bonus', ariaLabel: 'Bonus', size: 56, placement: 'right', mode: 'tap' },
];
export interface DerapageHook {
    view(): { loading:boolean; heading: number; preferred: string; active: string; fallback: boolean; fps: number; elapsed: number; cost: RenderCost };
    /** Feeds raw frame intervals to the cadence, as `update` does in 3D; the automatic fallback reacts as in a race. */
    cadence(intervals: number[]): void;
    startMeasure(): void;
    stopMeasure(): ReturnType<typeof frameReport> & { touches:number; inputP95:number | null; heapDelta:number | null; fallback:boolean };
    performance(): { frames: number; gameMs: number };
    art(): string[];
    overview(enabled: boolean): void;
    checker(): {x:number;y:number} | null;
    fingerReceipts: ReturnType<typeof fingerReceipts>;
    read(): ReturnType<Engine['snapshot']> & { guide: number | null; miniPlayer: { x: number; y: number; size: number } | null; heldBonus: string | null; kartViews: string[]; bonusViews: string[]; treeViews: string[]; decorViews: string[]; parisViews: string[]; rampViews: string[]; horizon: { key: string; x: number; top: number; width: number; height: number } | null; fingerInput: { paused: boolean; drift:boolean; bonus:number; special:number; thumb: { x: number; y: number; dx: number; dy: number } | null }; character: ReturnType<GameCharacter['snapshot']>; drivers: string[] };
    loadLevel(i: number, seed?: number): void;
    /** Places a kart (test only): position and heading, simulation frozen, one frame drawn. */
    pose(id: number, x: number, y: number, angle: number): void;
    advance(ms: number): void;
    scenario(name: 'finish' | 'danger' | 'trees-boost' | 'lap' | 'slalom-gate' | 'bmx-jump'): void;
    hudText(): string;
    usefulArea(): {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    bounds(): {
        map: ReturnType<DerapageHook['usefulArea']>;
        bonus: ReturnType<DerapageHook['usefulArea']> | null;
        hud: {
            x: number;
            y: number;
            width: number;
            height: number;
        };
        forward: {
            x: number;
            y: number;
            width: number;
            height: number;
        };
    };
}
declare global {
    interface Window {
        __DERAPAGE_TEST__?: DerapageHook;
    }
}
export class DerapageScene extends Phaser.Scene {
    private view3d = false;
    private meadow?:Meadow;
    private loadingArt?:Meadow;
    private readonly summaries: HTMLElement[] = [];
    private deadline?:ReturnType<typeof setTimeout>;
    private awaitingRender=false;
    private redrawOnWake=false;
    private get wantsMeadow():boolean { return this.active3d && !this.overviewMode; }
    private get currentArt():boolean { return this.meadow?.level===this.engine.level && this.meadow.hero===this.hero.id; }
    private get painted():boolean { return this.meadow?.ready===true && this.currentArt && this.wantsMeadow; }
    private releaseGrid():void {
        clearTimeout(this.deadline);
        this.awaitingRender=false;
        this.session.startBlocked=false;
        if(this.hud) document.body.classList.remove('meadow-loading');
        this.previousFrame=undefined;
    }
    private blockGrid():void {
        clearTimeout(this.deadline);
        this.session.startBlocked=true;
        // Bound the entire wait, including CacheStorage, decode and a suspended render loop.
        this.deadline=setTimeout(()=>{
            const pending=this.loadingArt;
            this.loadingArt=undefined;
            this.releaseGrid();
            if(pending) {
                pending.destroy();
                this.frozen=false;
                if(this.hud) document.body.classList.remove('meadow');
                if(this.sys.isActive()) this.draw();
                else this.redrawOnWake=true;
            }
        },5000);
    }
    private updateArt():Meadow|undefined {
        const wanted=this.wantsMeadow;
        if(this.meadow && (!wanted || !this.currentArt)) {
            this.loadingArt=undefined;
            this.meadow.destroy();
            this.meadow=undefined;
            if(!wanted && !this.hud) this.releaseGrid();
        }
        if(wanted && !this.meadow && typeof Image!=='undefined') {
            const art=this.meadow=new Meadow(this,this.hero.id,this.engine.level);
            this.redrawOnWake=false;
            this.horizonView=null;
            this.kartViews=[]; this.treeViews=[]; this.decorViews=[]; this.bonusViews=[]; this.rampViews=[]; this.parisViews=[];
            this.ground3d?.hide();
            this.loadingArt=art;
            this.blockGrid();
            this.previousFrame=undefined;
            this.held.clear();
            this.thumb=null;
            this.pointer=this.tilt=0;
            this.heading=undefined;
            this.pendingBonus=false;
            if(this.hud) document.body.classList.add('meadow-loading');
            const finish=():void=>{
                if(this.loadingArt!==art) return;
                this.loadingArt=undefined;
                if(!this.hud) this.releaseGrid();
                this.frozen=false;
                if(this.sys.isActive()) this.draw();
                else this.redrawOnWake=true;
            };
            void art.load().then(finish,()=>{ art.destroy(); finish(); });
        }
        if(this.hud) {
            document.body.classList.toggle('meadow',this.painted || Boolean(this.loadingArt));
            if(!this.loadingArt && this.session.startBlocked && !this.awaitingRender) {
                this.awaitingRender=true;
                // Keep the previous canvas hidden until Phaser has submitted the new scene.
                this.game.events.once('postrender',()=>{
                    this.awaitingRender=false;
                    if(this.loadingArt || !this.session.startBlocked) return;
                    this.pollPad();
                    this.releaseGrid();
                    if(!this.session.paused) this.previousFrame=this.game.loop.now;
                });
            }
        }
        return this.painted ? this.meadow : undefined;
    }
    private cadence = new Cadence();
    private renderCost: RenderCost = { lines: 0, samples: 0, segmentChecks: 0, boostChecks: 0, sprites: 0 };
    private get active3d(): boolean { return this.view3d && !this.cadence.fallback; }
    private recordedLaps = 0;
    private lapCrossedAt = -Infinity;
    private newRecord = false;
    private hero = new GameCharacter();
    private rivals = others(this.hero.id).map(id => new GameCharacter(id));
    private engine = new Engine();
    private progress = new Progression(readSave(browserStorage(), 'derapage', 30), 30);
    private inputs = new Inputs();
    private selecting = false;
    private manual = false;
    private overviewMode = false;
    private checker:{x:number;y:number} | null=null;
    private graphics?: Phaser.GameObjects.Graphics;
    private background?: Phaser.GameObjects.Graphics;
    private road?: RoadLayer;
    private previousFrame?: number;
    private measurement?: { intervals:number[]; input:number[]; pending?:number; heap?:number };
    private heap():number | undefined {
        return (performance as Performance & {memory?: {usedJSHeapSize:number}}).memory?.usedJSHeapSize;
    }
    private hudContent = '';
    private layoutTrack?:Engine['track'];
    private mapWidth=0;
    private map?:ReturnType<typeof raceMap>;
    private normalTrack?: Engine['track'];
    private normals: ReturnType<typeof nearest>[] = [];
    private normalAt(t: Engine['track'], index: number): ReturnType<typeof nearest> {
        if (this.normalTrack !== t) {
            this.normalTrack = t;
            this.normals = t.points.map(p => nearest(t, p));
        }
        return required(this.normals[index]);
    }
    private paint?: ArcadePaint;
    private hud3d?: Phaser.GameObjects.Graphics;
    private propCount = 0;
    private props3d: Phaser.GameObjects.Graphics[] = [];
    private portraits=new Map<string,string>();
    private reaction(actor:GameCharacter | undefined,x:number,y:number,size:number,depth:number):void {
        if(!actor || actor.expression==='concentre') return;
        const key=this.portraits.get(actor.id+'-'+actor.expression);
        if(key) this.paint?.draw(key,x,y,size,0,1,depth+.2);
    }
    private rearTextures = new Map<string, string>();
    private sceneryTextures = new Map<SceneryKind, string>();
    private kartTextures = new Map<string, string>();
    /** Drawn karts (lazy chunk); a pool reused every frame, the vector kart stays the fallback. */
    private kartImages: Phaser.GameObjects.Image[] = [];
    private kartImageCount = 0;
    /** Sprite keys of the drawn karts in the last frame, for tests. */
    private kartViews: string[] = [];
    /** Last view of the player's kart in the 3D chase view (hysteresis). */
    private playerView?: Exclude<KartView, 'top'>;
    private drawnKart(key: KartSpriteKey | undefined, x: number, y: number, height: number, rotation: number, depth: number): boolean {
        if (!key || !this.textures.exists(kartTexture(key))) return false;
        const s = KART_SPRITES[key], image = this.kartImages[this.kartImageCount] ?? this.add.image(0, 0, kartTexture(key));
        this.kartImages[this.kartImageCount++] = image;
        image.setTexture(kartTexture(key)).setOrigin(s.ox, s.oy).setPosition(x, y).setDisplaySize(height * s.w / s.h, height).setRotation(rotation).setDepth(depth).setVisible(true);
        this.kartViews.push(key);
        return true;
    }
    /** Sprite keys of the drawn bonuses (capsule, cloud, icons) in the last frame, for tests. */
    private bonusViews: string[] = [];
    /** Draws one of David's bonuses once its chunk is loaded; false until then (the vector art stays the fallback). */
    private drawnBonus(key: BonusSpriteKey, x: number, y: number, size: number, depth: number): boolean {
        if (!this.paint || !this.textures.exists(bonusTexture(key))) return false;
        this.paint.draw(bonusTexture(key), x, y, size, 0, 1, depth);
        this.bonusViews.push(key);
        return true;
    }
    /** Sprite keys of David's drawn trees in the last frame, for tests. */
    private treeViews: string[] = [];
    /** Their own image pool, so that a forest never takes the slots of the karts' emblems and bonuses. */
    private treePaint?: ArcadePaint;
    /** True once every tree texture of the chunk is loaded: from then on the road is baked without its vector trees. */
    private get drawnTreesReady(): boolean {
        return (Object.keys(TREE_SPRITES) as TreeSpriteKey[]).every(key => this.textures.exists(treeTexture(key)));
    }
    /** Draws one of David's trees, anchored at its foot (side view) or centred (top view). */
    private drawnTree(key: TreeSpriteKey, x: number, y: number, height: number, rotation: number, depth: number, top: boolean): void {
        const s = TREE_SPRITES[key];
        let texture = treeTexture(key);
        if (key==='sapin_top' && typeof HTMLCanvasElement !== 'undefined') {
            const snowy=groundOf(this.engine.track)==='slalom';
            const name=snowy?'derapage-snow-pine':'derapage-pine';
            if (!this.textures.exists(name)) {
                const crown=this.textures.createCanvas(name,s.w,s.h);
                if(crown) {
                    pine(crown.context,this.textures.get(texture).getSourceImage() as HTMLImageElement,snowy);
                    crown.refresh();
                }
            }
            if (this.textures.exists(name)) texture=name;
        }
        this.treePaint?.draw(texture, x, top ? y : y - height / 2, height * s.w / s.h, rotation, 1, depth, height);
        this.treeViews.push(key);
    }
    /** Sprite keys of David's drawn props (barrier, crate, sign) in the last frame, for tests. */
    private decorViews: string[] = [];
    /** Their own image pool (twelve barriers and a few signs per circuit at most on screen). */
    private decorPaint?: ArcadePaint;
    /** True once every prop texture of the chunk is loaded: from then on the road is baked without the vector props. */
    private get drawnDecorReady(): boolean {
        return (Object.keys(DECOR_SPRITES) as DecorSpriteKey[]).every(key => this.textures.exists(decorTexture(key)));
    }
    /** Sprite keys of the drawn Paris props (building, lamp, column) in the last frame, for tests. */
    private parisViews: string[] = [];
    /** Their own pool: the city circuits line both kerbs with them. */
    private parisPaint?: ArcadePaint;
    private get drawnParisReady(): boolean {
        return (Object.keys(PARIS_SPRITES) as ParisSpriteKey[]).every(key => this.textures.exists(parisTexture(key)));
    }
    private drawnParis(key: ParisSpriteKey, x: number, y: number, width: number, height: number, rotation: number, depth: number): void {
        this.parisPaint?.draw(parisTexture(key), x, y, width, rotation, 1, depth, height);
        this.parisViews.push(key);
    }
    /** Sprite keys of David's boost ramps in the last frame, for tests. */
    private rampViews: string[] = [];
    /** Their own pool: up to six ramps across the road, four quarters each in 3D, a few strips in sight. */
    private rampPaint?: ArcadePaint;
    private static readonly QUARTERS = ['rampe_0', 'rampe_1', 'rampe_2', 'rampe_3'] as const;
    private get drawnRampReady(): boolean {
        return (Object.keys(RAMP_SPRITES) as RampSpriteKey[]).every(key => this.textures.exists(rampTexture(key)));
    }
    private drawnRamp(key: RampSpriteKey, x: number, y: number, width: number, height: number, rotation: number, depth: number): void {
        this.rampPaint?.draw(rampTexture(key), x, y, width, rotation, 1, depth, height);
        this.rampViews.push(key);
    }
    /** Draws one of David's props centred at (x, y), `width` × `height` on screen. */
    private drawnProp(key: DecorSpriteKey, x: number, y: number, width: number, height: number, rotation: number, depth: number): void {
        this.decorPaint?.draw(decorTexture(key), x, y, width, rotation, 1, depth, height);
        this.decorViews.push(key);
    }
    /** David's horizon in the 3D sky (lazy chunk per cup): two abutting copies that scroll with the heading. */
    // Optional: scene checks build the scene from its prototype, without field initialisers.
    private skyImages?: Phaser.GameObjects.Image[];
    private horizonLoads?: Set<Horizon>;
    /** Horizon, screen x of its left copy and its band (top, width, height) in the last frame, null while the flat sky shows; for tests. */
    private horizonView: { key: string; x: number; top: number; width: number; height: number } | null = null;
    /**
     * Top of the drawn sky, in game units: right under the HUD. In touch portrait the HUD band keeps the cup, best lap
     * and race time lines at its top (4 + 3 lines × 1.05 × PORTRAIT_FONT CSS px, plus 2 px); the drawing takes the rest
     * of the band. Later lines (lap delta, notices) sit on their own dark pills, over the drawing.
     */
    private get skyTop(): number {
        if (!this.touchPlay || this.landscape) return this.hudTop;
        const css = this.zoom / this.dpr;
        return Math.min(this.hudTop, (4 + 3 * 1.05 * PORTRAIT_FONT + 2) / css);
    }
    private loadHorizon(key: Horizon): void {
        const loads = this.horizonLoads ??= new Set();
        if (loads.has(key)) return;
        loads.add(key);
        void import('./horizon-atlas').then(({ loaders }) => loaders[`./horizons/${key}.webp`]?.()).then(url => {
            if (!url || !this.sys.isActive() || this.textures.exists(horizonTexture(key))) return;
            this.load.image(horizonTexture(key), url);
            this.load.once('complete', () => { if (this.sys.isActive()) { this.draw(); if(this.engine.status!=='playing') this.panels(true); } });
            this.load.start();
        }).catch(() => undefined);
    }
    /**
     * Covers the flat sky with the horizon of the cup once it is loaded; the flat sky stays the fallback.
     * The drawing fills the band from under the HUD to the horizon line at its own proportions ("cover"): its height is
     * the band's, its width follows, and the seamless copies abut across the screen, cropped at its sides.
     */
    private drawSky(t: Engine['track'], angle: number): boolean {
        const key = horizonOf(t), texture = horizonTexture(key);
        if (!this.textures.exists(texture)) { this.loadHorizon(key); return false; }
        const top = this.skyTop, height = HORIZON - top, width = horizonWidth(height);
        const origin = horizonLeft(angle, width), left = origin + Math.floor((this.left - origin) / width) * width, images = this.skyImages ??= [];
        for (let i = 0; i < Math.max(2, Math.ceil((360 - this.left - left) / width)); i++) {
            const image = images[i] ?? this.add.image(0, 0, texture);
            images[i] = image;
            image.setTexture(texture).setOrigin(0, 0).setPosition(left + i * width, top).setDisplaySize(width, height).setDepth(1.5).setVisible(true);
        }
        this.horizonView = { key, x: origin, top, width, height };
        return true;
    }
    private ground3d?: Ground3d;
    private groundDrawn = false;
    private groundMaterials?: { theme: Ground; materials?: GroundMaterials };
    private skyColors = new Map<Horizon, { top: number; haze: number }>();
    /** Mean colours of the top and bottom rows of the cup's horizon: the sky above it and the haze of the far ground. */
    private skyOf(key: Horizon): { top: number; haze: number } {
        const known = this.skyColors.get(key);
        if (known) return known;
        const colors = { top: 0x8ac7dd, haze: 0x8ac7dd };
        const source = this.textures.exists(horizonTexture(key)) ? this.textures.get(horizonTexture(key)).getSourceImage() as CanvasImageSource : undefined;
        const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : undefined;
        const ctx = canvas?.getContext('2d', { willReadFrequently: true });
        if (source && canvas && ctx) {
            canvas.width = 64; canvas.height = 128;
            ctx.drawImage(source, 0, 0, 64, 128);
            const mean = (y: number, rows: number): number => {
                const d = ctx.getImageData(0, y, 64, rows).data; let r = 0, g = 0, b = 0;
                for (let i = 0; i < d.length; i += 4) { r += d[i] ?? 0; g += d[i + 1] ?? 0; b += d[i + 2] ?? 0; }
                const n = d.length / 4;
                return (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
            };
            colors.top = mean(0, 3); colors.haze = mean(120, 8);
            this.skyColors.set(key, colors);
        }
        return colors;
    }
    /** The 3D ground by the shader once its materials are loaded; false keeps the Graphics ground (fallback). */
    private drawGround(t: Engine['track'], camera: { x: number; y: number; angle: number }, left: number, width: number): boolean {
        const ground = this.ground3d;
        if (!ground) return false;
        if(this.painted && this.meadow) {
            const grass=this.meadow.grass;
            if(!ground.ready(t,this.meadow.palette)) return false;
            ground.draw(t,camera,{left,width,horizon:HORIZON,heightFocal:MEADOW_HEIGHT*FOCAL,focal:FOCAL,behind:BEHIND,zoom:this.zoom,skyFade:0},
                {top:grass,high:grass,haze:grass});
            return true;
        }
        const theme = groundOf(t);
        if (this.groundMaterials?.theme !== theme) {
            const pending: { theme: Ground; materials?: GroundMaterials } = { theme };
            this.groundMaterials = pending;
            void materials(theme).then(images => {
                const grass = images.get('herbe');
                const outer = groundCanvas(theme === 'falaises' ? 'quais' : theme, grass);
                pending.materials = { road: required(images.get('bitume')), ground: outer, inner: theme === 'quais' && grass ? grass : theme === 'falaises' ? groundCanvas('falaises') : outer, kerb: images.get('vibreur') };
                if (this.sys.isActive()) this.draw();
            }).catch(() => undefined);
        }
        if (!ground.ready(t, this.groundMaterials.materials)) return false;
        const sky = this.skyOf(horizonOf(t)), portrait = this.touchPlay && !this.landscape;
        const top = sky.top, high = portrait ? 0x101827 : ((top >> 16 & 255) * .7 << 16) | ((top >> 8 & 255) * .7 << 8) | ((top & 255) * .7);
        ground.draw(t, camera, { left, width, horizon: HORIZON, heightFocal: CAMERA_HEIGHT.shader * FOCAL, focal: FOCAL, behind: BEHIND, zoom: this.zoom, skyFade: portrait ? 40 : 0 }, { top, high, haze: sky.haze });
        return true;
    }
    private emblemTextures = new Map<Emblem, string>();
    private resultArt?: HTMLCanvasElement;
    private resultSignature = '';
    private hud?: HTMLElement;
    private live?: HTMLElement;
    private canvasWidth=0;
    private canvasHeight=0;
    private width = 360;
    private zoom = 1;
    private get left(): number { return 180 - this.width / 2; }
    private wideLandscape = false;
    private get landscape() { return this.touchPlay && this.wideLandscape; }
    private get hudTop() {
        if(this.painted) return 0;
        if (this.touchPlay) return 96;
        return this.canvasWidth/this.dpr>=1000 ? Math.min(96,60*this.dpr/this.zoom) : 96;
    }
    private get area() { return { x:this.left, y:this.hudTop, width:this.width, height:640-this.hudTop }; }
    private get mapBox() {
        if(this.painted) {
            const unit=this.dpr/this.zoom;
            return {x:360-this.left-106*unit,y:52*unit,width:100*unit,height:54*unit};
        }
        const unit=this.landscape ? this.dpr/this.zoom : this.touchPlay ? .75 : this.hudTop/96;
        const x=this.landscape ? this.left : 360-this.left-106*unit;
        return {x,y:0,width:106*unit,height:96*unit};
    }
    private get bonusBox() {
        const box=this.mapBox, unit=box.height/96;
        return {x:this.landscape ? box.x+box.width+4*unit : box.x-48*unit,y:26*unit,width:44*unit,height:44*unit};
    }
    private canvasRect?:DOMRect;
    /** Canvas pixels per CSS pixel: the device pixel ratio when the shell draws at the screen's resolution (zoom 1/DPR). */
    private get dpr(): number {
        const zoom=(this.scale as { zoom?: number } | undefined)?.zoom;
        return zoom && zoom>0 ? 1/zoom : 1;
    }
    private resizeView(): void {
        this.canvasRect=undefined;
        const w=this.game.canvas.width || 360, h=this.game.canvas.height || 640, dpr=this.dpr;
        // Same test as the landscape media query of style.css: the canvas no longer spans the 92 px control column.
        const screenWidth=window.innerWidth || w/dpr;
        this.wideLandscape=screenWidth>=740 && screenWidth>(window.innerHeight || h/dpr+92);
        this.zoom=h/640;
        this.width=w/this.zoom;
        this.cameras.main.setZoom(this.zoom).setScroll(180-w/2,320-h/2);
        this.hudContent='';
    }
    private held = new Set<string>();
    private pointer = 0;
    private thumb: Thumb | null = null;
    private cameraFixed = true;
    private assistance = true;
    private heading: number | undefined;
    /** Screen angle of the back-to-track arrow, null while on the road. */
    private guide: number | null = null;
    /** Player marker on the mini-map (canvas pixels) and emblem of the bonus in hand, for tests. */
    private miniPlayer: { x: number; y: number; size: number } | null = null;
    private heldBonus: string | null = null;
    private persistControls(): void {
        writeValue(browserStorage(), 'arcade-lab:derapage:controls:v1', JSON.stringify({ camera: this.cameraFixed ? 'fixed' : 'rotating', assist: this.assistance }));
    }
    private tilt = 0;
    private tiltEnabled = false;
    private mouseEnabled = false;
    private pendingBonus = false;
    private touchActions={bonus:0,special:0};
    private previousHits:number[]=[];
    /** Touch play: the map and cup float over the track in portrait. */
    private touchPlay = false;
    private soundFrame = 0;
    private sceneTime = 0;
    private traces: {
        x: number;
        y: number;
        angle:number;
        wheels?:Vec[];
    }[] = [];
    constructor(private session = new PlaySession(true)) {
        super('derapage');
        // The shell already listens for Start before Phaser calls create.
        if(typeof Image!=='undefined' && rearView(this.progress.save.view)) this.blockGrid();
    }
    private pausePortrait?:HTMLCanvasElement;
    private resultPortrait?:HTMLCanvasElement;
    private panelPortrait(panel:string,expression:'joie'|'triste'|'dodo'):HTMLCanvasElement {
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=120;
        canvas.className='race-portrait';
        canvas.dataset.expression=expression;
        canvas.setAttribute('aria-hidden','true');
        const context=canvas.getContext('2d');
        if(context) renderCharacter(context,drawList(this.hero.id,'face',expression,'repos',0,'reduce'),0,0,120);
        document.querySelector(panel)?.append(canvas);
        return canvas;
    }
    private panelState = '';
    private panels(textureChanged=false): void {
        const state=[this.engine.status,this.progress.state,this.engine.level,this.selecting].join('/');
        if(!textureChanged && this.panelState===state) return;
        this.panelState=state;
        if(!textureChanged) renderPanels(this.engine.status, this.progress.state, this.engine.level, this.engine.score, this.progress.total, this.selecting);
        if (this.engine.status !== 'playing') {
            if(!textureChanged) {
                this.resultPortrait?.remove();
                this.resultPortrait=this.panelPortrait('#result',this.engine.status==='won' ? 'joie' : 'triste');
            }
            const s = this.engine.snapshot(), drivers = [this.hero.id, ...this.rivals.map(r => r.id)];
            const result: RaceResult = { cupRaces: s.cup.order.length ? s.cup.races : undefined, total: formatTime(s.timing.raceMs), bestLap: formatTime(s.timing.bestLapMs), record: formatTime(this.progress.save.circuitRecords?.[circuitKey(this.engine.level)] ?? null), newRecord: this.newRecord, order: s.order, drivers };
            // The podium of the race with the drawn karts (the chunk is loaded by then), redrawn only when the result changes.
            const front = (id: CharacterId): CanvasImageSource | undefined => {
                if(this.painted) {
                    const frame=this.textures.getFrame(meadowKey(driverPage(id,this.hero.id)),'joie');
                    const image=document.createElement('canvas');
                    image.width=frame.cutWidth;
                    image.height=frame.cutHeight;
                    image.getContext('2d')?.drawImage(frame.source.image as HTMLImageElement,
                        frame.cutX,frame.cutY,image.width,image.height,0,0,image.width,image.height);
                    return image;
                }
                const key = kartSprite(id, 'front');
                return key && this.textures.exists(kartTexture(key)) ? this.textures.get(kartTexture(key)).getSourceImage() as HTMLImageElement : undefined;
            };
            const signature = JSON.stringify([result, this.engine.status, this.painted || drivers.map(id => Boolean(front(id)))]);
            if (!this.resultArt) {
                const canvas = document.createElement('canvas');
                canvas.width = 400; canvas.height = 260;
                canvas.className = 'pistouille-podium';
                canvas.setAttribute('role', 'img');
                canvas.dataset.vehicleAction = this.hero.id;
                document.querySelector('#result-title')?.after(canvas);
                this.resultArt = canvas;
            }
            const scores = document.querySelector<HTMLElement>('#result-scores');
            if(scores && !textureChanged) renderResult(scores,result);
            if (signature !== this.resultSignature) {
                this.resultSignature = signature;
                const { ranking } = resultLines(result);
                this.resultArt.setAttribute('aria-label', `Podium : ${ranking.slice(0, 3).map(line => `${String(line.place)}. ${line.name}${line.you ? ' (toi)' : ''}`).join(', ')}`);
                const context = this.resultArt.getContext('2d');
                if (context) drawPodium(context, result, front);

            }
        } else this.resultSignature = '';
    }
    /** A new run starts at step zero: the time spent on the result and the sound cadence of the last race do not carry over. */
    private resetRun(): void {
        this.previousFrame = undefined;
        this.soundFrame = 0;
        this.meadow?.reset();
        if(this.painted) this.traces=[];
        this.previousHits=[];
    }
    private start(i: number, seed?: number, fresh = false): void {
        this.resetRun();
        this.recordedLaps = 0;
        this.chase=undefined; this.frozen=false;
        this.playerView = undefined;
        this.lapCrossedAt = -Infinity;
        this.newRecord = false;
        this.manual = false;
        this.held.clear();
        this.pointer = 0;
        this.thumb = null;
        this.heading = undefined;
        this.pendingBonus = false;
        this.traces = [];
        this.progress.start(i, fresh);
        this.engine.loadLevel(i, seed, fresh);
        this.selecting = false;
        this.panels();
        if(this.session.startBlocked || (this.wantsMeadow && !this.currentArt)) this.draw();
    }
    private measureCadence(intervals: number[]): void {
        for (const interval of intervals) this.cadence.add(interval);
        if (this.cadence.fallback) { this.thumb = null; this.heading = undefined; this.pointer = 0; }
    }
    create(): void {
        this.previousFrame = undefined;
        this.inputs.on(window,'resize',()=>{
            this.canvasRect=undefined; this.frozen=false;
            if(!this.painted) return;
            if(this.touchPlay) this.held.delete('drift');
            if(this.thumb) { this.thumb=null; this.heading=undefined; this.pointer=0; this.held.delete('steering'); }
        });
        this.inputs.on(window,'gamepadconnected',()=>{ this.padConnected=true; });
        this.inputs.on(window,'gamepaddisconnected',()=>{ this.padButtons=0; this.padX=this.padY=0; this.padDrift=false; });
        this.hudContent = '';
        this.pausePortrait=this.panelPortrait('#pause-panel','dodo');
        this.inputs.cleanup(()=>{ this.pausePortrait?.remove(); this.resultPortrait?.remove(); });
        for(const target of ['#pause-title','#status','#result-scores']) {
            const summary=document.createElement('p');
            summary.className='meadow-summary';
            document.querySelector(target)?.after(summary);
            this.summaries.push(summary);
        }
        this.inputs.cleanup(()=>{ for(const summary of this.summaries.splice(0)) summary.remove(); });
        const receipts = fingerReceipts(this.inputs);
        document.body.classList.add('derapage');
        this.view3d = rearView(this.progress.save.view);
        const query = new URLSearchParams(location.search);
        this.cadence = new Cadence(!(query.get('test') === '1' && query.get('repli') === '0'));
        const view = document.createElement('button');
        view.id = 'derapage-view'; view.style.minHeight = view.style.minWidth = '44px';
        const refreshView = (): void => { view.textContent = `Vue : ${this.view3d ? '3D' : 'dessus'}`; };
        refreshView(); document.querySelector('#game-menu')?.append(view);
        this.inputs.on(view, 'click', event => {
            if((event as MouseEvent).detail>0) view.blur();
            this.chase=undefined; this.view3d = this.cadence.fallback || !this.view3d; this.cadence = new Cadence(this.cadence.automatic);
            this.progress.save.view = this.view3d ? '3d' : 'top';
            writeSave(browserStorage(), this.progress.save, 'derapage');
            this.thumb = null; this.heading = undefined; this.pointer = 0; refreshView(); this.draw();
        });
        this.inputs.cleanup(() => {
            this.meadow?.destroy(); this.meadow=undefined;
            this.loadingArt=undefined;
            this.releaseGrid();
            document.body.classList.remove('meadow');
            view.remove();
        });
        try {
            const saved = JSON.parse(readValue(browserStorage(), 'arcade-lab:derapage:controls:v1') ?? 'null') as { camera?: string; assist?: boolean } | null;
            this.cameraFixed = saved?.camera !== 'rotating';
            this.assistance = saved?.assist !== false;
        } catch { /* Use the accessible default for invalid preferences. */ }
        for (const kind of ['camera', 'assist'] as const) {
            const button = document.createElement('button');
            button.id = `derapage-${kind}`;
            const refresh = (): void => { button.textContent = kind === 'camera' ? `Caméra : ${this.cameraFixed ? 'fixe' : 'tournante'}` : `Aide : ${this.assistance ? 'oui' : 'non'}`; };
            refresh(); document.querySelector('#game-menu')?.append(button);
            this.inputs.on(button, 'click', () => {
                if (kind === 'camera') this.cameraFixed = !this.cameraFixed;
                else this.assistance = !this.assistance;
                this.thumb = null; this.heading = undefined; this.pointer = 0;
                this.persistControls(); refresh(); this.draw();
            });
            this.inputs.cleanup(() => { button.remove(); });
        }
        const cleanup = (): void => { this.inputs.dispose(); this.road?.destroy(); this.ground3d?.destroy(); this.ground3d = undefined; this.paint?.destroy(); this.treePaint?.destroy(); this.decorPaint?.destroy(); this.parisPaint?.destroy(); this.rampPaint?.destroy(); for (const image of this.kartImages) image.destroy(); this.kartImages = []; for (const image of this.skyImages ?? []) image.destroy(); this.skyImages = undefined; this.kartImageCount = 0; for (const prop of this.props3d) prop.destroy(); this.props3d = []; this.propCount = 0; this.hud3d?.destroy(); this.hud3d = undefined; this.resultArt?.remove(); this.resultArt = undefined; document.body.classList.remove('derapage'); delete window.__DERAPAGE_TEST__; this.hud?.remove(); sound.stop(); };
        this.events.once('shutdown', cleanup);
        this.events.once('destroy', cleanup);
        this.background = this.add.graphics().setDepth(-1);
        this.road = new RoadLayer(this, () => { if (this.sys.isActive()) this.draw(); });
        this.graphics = this.add.graphics().setDepth(1);
        this.ground3d = groundShaderAvailable(this) ? new Ground3d(this) : undefined;
        // Created before the other pools: from above the ramps lie under the karts at the same depth.
        this.rampPaint = new ArcadePaint(this, 96);
        this.paint = new ArcadePaint(this, 96);
        this.treePaint = new ArcadePaint(this, 128);
        this.decorPaint = new ArcadePaint(this, 64);
        this.parisPaint = new ArcadePaint(this, 96);
        for (const id of ids) for (const expression of expressions) this.kartTextures.set(`${id}-${expression}`, this.paint.texture(`kart-${id}-${expression}`, vehicleDrawing(id, 'dessus', expression)));
        for(const id of ids) for(const expression of expressions) if(expression!=='concentre') {
            const key=id+'-'+expression;
            this.portraits.set(key,this.paint.texture('portrait-'+key,drawList(id,'face',expression,'repos',0,'reduce')));
        }
        // The drawn karts arrive in their own chunk; until then the vector kart of each mascot is drawn.
        void import('./kart-atlas').then(({ sprites }) => {
            if (!this.sys.isActive()) return;
            for (const [key, url] of Object.entries(sprites)) if (!this.textures.exists(kartTexture(key))) this.load.image(kartTexture(key), url);
            this.load.once('complete', () => { if (this.sys.isActive()) { this.draw(); if(this.engine.status!=='playing') this.panels(true); } });
            this.load.start();
        }).catch(() => undefined);
        // David's bonuses (capsule, comet, tornado, cloud, bubble), same pattern: the vector art until their chunk arrives.
        void import('./bonus-atlas').then(({ sprites }) => {
            if (!this.sys.isActive()) return;
            for (const [key, url] of Object.entries(sprites)) if (!this.textures.exists(bonusTexture(key))) this.load.image(bonusTexture(key), url);
            this.load.once('complete', () => { if (this.sys.isActive()) this.draw(); });
            this.load.start();
        }).catch(() => undefined);
        // David's trees, same pattern: the vector trees until their chunk arrives.
        void import('./tree-atlas').then(({ sprites }) => {
            if (!this.sys.isActive()) return;
            for (const [key, url] of Object.entries(sprites)) if (!this.textures.exists(treeTexture(key))) this.load.image(treeTexture(key), url);
            this.load.once('complete', () => { if (this.sys.isActive()) this.draw(); });
            this.load.start();
        }).catch(() => undefined);
        // David's props (barrier, crate, direction sign), same pattern: the vector props until their chunk arrives.
        void import('./decor-atlas').then(({ sprites, ramps, paris }) => {
            if (!this.sys.isActive()) return;
            for (const [key, url] of Object.entries(sprites)) if (!this.textures.exists(decorTexture(key))) this.load.image(decorTexture(key), url);
            for (const [key, url] of Object.entries(paris)) if (!this.textures.exists(parisTexture(key))) this.load.image(parisTexture(key), url);
            for (const [key, url] of Object.entries(ramps)) if (!this.textures.exists(rampTexture(key))) this.load.image(rampTexture(key), url);
            this.load.once('complete', () => { if (this.sys.isActive()) this.draw(); });
            this.load.start();
        }).catch(() => undefined);
        for (const id of ids) for (const expression of expressions) this.rearTextures.set(`${id}-${expression}`, this.paint.texture(`rear-${id}-${expression}`, vehicleDrawing(id, 'arriere', expression)));
        for (const kind of sceneryKinds) this.sceneryTextures.set(kind,this.paint.texture(`roadside-${kind}`, sceneryDrawing(kind)));
        for (const kind of Object.keys(emblems) as Emblem[]) this.emblemTextures.set(kind, this.paint.texture(`emblem-${kind}`, emblems[kind], 80));
        this.hud = document.createElement('div');
        this.hud.setAttribute('aria-live', 'off');
        this.hud.dataset.derapageHud = 'true';
        this.live=document.createElement('span');
        this.live.className='sr-only';
        this.live.setAttribute('aria-live','polite');
        this.live.setAttribute('aria-atomic','true');
        document.querySelector('#play-area')?.append(this.live);
        this.inputs.cleanup(()=>{ this.live?.remove(); });
        document.querySelector('#game')?.append(this.hud);
        const action = (id: string, held: boolean): void => {
            if(this.session.startBlocked) return;
            if (!held) { this.held.delete(id); return; }
            if (this.session.state === 'ready')
                this.session.send('start');
            if (this.session.paused || this.selecting)
                return;
            if(id==='bonus' || id==='special') this.touchActions[id]++;
            // Élan starts an 800 ms impulse (specialMs), not a boost: it gets the boost sound here, once per lap.
            if (id === 'special' && this.engine.special()) sound.playEffect('boost');
            if (id === 'bonus')
                this.pendingBonus = true;
            this.held.add(id);
        };
        renderTouchControls(this.inputs, derapageButtons, (id, held) => { action(id.replace('derapage-', ''), held); });
        // Touch play: no written instruction under the thumbs; the DOM HUD replaces the canvas text.
        const mobile = matchMedia(MOBILE_PLAY);
        // The portrait header owns the only running clock.
        const placeHud = (): void => { this.touchPlay = mobile.matches; this.hudContent = ''; this.frozen=false; };
        this.inputs.on(mobile, 'change', placeHud);
        placeHud();
        const keys: Record<string, string> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Space: 'drift', ShiftLeft: 'drift', ShiftRight: 'drift', KeyC: 'special', KeyX: 'bonus', ControlLeft: 'bonus', ControlRight: 'bonus' };
        for (const type of ['keydown', 'keyup'])
            this.inputs.on(document, type, event => { const e = event as KeyboardEvent; const id = keys[e.code]; if (id) {
                if(type==='keyup') { this.held.delete(id); return; }
                if(this.session.startBlocked || (e.repeat && !this.held.has(id)) || this.session.paused || this.selecting || this.engine.status!=='playing' ||
                    nativeKeyTarget(e.target)) return;
                e.preventDefault();
                action(id, type === 'keydown');
            } });
        this.inputs.on(window, 'blur', () => { this.held.clear(); this.pointer = 0; this.thumb = null; });
        const area = document.querySelector<HTMLElement>('#game');
        if (area) {
            this.inputs.on(area,'pointerdown',event=>{
                if(this.measurement && (event as PointerEvent).pointerType==='touch') this.measurement.pending=performance.now();
            });
            // A second finger on the canvas while steering fires the bonus.
            this.inputs.on(area, 'pointerdown', event => { const e = event as PointerEvent; if (e.pointerType === 'touch' && this.thumb && e.pointerId !== this.thumb.id && e.target === this.game.canvas) { e.preventDefault(); action('bonus', true); action('bonus', false); } });
            this.inputs.on(area, 'pointerdown', event => {
                const e=event as PointerEvent;
                if(this.session.startBlocked || e.pointerType==='mouse' || this.thumb) return;
                const rect=this.game.canvas.getBoundingClientRect();
                if(!acceptsThumb(e.target===this.game.canvas,e.clientY,rect.top,rect.height,this.active3d || this.cameraFixed)) return;
                e.preventDefault();
                area.setPointerCapture(e.pointerId);
                this.thumb = beginThumb(e.pointerId,e.clientX,e.clientY);
                this.pointer = 0;
                action('steering', true);
            });
            this.inputs.on(area, 'pointermove', event => { const e = event as PointerEvent; if (e.pointerId === this.thumb?.id) { moveThumb(this.thumb,e.clientX,e.clientY); this.pointer = analogSteer(this.thumb.dx); } if (!this.session.startBlocked && e.pointerType === 'mouse' && this.mouseEnabled) {
                const r = area.getBoundingClientRect();
                this.pointer = Math.max(-1, Math.min(1, 2 * (e.clientX - r.left) / r.width - 1));
            } });
            for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
                this.inputs.on(area, type, event => { if ((event as PointerEvent).pointerType === 'mouse') this.pointer = 0; if ((event as PointerEvent).pointerId === this.thumb?.id) { this.thumb = null; this.pointer = 0; this.heading = undefined; this.engine.input({ steer: 0, mode: this.active3d || this.cameraFixed ? 'joystick' : undefined, drift: this.held.has('drift'), bonus: false }); } });
        }
        // Optional sensors are enabled by an explicit user gesture; failures are silent.
        const help = document.querySelector('#game-help');
        const keyboard = document.querySelector('#keyboard-help');
        if(keyboard) {
            const full=keyboard.textContent;
            keyboard.textContent='Flèches · Espace dérapage · X bonus · C élan · P pause';
            keyboard.setAttribute('title',full);
            this.inputs.cleanup(()=>{ keyboard.textContent=full; keyboard.removeAttribute('title'); });
        }
        for (const [label, run] of [
            ['Inclinaison (tournante)', () => { void this.enableTilt(); }],
            ['Souris (tournante)', () => { this.mouseEnabled = !this.mouseEnabled; }],
        ] as const) {
            const b = document.createElement('button');
            b.textContent = label;
            b.style.minWidth = b.style.minHeight = '48px';
            help?.append(b);
            this.inputs.on(b, 'click', run);
            this.inputs.cleanup(() => { b.remove(); });
        }
        this.inputs.on(window, 'deviceorientation', event => { const e = event as DeviceOrientationEvent; if (!this.session.startBlocked && this.tiltEnabled && e.gamma !== null)
            this.tilt = Math.max(-1, Math.min(1, e.gamma / 25)); });
        const choose = (): void => { this.frozen=false; this.selecting = !this.selecting; this.held.clear(); renderLevels(LEVELS, this.progress.save, i => { this.start(i, undefined, true); }); this.panels(); };
        for (const id of ['levels', 'result-levels', 'close-levels'])
            this.inputs.on(document.querySelector(`#${id}`), 'click', choose);
        this.inputs.on(document.querySelector('#next-level'), 'click', () => { if (this.progress.state === 'won')
            this.start(this.engine.level + 1); });
        for (const id of ['retry-level', 'replay-level', 'restart'])
            this.inputs.on(document.querySelector(`#${id}`), 'click', () => { this.resetRun(); this.recordedLaps = 0; this.newRecord = false; this.progress.retry(); this.engine.loadLevel(this.engine.level, this.engine.seed); this.manual = false; this.panels(); });
        this.game.canvas.tabIndex=-1;
        this.game.canvas.setAttribute('aria-label', this.active3d ? 'Pistouille, vue arrière' : 'Pistouille, vue de dessus');
        if (new URLSearchParams(location.search).get('test') === '1')
            window.__DERAPAGE_TEST__ = {
            ...fingerProof,
                view: () => ({ loading:this.session.startBlocked, heading:this.chase ?? this.engine.karts[0]?.angle ?? 0, preferred: this.view3d ? '3d' : 'top', active: this.active3d ? '3d' : 'top', fallback: this.cadence.fallback, fps: this.cadence.fps, elapsed: this.cadence.elapsed, cost: this.renderCost, renderer: this.groundDrawn ? 'shader' : 'graphics', groundMemory: this.ground3d?.memory() ?? 0 }),
                cadence: intervals => { this.measureCadence(intervals); this.draw(); },
                art: () => this.paint?.keys() ?? [],
                checker:()=>this.checker,
                overview: enabled => { this.overviewMode = enabled; this.manual = true; this.chase=undefined; this.draw(); },
                startMeasure:()=>{ this.measurement={intervals:[],input:[],heap:this.heap()}; },
                stopMeasure:()=>{
                    const sample=required(this.measurement), heap=this.heap();
                    this.measurement=undefined;
                    const report=frameReport(sample.intervals);
                    return {...report, smooth:report.smooth && !this.cadence.fallback, fallback:this.cadence.fallback,
                        touches:sample.input.length, inputP95:sample.input.length ? frameReport(sample.input).p95 : null,
                        heapDelta:heap===undefined || sample.heap===undefined ? null : heap-sample.heap};
                },
                performance: () => ({ frames: this.game.loop.frame, gameMs: this.engine.time }),
                fingerReceipts: receipts,
                read: () => ({ guide: this.guide, miniPlayer: this.miniPlayer, heldBonus: this.heldBonus, kartViews: [...this.kartViews], bonusViews: [...this.bonusViews], treeViews: [...this.treeViews], decorViews: [...this.decorViews], parisViews: [...this.parisViews], rampViews: [...this.rampViews], horizon: this.horizonView && { ...this.horizonView }, fingerInput: { paused: this.session.paused, drift:this.held.has('drift'), ...this.touchActions, thumb: this.thumb ? { x: this.thumb.x, y: this.thumb.y, dx: this.thumb.dx, dy: this.thumb.dy } : null }, ...this.engine.snapshot(), character: this.hero.snapshot(), drivers: [this.hero.id, ...this.rivals.map(r => r.id)] }), loadLevel: (i, seed) => { this.start(i, seed, true); }, pose: (id, x, y, angle) => { const k = this.engine.karts[id]; if (!k) throw new RangeError('Kart inconnu'); Object.assign(k, { x, y, angle, vx: 0, vy: 0 }); this.manual = true; this.chase=undefined; this.draw(); },
                advance: ms => {
                    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Temps invalide');
                    this.manual = true;
                    if(this.waitingForTrack()) return;
                    this.tick(ms);
                },
                hudText: () => this.hud?.textContent ?? '', usefulArea: () => ({x:0,y:this.hudTop*this.zoom,width:this.canvasWidth,height:this.canvasHeight-this.hudTop*this.zoom}),
                bounds: () => {
                    const canvas = this.game.canvas.getBoundingClientRect(), hud = this.hud?.getBoundingClientRect(), scale = canvas.height / 640;
                    return { hud: { x: this.left + ((hud?.x ?? canvas.x) - canvas.x) / scale, y: ((hud?.y ?? canvas.y) - canvas.y) / scale, width: (hud?.width ?? 0) / scale, height: (hud?.height ?? 0) / scale }, forward: { ...this.area, height: 330 }, map: this.map?.box ?? this.mapBox, bonus: this.heldBonus ? this.bonusBox : null };
                },
                scenario: name => {
                    if (name === 'slalom-gate' || name === 'bmx-jump') {
                        this.start(name === 'slalom-gate' ? 28 : 29, 28, true);
                        const t = this.engine.track, k = required(this.engine.karts[0]);
                        const index = name === 'slalom-gate' ? required(t.slalom[0]).index : required(t.circuit.jumps[0]);
                        const p = at(t, required(t.distances[index]) - (name === 'slalom-gate' ? 8 : .1));
                        const q = at(t, required(t.distances[index]) + 1), angle = Math.atan2(q.y - p.y, q.x - p.x);
                        Object.assign(k, p, { angle, vx: 22 * Math.cos(angle), vy: 22 * Math.sin(angle) });
                        this.overviewMode = false; this.manual = true; this.tick(0); return;
                    }
                    if (name === 'trees-boost') {
                        this.start(14, 28, true);
                        const t = this.engine.track, b = required(t.boosts[0]), k = required(this.engine.karts[0]);
                        const next = required(t.points[(b.index + 1) % t.points.length]);
                        const angle = Math.atan2(next.y - b.y, next.x - b.x);
                        // Start on the leading edge with the preceding gates already passed.
                        // Otherwise assistance returns the kart to a missed gate and cancels the boost.
                        const passed = t.gates.filter(index => index > 0 && index < b.index).length;
                        Object.assign(k, boostStrip(t, b).point(0, 0), { passed, gate: (passed + 1) % t.gates.length, angle, vx: 24 * Math.cos(angle), vy: 24 * Math.sin(angle) });
                        this.manual = true;
                        this.tick(1000 / 60);
                        return;
                    }
                    this.start(0, 28, true);
                    this.engine.frames = 6000; this.engine.time = 100000;
                    const k = required(this.engine.karts[0]), t = this.engine.track, p = at(t, t.length - 3), q = at(t, 0);
                    Object.assign(k, p, { angle: Math.atan2(q.y - p.y, q.x - p.x) - 1.45, vx: 0, vy: 0, lap: name === 'lap' ? 0 : 2, gate: 0, passed: name === 'lap' ? 11 : 35, item: 'turbo' });
                    if (name === 'danger')
                        for (const rival of this.engine.karts.slice(1)) {
                            rival.lap = 3;
                            rival.passed = 36;
                            rival.finishMs = 99000 + rival.id;
                        }
                    this.manual = true;
                    this.tick(0);
                },
            };
        this.panels();
        this.draw();
    }
    private async enableTilt(): Promise<void> {
        try {
            const sensor = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
                requestPermission?: () => Promise<string>;
            };
            if (sensor.requestPermission && await sensor.requestPermission() !== 'granted')
                return;
            this.tiltEnabled = !this.tiltEnabled;
        }
        catch {
            this.tiltEnabled = false;
        }
    }
    private lastStatus?:Engine['status'];
    private frozen=false;
    private wasPaused=false;
    private padX=0;
    private padY=0;
    private padDrift=false;
    private padButtons=0;
    private padConnected=false;
    private chase?:number;
    private pollPad(): void {
        let pads: (Gamepad | null)[] | undefined;
        try { pads=(window.navigator as Partial<Navigator> | undefined)?.getGamepads?.(); }
        catch { this.padConnected=false; }
        let pad:Gamepad | undefined;
        if(pads) for(const candidate of pads) if(candidate?.connected && candidate.mapping==='standard') { pad=candidate; break; }
        this.padConnected=Boolean(pad);
        const x=pad?.axes[0] ?? 0, y=pad?.axes[1] ?? 0;
        const r=Math.hypot(x,y), gain=r>.18 ? Math.min(1,(r-.18)/.82)/r : 0;
        this.padX=x*gain; this.padY=y*gain;
        const buttons=Number(pad?.buttons[9]?.pressed===true) | Number(pad?.buttons[1]?.pressed===true)*2 | Number(pad?.buttons[2]?.pressed===true)*4;
        const pressed=buttons & ~this.padButtons;
        this.padButtons=buttons;
        this.padDrift=pad?.buttons[0]?.pressed===true;
        if(this.session.startBlocked || this.selecting || this.engine.status!=='playing') return;
        if(pressed & 1) {
            if(this.session.menuOpen) document.querySelector<HTMLButtonElement>('#pause')?.click();
            else this.session.send('toggle');
        }
        if(this.session.paused) return;
        if(pressed & 2) this.pendingBonus=true;
        if(pressed & 4) this.engine.special();
    }
    private unchanged():boolean {
        return this.frozen && this.lastStatus===this.engine.status && this.canvasWidth===(this.game.canvas.width || 360) && this.canvasHeight===(this.game.canvas.height || 640);
    }
    private waitingForTrack():boolean {
        if(this.redrawOnWake) {
            this.redrawOnWake=false;
            this.draw();
        }
        if(this.wantsMeadow && !this.currentArt && typeof Image!=='undefined') this.updateArt();
        return this.session.startBlocked;
    }
    updatePaused(): void {
        if(this.waitingForTrack()) return;
        this.previousFrame=undefined;
        if(this.padConnected) this.pollPad();
        if(this.session.paused && (!this.wasPaused || !this.unchanged())) this.tick(0);
    }
    update(time: number): void {
        if(this.waitingForTrack()) return;
        if((this.engine.status!=='playing' || this.selecting || this.manual) && this.unchanged() && !this.wasPaused) return;
        this.pollPad();
        if(this.session.paused) return;
        // Phaser's smoothed delta discards long frames. Use its raw timestamp,
        // cap hidden-tab gaps, and leave fixed stepping to the engine.
        const elapsed = this.previousFrame === undefined ? 0 : Math.max(0, time - this.previousFrame);
        this.previousFrame = time;
        const delta = Math.min(250, elapsed);
        this.sceneTime = time;
        if (this.active3d && !this.manual && !this.selecting && this.engine.status === 'playing') {
            this.measureCadence([elapsed]);
        }
        this.tick(this.manual ? 0 : delta);
        // Opt-in raw scene intervals and touch receipt to first submitted frame (not display latency).
        const sample=this.measurement;
        if(sample && !this.manual && !this.selecting) {
            if(elapsed>0) sample.intervals.push(elapsed);
            if(sample.pending!==undefined) { sample.input.push(performance.now()-sample.pending); sample.pending=undefined; }
        }
    }
    private tick(ms: number): void {
        if(this.waitingForTrack()) return;
        if (this.selecting || this.session.paused) { this.held.clear(); this.pointer = 0; this.thumb = null; this.pendingBonus = false; }
        if (!this.selecting && !this.session.paused) {
            const k = required(this.engine.karts[0]), hits = k.hits, boost = k.boostMs;
            const dx = Number(this.held.has('right')) - Number(this.held.has('left'));
            const dy = Number(this.held.has('down')) - Number(this.held.has('up'));
            this.heading = dx || dy ? Math.atan2(dy, dx) : thumbDirection(this.thumb) ?? (this.padX || this.padY ? Math.atan2(this.padY,this.padX) : undefined);
            if (this.active3d) this.heading = screenHeading(this.heading, this.chase ?? k.angle);
            this.engine.input({ mode: this.active3d || this.cameraFixed ? 'joystick' : undefined, heading: this.heading, assist: this.assistance, steer: Number(this.held.has('right')) - Number(this.held.has('left')) + this.pointer + this.padX + (this.tiltEnabled ? this.tilt : 0), drift: this.padDrift || this.held.has('drift'), bonus: this.pendingBonus });
            this.pendingBonus = false;
            // The camera follows each simulated pose, even when a render spans several steps.
            if (this.active3d && ms > 0 && ms <= 3_600_000) {
                // Finish any partial step first. Subtract the whole duration once,
                // as Engine.step does, to preserve its exact fractional remainder.
                const total = this.engine.remainder + ms;
                const count = Math.floor(total / FIXED_MS);
                const tail = count ? total - count * FIXED_MS : ms;
                for (let i = 0; i <= count && this.engine.status === 'playing'; i++) {
                    const delta = i < count ? FIXED_MS - this.engine.remainder : tail;
                    if (delta <= 0) break;
                    const before = this.engine.frames;
                    this.engine.step(delta);
                    // Only the engine decides whether a nearly complete tail ticks.
                    if (this.engine.frames !== before)
                        this.chase = chaseAngle(this.engine.track, k, this.chase ?? k.angle, FIXED_MS);
                }
            } else this.engine.step(ms);
            if (k.hits > hits) {
                sound.playEffect('life');
                sound.playEffect('impact'); this.hero.impact = 350;
            }
            if (k.boostMs > boost)
                sound.playEffect('boost');
            const surface = nearest(this.engine.track, k);
            const onGrass = !this.engine.track.circuit.theme.urban && surface.distance > required(this.engine.track.widths[surface.index]) / 2;
            if (ms > 0 && this.engine.frames - this.soundFrame > 18) {
                sound.playEffect(onGrass ? 'grass' : k.driftMs > 0 ? 'drift' : 'engine');
                this.soundFrame = this.engine.frames;
            }
            if ((k.driftMs > 0 || onGrass) && ms > 0) {
                this.traces.push({ x: k.x, y: k.y, angle:k.angle });
                if (this.traces.length > 60)
                    this.traces.shift();
            }
        }
        while (this.recordedLaps < this.engine.lapTimesMs.length) {
            this.lapCrossedAt = this.sceneTime;
            this.newRecord = recordCircuitLap(browserStorage(), this.progress.save, this.engine.level, required(this.engine.lapTimesMs[this.recordedLaps]));
            this.recordedLaps++;
        }
        if (this.engine.status !== 'playing' && this.progress.state === 'playing') {
            this.progress.finish(this.engine.status, this.engine.score);
            writeSave(browserStorage(), this.progress.save, 'derapage');
            sound.playEffect(this.engine.status);
        }
        this.hero.advance(ms, this.session.paused || this.selecting, this.engine.status, (this.engine.karts[0]?.specialMs ?? 0) > 0);
        for (const [i, actor] of this.rivals.entries()) {
            const k = this.engine.karts[i + 1];
            if (k) {
                actor.impact = (k.railHitMs ?? 0) > 0 ? 180 : actor.impact;
                if(this.painted && k.hits>(this.previousHits[i] ?? 0)) actor.impact=350;
                this.previousHits[i]=k.hits;
                actor.advance(ms, this.session.paused || this.selecting, k.finishMs !== null ? 'won' : 'playing', (k.specialMs ?? 0) > 0);
            }
        }
        this.lastStatus=this.engine.status;
        this.wasPaused=this.session.paused;
        this.frozen=this.manual || this.wasPaused || this.selecting || this.engine.status!=='playing';
        if(this.engine.status!=='playing') this.panels();
        this.draw();
    }
    private draw(): void {
        const g = this.graphics, background = this.background;
        if (!g || !background)
            return;
        if ((this.game.canvas.width || 360)!==this.canvasWidth || (this.game.canvas.height || 640)!==this.canvasHeight) {
            this.canvasWidth=this.game.canvas.width || 360; this.canvasHeight=this.game.canvas.height || 640;
            this.resizeView();
        }
        if(this.thumb) this.canvasRect ??= this.game.canvas.getBoundingClientRect();
        const left=this.left, width=this.width;
        const e = this.engine.snapshot(false), p = required(e.karts[0]), t = e.track, angle = this.cameraFixed ? 0 : -p.angle - Math.PI / 2;
        const meadow=this.updateArt();
        if(this.loadingArt && !meadow) return;
        if(this.layoutTrack!==t || this.mapWidth!==width || this.map?.box.width!==this.mapBox.width || this.map.box.x!==this.mapBox.x) {
            this.layoutTrack=t; this.mapWidth=width;
            this.map=raceMap(t,width,this.mapBox,this.landscape && !meadow,Boolean(meadow));
        }
        const {cx,cy,fit,mini,points}=required(this.map);
        // Preserve road and tyre detail on shallow screens. The camera still scales both axes equally.
        const scale = this.overviewMode ? fit : 5*Math.min(3,Math.max(1,this.dpr/this.zoom));
        const project = (x: number, y: number) => this.overviewMode ? { x:180+(x-cx)*fit, y:360+(y-cy)*fit } : ({ x: 180 + ((x - p.x) * Math.cos(angle) - (y - p.y) * Math.sin(angle)) * scale, y: (this.cameraFixed ? 368 : 466) + ((x - p.x) * Math.sin(angle) + (y - p.y) * Math.cos(angle)) * scale });
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        meadow?.begin(this.zoom,e.frames,reduced);
        g.clear();
        background.clear();
        this.road?.hide();
        this.ground3d?.hide();
        this.groundDrawn = false;
        this.paint?.begin(); this.treePaint?.begin(); this.decorPaint?.begin(); this.parisPaint?.begin(); this.rampPaint?.begin();
        for (let i = 0; i < this.kartImageCount; i++) this.kartImages[i]?.setVisible(false);
        this.kartImageCount = 0; this.kartViews = []; this.bonusViews = []; this.treeViews = []; this.decorViews = []; this.parisViews = []; this.rampViews = [];
        for (const image of this.skyImages ?? []) image.setVisible(false);
        this.horizonView = null;
        const treesReady = this.drawnTreesReady, decorReady = this.drawnDecorReady, parisReady = this.drawnParisReady, rampReady = !meadow && this.drawnRampReady;
        for (let i=0;i<this.propCount;i++) this.props3d[i]?.clear().setVisible(false);
        this.propCount = 0;
        this.hud3d?.clear();
        let propIndex = 0;
        const layer=(depth:number): Phaser.GameObjects.Graphics => {
            const prop=this.props3d[propIndex] ?? this.add.graphics();
            this.props3d[propIndex++]=prop;
            this.propCount=propIndex;
            return prop.setDepth(depth).setVisible(true);
        };
        if (this.active3d) {
            const camera={x:p.x,y:p.y,angle:this.chase ?? p.angle};
            const edge=nearest(t,p);
            const dusty=(Boolean(meadow) || !reduced) && !t.circuit.theme.urban && !p.jumpMs && edge.distance>(t.widths[edge.index] ?? 16)/2 && Math.hypot(p.vx,p.vy)>2;
            this.groundDrawn = this.drawGround(t, camera, left, width);
            if(meadow) this.horizonView=meadow.sky(width,camera.angle,layer(1.4));
            const skyDrawn = Boolean(meadow) || this.drawSky(t, reduced ? 0 : camera.angle);
            if(meadow && this.groundDrawn) {
                // Feather the panorama into this kit's ground haze.
                const grass=meadow.grass;
                layer(1.55).fillGradientStyle(grass,grass,grass,grass,0,0,1,1).fillRect(left,HORIZON-10,width,11);
            }
            setCameraHeight(meadow ? MEADOW_HEIGHT : this.groundDrawn ? CAMERA_HEIGHT.shader : CAMERA_HEIGHT.graphics);
            this.renderCost = draw3d(g,e,(id,x,y,size,rotation,depth) => {
                const driver = id === 0 ? this.hero : this.rivals[id-1];
                const k = e.karts[id];
                if(meadow) {
                    if(driver && k) {
                        const yaw=id===0 ? chaseYaw(k,e.controls) : rotation;
                        const pose=meadow.kart(k,driver.id,yaw,camera,playerScale(this.canvasWidth,this.canvasHeight,this.dpr,meadow.driverHeight),depth,Boolean(driver.impact),id===0 && dusty);
                        if(pose) this.kartViews.push(driver.id+'_'+pose);
                    }
                    return;
                }
                const view = id === 0 && k ? (this.playerView = chaseView(k, e.controls, this.playerView)) : kartView(rotation);
                this.reaction(driver,x,y-size*1.14,Math.min(58,size*.8),depth);
                if(k) {
                    const radius=size*.38;
                    if(k.jumpHeight) {
                        const shadow=layer(depth-.1);
                        shadow.fillStyle(0x101522,.55); shadow.fillEllipse(x,y+k.jumpHeight*220/(182-depth),size,radius*.6);
                    }
                    if(id===0 && dusty) {
                        const dirt=layer(depth-.2);
                        for(let i=0;i<8;i++) {
                            const phase=(e.frames/24+i/8)%1;
                            dirt.fillStyle(0xc2b477,1-phase);
                            dirt.fillCircle(x+(i%2 ? 1 : -1)*radius*(.75+phase),y+phase*radius,radius*(.1+phase*.28));
                        }
                    }
                    if(k.shield || k.driftMs || k.boostMs || k.specialMs || k.railHitMs || k.landingMs || driver?.impact) {
                        const fx=layer(depth+.1);
                        fx.save(); fx.translateCanvas(x,y-radius*.25);
                        kartEffects(fx,k,radius/8,reduced,Boolean(driver?.impact),e.frames);
                        fx.restore();
                    }
                }
                if (this.drawnKart(kartSprite(driver?.id, view), x, y, size*.92, 0, depth)) return;
                const art = driver && this.rearTextures.get(`${driver.id}-${driver.expression}`);
                if (art) this.paint?.draw(art,x,y-size/2,size,rotation,1,depth);
            }, layer, (item,a,depth) => {
                if(meadow) { this.decorViews.push(meadow.prop(item,a,depth)); return; }
                if (decorReady && isDecor(item.kind)) {
                    // David's prop, its view chosen by the angle between the camera ray and the object (Z47), anchored at its foot.
                    const ray = Math.atan2(item.y - (p.y - Math.sin(camera.angle) * BEHIND), item.x - (p.x - Math.cos(camera.angle) * BEHIND));
                    const panel = decorPanel(item, ray), s = DECOR_SPRITES[panel.key], height = panel.height * a.scale;
                    this.drawnProp(panel.key, a.x, a.y - height / 2, height * s.w / s.h, height, 0, depth);
                    return;
                }
                if (parisReady && isParis(item.kind)) {
                    // The Paris props face the camera like the trees, anchored at their foot.
                    const panel = parisPanel(item), s = PARIS_SPRITES[panel.key], height = panel.height * a.scale;
                    this.drawnParis(panel.key, a.x, a.y - height / 2, height * s.w / s.h, height, 0, depth);
                    return;
                }
                const size=item.radius*2*a.scale;
                const texture=this.sceneryTextures.get(item.kind);
                if(texture) this.paint?.draw(texture,a.x,a.y-size/2,size,0,1,depth);
            }, (kind,x,y,size,depth) => {
                if(!meadow) return this.drawnBonus(pickupPanel(kind,size),x,y-size/2,size,depth);
                this.bonusViews.push(meadow.pickup(kind,x,y,size,depth));
                return true;
            }, !treesReady && !meadow ? undefined : (tree,kind,a,depth) => {
                if(meadow) {
                    this.treeViews.push(meadow.obstacle(tree,a,depth));
                    return true;
                }
                // David's side view, facing the camera, about 3.5 kart heights tall (Z46).
                const essence = treeEssence(t, tree, kind === 'fir' ? 'fir' : 'tree');
                if (!essence) return false;
                const height = treeHeight(tree) * a.scale;
                this.drawnTree(treePanel(essence, height), a.x, a.y, height, 0, depth, false);
                return true;
            }, skyDrawn, rampReady ? RAMP_GROUND : undefined,width,camera.angle,this.hudTop,this.groundDrawn,Boolean(meadow),meadow?.palette);
            if(meadow && this.groundDrawn) for(const pad of t.boosts) {
                const q=projectPoint(pad,camera);
                if(q && q.y<=640 && q.x>=left && q.x<=left+width) this.rampViews.push('acceleration');
            }
            meadow?.arch(t.finishLine,camera);
            meadow?.speed(width,p);
            if(!reduced) for(const mark of this.traces) {
                if(meadow) {
                    // Store both contacts in world space once, while this pose is current.
                    if(!mark.wheels && mark.x===p.x && mark.y===p.y) mark.wheels=meadow.wheelContacts;
                    for(const point of mark.wheels ?? []) meadow.trackMark(point,mark.angle,camera);
                    continue;
                }
                for(const side of [-.8,.8]) {
                    const q=projectPoint({x:mark.x-Math.sin(mark.angle)*side,y:mark.y+Math.cos(mark.angle)*side},camera);
                    if(!q || q.y>640) continue;
                    g.fillStyle(0x1a2530,.6); g.fillEllipse(q.x,q.y,.22*q.scale,.6*q.scale);
                }
            }
            // David's boost ramps on the ground (Z48), under every standing sprite: each tile in four quarters along the
            // road, each quarter laid on its own projected stretch of ground, so the perspective holds (the far quarter
            // smaller). A quarter partly behind the camera is not drawn: the steel ground of the strip shows there.
            if (rampReady) for (const b of t.boosts) for (const tile of rampTiles(boostStrip(t, b))) {
                for (let i = 0; i < 4; i++) {
                    const u1 = tile.length / 2 - i * tile.length / 4, u0 = u1 - tile.length / 4, m = (u0 + u1) / 2;
                    const ground = (u: number, v: number) => projectPoint({ x: tile.center.x + tile.along.x * u + tile.across.x * v, y: tile.center.y + tile.along.y * u + tile.across.y * v }, camera);
                    const l = ground(m, -tile.width / 2), r = ground(m, tile.width / 2), n = ground(u0, 0), f = ground(u1, 0);
                    if (!l || !r || !n || !f) continue;
                    this.drawnRamp(DerapageScene.QUARTERS[i] ?? 'rampe_0', (n.x + f.x) / 2, (n.y + f.y) / 2, Math.hypot(r.x - l.x, r.y - l.y), Math.hypot(n.x - f.x, n.y - f.y), Math.atan2(r.y - l.y, r.x - l.x), 1.6);
                }
            }
        } else {
        background.fillStyle(t.circuit.theme.ground);
        background.fillRect(left, this.hudTop, width, 640-this.hudTop);
        // Clip geometry to the useful rectangle so the reserved HUD never hides the road ahead.
        const line = (a: {
            x: number;
            y: number;
        }, b: {
            x: number;
            y: number;
        }, width: number, color: number) => {
            if (Math.max(a.y, b.y) < this.hudTop || Math.min(a.y, b.y) > 640 || Math.max(a.x, b.x) < left || Math.min(a.x, b.x) > 360-left)
                return;
            g.lineStyle(width, color);
            g.lineBetween(a.x, a.y, b.x, b.y);
            if (width > 2) {
                g.fillStyle(color);
                g.fillCircle(a.x,a.y,width/2); g.fillCircle(b.x,b.y,width/2);
            }
        };
        if (t.circuit.plaza) {
            const plaza = [[-28,-18],[22,-18],[22,15],[-28,15]].map(([x,y])=>project(required(x),required(y)));
            background.fillStyle(0xb6aa91); background.fillPoints(plaza,true);
            for (const q of [{ x:-50,y:-5 },{ x:53,y:15 }]) {
                const a=project(q.x,q.y);
                background.fillStyle(t.circuit.theme.border); background.fillCircle(a.x,a.y,7*scale);
                background.fillStyle(t.circuit.theme.ground); background.fillCircle(a.x,a.y,5*scale);
            }
        }
        const artTime = reduced ? 0 : this.sceneTime;
        kartLandscape(background,t,project,scale,artTime,false,left);
        this.road?.draw(t,project,scale,this.overviewMode ? 0 : angle,treesReady,decorReady,parisReady,
            this.overviewMode ? undefined : { left, top: this.hudTop, scale });
        // David's trees seen from above, turning with the map; the road layer is then baked without its vector trees.
        if (treesReady) for (const tree of drawnTrees(t)) {
            const key = treeTop(tree.essence);
            if (!key || tree.hiddenFromAbove) continue;
            const a = project(tree.x, tree.y), size = treeCrown(tree) * scale;
            if (!inView([a], size,left,this.hudTop)) continue;
            this.drawnTree(key, a.x, a.y, size, this.overviewMode ? 0 : angle, 1, true);
        }
        // David's props seen from above, lying along the road and turning with the map (Z47).
        if (decorReady) for (const item of drawnDecor(t)) {
            const top = decorTop(item), a = project(item.x, item.y);
            if (!inView([a], top.width * scale,left,this.hudTop)) continue;
            this.drawnProp(top.key, a.x, a.y, top.width * scale, top.height * scale, top.rotation + (this.overviewMode ? 0 : angle), 1);
        }
        // The Paris props seen from above: the roof along the road, the lamp and the column round.
        if (parisReady && !this.road?.parisOnGround) for (const item of fallbackScenery(t)) {
            if (!isParis(item.kind)) continue;
            const top = parisTop(item), a = project(item.x, item.y);
            if (!inView([a], top.width * scale,left,this.hudTop)) continue;
            this.drawnParis(top.key, a.x, a.y, top.width * scale, top.height * scale, top.rotation + (this.overviewMode ? 0 : angle), 1);
        }
        kartRoadArt(g,t,project,scale,artTime,false,left);
        for (const edge of t.bermEdges) line(project(edge.a.x,edge.a.y),project(edge.b.x,edge.b.y),2*scale,0xe4c99a);
        for (const [i, gate] of t.slalom.entries()) {
            const passed=p.slalomPassed?.[i] === p.lap, missed=p.slalomMissed?.[i] === p.lap;
            const color=missed ? (!reduced && Math.floor(e.frames/10)%2 ? 0xffb7b7 : 0xe64049) : passed ? 0x49e087 : i%2 ? 0x3285e8 : 0xe64049;
            const tops=[-1,1].map(side => {
                const a=project(gate.x+gate.nx*gate.half*side,gate.y+gate.ny*gate.half*side);
                const top={ x:a.x,y:a.y-Math.max(9,7*scale) };
                line(a,top,Math.max(2,.7*scale),color);
                return top;
            });
            const first=required(tops[0]), last=required(tops[1]);
            gateMark(g,(first.x+last.x)/2,(first.y+last.y)/2,missed,passed);
        }
        for (const b of t.boosts) {
            const strip=boostStrip(t,b);
            const polygon=strip.corners.map(q=>project(q.x,q.y));
            if (!inView(polygon,0,left,this.hudTop)) continue;
            // David's ramps (Z48) once their chunk is loaded: tiles across the strip, its exact footprint, turning with the map.
            if (rampReady) {
                for (const tile of rampTiles(strip)) {
                    const a=project(tile.center.x,tile.center.y);
                    this.drawnRamp('rampe',a.x,a.y,tile.width*scale,tile.length*scale,Math.atan2(tile.across.y,tile.across.x)+(this.overviewMode ? 0 : angle),1);
                }
                continue;
            }
            const center=project(b.x,b.y);
            g.fillStyle(0x168e78); g.fillCircle(center.x,center.y,b.radius*scale);
            // Chevrons travel along the strip, clipped to its exact footprint.
            const phase=(artTime/500)%1;
            for (let row=0;row<3;row++) {
                const u=(row+phase)*strip.length/3;
                const points=[strip.point(u, -strip.half),strip.point(Math.min(strip.length,u+.7),0),strip.point(u,strip.half),strip.point(Math.max(0,u-.35),strip.half),strip.point(Math.min(strip.length,Math.max(0,u+.35)),0),strip.point(Math.max(0,u-.35),-strip.half)];
                g.fillStyle(0xb5ffe4); g.fillPoints(points.map(q=>project(q.x,q.y)),true);
            }
        }
        for (const tree of t.trees) {
            const a = project(tree.x, tree.y);
            if (!inView([a], (tree.radius*2+8)*scale,left,this.hudTop)) continue;
            if (t.circuit.theme.kart) {
                if (t.circuit.theme.kart === 'volcano' && a.y > 110 && a.y < 620) kartTree(g,t.circuit.theme.kart,a,tree.radius,scale,artTime);
                continue;
            }
            // Ordinary roadside objects are owned by the cached road layer.

        }
        for (const section of t.circuit.tunnel) {
            const index = Math.floor(section * 96/t.circuit.controls.length);
            if (t.circuit.theme.kart === 'autumn') for (const end of [index,(index+7)%96]) {
                const q=required(t.points[end]),n=this.normalAt(t,end),half=required(t.widths[end])/2;
                const a=project(q.x+n.nx*half,q.y+n.ny*half),b=project(q.x-n.nx*half,q.y-n.ny*half);
                const topA={x:a.x,y:a.y-4*scale},topB={x:b.x,y:b.y-4*scale};
                line(a,topA,1.2*scale,0xd69d58); line(b,topB,1.2*scale,0xd69d58);
                line(topA,topB,2*scale,0x9d693d);
            }
        }
        const finishA = t.finishLine.a, finishB = t.finishLine.b;
        const fx = finishB.x-finishA.x, fy = finishB.y-finishA.y, fw = Math.hypot(fx,fy);
        const tx = -fy/fw, ty = fx/fw;
        // Two checker rows span exactly the exposed gate segment.
        for (let row=0;row<2;row++) for (let cell=0;cell<12;cell++) {
            const polygon = [[cell/12,row-1],[(cell+1)/12,row-1],[(cell+1)/12,row],[cell/12,row]].map(([u,v])=>project(finishA.x+fx*required(u)+tx*required(v),finishA.y+fy*required(u)+ty*required(v)));
            g.fillStyle((row+cell)%2 ? 0xffffff : 0x080b10);
            g.fillPoints(polygon,true);
        }
        const postA=project(finishA.x,finishA.y), postB=project(finishB.x,finishB.y);
        const postHeight=Math.max(24,8*scale);
        const topA={x:postA.x,y:postA.y-postHeight}, topB={x:postB.x,y:postB.y-postHeight};
        line(postA,topA,Math.max(3,scale*.7),0xf4e6b1); line(postB,topB,Math.max(3,scale*.7),0xf4e6b1);
        for (let row=0;row<2;row++) for (let cell=0;cell<12;cell++) {
            const points=[[cell/12,row*4],[(cell+1)/12,row*4],[(cell+1)/12,(row+1)*4],[cell/12,(row+1)*4]].map(([u,v])=>({x:topA.x+(topB.x-topA.x)*required(u),y:topA.y+(topB.y-topA.y)*required(u)+required(v)}));
            g.fillStyle((row+cell)%2 ? 0xffffff : 0x080b10); g.fillPoints(points,true);
        }
        if (!reduced && e.timing.lapTimesMs.length && this.sceneTime-this.lapCrossedAt<200) { g.fillStyle(0xffffff,.35*(1-(this.sceneTime-this.lapCrossedAt)/200)); g.fillRect(left,this.hudTop,width,640-this.hudTop); }
        if (t.circuit.theme.urban) {
            const left=project(finishA.x-fx/fw*4+tx*5,finishA.y-fy/fw*4+ty*5);
            const right=project(finishB.x+fx/fw*4+tx*5,finishB.y+fy/fw*4+ty*5);
            line(left,right,3,t.circuit.theme.border);
            g.fillStyle(0xf7f3e3); g.fillCircle(left.x,left.y,3); g.fillCircle(right.x,right.y,3);
        }
        for (const kart of e.karts) {
            const q = gridSlot(t, kart.id), dx = Math.sin(q.angle)*3.3, dy = Math.cos(q.angle)*3.3;
            const back = { x:q.x-1.3*dy, y:q.y-1.3*dx };
            const a = project(back.x-dx,back.y+dy), b = project(back.x+dx,back.y-dy);
            line(a,b,2,0xffffff);
            line(a,project(back.x-dx+dy,back.y+dy+dx),2,0xffffff);
            line(b,project(back.x+dx+dy,back.y-dy+dx),2,0xffffff);
        }
        if(!reduced) for (const mark of this.traces) {
            const a = project(mark.x, mark.y);
            if (a.y > 100 && a.y < 635) {
                g.fillStyle(0x1a2530);
                const r=mark.angle+angle;
                for(const side of [-.8*scale,.8*scale]) g.fillCircle(a.x-Math.sin(r)*side,a.y+Math.cos(r)*side,1.3);
            }
        }
        for (const c of [...e.crates.filter(c => c.cooldown === 0), ...e.puddles]) {
            const a = project(c.x, c.y);
            if (a.y > 106 && a.y < 630) {
                if ('owner' in c) {
                    // The prankster cloud, seen from above; until the chunk arrives, the trap emblem of its owner.
                    if (this.drawnBonus('cloud_top', a.x, a.y, 26*scale/5, 1)) continue;
                    const owner = c.owner === 0 ? this.hero : this.rivals[c.owner - 1];
                    const kind = liveries[owner?.id ?? 'panda'].trap;
                    const key = this.emblemTextures.get(kind);
                    // A dark rim keeps the trap readable against every road surface.
                    g.fillStyle(0x181b2c); g.fillCircle(a.x, a.y, 11);
                    if (key) this.paint?.draw(key, a.x, a.y, 24);
                } else if (!this.drawnBonus('capsule_top', a.x, a.y, 20*scale/5, 1)) {
                    g.fillStyle(0xffd166); g.fillRoundedRect(a.x - 7, a.y - 7, 14, 14, 3);
                    g.lineStyle(2, 0x533946); g.strokeRoundedRect(a.x - 7, a.y - 7, 14, 14, 3);
                    g.lineBetween(a.x - 4, a.y, a.x + 4, a.y); g.lineBetween(a.x, a.y - 4, a.x, a.y + 4);
                }
            }
        }
        const grassEdge=nearest(t,p);
        if (!t.circuit.theme.urban && grassEdge.distance>required(t.widths[grassEdge.index])/2 && p.jumpMs<=0) {
            for (let i=0;i<7;i++) {
                const phase=((artTime/450+i/7)%1), side=i%2 ? 1 : -1;
                const q=project(p.x-Math.cos(p.angle)*(2+phase*4)-Math.sin(p.angle)*side*phase*2,p.y-Math.sin(p.angle)*(2+phase*4)+Math.cos(p.angle)*side*phase*2);
                g.fillStyle(0xc2b477,1-phase); g.fillCircle(q.x,q.y,(.15+phase*.3)*scale);
            }
        }
        for (const k of e.karts) {
            const a = project(k.x, k.y);
            if (a.y < this.hudTop+30 || a.y > 614)
                continue;
            g.save();
            const height=k.jumpHeight ?? 0, size=scale/5;
            g.fillStyle(0x101522, height > 0 ? .8 : .4);
            g.fillEllipse(a.x+height*scale*1.4, a.y+4+height*scale*1.2, 22*size, 10*size);
            if (!reduced && (k.landingMs ?? 0) > 0) {
                g.fillStyle(0xd5bd91,.65);
                for (const side of [-1,0,1]) g.fillCircle(a.x+side*9*size,a.y+5*size,4*size);
            }
            if (!reduced && (k.railHitMs ?? 0) > 0) {
                const n=nearest(t,k), side=(k.x-n.x)*n.nx+(k.y-n.y)*n.ny > 0 ? 1 : -1;
                const impact=project(n.x+n.nx*side*(required(t.widths[n.index])/2+1.8),n.y+n.ny*side*(required(t.widths[n.index])/2+1.8));
                for (const dx of [-5,0,5]) line(impact,{ x:impact.x+dx,y:impact.y-7 },2,0xffe5a0);
            }
            g.translateCanvas(a.x, a.y - (k.jumpHeight ?? 0) * scale);
            const jumpScale=1+Math.min(.35,height/3*.35);
            g.scaleCanvas(jumpScale,jumpScale);
            g.rotateCanvas(k.angle + (this.overviewMode ? 0 : angle));
            if (size!==1) g.scaleCanvas(size,size);
            const driver = k.id === 0 ? this.hero : this.rivals[k.id - 1];
            const livery = liveries[driver?.id ?? 'panda'];
            const length=TOP_LENGTH, body=length*size*jumpScale;
            this.reaction(driver,a.x,a.y-height*scale-body*.6-14,38*size,2);
            if (driver) {
                const key = this.kartTextures.get(`${driver.id}-${driver.expression}`);
                const rotation = k.angle + (this.overviewMode ? 0 : angle) + Math.PI / 2;
                if (!this.drawnKart(kartSprite(driver.id, 'top'), a.x, a.y - height * scale, body, rotation, 1 + a.y / 640) && key) this.paint?.draw(key, a.x, a.y - height * scale, TOP_FALLBACK * size * jumpScale, rotation);
            }
            const at = (localX: number, localY: number) => {
                const r = k.angle + (this.overviewMode ? 0 : angle);
                return { x: a.x + (localX * Math.cos(r) - localY * Math.sin(r)) * size, y: a.y - height * scale + (localX * Math.sin(r) + localY * Math.cos(r)) * size };
            };
            const emblemAt = (kind: Emblem, localX: number, localY: number, diameter: number): void => {
                const key = this.emblemTextures.get(kind), q = at(localX, localY);
                if (key) this.paint?.draw(key, q.x, q.y, diameter * size, 0, 1, 2);
            };
            if(k.boostMs || k.specialMs) emblemAt(livery.boost,-length*.85,0,Math.min(23,length*.7));
            if(k.driftMs || k.shield || k.boostMs || k.specialMs || k.railHitMs || driver?.impact) {
                g.save(); g.translateCanvas(-length*.38,0); g.rotateCanvas(-Math.PI/2);
                kartEffects(g,k,length/28,reduced,Boolean(driver?.impact),e.frames);
                g.restore();
            }
            if (k.item) {
                // The same drawn icon for every mascot; the mascot's emblem until the chunk arrives.
                const q = at(0, -29);
                if (!this.drawnBonus(bonusIcon(k.item, 20 * size < 24), q.x, q.y, 20 * size, 2)) emblemAt(bonusEmblem(driver?.id ?? 'panda', k.item), 0, -29, 20);
            }
            if (k.jumpMs > 0) emblemAt(livery.motif, 0, 28, 17);
            if (k.shield) emblemAt(livery.shield, 0, -28, 19);
            g.restore();
        }
        }
        {
        const g=this.hud3d ??= this.add.graphics().setDepth(1000);
        const colors = [0xffdb70, 0xff786a, 0x67d9ec, 0xc797ff, 0x9ee278, 0xf29acd];
        const finishA=t.finishLine.a, finishB=t.finishLine.b;
        g.fillStyle(0x101827);
        const box=required(this.map).box, unit=box.width/106;
        // In 3D the map floats over the sky in a rounded, translucent panel, like the HUD's pills in the top view.
        // Landscape phones: an opaque HUD band as on the desktop, and the taller map panel below it.
        if(meadow) {
            g.fillStyle(0x141339,.88); g.fillRoundedRect(box.x,box.y,box.width,box.height,22*unit);
            g.lineStyle(2*unit,0xffbb47); g.strokeRoundedRect(box.x,box.y,box.width,box.height,22*unit);
            if(this.hero.impact || p.railHitMs) {
                g.lineStyle(6,0xff786a,.8); g.strokeRect(left+3,3,width-6,634);
            }
        }
        else if(this.landscape) { g.fillRect(left, 0, width, this.hudTop); g.fillStyle(0x101827,.72); g.fillRect(box.x,this.hudTop,box.width,Math.max(0,box.height-this.hudTop)); }
        else if(this.touchPlay && this.active3d) { g.fillStyle(0x101827,.55); g.fillRoundedRect(box.x+3*unit,3*unit,box.width-6*unit,box.height-6*unit,12*unit); }
        else if(this.touchPlay) { g.fillStyle(0x101827,.72); g.fillRect(box.x,0,box.width,box.height); }
        else g.fillRect(left, 0, width, this.hudTop);
        g.lineStyle((meadow ? 3 : 2)*unit, meadow ? 0xb9f9ff : 0x91c6ae);
        g.strokePoints(points, true);
        const fa=mini(finishA.x,finishA.y), fb=mini(finishB.x,finishB.y);
        g.lineStyle(4*unit,0x080b10); g.lineBetween(fa.x,fa.y,fb.x,fb.y);
        g.lineStyle(2*unit,0xffffff); g.lineBetween(fa.x,fa.y,fb.x,fb.y);
        // Race direction: a chevron just past the finish line, pointing along the track.
        {
            const a=mini(required(t.points[2]).x,required(t.points[2]).y), b=mini(required(t.points[4]).x,required(t.points[4]).y), d=Math.atan2(b.y-a.y,b.x-a.x);
            for (const side of [-1,1]) g.lineBetween(b.x,b.y,b.x-Math.cos(d+side*.7)*5*unit,b.y-Math.sin(d+side*.7)*5*unit);
        }
        // Rivals are small dots; the player is a larger outlined arrow showing its heading, drawn on top.
        // Same number of Graphics calls per rival as before: the per-circuit budgets stay untouched.
        for (const k of e.karts.slice(1)) {
            const m=mini(k.x,k.y);
            g.fillStyle(required(colors[k.id])); g.fillCircle(m.x,m.y,(meadow ? 3.5 : 2.5)*unit);
        }
        {
            const m=mini(p.x,p.y), point=(r:number,da:number) => ({ x:m.x+Math.cos(p.angle+da)*r*unit, y:m.y+Math.sin(p.angle+da)*r*unit });
            const tip=point(9,0), left=point(6,2.5), right=point(6,-2.5), a=point(7,0), b=point(4.5,2.5), c=point(4.5,-2.5);
            g.fillStyle(0x080b10); g.fillTriangle(tip.x,tip.y,left.x,left.y,right.x,right.y);
            g.fillStyle(required(colors[0])); g.fillTriangle(a.x,a.y,b.x,b.y,c.x,c.y);
            this.miniPlayer = { x: m.x, y: m.y, size: 7*unit };
        }
        const bonus=this.bonusBox, bonusX=meadow ? box.x-28*unit : bonus.x+bonus.width/2;
        this.heldBonus = null;
        if (p.item && meadow) {
            this.heldBonus=bonusIcon(p.item);
            if(!this.touchPlay) {
                const y=box.y+box.height/2;
                g.fillStyle(0x24324a); g.fillCircle(bonusX,y,23*unit);
                g.lineStyle(2*unit,0xffd166); g.strokeCircle(bonusX,y,23*unit);
                meadow.sprite('effets','icone-'+p.item,bonusX,y,36*unit,1001,.5,.5);
            }
        } else if (p.item) {
            const kind = bonusEmblem(this.hero.id, p.item), key = this.emblemTextures.get(kind), icon = bonusIcon(p.item);
            g.fillStyle(0x24324a); g.fillRoundedRect(bonus.x,bonus.y,bonus.width,bonus.height,10*unit);
            g.lineStyle(2*unit,0xffd166); g.strokeRoundedRect(bonus.x,bonus.y,bonus.width,bonus.height,10*unit);
            // David's icon, common to the five mascots; the mascot's emblem until the chunk arrives.
            if (this.drawnBonus(icon, bonusX, 48*unit, 36*unit, 1001)) this.heldBonus = icon;
            else { if (key) this.paint?.draw(key, bonusX, 48*unit, 36*unit, 0, 1, 1001); this.heldBonus = kind; }
        }
        this.checker=null;
        if(this.overviewMode) {
            // Draw above the karts and scenery, leaving the full frame below the HUD and map.
            const postA=project(finishA.x,finishA.y), postB=project(finishB.x,finishB.y);
            const x=Math.min(360-left-64,Math.max(left+4,(postA.x+postB.x)/2-30));
            const y=Math.min(626,Math.max(box.y+box.height+4,this.hudTop+4,(postA.y+postB.y)/2-26));
            this.checker={x:(x-left)*this.zoom,y:y*this.zoom};
            g.fillStyle(0x101827); g.fillRect(x-2,y-2,64,14);
            for(let row=0;row<2;row++) for(let cell=0;cell<12;cell++) {
                g.fillStyle((row+cell)%2 ? 0xffffff : 0x080b10); g.fillRect(x+5*cell,y+5*row,5,5);
            }
        }
        }
        // Off the road, an arrow points back to the track, a little ahead, in both views.
        const lost = nearest(t, p), lostOff = lost.distance - required(t.widths[lost.index]) / 2;
        this.guide = null;
        if (!this.overviewMode && lostOff > 3 && p.finishMs === null && p.jumpMs <= 0) {
            const g = this.active3d ? this.hud3d ??= this.add.graphics().setDepth(1000) : required(this.graphics);
            const target = at(t, lost.along + 6), world = Math.atan2(target.y - p.y, target.x - p.x);
            const a = this.active3d ? world - (this.chase ?? p.angle) - Math.PI / 2 : world + angle, kartAt = project(p.x, p.y);
            const c = this.active3d ? { x: 180, y: meadow ? Math.min(344,460-playerScale(this.canvasWidth,this.canvasHeight,this.dpr,meadow.driverHeight)*512/this.zoom) : 396 } : { x: kartAt.x + Math.cos(a) * 34, y: kartAt.y + Math.sin(a) * 34 };
            const point = (r: number, da: number) => ({ x: c.x + Math.cos(a + da) * r, y: c.y + Math.sin(a + da) * r });
            const shape = [point(22, 0), point(16, 2.3), point(7, 2.6), point(7, -2.6), point(16, -2.3)];
            g.fillStyle(0x101827, .85); g.fillCircle(c.x, c.y, 24);
            g.fillStyle(0xffd166); g.fillPoints(shape, true);
            g.lineStyle(2, 0x101827); g.strokePoints(shape, true);
            this.guide = Math.atan2(Math.sin(a), Math.cos(a));
        }
        const s = e;
        const timing = s.timing;
        const delta = timing.lastLapDeltaMs;
        const crossing = timing.lapTimesMs.length === 0 ? '' : `Écart ${delta === null ? '—' : `${delta < 0 ? '−' : '+'}${formatTime(Math.abs(delta))}`}`;
        const place=String(s.order.indexOf(0)+1), lap=String(Math.min(3,p.lap+1));
        const position=`PLACE ${place}/${String(KART_COUNT)} · TOUR ${lap}/3`;
        const notice=(p.noticeMs ?? 0)>0 ? 'Porte manquée +2,0 s' : p.finishMs!==null ? 'Arrivée !' : p.lap===2 ? 'Dernier tour !' : '';
        const cupLabel=s.cup.order.length ? `COUPE ${String(s.cup.races)}/4` : '';
        const cup=cupLabel ? `${cupLabel} · ${s.cup.order.map(id=>String(id+1)).join(' › ')}` : '';
        const announcement=`${position} · ${notice} · Bonus ${p.item ?? 'aucun'} ${this.newRecord ? 'Nouveau record !' : ''} ${e.status==='won' ? 'Victoire' : e.status==='lost' ? 'Défaite' : ''}`;
        if(this.live && this.live.textContent!==announcement) this.live.textContent=announcement;
        if(meadow && this.hud) {
            const hud=this.hud;
            const stock=p.specialLap===p.lap ? '0' : '1';
            const values=[place+(place==='1' ? 'er' : 'e'),'Tour '+lap+'/3',formatTime(timing.currentLapMs),
                crossing,notice,this.newRecord ? 'Nouveau record !' : ''];
            if(this.session.paused || e.status!=='playing') {
                const round=cupLabel ? portraitCupBadge(Math.min(4,s.cup.races+Number(e.status==='playing')),s.cup.scores[0] ?? 0,s.cup.order) : '';
                const stats='Score '+String(s.score)+' · Élan '+stock+'/1';
                const times='Meilleur tour '+formatTime(timing.bestLapMs)+' · Course '+formatTime(timing.raceMs);
                for(const summary of this.summaries)
                    summary.textContent=[e.status==='playing' ? times : '',round,summary.parentElement?.id==='game-menu' ? '' : stats].filter(Boolean).join('\n');
            }
            if(!hud.classList.contains('meadow-hud')) {
                this.hudContent='';
                hud.className='meadow-hud';
                hud.removeAttribute('style');
                hud.replaceChildren(...values.map(()=>document.createElement('span')));
                this.game.canvas.setAttribute('aria-label','Pistouille, vue arrière');
            }
            hud.style.visibility=this.session.paused || this.selecting || e.status!=='playing' ? 'hidden' : 'visible';
            values.forEach((value,i)=>{
                const span=hud.children[i] as HTMLSpanElement;
                if(span.textContent!==value) span.textContent=value;
                if(i===3) {
                    if(value) span.dataset.lapDelta='true';
                    else delete span.dataset.lapDelta;
                    span.style.color=delta===null || delta<0 ? '#80efac' : '#ff9b9b';
                }
            });
            const item=document.querySelector<HTMLElement>('#derapage-bonus');
            if(item) {
                item.dataset.count=p.item ? '1' : '0';
                item.style.setProperty('--item',p.item ? 'var(--meadow-icone-'+p.item+')' : 'none');
                item.setAttribute('aria-label','Bonus '+(p.item ?? 'vide'));
            }
            document.querySelector('#derapage-drift')?.classList.toggle('unavailable',p.jumpMs>0 || Math.hypot(p.vx,p.vy)<=9);
        } else if (this.hud) {
            const hud=this.hud;
            if(hud.classList.contains('meadow-hud')) {
                hud.className=''; hud.replaceChildren();
                const item=document.querySelector<HTMLElement>('#derapage-bonus');
                item?.removeAttribute('data-count'); item?.setAttribute('aria-label','Bonus');
            }
            const landscape=this.landscape;
            const portrait=this.touchPlay && !landscape;
            // CSS pixels: the canvas may hold several physical pixels per CSS pixel.
            const css=this.zoom/this.dpr, cssWidth=this.canvasWidth/this.dpr;
            const size=this.hudTop*css;
            // Landscape: the HUD fills the canvas top band right of the race map and of the bonus icon.
            const bonus=this.bonusBox, hudLeft=landscape ? Math.ceil((bonus.x+bonus.width-this.left)*css)+8 : 0;
            // Portrait keeps the room of the bonus icon beside the map, so the text never moves when a bonus is picked up.
            const available=portrait ? cssWidth-120*css : landscape ? cssWidth-hudLeft-4 : cssWidth-(p.item ? 160 : 110)*size/96;
            const wide=landscape || available>=650 || (!this.touchPlay && size<90);
            const short=size<80;
            const record=this.newRecord ? 'Nouveau record !' : '';
            const both=Boolean(record && notice);
            const round=Math.min(4,s.cup.races+Number(e.status==='playing'));
            // Portrait band: one column (cup line with the order) when the band is tall enough, else two columns of three lines.
            // Every portrait text keeps PORTRAIT_FONT px; six lines of it need a band of 4 + 6 × 1.05 × PORTRAIT_FONT px.
            const grid=portrait && size<4+6*1.05*PORTRAIT_FONT;
            const compactCup=portrait && cupLabel ? portraitCupBadge(round,s.cup.scores[0] ?? 0,grid ? undefined : s.cup.order) : cup;
            const stock=`ÉLAN ${p.specialLap===p.lap ? '0' : '1'}/1`;
            const lines = [`TOUR ${formatTime(timing.currentLapMs)}`,`MEILLEUR ${formatTime(timing.bestLapMs)}`,crossing,
                notice || record, compactCup,`${position} · ${stock}`,`COURSE ${formatTime(timing.raceMs)} · SCORE ${String(s.score)}`,both ? record : ''];
            const layout=[this.canvasWidth,this.canvasHeight,this.touchPlay,Boolean(p.item),this.active3d,both].join('/');
            // Portrait: the lap clock is in the top bar; best lap, race time, cup standing and lap delta stay in the band.
            if (portrait) {
                lines[0]=''; lines[5]=grid && cupLabel ? cupOrder(s.cup.order) : ''; lines[6]=`COURSE ${formatTime(timing.raceMs)}`;
            }
            const content=lines.join('|')+'|'+layout;
            hud.style.visibility=this.session.paused || this.selecting || e.status!=='playing' ? 'hidden' : 'visible';
            if(content!==this.hudContent) {
                const resized=!this.hudContent.endsWith('|'+layout);
                this.hudContent=content;
                if(resized) {
                    this.game.canvas.setAttribute('aria-label',`Pistouille : course de karts, vue ${this.active3d ? '3D' : 'de dessus'}`);
                    hud.style.position='absolute';
                    hud.style.top='0';
                    hud.style.bottom='auto';
                    hud.style.left=String(hudLeft)+'px';
                    hud.style.width=String(available)+'px'; hud.style.height=String(Math.floor(size))+'px';
                    hud.classList.toggle('wide',wide);
                    hud.classList.toggle('short',short);
                    hud.classList.toggle('touch',this.touchPlay);
                    hud.classList.toggle('grid',grid);
                }
                lines.forEach((line,i)=>{
                    let span=hud.children[i] as HTMLSpanElement | undefined;
                    if(i===7 && !span && !both) return;
                    const changed=!span || span.textContent!==line;
                    if(!span) { span=document.createElement('span'); hud.append(span); }
                    if (changed) span.textContent = line;
                    if(i===2 && crossing) {
                        span.dataset.lapDelta='true';
                        span.style.color=delta===null || delta<0 ? '#80efac' : '#ff9b9b';
                    }
                    if(resized) {
                        let font=[24,12,10,9,9,9,8][i] ?? 8;
                        if(portrait) font=PORTRAIT_FONT;
                        else if(landscape) font=i<3 ? 16 : 14;
                        else if(wide && !this.touchPlay && available<850) font=i<3 ? 15 : 12;
                        else if(wide) font=i<3 ? 18 : short ? 14 : 16;
                        span.style.fontSize=String(font)+'px';
                        const hidden=i===7 ? !both : portrait && (i===0 || (i===5 && !grid));
                        span.style.display=hidden ? 'none' : 'block';

                    }
                });
            }
        }
        if(meadow && this.touchPlay && !this.thumb && !this.session.paused && !this.selecting && e.status==='playing') {
            const unit=this.dpr/this.zoom;
            meadow.sprite('interface','joystick',left+62*unit,640-62*unit,96*unit,999,.5,.5).setAlpha(.72);
        }
        if ((this.active3d || this.cameraFixed) && this.thumb) {
            const rect = required(this.canvasRect), ratio = 640 / rect.height;
            const x = left + (this.thumb.x - rect.x) * ratio, y = (this.thumb.y - rect.y) * ratio;
            const stick=meadow ? this.hud3d ?? g : g;
            if(meadow) meadow.sprite('interface','joystick',x,y,96*ratio,999,.5,.5);
            stick.lineStyle(2, 0xffffff, .8); stick.strokeCircle(x, y, 40 * ratio);
            if(meadow && this.heading!==undefined) {
                const target=this.assistance ? assistedHeading(p,t,this.heading) : this.heading;
                const a=target-(this.chase ?? p.angle)-Math.PI/2;
                stick.lineStyle(4*ratio,0x80efac);
                stick.lineBetween(x,y,x+Math.cos(a)*52*ratio,y+Math.sin(a)*52*ratio);
            }
            stick.fillStyle(0x80efac, .9); const reach=Math.max(1,Math.hypot(this.thumb.dx,this.thumb.dy)/40); stick.fillCircle(x + this.thumb.dx / reach * ratio, y + this.thumb.dy / reach * ratio, 7);
        }
        if (!this.active3d && this.cameraFixed && this.heading !== undefined) {
            const q = project(p.x, p.y), a = this.heading;
            const x = q.x + Math.cos(a) * 42, y = q.y + Math.sin(a) * 42;
            g.lineStyle(3, 0x80efac); g.lineBetween(q.x + Math.cos(a) * 22, q.y + Math.sin(a) * 22, x, y);
            for (const side of [-1, 1]) g.lineBetween(x, y, x - Math.cos(a + side * .6) * 10, y - Math.sin(a + side * .6) * 10);
        }
        const viewButton = document.querySelector('#derapage-view');
        const viewLabel = this.cadence.fallback ? 'Vue : dessus · repli automatique' : `Vue : ${this.view3d ? '3D' : 'dessus'}`;
        if(viewButton && viewButton.textContent!==viewLabel) viewButton.textContent=viewLabel;
        this.touchHud(s.order.indexOf(0) + 1, Math.min(3, p.lap + 1), formatTime(timing.currentLapMs), p.specialLap === p.lap ? 0 : 1, p.item != null);
        const indicator = document.querySelector<HTMLElement>('#derapage-steering');
        if (indicator) { indicator.textContent = this.active3d || this.cameraFixed ? this.thumb ? `Direction ✓ ${String(Math.round(thumbIntensity(this.thumb)*100))} %` : 'Posez le pouce, puis pointez la direction' : `◀ ━ ${this.pointer.toFixed(2)} ━ ▶`; if (this.cadence.fallback) indicator.textContent = 'Vue de dessus : cadence 3D insuffisante'; indicator.setAttribute('aria-valuenow', String(this.pointer)); }
        const status = document.querySelector('#status');
        const statusText=meadow ? 'Score '+String(s.score)+' · Élan '+(p.specialLap===p.lap ? '0' : '1')+'/1' : `Score : ${String(s.score)}${cup ? ` · ${cup}` : ''}`;
        if (status && status.textContent!==statusText) status.textContent=statusText;
    }
    /** Touch play: place, lap and lap time in the DOM HUD; Élan stock and a held bonus on their icons. */
    private touchHud(place: number, lap: number, time: string, elan: number, bonus: boolean): void {
        setHud('left', [{ icon: 'P', value: `${String(place)}/${String(KART_COUNT)}`, label: 'Place' }]);
        setHud('center', [{ value: time, label: 'Chrono' }]);
        setHud('right', [{ icon: 'T', value: `${String(lap)}/3`, label: 'Tour' }]);
        const special = document.querySelector('#derapage-special');
        if (special && special.getAttribute('data-count') !== String(elan)) special.setAttribute('data-count', String(elan));
        const item = document.querySelector('#derapage-bonus');
        if (item && item.getAttribute('aria-pressed') !== String(bonus)) item.setAttribute('aria-pressed', String(bonus));
    }
}

// Local origin between the rear wheels, exhaust down the screen.
function kartEffects(g:Phaser.GameObjects.Graphics,k:Engine['karts'][number],unit:number,reduced:boolean,impact:boolean,frame:number):void {
    const pulse=reduced ? 0 : Math.sin(frame*.72);
    if(k.boostMs || k.specialMs) {
        const reach=(k.specialMs ? 13 : 18)+pulse*3;
        for(const side of [-1,1]) {
            const x=side*4*unit;
            g.fillStyle(k.specialMs ? 0x85e6ff : 0x64edbd,.9);
            g.fillTriangle(x-3*unit,0,x+3*unit,0,x*1.4,reach*unit);
            g.fillStyle(0xffdb70); g.fillTriangle(x-unit,0,x+unit,0,x,reach*.7*unit);
        }
    }
    if(k.shield) {
        g.lineStyle(Math.max(1.5,unit),0x92f4ff,.92); g.strokeCircle(0,-10*unit,17*unit);
        g.lineStyle(2,0xffffff); g.lineBetween(-9*unit,-22*unit,-5*unit,-24*unit);
    }
    if(k.driftMs>0) {
        const count=k.driftMs>=1400 ? 3 : k.driftMs>=600 ? 2 : 1;
        g.fillStyle(count===3 ? 0xff67bd : count===2 ? 0x66dcff : 0xffda84);
        for(let i=0;i<count;i++) g.fillRoundedRect(i*7-count*3.5,6*unit,5,4,1);
        if(!reduced) for(const side of [-1,1]) {
            g.fillTriangle(side*7*unit,0,side*9*unit,unit,side*(10+pulse)*unit,unit*(3*count+2*pulse));
        }
    }
    if(impact || k.railHitMs) {
        g.lineStyle(2,0xffe5a0);
        for(const side of [-1,1]) for(const i of [-1,0,1]) g.lineBetween(side*10*unit,-8*unit,side*16*unit,(i*6-8)*unit);
    }
    if(!reduced && (k.landingMs || k.driftMs)) {
        g.fillStyle(0xf3dbaf,.55);
        for(const side of [-1,1]) g.fillCircle(side*9*unit,(4+pulse)*unit,(2+pulse)*unit);
    }
}

function raceMap(t:Engine['track'],width:number,box:{x:number;y:number;width:number;height:number},landscape:boolean,painted:boolean) {
    const xs=t.points.map(q=>q.x), ys=t.points.map(q=>q.y);
    const cx=(Math.min(...xs)+Math.max(...xs))/2, cy=(Math.min(...ys)+Math.max(...ys))/2;
    const dx=Math.max(...xs)-Math.min(...xs),dy=Math.max(...ys)-Math.min(...ys);
    const fit=Math.min((width-60)/(dx+30),450/(dy+30));
    const unit=box.height/96;
    // Tall circuits need extra space in the corner to keep the route at least 60 CSS pixels wide.
    const scale=painted ? Math.min(box.width*.8/dx,box.height*.68/dy)
        : Math.max(landscape ? 61/dx : 0,Math.min(86/dx,72/dy))*unit;
    if(landscape) box.height=Math.max(box.height,dy*scale+24*unit);
    const mini=(x:number,y:number)=>({x:box.x+box.width/2+(x-cx)*scale,y:box.y+box.height/2-unit+(y-cy)*scale});
    return {box,cx,cy,fit,mini,points:t.points.map(q=>mini(q.x,q.y))};
}
