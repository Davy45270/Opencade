import { required } from '../../engines/derapage/access';
import { paintedTrees } from './tree-sprites';
import { readPainting } from './offline';
import type Phaser from 'phaser';
import { ids, type CharacterId } from '../../characters/model';

const drivers = { panda:'boubou', pandaroux:'caliroux', dragon:'pestouille', licorne:'lumi', singe:'tutu' };
export function driverPage(id: CharacterId, hero: CharacterId): string {
    return drivers[id] + (id === hero ? '' : '-rival');
}
const poses = 'droit gauche1 gauche2 gauche3 droite1 droite2 droite3 glisseG glisseD saut choc joie';
const shared: Record<string,string> = {
    arbres:'', horizon:'panorama', piste:'bitume herbe vibreur ligne acceleration',
    decor:'arche tribune foule1 foule2 barriere gauche droite fanions foin buisson rocher',
    effets:'ombre bleu orange choc vitesse petale traces flamme fumee capsule0 capsule1 capsule2 capsule3 turbo ressort flaque bulle icone-turbo icone-ressort icone-flaque icone-bulle',
    interface:'miroir joystick pause place chrono tour arrivee 1 2 3 elan elan-vide bonus bonus-vide derapage derapage-vide',
};
export function pages(hero: CharacterId): string[] {
    return [...Object.keys(shared), ...ids.map(id => driverPage(id,hero))];
}
type Point = [number,number];
export type Anchor = { pivot:Point; roues:[Point,Point]; pots:[Point,Point]; utile:Point };
type Anchors = Record<string,Record<string,Anchor>>;
interface FrameRect { x:number; y:number; w:number; h:number }
interface Atlas { frames:Record<string,{frame:FrameRect}>; meta:{size:{w:number;h:number}} }
export const meadowKey = (name:string):string => 'derapage-meadow-'+name;

export const kits = [
    'lot1','ville-jour','ville-jour','ville-jour','ville-jour','lot1','lot1','lot1',
    'campagne','campagne','campagne','campagne','anneaux','anneaux','anneaux','anneaux',
    'bambou','bambou','automne','automne','ville-nuit','ville-nuit','ville-nuit','ville-nuit',
    'relief','relief','volcan','relief','neige','terre',
] as const;
export type Kit = typeof kits[number];
type RGB = [number,number,number];
export type Palette = {bitume:RGB; herbe:RGB; vibreur:RGB};
type Decor = Record<string,{pivot:Point}>;
interface Landscape { decor:Decor; moyennes:Palette; animations:{foule:{fps:number;poses:string[]}} }

export class MeadowAtlas {
    private controller=new AbortController();
    private urls=new Set<string>();
    private keys:string[]=[];
    private styles:string[]=[];
    anchors:Anchors={};
    palette:Palette={herbe:[99,159,14],bitume:[68,62,115],vibreur:[241,146,146]};
    decor:Decor={};
    crowd={fps:3,poses:['foule1','foule2']};
    get grass():number {
        const [r,g,b]=this.palette.herbe;
        return r*65536+g*256+b;
    }
    skyColors:number[]=[];
    ready=false;
    readonly kit:Kit;
    constructor(private scene:Phaser.Scene,readonly hero:CharacterId,readonly level=0) {
        this.kit=kits[level] ?? 'lot1';
    }
    async load():Promise<void> {
        const signal=this.controller.signal;
        const anchors=readPainting('lot1/ancres.json',signal,async response=>(await response.json() as {pilotes:Anchors}).pilotes);
        const landscape=this.kit==='lot1' ? undefined : readPainting(this.kit+'/ancres.json',signal,async response=>await response.json() as Landscape);
        const trees=[...new Set(paintedTrees[this.kit])];
        const sheets=pages(this.hero).filter(name=>name!=='arbres' || trees.length>0).map(async name=>{
            const path=(['decor','piste','horizon'].includes(name) ? this.kit : 'lot1')+'/'+name;
            const names=name==='arbres' ? trees : (shared[name] ?? poses).split(' ');
            const [data,image]=await Promise.all([
                readPainting(path+'.json',signal,async response=>{
                    const info=await response.json() as Atlas;
                    const {w,h}=info.meta.size;
                    for(const frame of names) {
                        const f=info.frames[frame]?.frame;
                        if(!f || ![f.x,f.y,f.w,f.h].every(Number.isInteger) || f.x<0 || f.y<0 || f.w<=0 || f.h<=0 ||
                            f.x+f.w>w || f.y+f.h>h) throw new Error(frame);
                    }
                    if(name==='arbres') info.frames=Object.fromEntries(names.map(id=>[id,required(info.frames[id])]));
                    return info;
                }),
                readPainting(path+'.webp',signal,async response=>{
                    const blob=await response.blob();
                    signal.throwIfAborted();
                    const img=new Image();
                    img.src=URL.createObjectURL(blob);
                    this.urls.add(img.src);
                    await img.decode();
                    return img;
                }),
            ]);
            const {w,h}=data.meta.size;
            if(image.naturalWidth!==w || image.naturalHeight!==h) throw new Error(name);
            return {name,data,image,names};
        });
        const [points,loaded,kit]=await Promise.all([anchors,Promise.all(sheets),landscape]);
        signal.throwIfAborted();
        if(kit) {
            for(const color of [kit.moyennes.herbe,kit.moyennes.bitume,kit.moyennes.vibreur]) {
                if((color as number[]).length!==3 || !color.every(v=>Number.isInteger(v) && v>=0 && v<=255)) throw new Error('palette');
            }
            for(const name of (shared.decor ?? '').split(' ')) {
                const pivot=kit.decor[name]?.pivot;
                if(pivot?.length!==2 || !pivot.every(Number.isFinite)) throw new Error(name);
            }
            if(kit.animations.foule.poses.join(' ')!=='foule1 foule2' || kit.animations.foule.fps!==3) throw new Error('foule');
            this.palette=kit.moyennes;
            this.decor=kit.decor;
            this.crowd=kit.animations.foule;
        }
        this.anchors=points;
        for(const {name,data,image,names} of loaded) {
            if(name==='horizon') {
                const f=required(data.frames.panorama).frame;
                const strip=document.createElement('canvas');
                strip.width=64;
                strip.height=1;
                const ctx=strip.getContext('2d');
                if(ctx) {
                    ctx.drawImage(image,f.x,f.y,f.w,4,0,0,64,1);
                    const pixels=ctx.getImageData(0,0,64,1).data;
                    this.skyColors=Array.from({length:64},(_,i)=>
                        (required(pixels[4*i])<<16)+(required(pixels[4*i+1])<<8)+required(pixels[4*i+2]));
                }
            }
            const key=meadowKey(name);
            if(this.scene.textures.exists(key)) throw new Error(key);
            this.keys.push(key);
            const texture=this.scene.textures.addAtlas(key,image,data);
            for(const frame of names) {
                if(!texture?.has(frame)) throw new Error(frame);
                if(!(name in shared)) {
                    const a=points[name]?.[frame];
                    if(!a || ![a.pivot,...a.roues,...a.pots,a.utile].every((p:number[])=>p.length===2 && p.every(Number.isFinite))) throw new Error(frame);
                }
            }
            texture?.setFilter(0);
            if(name==='interface' || name==='effets') {
                const {w,h}=data.meta.size;
                for(const [id,{frame:f}] of Object.entries(data.frames)) {
                    if(name==='effets' && !id.startsWith('icone-')) continue;
                    const prop='--meadow-'+id;
                    document.body.style.setProperty(prop,`url("${image.src}") ${String(100*f.x/(w-f.w))}% ${String(100*f.y/(h-f.h))}% / ${String(100*w/f.w)}% ${String(100*h/f.h)}% no-repeat`);
                    this.styles.push(prop);
                }
            }
        }
        this.ready=true;
    }
    destroy():void {
        this.ready=false;
        this.controller.abort();
        for(const key of this.keys.splice(0)) if(this.scene.textures.exists(key)) this.scene.textures.remove(key);
        for(const url of this.urls) URL.revokeObjectURL(url);
        this.urls.clear();
        for(const prop of this.styles.splice(0)) document.body.style.removeProperty(prop);
        this.anchors={};
    }
}
