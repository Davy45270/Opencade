import { orchardTub } from './clairiere-view';
import { sprays } from './brumes-view';
import { FountainClock } from './jardin-view';
import { FIXED_MS } from '../../engines/derapage/engine';
import { liveries } from '../../characters/arcade-art';
import { obstaclePlace } from './places';
import { TourView, tourBatches } from './tour-view';
import { required } from '../../engines/derapage/access';
import { bases, treeBases, tourFoot } from './feet';
import type Phaser from 'phaser';
import type { CharacterId } from '../../characters/model';
import type { Kart } from '../../engines/derapage/physics';
import { wrap, type Track, type Vec } from '../../engines/derapage/track';
import { TREE_SPRITES, paintedTree } from './tree-sprites';
import { KART_HEIGHT } from './decor-sprites';
import { airGrowth } from './kart-sprites';
import type { Scenery } from './scenery';
import { centreHalf, BEHIND, FOCAL, HORIZON, groundPoint, projectPoint, type Camera } from './view3d';
import { driverPage, MeadowAtlas, meadowKey, type Kit } from './meadow-atlas';


export const MEADOW_HEIGHT=(640*.78-HORIZON)*BEHIND/FOCAL;
/** Physical canvas dimensions. Hold one scale across all poses of a driver. */
export function playerScale(width:number,height:number,dpr:number,silhouette=466):number {
    return Math.min(1,width>height ? height*.27/silhouette : 293*dpr/(3*440));
}
export function turnStage(yaw:number,previous=0):number {
    const degrees=wrap(yaw)*180/Math.PI;
    const held=previous*Math.sign(degrees);
    return Math.sign(degrees)*[6,16,28,41,58,78,101,124,148,170].filter((threshold,i)=>Math.abs(degrees)+1e-8>=threshold-(held>i ? 3 : 0)).length;
}
// Painted views past the rear quarter, from three quarters back to head-on.
const views=['rotation50','arriere','profil','rotation112','avant','face'];
/** `podium`: a driver cheers at the finish for one of the first three places, and simply drives on otherwise. */
export function pose(k:Kart,stage:number,impact:boolean,podium=true):string {
    const turned=Math.abs(stage);
    if(turned>=9 && k.jumpMs>0) return 'faceSaut';
    if(turned>=9 && (impact || k.railHitMs) && k.finishMs===null) return 'faceChoc';
    if(turned===10) return 'face';
    if(turned>3) return required(views[turned-4])+(stage<0 ? 'G' : 'D');
    if(k.finishMs!==null && podium) return 'joie';
    if(k.jumpMs>0) return 'saut';
    if(impact || k.railHitMs) return 'choc';
    if(k.driftMs || k.slipMs) return stage<0 ? 'glisseG' : 'glisseD';
    return stage===0 ? 'droit' : (stage<0 ? 'gauche' : 'droite')+String(Math.abs(stage));
}

// Post centres in source pixels at the base of each painted arch.
const feet:Record<Kit,[number,number]>={
    lot1:[91,949], neige:[80,1044], 'ville-jour':[60,1063], 'ville-nuit':[34,1091],
    volcan:[47,1079], anneaux:[39,1063], automne:[41,1082], bambou:[72,1041],
    campagne:[47,1075], relief:[63,1062], terre:[47,1077],
};
type Screen=NonNullable<ReturnType<typeof projectPoint>>;
// Phaser discards uncovered samples and writes the remaining samples opaque.
// Keep the coverage pattern fixed on screen, even during a camera pan.
const coverage=new WeakSet<Phaser.GameObjects.Image>();
const installed=new WeakSet<Phaser.GameObjects.Image>();
const paintCoverage:Phaser.Types.GameObjects.RenderWebGLStep=(renderer,object,context,matrix,index=0,list,position)=>{
    const image=object as Phaser.GameObjects.Image;
    const strategy=context.alphaStrategy;
    if(coverage.has(image)) context.setAlphaStrategy('dither');
    try {
        image.renderWebGLStep(renderer,image,context,matrix,index+1,list,position);
    } finally {
        context.setAlphaStrategy(strategy);
    }
};

export class Meadow extends MeadowAtlas {
    wheelContacts:Vec[]=[];
    private gate?:Phaser.GameObjects.Container;
    private pool:Phaser.GameObjects.Image[]=[];
    private count=0;
    private turns:number[]=[];
    private playerHalf=105;
    private zoom=1;
    private frame=0;
    private reduced=false;
    constructor(private owner:Phaser.Scene,hero:CharacterId,level=0) { super(owner,hero,level); }
    get driverHeight():number {
        return this.anchors[driverPage(this.hero,this.hero)]?.droit?.utile[1] ?? 466;
    }
    reset():void {
        this.turns=[];
        this.view?.destroy();
        this.view=undefined;
    }
    // Hysteresis follows simulated poses, independent of render frequency.
    advanceTurn(id:number,yaw:number):void {
        this.turns[id]=turnStage(yaw,this.turns[id]);
    }
    begin(zoom:number,frame:number,reduced:boolean):void {
        for(let i=0;i<this.count;i++) this.pool[i]?.setVisible(false);
        this.gate?.setVisible(false);
        this.wheelContacts=[];
        this.count=0;
        this.zoom=zoom;
        this.frame=reduced ? 0 : frame;
        this.reduced=reduced;
    }
    private readonly fountain=new FountainClock();
    private view?:TourView;
    private readonly pages:string[]=[];
    kartHalf(scale:number):number {
        const silhouette=this.anchors[driverPage(this.hero,this.hero)]?.droit?.utile[0] ?? 440;
        return silhouette*scale*BEHIND/(2*this.zoom*FOCAL);
    }
    paintTour(track:Track,camera:Camera,along:number,width:number,half:number,hudBottom?:number):void {
        if(!this.tour) return;
        this.view ??= new TourView(this.owner,this.tour);
        this.view.draw(tourBatches(track,this.tour,this.sheets,camera,along,width,this.frame,this.reduced,this.zoom,half,hudBottom,
            this.tour.sand==='jardin' && !this.tour.autumn && !this.reduced ? this.fountain.sample(track,along,this.frame*FIXED_MS,this.tour.folder==='brumes' ? sprays : undefined) : undefined));
        if(this.tour.folder==='brumes' && !this.reduced) for(let i=0;i<12;i++) {
            const t=this.frame*.021+i*7.4;
            this.sprite('effets','petale',180+width*Math.sin(i*31.7+t*.09)*.46,
                255+65*Math.sin(i*4.2)+12*Math.cos(t),3+i%3,185,.5,.5)
                .setTint(0xffed91).setAlpha(.46+.39*Math.sin(t));
        }
        if(this.tour.folder==='jardin' && !this.reduced) for(let i=0;i<8;i++) {
            const t=(this.frame/320+i*.38)%1;
            this.sprite('effets','petale',180+(i%2 ? 1 : -1)*width*(.42+.07*Math.sin(t*7+i)),
                640*t,5+i%4,185,.5,.5).setRotation(11*t+i);
        }
    }
    onReleaseLandscape?:()=>void;
    protected override releaseLandscape():void {
        this.onReleaseLandscape?.();
        this.view?.destroy();
        this.view=undefined;
        this.count=0;
        for(const image of this.pool) image.destroy();
        this.pool=[];
        this.gate?.destroy();
        this.gate=undefined;
        super.releaseLandscape();
    }
    override destroy():void {
        this.releaseLandscape();
        super.destroy();
    }
    sprite(page:string,name:string,x:number,y:number,width:number,depth:number,ox=.5,oy=1,height?:number,allowUpscale=false) {
        const key=meadowKey(page);
        this.pages[this.count]=page;
        const image=this.pool[this.count++] ??= this.owner.add.image(0,0,key,name);
        coverage.delete(image);
        image.setCrop().clearTint().setTexture(key,name).setOrigin(ox,oy).setDepth(depth).setPosition(x,y).setVisible(true).setFlip(false,false).setRotation(0).setAlpha(1);
        const pivot=page==='decor' && !allowUpscale && this.decor[name]?.pivot;
        if(pivot) {
            ox=pivot[0]/image.frame.width;
            image.setOrigin(ox,pivot[1]/image.frame.height);
        }
        // Sprites are submitted back to front. Use the whole frame, including
        // asymmetric pivots, to start fading before opaque pixels overlap.
        if(depth>=175 && depth<182 && page!==driverPage(this.hero,this.hero)) {
            const gap=Math.max(x-width*ox-180,180-x-width*(1-ox))-this.playerHalf;
            const clear=Math.max(0,Math.min(1,Math.max(gap/40,176-depth)));
            image.setAlpha(.25+.75*clear*clear*(3-2*clear));
        }
        // Fit both limits with one scale, including close-ups and animated frames.
        // A drawing about to be passed stops growing at twice its painted size.
        if(page==='variete' || page==='arbres' || page==='decor' || (allowUpscale && (page==='obstacles' || this.tour?.facades))) {
            // Whatever stands by the road stays within two screen pixels per painted one.
            const source=(this.sheets.get(page)?.frames[name]?.frame.w ?? image.frame.width)/image.frame.width;
            const scale=Math.min(width/image.frame.width,(height ?? Infinity)/image.frame.height,(allowUpscale ? this.tour ? (name==='bacFleurs' || name==='bacBuis' || name==='tonneauPort' ? 1.99 : 2)*source : 2 : 1)/this.zoom);
            return image.setDisplaySize(image.frame.width*scale,image.frame.height*scale);
        }
        // A rival beside the player and the panorama may reach twice their pixels.
        const limit=(page==='horizon' || page.endsWith('-rival') ? 2 : 1)/this.zoom;
        const w=Math.min(width,image.frame.width*limit);
        return image.setDisplaySize(w,Math.min(image.frame.height*limit,height ?? w*image.frame.height/image.frame.width));
    }
    sky(width:number,angle:number,backdrop?:Phaser.GameObjects.Graphics) {
        // On tall, dense screens the panorama grows, up to twice its pixels.
        const height=Math.min(HORIZON,2*724/this.zoom), span=height*2044/724;
        // Anchor the panorama to the centre of the road when the crop widens.
        const origin=180-centreHalf-((angle/Math.PI+.28+this.level*.381966)%1+1)%1*span;
        const start=origin+Math.floor((180-width/2-origin)/span)*span;
        for(let i=0;start+i*span<180+width/2;i++) {
            const top=HORIZON-height;
            if(top>0 && backdrop) {
                const step=span/this.skyColors.length;
                for(const [j,color] of this.skyColors.entries()) {
                    const x=start+i*span+j*step;
                    if(x>180+width/2 || x+step<180-width/2) continue;
                    const next=this.skyColors[(j+1)%this.skyColors.length] ?? color;
                    const shade=(c:number)=>c-((c>>2)&0x3f3f3f);
                    backdrop.fillGradientStyle(shade(color),shade(next),color,next,1).fillRect(x,0,step,top+1);
                }
            }
            this.sprite('horizon','panorama',start+i*span,HORIZON,span,1.5,0);
        }
        if(!this.reduced && this.kit==='lot1') for(let i=0;i<7;i++) {
            // Keep foreground petals clear of the road and its white edge.
            const phase=(this.frame/240+i/7)%1;
            this.sprite('effets','petale',180+(i%2 ? 1 : -1)*width*(.43+.06*Math.sin(phase*9+i)),phase*(HORIZON-10),7+2*(i%3),185,.5,.5).setRotation(phase*12);
        }
        return {key:this.kit,x:start,top:HORIZON-height,width:span,height};
    }
    // Two overlapping ridges share the panorama's turn and stop at
    // the horizon, clear of the projected road and the kart silhouettes.
    fringe(g:Phaser.GameObjects.Graphics,width:number,angle:number):void {
        const shift=angle/Math.PI*128+(centreHalf-width/2)/6;
        const left=180-width/2,grass=this.grass;
        for(const row of [0,1]) {
            const shade=grass-((grass>>2)&0x3f3f3f);
            g.fillStyle(row ? grass : shade);
            const points:Vec[]=[];
            for(let i=Math.floor(shift);i<=Math.ceil(shift+width/6);i++) {
                const phase=(i+this.level*17+row*53)*Math.PI/64;
                const y=HORIZON-(row ? 6 : 10)-2*Math.sin(phase*7)-2*Math.cos(phase*19)-1.5*Math.sin(phase*53);
                points.push({x:left+6*(i-shift),y});
            }
            points.push({x:left+width+6,y:HORIZON+1},{x:left-6,y:HORIZON+1});
            g.fillPoints(points,true);
        }
    }
    arch(line:{a:Vec;b:Vec},camera:Camera):void {
        const a=projectPoint(line.a,camera), b=projectPoint(line.b,camera);
        if(!a || !b) return;
        const [left,right]=a.x<b.x ? [a,b] : [b,a];
        const dx=right.x-left.x,dy=right.y-left.y,span=Math.hypot(dx,dy);
        const [x0,x1]=feet[this.kit],scale=span/(x1-x0);
        const pixels=scale*this.zoom;
        if(pixels>=1 || dx<1) return;
        if(!this.gate) {
            const image=this.owner.add.image(0,0,meadowKey('decor'),'arche');
            image.setOrigin((x0+x1)/(2*image.frame.width),1).setRotation(-Math.PI/4);
            this.gate=this.owner.add.container(0,0,[image]);
        }
        // The image turns -45 degrees into the two diagonals. Stretch and rotate
        // them so the source axes become scale * (dx/span, dy/span) and scale * (0,1).
        this.gate.setPosition((a.x+b.x)/2,(a.y+b.y)/2).setDepth(182-(a.depth+b.depth)/2)
            .setScale(scale*Math.sqrt(1+dy/span),scale*Math.sqrt(1-dy/span))
            .setRotation(Math.PI/4+Math.atan2(dy,dx)/2)
            .setAlpha(Math.min(1,(1-pixels)*10,.25+Math.max(0,Math.min(a.depth,b.depth)-BEHIND))).setVisible(true);
    }
    speed(width:number,k:Kart):void {
        if(this.reduced) return;
        const strength=k.boostMs || k.specialMs ? 1 : Math.min(.38,(Math.hypot(k.vx,k.vy)-15)/24);
        if(strength<=0) return;
        for(const side of [-1,1]) {
            const x=180+side*width*.46, y=430+22*Math.sin(this.frame*.18);
            this.sprite('effets','vitesse',x,y,Math.min(width*.13,115),186,.5,.5)
                .setRotation(Math.atan2(180-x,y-HORIZON)).setAlpha(strength*(.65+.2*Math.sin(this.frame*.42)));
        }
    }
    /** Put the paintings just posed at their true place among the arches. */
    private settle(first:number,z:number):void {
        for(let i=first;i<this.count;i++) this.view?.settle(required(this.pool[i]),required(this.pages[i]),z);
    }
    obstacle(tree:Vec & Pick<Scenery,'radius'|'obstacle'|'paint'>,a:Screen,depth:number,track?:Track):string {
        // The contour mesh already includes the solid ends of the rows.
        if(track && this.tour?.autumn) {
            const tub=orchardTub(track);
            if(tree.x!==tub?.x || tree.y!==tub.y) return '';
        }
        const first=this.count,name=this.plant(tree,a,depth);
        this.settle(first,a.depth);
        return name;
    }
    prop(item:Scenery,a:Screen,depth:number):string {
        const first=this.count,name=this.pose(item,a,depth);
        this.settle(first,a.depth);
        return name;
    }
    private plant(tree:Vec & Pick<Scenery,'radius'|'obstacle'|'paint'>,a:Screen,depth:number):string {
        if(tree.obstacle) {
            const place=this.tour && obstaclePlace(this.tour,this.sheets,tree.obstacle.segment);
            if(place?.obstacle) {
                const {page,obstacle:name}=place;
                const {width,origin}=tourFoot(this.tour?.autumn ? 'clairiere' : this.tour?.folder==='brumes' ? 'brumes' : page,name,tree.radius);
                this.sprite(page,name,a.x,a.y,width*a.scale,depth,origin,1,undefined,true);
                return name;
            }
            const {frame,mirror,tint,compact,foot,opacity}=tree.obstacle;
            let {width,origin}=tree.obstacle;
            const paint=tree.paint;
            const fallback=paint && (this.tour || this.variety==='failed' || this.variety==='loading');
            const name=fallback ? frame : paint?.name ?? frame;
            const page=this.tour?.painted?.includes(name) ? 'obstacles' :
                paint && !fallback ? 'variete' : compact || frame==='rocher' ? 'decor' : 'arbres';
            if(this.tour) {
                ({width,origin}=tourFoot(page,name,tree.radius,mirror));
            } else if(fallback) {
                const [l,r,w]=frame==='rocher' || frame==='foin' || frame==='buisson' ?
                    required(bases[this.kit][frame]) : treeBases[frame];
                width=foot*w/(r-l);
                const centre=(l+r)/(2*w);
                origin=mirror ? 1-centre : centre;
            }
            const image=this.sprite(page,name,a.x,a.y,width*a.scale,depth,origin,1,undefined,true).setFlipX(mirror).setTint(tint);
            // In a painted place, continuous alpha keeps the underlying
            // stall visible without switching to a stippled shader for trees.
            if(!this.tour) {
                if(!installed.has(image) && 'addRenderStep' in image) {
                    image.addRenderStep(paintCoverage,0);
                    installed.add(image);
                }
                coverage.add(image);
            }
            if(opacity) image.setAlpha(Math.min(image.alpha,opacity));
            return name;
        }
        const name=paintedTree(this.kit,tree);
        const diameter=2*tree.radius*a.scale;
        if(name==='rocher') this.sprite('decor',name,a.x,a.y,diameter,depth);
        else {
            const frame=TREE_SPRITES[`${name}_side`];
            this.sprite('arbres',name,a.x,a.y,diameter*3*frame.w/frame.h,depth);
        }
        return name;
    }
    private pose(item:Scenery,a:Screen,depth:number):string {
        if(item.canopy) {
            const {frame,height}=item.canopy;
            const size=TREE_SPRITES[`${frame}_side`];
            this.sprite('arbres',frame,a.x,a.y,height*a.scale*size.w/size.h,depth,.5,1,height*a.scale,true);
            return frame;
        }
        if(item.paint && (this.tour || this.variety==='failed' || this.variety==='loading')) {
            if(item.kind==='stand') return this.pose({...item,paint:undefined},a,depth);
            const frame=paintedTree(this.kit,item);
            if(item.grove && frame!=='rocher') return this.pose({...item,paint:undefined,canopy:{frame,height:3*KART_HEIGHT}},a,depth);
            return '';
        }
        if(item.paint) {
            const {name,design:d,mirror,tint,unit,poses}=item.paint;
            const frame=poses?.[Math.floor(this.frame/20)%2] ?? name;
            const [w,h]=d.size;
            const scale=unit*a.scale;
            const flat=d.type==='sol';
            const height=scale*d.hauteur*h/d.utile[1];
            this.sprite('variete',frame,a.x,a.y,height*w/h,flat ? 1.6 : depth,
                d.pivot[0]/w,flat ? .5 : d.pivot[1]/h,height,true).setFlipX(mirror).setTint(tint);
            return name;
        }
        const name=item.kind==='sign' ? item.mirror ? 'gauche' : 'droite' :
            item.kind==='stand' ? 'tribune' : item.kind==='flag' ? 'fanions' : item.kind==='fence' ? 'barriere' :
            item.kind==='rock' || item.kind==='stones' ? 'rocher' : item.kind==='hay' ? 'foin' : 'buisson';
        const width=a.scale*(item.patch ? item.radius*2 : name==='tribune' || item.kind==='sign' ? 2*item.radius : name==='barriere' || name==='fanions' ? 8 : 5);
        if(this.tour && item.kind==='sign') this.sprite('decor',name,a.x,a.y,width,3+100/(1+a.depth),.5,1,undefined,true);
        else this.sprite('decor',name,a.x,a.y,width,depth);
        if(name==='tribune') this.sprite('decor',this.crowd.poses[Math.floor(this.frame*this.crowd.fps/60)%2] ?? 'foule1',a.x,a.y,width,depth+.01);
        return name;
    }
    pickup(kind:'crate'|'puddle',x:number,y:number,size:number,depth:number):string {
        if(kind==='puddle') {
            const scale=size/3;
            this.sprite('effets','flaque',x,y,6*scale,1.7,.5,.5,6*scale*(y-HORIZON)/FOCAL);
            return 'flaque';
        }
        const index=Math.floor(this.frame*8/60)%4;
        const h=Math.min(size,160/this.zoom);
        const bonus=this.tour?.resident?.bonus;
        if(bonus) {
            this.sprite('obstacles',bonus,x,y-size/2,h,depth,.5,.5);
            return bonus;
        }
        const name='capsule'+String(index);
        this.sprite('effets',name,x,y-size/2,h*(index===3 ? 190 : 146)/160,depth,.5,.5);
        return name;
    }
    trackMark(point:Vec,angle:number,camera:Camera):void {
        const q=projectPoint(point,camera);
        if(!q || q.y>640) return;
        const ahead=projectPoint({x:point.x+Math.cos(angle),y:point.y+Math.sin(angle)},camera);
        if(!ahead) return;
        // Isolate one tread of the double print. Its ink starts around (114, 24).
        this.sprite('effets','traces',q.x,q.y,q.scale*1.35,1.65,114/165,24/206,Math.hypot(ahead.x-q.x,ahead.y-q.y)*2)
            .setCrop(97,12,36,142).setRotation(Math.atan2(ahead.x-q.x,q.y-ahead.y)).setAlpha(.6).setTint(this.kit==='lot1' ? 0xffffff : this.grass);
    }
    kart(k:Kart,id:CharacterId,yaw:number,camera:Camera,scale:number,depth:number,impact:boolean,dust:boolean,podium=true):string|undefined {
        const a=projectPoint(k,camera);
        if(!a) return;
        const stage=turnStage(yaw,this.turns[k.id]);
        const page=driverPage(id,this.hero);
        // The player is only ever followed from behind.
        const name=pose(k,k.id===0 ? Math.max(-3,Math.min(3,stage)) : stage,impact,podium);
        const anchor=this.anchors[page]?.[name];
        if(!anchor) return;
        const player=k.id===0;
        // Side by side, a rival is as big as the player's kart. Its smaller
        // painting stays within twice its pixels.
        const ground=player ? scale/this.zoom : Math.min(2/this.zoom,scale/this.zoom*512/224*a.scale*BEHIND/FOCAL);
        const unit=Math.min(2/this.zoom,ground*airGrowth(k.jumpHeight));
        const width=(player ? 488 : 192)*unit, height=(player ? 512 : 224)*unit;
        const contact=a.y;
        const x=a.x,y=contact-(k.jumpHeight ?? 0)*a.scale;
        const [px,py]=anchor.pivot;
        if(player) this.playerHalf=Math.max(px*unit,width-px*unit);
        const fx=(frame:string,dx:number,dy:number,w:number,z:number,ox=.5,oy=.5)=>{
            const image=this.sprite('effets',frame,x+dx,y+dy,w,depth+z,ox,oy);
            if(player) image.setAlpha(1);
            return image;
        };
        this.sprite('effets','ombre',x,contact,(player ? 488 : 192)*ground,1.8,.5,.5);
        this.sprite(page,name,x,y,width,depth,px*unit/width,py*unit/height);
        const pulse=this.reduced ? 1 : 1+.08*Math.sin(this.frame*.72);
        if(this.reduced && k.driftMs) {
            const count=k.driftMs>=1400 ? 3 : k.driftMs>=600 ? 2 : 1;
            for(let i=0;i<count;i++) fx(count===3 ? 'orange' : 'bleu',(i-(count-1)/2)*width*.19,width*.09,width*.2,.03);
        }
        for(const [i,[rx,ry]] of anchor.roues.entries()) {
            const dx=(rx-px)*unit,dy=(ry-py)*unit;
            if(player && !this.reduced) this.wheelContacts.push(groundPoint(x+dx,contact+dy,camera));
            if(k.driftMs && !this.reduced)
                fx(k.driftMs>=1400 ? 'orange' : 'bleu',dx,dy,width*(k.driftMs>=600 ? .55 : .4)*pulse,.03,1-i,1).setFlipX(i===0);
            if(dust || k.landingMs || (!this.reduced && k.driftMs))
                fx('fumee',dx*pulse,dy,width*.35*pulse,.02).setFlipX(i===0).setAlpha(!player && depth>=176 ? .25 : .7).setTint(this.kit==='lot1' ? 0xffffff : this.grass);
        }
        if(k.boostMs || k.specialMs) for(const [ex,ey] of anchor.pots) {
            const dx=(ex-px)*unit,dy=(ey-py)*unit;
            const tint=k.specialMs ? 0x85e6ff : 0xffffff;
            fx('turbo',dx,dy,width*.11,.04).setTint(tint);
            fx('flamme',dx,dy,width*(k.specialMs ? .12 : .17)*pulse,.05,.5,0).setTint(tint);
        }
        if(k.jumpMs) fx('ressort',0,0,width*.23,-.01,.5,.15);
        if(k.shield) fx('bulle',0,-height*.48,Math.min(304/this.zoom,width*1.1),.06).setAlpha(!player && depth>=176 ? .25 : .75);
        // Keep the wake below the driver, with room for simultaneous effects.
        const livery=liveries[id];
        const mark=(frame:string,dx:number,dy:number)=>{
            const lift=.022*Math.sin(this.frame*.09+k.id);
            this.sprite('emblemes',frame,x+dx*width,y+(dy+lift)*height,width*.18,depth+.07,.5,.5)
                .setAlpha(!player && depth>=176 ? .25 : .9);
        };
        if(k.boostMs || k.specialMs) mark(livery.boost,0,.105);
        if(k.jumpMs) mark(livery.motif,-.42,.02);
        if(k.shield) mark(livery.shield,.48,-.26);
        if(name==='choc' && !this.reduced) fx('choc',0,0,width*.45,.07);
        if(!player && k.item) fx('icone-'+k.item,width*.48,-height*.75,width*.32,.08);
        return name;
    }
}
