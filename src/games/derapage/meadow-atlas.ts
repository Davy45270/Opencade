import { circuits } from '../../engines/derapage/circuits';
import { pendingTextures, retireTexture } from './retire-texture';
import { frames, placePair, tours, type Tour, type Place } from './places';
import { collections } from './variety-data';
import { required } from '../../engines/derapage/access';
import { paintedTrees } from './tree-sprites';
import { patience, readPainting } from './offline';
import type Phaser from 'phaser';
import { ids, type CharacterId } from '../../characters/model';

const RETRY_DELAY=4000;
const drivers = { panda:'boubou', pandaroux:'caliroux', dragon:'pestouille', licorne:'lumi', singe:'tutu' };
export function driverPage(id: CharacterId, hero: CharacterId): string {
    return drivers[id] + (id === hero ? '' : '-rival');
}
const poses = 'droit gauche1 gauche2 gauche3 droite1 droite2 droite3 glisseG glisseD saut choc joie';
const turned = ' rotation50D rotation50G arriereD arriereG profilD profilG rotation112D rotation112G avantD avantG faceD faceG face faceChoc faceSaut';
const shared: Record<string,string> = {
    variete:'', arbres:'', horizon:'panorama', piste:'bitume herbe vibreur ligne acceleration',
    decor:'arche tribune foule1 foule2 barriere gauche droite fanions foin buisson rocher',
    emblemes:'bao coeur feu arc-en-ciel bambou feuille etoile bouclier',
    effets:'ombre bleu orange choc vitesse petale traces flamme fumee capsule0 capsule1 capsule2 capsule3 turbo ressort flaque bulle icone-turbo icone-ressort icone-flaque icone-bulle',
    interface:'miroir joystick pause place chrono tour arrivee 1 2 3 elan elan-vide bonus bonus-vide derapage derapage-vide',
};
export function pages(hero: CharacterId): string[] {
    return [...Object.keys(shared), ...ids.map(id => driverPage(id,hero))];
}
type Sheet={name:string;data:Atlas;names:string[]} & (
    {image:HTMLImageElement;physical?:undefined} |
    {image:ImageBitmap;physical:Atlas}
);
type Point = [number,number];
export type Anchor = { pivot:Point; roues:Point[]; pots:Point[]; utile:Point };
type Anchors = Record<string,Record<string,Anchor>>;
interface FrameRect { x:number; y:number; w:number; h:number }
/** Share of its painted size at which a page of scenery stays in memory. */
export function residentScale(tour:Tour,page:string):number {
    if(tour.sand==='museum') return page==='lieu1' ? 1 : .76;
    if(tour.folder==='spis' && page==='lieu3') return .82;
    if(tour.autumn && page==='lieu4') return .95;
    if(tour.folder==='brumes' && page==='lieu2') return .92;
    if(tour.sand==='jardin') return page==='lieu1' || page==='obstacles' ? 1 : page==='lieu4' ? .82 : .75;
    if(tour.sand==='regate') return page==='lieu1' || page==='obstacles' ? 1 : .78;
    if(tour.sand==='bocage') return page==='lieu1' ? 1 : .78;
    if(tour.sand==='mountain') return page==='lieu1' ? 1 : page==='lieu2' || page==='lieu5' ? .86 : page==='lieu4' ? .765 : .73;
    if(tour.sand==='vineyard') return page==='lieu1' ? 1 : .75;
    if(tour.sand==='marsh') return page==='lieu1' ? 1 : page==='lieu4' ? .95 : page==='lieu5' ? .78 : .72;
    if(tour.sand==='ribbon') return page==='lieu1' || page==='lieu5' ? 1 : .68;
    if(tour.sand==='cliff') return page==='lieu1' ? 1 : .75;
    if(tour.sand==='lavender') return page==='lieu1' ? 1 : .754;
    if(tour.sand==='alpine') return page==='lieu1' ? 1 : .755;
    if(tour.sand==='rain') return page==='lieu1' || page==='lieu5' ? 1 : page==='lieu2' ? .92 : .675;
    const atlas=tour.facadeAtlas;
    if(tour.sand==='gorges' && page==='lieu5') return .74;
    if(atlas) return page===atlas.page ? 1 : atlas.otherScale;
    if(tour.sand==='beach') {
        // Keep the taller palms and the timber gateway sharp on dense screens.
        const scales:Record<string,number>={lieu1:.73,lieu2:.78,lieu3:.84,lieu4:.69,lieu5:1,lieu6:.655};
        return required(scales[page]);
    }
    return tour.sand ? .80 : tour.folder==='pres' ? .57 : tour.hazards ? .71 : .56;
}
export interface Atlas { /** Share of the painted size really in memory, 1 when absent. */ resident?:number; shadows?:Record<string,string>; frames:Record<string,{frame:FrameRect; anchor?:number; top?:number[]; boxes?:[number,number,number,number][]}>; meta:{size:{w:number;h:number}} }
export const meadowKey = (name:string):string => 'derapage-meadow-'+name;

/** Family of drawings of each circuit, by its name: a circuit keeps its scenery wherever it sits in the catalogue. */
const families = {
    'La Flèche des prés':'lot1',
    'Autour des Invalides':'ville-jour',
    'Les Docks clairs':'ville-jour',
    'La Cour des arches':'ville-jour',
    'Le Rocher':'ville-jour',
    'Le Grand détour':'lot1',
    'Les Deux horizons':'lot1',
    'Le Vent des plaines':'lot1',
    'Les Trois replis':'campagne',
    'La Clef des champs':'campagne',
    'Le Ruban plié':'campagne',
    'Les Coudes de cuivre':'campagne',
    'La Grande ellipse':'anneaux',
    'Le Bol incliné':'anneaux',
    'L’Anneau des vents':'anneaux',
    'Le Triangle arrondi':'anneaux',
    'La Côte des Ardennes':'bambou',
    'Bambou Express':'bambou',
    'La Clairière brisée':'automne',
    'Feuilles Folles':'automne',
    'Les Pavés du levant':'ville-nuit',
    'La Terrasse des quais':'ville-nuit',
    'Le Passage des halles':'ville-nuit',
    'Les Balcons de pierre':'ville-nuit',
    'La Combe des échos':'relief',
    'Le Serpent des joncs':'relief',
    'Volcan Turbo':'volcan',
    'Les Sept lacets':'relief',
    'La Descente en ruban':'neige',
    'Le Petit guidon':'terre',
} as const;
export type Kit = typeof families[keyof typeof families];
export const kits:readonly Kit[] = circuits.map(c=>required((families as Record<string,Kit>)[c.name]));
type RGB = [number,number,number];
export type Palette = {bitume:RGB; herbe:RGB; vibreur:RGB};
type Decor = Record<string,{pivot:Point}>;
interface Landscape { decor:Decor; moyennes:Palette; animations:{foule:{fps:number;poses:string[]}} }

export function yieldToInput():Promise<void> {
    const scheduler=(globalThis as {scheduler?:{yield?:()=>Promise<void>}}).scheduler;
    return scheduler?.yield?.() ?? new Promise(resolve=>setTimeout(resolve,0));
}

export class MeadowAtlas {
    private controller=new AbortController();
    private urls=new Set<string>();
    private readonly keys=new Map<string,number>();
    private readonly bitmaps=new Map<string,ImageBitmap>();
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
    state:'idle'|'loading'|'ready'|'failed'|'destroyed'='idle';
    variety:'idle'|'loading'|'ready'|'failed'='idle';
    get ready():boolean { return this.state==='ready'; }
    private readonly landscape=new Map<string,string>();
    private decoded=0;
    memory():number { return this.decoded+(pendingTextures(this.scene.textures)?.bytes ?? 0); }
    readonly kit:Kit;
    constructor(private scene:Phaser.Scene,readonly hero:CharacterId,readonly level=0) {
        this.kit=kits[level] ?? 'lot1';
    }
    tour?:Tour;
    readonly sheets=new Map<string,Atlas>();
    private pending=false;
    onPlacesChanged?:()=>void;
    prepareGround?:(tour:Tour,signal:AbortSignal)=>Promise<void>;
    get loadingPlace():boolean {
        return this.state==='loading' && !!this.tour;
    }
    private fallback=false;
    private retryAfter=0;
    get usingFallback():boolean { return this.fallback; }
    reconnect():void { this.retryAfter=0; }
    private location=0;

    private async prepare(name:string,signal:AbortSignal,place?:Place,tour=this.tour) {
        const folder=tour && (place || name==='piste' || name==='decor') ? (name==='decor' ? tour.decor : undefined) ?? tour.folder : undefined;
        const kit=['decor','piste','horizon','variete'].includes(name) ? this.kit : 'lot1';
        const resident=name==='obstacles' && tour?.resident;
        const path=(name==='obstacles' && tour && (resident || tour.painted) ? tour.folder : name==='disque' || name==='obstacles' ? 'commun' : folder ?? kit)+'/'+name;
        let names:string[];
        if(name==='disque') names=['acceleration'];
        else if(name==='obstacles') names=resident ? [resident.obstacle,resident.bonus] : tour?.painted ?? ['borne','futs','casiers'];
        else if(place) {
            names=frames(place);
            if(tour?.sand==='museum' || (tour?.sand==='lavender' || tour?.sand==='cliff' || tour?.sand==='jardin' || tour?.sand==='regate' || tour?.sand==='bocage' || tour?.sand==='mountain' || tour?.sand==='vineyard' || tour?.sand==='marsh' || tour?.sand==='ribbon') || tour?.sand==='alpine' || tour?.sand==='canyon' || tour?.sand==='gorges') names.push('boutG','boutD','socle'+String(tour.places.indexOf(place)));
            if(tour?.passage?.posts) for(const [,name] of place.crossings) if(name!=='porte' && name!=='portes' && name!=='portail' && name!=='arrivee') names.push('pilier'+name,name+'Haut');
            for(const name of frames(place)) if(tour?.gables?.[name]) names.push(tour.gables[name][0]);
        }
        else if((tour?.sand==='jardin' || tour?.sand==='regate' || tour?.sand==='bocage' || tour?.sand==='mountain' || tour?.sand==='vineyard' || tour?.sand==='marsh') && name==='piste') names='bitume herbe vibreur ligne acceleration panorama galets grille eau ouvert or jade lattes'.split(' ');
        else if(tour?.sand==='ribbon' && name==='piste') names='bitume herbe vibreur ligne acceleration panorama galets grille eau ouvert lime foin'.split(' ');
        else if((tour?.sand==='museum' || tour?.sand==='cliff') && name==='piste') names='bitume herbe vibreur ligne acceleration panorama galets grille eau ouvert dalles'.split(' ');
        else if(tour?.sand==='lavender' && name==='piste') names='bitume herbe vibreur ligne acceleration panorama galets grille eau ouvert rang ble pavot cep'.split(' ');
        else if((tour?.sand==='alpine' || tour?.sand==='rain') && name==='piste') names='bitume herbe vibreur ligne acceleration panorama ciel galets grille eau ouvert'.split(' ');
        else if(tour?.sand && name==='piste') names='bitume herbe vibreur ligne acceleration panorama ciel craie bois ouvert'.split(' ');
        else if(tour?.hazards && name==='piste') names='bitume herbe vibreur ligne acceleration panorama ciel craie lave tremplin faille detour ouvert'.split(' ');
        else if(tour?.frost && name==='piste') names=['bitume','herbe','vibreur','ligne','acceleration','panorama','ciel','traces','givre','craie'];
        else if(folder && name==='piste') names=('bitume herbe vibreur ligne acceleration eau paves panorama ciel '+
            (tour?.coast ? 'rails craie' : 'bois dalles')+
            (tour?.coast && tour.places.some(p=>p.surface==='wood') ? ' bois' : '')+
            (tour?.places.some(p=>p.petals>0) ? ' petale' : '')).split(' ');
        else if(folder) names='gauche droite foin buisson rocher'.split(' ');
        else if(name==='variete') names=Object.keys(collections[this.kit].decor);
        else if(name==='arbres') names=[...new Set(paintedTrees[this.kit])];
        else names=(shared[name] ?? poses+(name.endsWith('-rival') ? turned : '')).split(' ');
        if(tour?.autumn && name==='piste') names.push('bordSable');
        if(tour?.folder==='brumes' && name==='piste') names.push('bordSable','massif0','massif3',...['mousse','iris','canne','oyat','azalee','fougere'].flatMap(key=>[key+'0',key+'1']),...Array.from({length:8},(_,i)=>'ilot'+String(i)));
        if(tour?.folder==='tesselles' && name==='piste') names.push('piedTurquoise','brasTurquoise','piedCorail','brasCorail','piedCitron','brasCitron','chalutier0','chalutier1','balise');
        if((tour?.folder==='tesselles' || tour?.folder==='spis' || tour?.sand==='jardin') && name==='piste') for(let i=0;i<4;i++) {
            names.push('brin'+String(i));
            if(tour.autumn) names.push('massif'+String(i));
            else if(tour.folder!=='brumes') names.push('ponton'+String(i));
        }
        if((tour?.sand==='jardin' || tour?.sand==='regate') && name==='piste') names.push('embruns');
        if(tour?.sand==='bocage' && name==='piste') names.push('petale');
        if(tour?.sand==='mountain') {
            if(name==='lieu5') names.push('voute','clairiere');
            if(name==='lieu6') names.push('pile0','pile1','pile2','pile3');
            if(name==='piste') names.push('petale','ravin');
        }
        if(tour?.sand==='vineyard' && name==='lieu1') names.push('voute','clairiere');
        if(tour?.sand==='vineyard' && name==='piste') names.push('petale','cep','cepOr');
        if(tour?.sand==='marsh' && name==='lieu4') names.push('voute','clairiere');
        if(tour?.sand==='ribbon' && name==='lieu5') names.push('vol');
        if(tour?.sand==='ribbon' && name==='lieu4') names.push('corniche','piton','pont','cascade');
        if(tour?.sand==='cliff' && name==='piste') names.push('voute','quai','calcaire','jardin');
        if(tour?.sand==='cliff' && name==='lieu2') names.push('porche','galerie');
        if(name==='piste' && tour?.sand==='canyon') names.push('tablier');
        if(name==='piste' && tour?.sand==='gorges') names.push('rouge','gravier','braise');
        if(name==='piste' && (tour?.sand==='gorges' || tour?.sand==='alpine')) names=names.filter(key=>key!=='ciel');
        if(name==='piste' && tour?.flags) names.push(...tour.flags);
        if(name==='piste' && tour?.sand==='beach') names.push('jardin','cieljardin','large','ciellarge');
        const [data,blob]=await Promise.all([
            readPainting(path+'.json',signal,async response=>{
                const info=await response.json() as Atlas;
                const {w,h}=info.meta.size;
                for(const frame of names) {
                    const f=info.frames[frame]?.frame;
                    if(!f || ![f.x,f.y,f.w,f.h].every(Number.isInteger) || f.x<0 || f.y<0 || f.w<=0 || f.h<=0 ||
                        f.x+f.w>w || f.y+f.h>h) throw new Error(frame);
                }
                if(place) for(const key of names) {
                    const frame=required(info.frames[key]);
                    if((key.startsWith('bord') || key==='boutG' || key==='boutD') ? frame.top?.length!==frame.frame.w : !frame.boxes?.length) throw new Error(key);
                }
                if(folder && name==='piste' && !info.shadows) throw new Error(name);
                if(name==='arbres') info.frames=Object.fromEntries(names.map(id=>[id,required(info.frames[id])]));
                return info;
            }),
            readPainting(path+'.webp',signal,response=>response.blob()),
        ]);
        return async()=>{
            // Fetch compressed pages in parallel with the previous frame.
            // Decode only after its detached textures have really gone.
            const pending=pendingTextures(this.scene.textures);
            if(pending) await pending.done;
            signal.throwIfAborted();
            // All six banks can be in sight across a bend. Decode directly
            // to their resident size, without keeping full-size pages alive.
            // ImageBitmap ignores WebGL's unpack flags, so apply them here.
            if(place && tour) {
                const ratio=residentScale(tour,name);
                const {w,h}=data.meta.size;
                const width=Math.floor(w*ratio),height=Math.floor(h*ratio);
                const bitmap=await createImageBitmap(blob,{resizeWidth:width,resizeHeight:height,
                    resizeQuality:'low',imageOrientation:'flipY',premultiplyAlpha:'premultiply'});
                if(signal.aborted || bitmap.width!==width || bitmap.height!==height) {
                    bitmap.close();
                    throw new Error(name);
                }
                // Mesh UVs use the original logical coordinates. Phaser
                // also needs physical frame rectangles for obstacle sprites.
                const frames=Object.fromEntries(Object.entries(data.frames).map(([id,{frame:f}])=>[id,{frame:{
                    x:Math.round(f.x*width/w),y:Math.round(f.y*height/h),
                    w:Math.round(f.w*width/w),h:Math.round(f.h*height/h),
                }}]));
                return {name,data,image:bitmap,names,physical:{frames,meta:{size:{w:width,h:height}}}};
            }
            const img=new Image();
            img.src=URL.createObjectURL(blob);
            this.urls.add(img.src);
            // A failed optional sheet can be retried on the same kit.
            if(name==='variete') signal.addEventListener('abort',()=>{
                if(this.urls.delete(img.src)) { URL.revokeObjectURL(img.src);img.src=''; }
            },{once:true});
            await img.decode();
            const {w,h}=data.meta.size;
            if(img.naturalWidth!==w || img.naturalHeight!==h) throw new Error(name);
            return {name,data,image:img,names};
        };
    }
    private async sheet(name:string,signal:AbortSignal) {
        const decode=await this.prepare(name,signal);
        const sheet=await decode();
        if(sheet.physical) throw new Error(name);
        return sheet;
    }
    async loadVariety():Promise<void> {
        if(this.variety==='loading' || this.variety==='ready') return;
        this.variety='loading';
        const controller=new AbortController();
        const signal=AbortSignal.any([controller.signal,this.controller.signal]);
        const settle=patience(3000,()=>{ controller.abort(); });
        const key=meadowKey('variete');
        try {
            const {data,image,names}=await Promise.race([
                this.sheet('variete',signal),
                new Promise<never>((_,reject)=>{ signal.addEventListener('abort',()=>{ reject(new Error('variete')); },{once:true}); }),
            ]);
            signal.throwIfAborted();
            if(this.scene.textures.exists(key)) throw new Error(key);
            const texture=this.scene.textures.addAtlas(key,image,data);
            if(!texture || names.some(name=>!texture.has(name))) {
                retireTexture(this.scene.textures,key);
                throw new Error(key);
            }
            this.remember(key,image);
            texture.setFilter(0);
            this.landscape.set(key,image.src);
            this.variety='ready';
        } catch {
            controller.abort();
            this.variety='failed';
        } finally {
            settle();
        }
    }
    private remember(key:string,image:HTMLImageElement):void {
        const bytes=image.naturalWidth*image.naturalHeight*4;
        this.keys.set(key,bytes);
        this.decoded+=bytes;
    }
    private retire(key:string):void {
        const bytes=required(this.keys.get(key));
        retireTexture(this.scene.textures,key,bytes);
        const bitmap=this.bitmaps.get(key);
        if(bitmap) {
            this.bitmaps.delete(key);
            const batch=pendingTextures(this.scene.textures);
            if(batch) void batch.done.then(()=>{ bitmap.close(); });
            else bitmap.close();
        }
        this.keys.delete(key);
        this.decoded-=bytes;
    }
    private install({name,data,image,names,physical}:Sheet):void {
        const key=meadowKey(name);
        if(this.scene.textures.exists(key)) throw new Error(key);
        if(physical) {
            this.bitmaps.set(key,image);
            const bytes=image.width*image.height*4;
            this.keys.set(key,bytes);
            this.decoded+=bytes;
        } else this.remember(key,image);
        // TextureSource accepts a bitmap via width/height at runtime.
        const texture=this.scene.textures.addAtlas(key,image as HTMLImageElement,physical ?? data);
        if(!texture || names.some(id=>!texture.has(id))) throw new Error(name);
        texture.setFilter(0);
        if(name!=='decor' && name!=='disque' && name!=='obstacles') this.sheets.set(name,physical ? {...data,resident:physical.meta.size.w/data.meta.size.w} : data);
    }
    private async surroundings(tour:Tour):Promise<void> {
        // CacheStorage and Image.decode do not themselves honour AbortSignal.
        const controller=new AbortController();
        const signal=AbortSignal.any([controller.signal,this.controller.signal]);
        const settle=patience(4000,()=>{ controller.abort(); });
        const aborted=new Promise<never>((_,reject)=>{
            signal.addEventListener('abort',()=>{ reject(new Error('place')); },{once:true});
        });
        try {
            await Promise.race([Promise.all(tour.places.map(async place=>{
                const decode=await this.prepare(place.page,signal,place,tour);
                const sheet=await decode();
                signal.throwIfAborted();
                this.install(sheet);
            })),aborted]);
        } finally {
            settle();
            // Detach the page abort listeners from the long-lived atlas.
            controller.abort();
        }
    }
    protected releaseLandscape():void {
        for(const [key,url] of this.landscape) {
            this.retire(key);
            if(this.urls.delete(url)) URL.revokeObjectURL(url);
        }
        this.landscape.clear();
    }
    // Fetch and verify compressed pages while the fallback is still drawn.
    // Keep drivers, controls and effects. Release the old landscape before
    // decoding the new one so two complete kits never coexist.
    private async recover(tour:Tour):Promise<void> {
        this.pending=true;
        const controller=new AbortController();
        const signal=AbortSignal.any([controller.signal,this.controller.signal]);
        const settle=patience(4000,()=>{ controller.abort(); });
        const aborted=new Promise<never>((_,reject)=>{
            signal.addEventListener('abort',()=>{ reject(new Error('retry')); },{once:true});
        });
        const places=tour.places;
        let switching=false;
        try {
            const pages=await Promise.race([Promise.all([
                this.prepare('piste',signal,undefined,tour),this.prepare('decor',signal,undefined,tour),
                ...(tour.folder==='pres' || tour.sand || tour.hazards ? [] : [this.prepare('disque',signal,undefined,tour)]),
                ...(tour.coast || tour.resident || tour.painted ? [this.prepare('obstacles',signal,undefined,tour)] : []),
                ...places.map(p=>this.prepare(p.page,signal,p,tour)),
            ]),aborted]);
            signal.throwIfAborted();
            switching=true;
            this.state='loading';
            this.releaseLandscape();
            const loaded=await Promise.race([Promise.all(pages.map(decode=>decode())),aborted]);
            signal.throwIfAborted();
            for(const sheet of loaded) this.install(sheet);
            this.tour=tour;
            this.fallback=false;
            this.variety='idle';
            this.state='ready';
        } catch {
            if(switching && !this.controller.signal.aborted) await this.reload();
        } finally {
            settle();
            controller.abort();
            this.pending=false;
            this.retryAfter=performance.now()+RETRY_DELAY;
            if(this.ready) this.onPlacesChanged?.();
        }
    }
    follow(index:number):void {
        const previous=this.location;
        this.location=index;
        if(this.pending || (!this.ready && this.state!=='failed')) return;
        if(!this.tour) {
            const tour=tours[this.level];
            if(this.fallback && tour && previous!==index && performance.now()>=this.retryAfter &&
                placePair(tour,previous)[0]!==placePair(tour,index)[0]) {
                if(this.ready) void this.recover(tour);
                else void this.reload(index);
            }
        }
    }
    private async reload(index?:number):Promise<void> {
        this.destroy();
        this.controller=new AbortController();
        this.tour=undefined;
        this.variety='idle';
        this.fallback=index===undefined;
        this.retryAfter=performance.now()+RETRY_DELAY;
        const controller=this.controller;
        const settle=patience(5000,()=>{
            if(this.controller===controller && this.state==='loading') this.fail();
        });
        try {
            await this.load(index);
        } catch { /* The basic renderer remains available. */ }
        finally { settle(); }
    }
    async load(index?:number):Promise<void> {
        if(index!==undefined) {
            this.location=index;
            this.tour=tours[this.level];
        }
        this.state='loading';
        try {
            if(this.tour) {
                await Promise.all([this.loadKit(),this.surroundings(this.tour),this.prepareGround?.(this.tour,this.controller.signal)]);
            } else await Promise.all([this.loadKit(),this.loadVariety()]);
            this.controller.signal.throwIfAborted();
            this.state='ready';
        } catch(error) {
            if(this.tour && !this.controller.signal.aborted) return this.reload();
            if(!this.controller.signal.aborted) this.fail();
            throw error;
        }
    }
    fail():void {
        this.destroy();
        this.state='failed';
    }
    private async loadKit():Promise<void> {
        const signal=this.controller.signal;
        const anchors=readPainting('lot1/ancres.json',signal,async response=>(await response.json() as {pilotes:Anchors}).pilotes);
        const landscape=this.kit==='lot1' ? undefined : readPainting(this.kit+'/ancres.json',signal,async response=>await response.json() as Landscape);
        const trees=[...new Set(paintedTrees[this.kit])];
        const sheets=pages(this.hero).filter(name=>(!this.tour || name!=='horizon') && name!=='variete' && (name!=='arbres' || trees.length>0))
            .map(name=>this.sheet(name,signal));
        if(this.tour && this.tour.folder!=='pres' && !this.tour.sand && !this.tour.hazards) sheets.push(this.sheet('disque',signal));
        if(this.tour?.coast || this.tour?.resident || this.tour?.painted) sheets.push(this.sheet('obstacles',signal));
        // CacheStorage and image decoding can outlive the grid deadline.
        // Settle the common kit too, including a fallback started by surroundings().
        const aborted=new Promise<never>((_,reject)=>{
            signal.addEventListener('abort',()=>{ reject(new DOMException('kit','AbortError')); },{once:true});
        });
        const [points,loaded,kit]=await Promise.race([Promise.all([anchors,Promise.all(sheets),landscape]),aborted]);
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
        // addAtlas uploads synchronously. Give input and painting a turn
        // between pairs even when every decode completes from cache.
        for(const [index,{name,data,image,names}] of loaded.entries()) {
            if(index && index%2===0 && this.prepareGround) {
                await yieldToInput();
                signal.throwIfAborted();
            }
            if(name==='disque' || name==='obstacles') { this.install({name,data,image,names}); continue; }
            if(this.tour && name==='piste') this.sheets.set(name,data);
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
            this.remember(key,image);
            const texture=this.scene.textures.addAtlas(key,image,data);
            for(const frame of names) {
                if(!texture?.has(frame)) throw new Error(frame);
                if(!(name in shared)) {
                    const a=points[name]?.[frame];
                    if(!a || ![a.pivot,...a.roues,...a.pots,a.utile].every((p:number[])=>p.length===2 && p.every(Number.isFinite))) throw new Error(frame);
                }
            }
            texture?.setFilter(0);
            if(name==='decor' || name==='piste' || name==='horizon') this.landscape.set(key,image.src);
            if(name==='interface' || name==='effets') {
                const {w,h}=data.meta.size;
                for(const [id,{frame:f}] of Object.entries(data.frames)) {
                    if(name==='effets' && !id.startsWith('icone-')) continue;
                    const prop='--meadow-'+id;
                    document.body.style.setProperty(prop,`url("${image.src}") ${String(100*f.x/(w-f.w))}% ${String(100*f.y/(h-f.h))}% / ${String(100*w/f.w)}% ${String(100*h/f.h)}% no-repeat`);
                    this.styles.push(prop);
                    // An icon keeps its own shape inside its square box.
                    if(name==='effets') for(const [axis,share] of [['l',f.w],['h',f.h]] as const) {
                        document.body.style.setProperty(`${prop}-${axis}`,String(share/Math.max(f.w,f.h)));
                        this.styles.push(`${prop}-${axis}`);
                    }
                }
            }
        }
    }
    destroy():void {
        this.state='destroyed';
        this.sheets.clear();
        this.landscape.clear();
        this.controller.abort();
        for(const key of this.keys.keys()) this.retire(key);
        for(const url of this.urls) URL.revokeObjectURL(url);
        this.urls.clear();
        for(const prop of this.styles.splice(0)) document.body.style.removeProperty(prop);
        this.anchors={};
    }
}
