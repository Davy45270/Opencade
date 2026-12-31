import { LEAD_BOTTOM, LEAD_TOP } from './kart-sprites';
import { retireTexture } from './retire-texture';
import { CITY_KERB, fallbackScenery, harbours } from './landscape';
import { materials, surface, type Materials } from './terrain';
import { groundOf, type Ground } from './horizon-sprites';
import { roadColor } from './surface';
import { drawScenery, groundTexture } from './scenery';
import { treeEssence } from './tree-sprites';
import { isDecor } from './decor-sprites';
import { isParis } from './paris-sprites';
import { kartLandscape, kartRoadArt, kartTree } from './kart-art';
import type Phaser from 'phaser';
import { nearest } from '../../engines/derapage/track';
import { required } from '../../engines/derapage/access';
import type { Track, Vec } from '../../engines/derapage/track';
interface Graphics {
    fillStyle(color: number, alpha?: number): unknown;
    fillPoints(points: Vec[], close?: boolean): unknown;
    fillCircle(x: number, y: number, radius: number): unknown;
}
interface UrbanGraphics extends Graphics {
    lineStyle(width: number, color: number): unknown;
    lineBetween(x: number, y: number, x2: number, y2: number): unknown;
}
/** Joined capsules: road and border are separate complete passes, never alternating strokes. */
export function drawRoad(g: Graphics, t: Track, project: (x: number, y: number) => Vec, scale: number, view?: {left: number; right: number; top: number; bottom: number}): void {
    for (const border of [true, false]) for (let i=0; i<t.points.length; i++) {
        const a=required(t.points[i]), b=required(t.points[(i+1)%t.points.length]);
        const length=Math.hypot(b.x-a.x,b.y-a.y), nx=-(b.y-a.y)/length, ny=(b.x-a.x)/length;
        const half=required(t.widths[i])/2 + (border ? (t.circuit.theme.urban ? CITY_KERB : .5) : 0);
        if (view) {
            const p=project(a.x,a.y),q=project(b.x,b.y),r=half*scale;
            if(Math.max(p.x,q.x)+r<view.left || Math.min(p.x,q.x)-r>view.right || Math.max(p.y,q.y)+r<view.top || Math.min(p.y,q.y)-r>view.bottom) continue;
        }
        const corners=[{x:a.x+nx*half,y:a.y+ny*half},{x:b.x+nx*half,y:b.y+ny*half},{x:b.x-nx*half,y:b.y-ny*half},{x:a.x-nx*half,y:a.y-ny*half}];
        g.fillStyle(border ? t.circuit.theme.border : roadColor(t,i));
        g.fillPoints(corners.map(p=>project(p.x,p.y)),true);
        for (const p of [a,b]) { const q=project(p.x,p.y); g.fillCircle(q.x,q.y,half*scale); }
    }
}

/** Static rails, posts and paving joints share the road texture lifetime. */
export function drawUrban(g: UrbanGraphics, t: Track, project: (x: number, y: number) => Vec, scale: number): void {
    const normals=t.circuit.theme.urban ? t.points.map(p=>nearest(t,p)) : [];
    const line=(a: Vec,b: Vec,width: number,color: number): void => {
        g.lineStyle(width,color);g.lineBetween(a.x,a.y,b.x,b.y);
        if(width>2) {g.fillStyle(color);g.fillCircle(a.x,a.y,width/2);g.fillCircle(b.x,b.y,width/2);}
    };
    if (t.circuit.theme.urban) {
        for (let i=0;i<96;i++) {
            if (!t.walls[i]) continue;
            const q=required(t.points[i]), r=required(t.points[(i+1)%96]);
            const n=required(normals[i]), m=required(normals[(i+1)%96]);
            for (const side of [-1,1]) {
                const edge = (p: { x:number; y:number }, normal: { nx:number; ny:number }, half:number) => project(p.x+normal.nx*half*side,p.y+normal.ny*half*side);
                line(edge(q,n,required(t.widths[i])/2+.9),edge(r,m,required(t.widths[(i+1)%96])/2+.9),Math.max(2,1.8*scale),0xbec5ca);
                const a=edge(q,n,required(t.widths[i])/2+1.8), b=edge(r,m,required(t.widths[(i+1)%96])/2+1.8);
                line(a,b,Math.max(2.5,.65*scale),0xf1f5f8);
                const posts=Math.max(1,Math.ceil(Math.hypot(r.x-q.x,r.y-q.y)/3));
                for (let j=0;j<posts;j++) {
                    const x=a.x+(b.x-a.x)*j/posts, y=a.y+(b.y-a.y)*j/posts;
                    line({ x,y },{ x,y:y-Math.max(3,1.1*scale) },Math.max(1.5,.45*scale),0x647583);
                }
            }
        }
        // Short paving joints follow the road; the continuous border is the kerb/rail.
        for (let i=0;i<96;i+=2) {
            const q=required(t.points[i]), n=required(normals[i]), half=required(t.widths[i])/2-1;
            line(project(q.x+n.nx*half,q.y+n.ny*half),project(q.x-n.nx*half,q.y-n.ny*half),1,0x65717a);
        }
    }
}

/** Join straight portal edges, avoiding the round caps of a road-width stroke. */
function tunnelsAndPorts(g: Phaser.GameObjects.Graphics, t: Track, project: (x:number,y:number)=>Vec): void {
    const edge=(i:number,side:number)=>{
        const a=required(t.points[(i+95)%96]), b=required(t.points[(i+1)%96]), p=required(t.points[i%96]);
        const k=side*(required(t.widths[i%96])/2-.45)/Math.hypot(b.x-a.x,b.y-a.y);
        return project(p.x-(b.y-a.y)*k,p.y+(b.x-a.x)*k);
    };
    for(const section of t.circuit.tunnel) {
        const start=Math.floor(section*96/t.circuit.controls.length);
        for(let i=start;i<start+7;i++) {
            g.fillStyle(0x19212d,.78);
            g.fillPoints([edge(i,-1),edge(i,1),edge(i+1,1),edge(i+1,-1)],true);
            for(const side of [-1,1]) {
                const p=edge(i,side);
                g.fillStyle(0xffda73);g.fillCircle(p.x,p.y,2);
            }
        }
        for(const i of [start,start+7]) {
            const a=edge(i,-1),b=edge(i,1);
            g.lineStyle(3,0x93a4ae);g.lineBetween(a.x,a.y,b.x,b.y);
        }
    }
    for(const port of harbours(t)) {
        const p=project(port.x,port.y);
        g.fillStyle(0xe8d8af);g.fillRoundedRect(p.x-32,p.y-22,64,44,8);
        g.fillStyle(0x246b94);g.fillRoundedRect(p.x-29,p.y-19,58,38,6);
        for(const dx of [-16,14]) {
            g.fillStyle(0xcc8b4e);g.fillRect(p.x+dx,p.y-20,5,21);
            g.fillStyle(0xffffff);g.fillEllipse(p.x+dx-5,p.y-1,6,16);
            g.fillStyle(0x70cef2);g.fillRect(p.x+dx-8,p.y+10,8,1);
        }
    }
}

/** World rectangle of the static road layer (top left, and its size in pixels at the top-view scale 5). */
export function roadBounds(t: Track, padding = 32): { left: number; top: number; width: number; height: number } {
    const margin = Math.max(padding, Math.max(...t.widths) / 2 + 20);
    const left = Math.min(...t.points.map(p => p.x)) - margin;
    const top = Math.min(...t.points.map(p => p.y)) - margin;
    const width = Math.ceil((Math.max(...t.points.map(p => p.x)) + margin - left) * 5);
    const height = Math.ceil((Math.max(...t.points.map(p => p.y)) + margin - top) * 5);
    return { left, top, width, height };
}
/** Play area of the top view, in scene units: from x `left` to 360 - left and from y `top` to 640, at `scale`. */
export interface PlayView { left: number; top: number; scale: number }
/**
 * World padding of the static road layer: its own (80 textured, 32 procedural), or more when the play area reaches
 * farther from the camera. The camera sits on the player at (180, 200 to 460), or at (180, 466) turning with the kart, when it
 * can show the farthest corner in any direction. Both cases are covered, so switching the camera reuses the layer.
 * Outside the layer only the flat ground colour is drawn, which read as an empty band on the wide desktop view.
 */
export function layerPadding(view: PlayView, textured: boolean): number {
    const across = 180 - view.left;
    const fixed = Math.max(across, LEAD_BOTTOM - view.top, 640 - LEAD_TOP), turning = Math.hypot(across, Math.max(466 - view.top, 640 - 466));
    return Math.max(textured ? 80 : 32, Math.ceil(Math.max(fixed, turning) / view.scale) + 1);
}
/** The static road layer at the top-view scale 5, world (left, top) at the origin: ground texture,
 * landscape, road, rails, road art, trees and roadside props. Shared by the scene and the thumbnail.
 * `drawnTrees`: David's trees are drawn by the scene from above, so their vector trees are left out.
 * `drawnDecor`: likewise his barrier, crate and direction sign (Z47); `drawnParis`: the drawn Paris props. */
export function paintRoadLayer(g: Phaser.GameObjects.Graphics, t: Track, left: number, top: number, drawnTrees = false, drawnDecor = false, drawnParis = false, textured = false): void {
    const projectStatic = (x: number, y: number): Vec => ({ x: (x - left) * 5, y: (y - top) * 5 });
    if (!textured) groundTexture(g,t,projectStatic);
    kartLandscape(g,t,projectStatic,5,0,true,0,textured);
    if (!textured) drawRoad(g, t, projectStatic, 5);
    drawUrban(g, t, projectStatic, 5);
    tunnelsAndPorts(g,t,projectStatic);
    kartRoadArt(g,t,projectStatic,5,0,true);
    const theme=t.circuit.theme.kart;
    if (!textured && theme && !(drawnTrees && theme === 'autumn')) for (const tree of t.trees)
        kartTree(g,theme,projectStatic(tree.x,tree.y),tree.radius,5,0,true);
    for (const item of fallbackScenery(t)) {
        if (textured && !isDecor(item.kind) && !isParis(item.kind)) continue;
        if (drawnTrees && (item.kind === 'tree' || item.kind === 'fir') && treeEssence(t, item, item.kind)) continue;
        if (isDecor(item.kind) && drawnDecor) continue;
        if (drawnParis && isParis(item.kind)) continue;
        drawScenery(g,item,projectStatic(item.x,item.y),5);
    }
}

/** Rasterize the exact joined road once, at the normal top-view resolution.
 * A single owned texture is replaced on track changes and released on shutdown. */
export class RoadLayer {
    private track?: Track;
    private theme?: Ground;
    private loaded?: Materials;
    private baked?: Materials;
    private resolution = 1;
    private drawnTrees = false;
    private drawnDecor = false;
    private drawnParis = false;
    private image?: Phaser.GameObjects.Image;
    private left = 0;
    private top = 0;
    private readonly key = 'derapage-road';
    constructor(private readonly scene: Phaser.Scene, private readonly refresh: () => void) {}
    private padding = 0;
    private view?: PlayView;
    draw(t: Track, project: (x: number, y: number) => Vec, scale: number, rotation: number, drawnTrees = false, drawnDecor = false, drawnParis = false, view?: PlayView): void {
        const theme = groundOf(t);
        if (this.theme !== theme && typeof Image !== 'undefined') {
            this.theme = theme;
            this.loaded = undefined;
            void materials(theme).then(images => {
                if (this.theme === theme && this.track) { this.loaded = images; this.refresh(); }
            }).catch(() => { /* Keep the procedural surface offline on a cache miss. */ });
        }
        // The overview passes no play area: the layer keeps the one of the race view, so it is not baked again.
        this.view = view ?? this.view;
        const padding = this.view ? layerPadding(this.view, Boolean(this.loaded)) : this.loaded ? 80 : 32;
        if (this.loaded !== this.baked || this.track !== t || this.drawnTrees !== drawnTrees || this.drawnDecor !== drawnDecor || this.drawnParis !== drawnParis || this.padding !== padding) {
            this.destroy();
            this.drawnTrees = drawnTrees; this.drawnDecor = drawnDecor; this.drawnParis = drawnParis;
            this.baked = this.loaded;
            this.padding = padding;
            const box = roadBounds(t, padding);
            this.left = box.left; this.top = box.top;
            const g = this.scene.make.graphics({ x: 0, y: 0 });
            // Keep at least one source pixel for two physical pixels at phone
            // zoom 700/640. Low-density screens need no supersampling.
            this.resolution = this.baked ? Math.min(5/3,Math.max(1,window.devicePixelRatio*5/9)) : 1;
            const texture = this.baked && this.scene.textures.createCanvas(this.key,
                Math.ceil(box.width*this.resolution), Math.ceil(box.height*this.resolution));
            if (texture && this.baked) {
                const ctx = texture.context;
                ctx.save();
                ctx.scale(this.resolution,this.resolution);
                surface(ctx,t,(x,y) => ({x:(x-box.left)*5,y:(y-box.top)*5}),this.baked);
                this.parisOnGround=theme==='urbaine';
                ctx.restore();
                g.scaleCanvas(this.resolution,this.resolution);
                paintRoadLayer(g,t,box.left,box.top,drawnTrees,drawnDecor,true,true);
                g.generateTexture(texture.canvas);
                texture.refresh();
            } else {
                this.resolution = 1;
                this.parisOnGround=false;
                paintRoadLayer(g,t,box.left,box.top,drawnTrees,drawnDecor,drawnParis);
                g.generateTexture(this.key,box.width,box.height);
            }
            g.destroy();
            this.image = this.scene.add.image(0, 0, this.key).setOrigin(0, 0);
            this.track = t;
        }
        const origin = project(this.left, this.top);
        this.image?.setPosition(origin.x, origin.y).setScale(scale / 5 / this.resolution).setRotation(rotation).setVisible(true);
    }
    parisOnGround=false;
    hide(): void { this.image?.setVisible(false); }
    destroy(): void {
        this.image?.destroy();
        this.image = undefined;
        this.track = undefined;
        retireTexture(this.scene.textures,this.key);
    }
}

/** Conservative screen bounds; padding includes strokes and animated decoration. */
export function inView(points: Vec[], padding = 0, left = 0, top = 96): boolean {
    return Math.max(...points.map(p => p.x)) + padding >= left && Math.min(...points.map(p => p.x)) - padding <= 360-left
        && Math.max(...points.map(p => p.y)) + padding >= top && Math.min(...points.map(p => p.y)) - padding <= 640;
}
