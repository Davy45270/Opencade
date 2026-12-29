import type Phaser from 'phaser';
import type { CharacterId } from '../../characters/model';
import type { Kart } from '../../engines/derapage/physics';
import { wrap, type Vec } from '../../engines/derapage/track';
import { TREE_SPRITES, paintedTree } from './tree-sprites';
import type { Scenery } from './scenery';
import { BEHIND, FOCAL, HORIZON, groundPoint, projectPoint, type Camera } from './view3d';
import { driverPage, MeadowAtlas, meadowKey, type Kit } from './meadow-atlas';


export const MEADOW_HEIGHT=(640*.78-HORIZON)*BEHIND/FOCAL;
/** Physical canvas dimensions. Hold one scale across all poses of a driver. */
export function playerScale(width:number,height:number,dpr:number,silhouette=466):number {
    return Math.min(1,width>height ? height*.27/silhouette : 293*dpr/(3*440));
}
export function turnStage(yaw:number,previous=0):number {
    const degrees=wrap(yaw)*180/Math.PI;
    const held=previous*Math.sign(degrees);
    return Math.sign(degrees)*[6,16,28].filter((threshold,i)=>Math.abs(degrees)+1e-8>=threshold-(held>i ? 3 : 0)).length;
}
export function pose(k:Kart,stage:number,impact:boolean):string {
    if(k.finishMs!==null) return 'joie';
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
export class Meadow extends MeadowAtlas {
    wheelContacts:Vec[]=[];
    private gate?:Phaser.GameObjects.Container;
    private pool:Phaser.GameObjects.Image[]=[];
    private count=0;
    private turns:number[]=[];
    private zoom=1;
    private frame=0;
    private reduced=false;
    constructor(private owner:Phaser.Scene,hero:CharacterId,level=0) { super(owner,hero,level); }
    get driverHeight():number {
        return this.anchors[driverPage(this.hero,this.hero)]?.droit?.utile[1] ?? 466;
    }
    reset():void { this.turns=[]; }
    begin(zoom:number,frame:number,reduced:boolean):void {
        for(let i=0;i<this.count;i++) this.pool[i]?.setVisible(false);
        this.gate?.setVisible(false);
        this.wheelContacts=[];
        this.count=0;
        this.zoom=zoom;
        this.frame=reduced ? 0 : frame;
        this.reduced=reduced;
    }
    override destroy():void {
        for(const image of this.pool) image.destroy();
        this.pool=[];
        this.gate?.destroy();
        super.destroy();
    }
    sprite(page:string,name:string,x:number,y:number,width:number,depth:number,ox=.5,oy=1,height?:number) {
        const key=meadowKey(page);
        const image=this.pool[this.count++] ??= this.owner.add.image(0,0,key,name);
        image.setCrop().clearTint().setTexture(key,name).setOrigin(ox,oy).setDepth(depth).setPosition(x,y).setVisible(true).setFlip(false,false).setRotation(0).setAlpha(1);
        const pivot=page==='decor' && this.decor[name]?.pivot;
        if(pivot) image.setOrigin(pivot[0]/image.frame.width,pivot[1]/image.frame.height);
        const w=Math.min(width,image.frame.width/this.zoom);
        return image.setDisplaySize(w,Math.min(image.frame.height/this.zoom,height ?? w*image.frame.height/image.frame.width));
    }
    sky(width:number,angle:number,backdrop?:Phaser.GameObjects.Graphics) {
        const height=Math.min(HORIZON,724/this.zoom), span=height*2044/724;
        const start=180-width/2-(((this.reduced ? 0 : angle/Math.PI)+.28)%1+1)%1*span;
        for(let i=0;i<=Math.ceil(width/span);i++) {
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
            .setRotation(Math.PI/4+Math.atan2(dy,dx)/2).setAlpha(Math.min(1,(1-pixels)*10)).setVisible(true);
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
    obstacle(tree:Vec & {radius:number},a:Screen,depth:number):string {
        const name=paintedTree(this.kit,tree);
        const diameter=2*tree.radius*a.scale;
        if(name==='rocher') this.sprite('decor',name,a.x,a.y,diameter,depth);
        else {
            const frame=TREE_SPRITES[`${name}_side`];
            this.sprite('arbres',name,a.x,a.y,diameter*3*frame.w/frame.h,depth);
        }
        return name;
    }
    prop(item:Scenery,a:Screen,depth:number):string {
        const name=item.kind==='sign' ? item.mirror ? 'gauche' : 'droite' :
            item.kind==='stand' ? 'tribune' : item.kind==='flag' ? 'fanions' : item.kind==='fence' ? 'barriere' :
            item.kind==='rock' ? 'rocher' : item.kind==='hay' ? 'foin' : 'buisson';
        const width=a.scale*(name==='tribune' || item.kind==='sign' ? 2*item.radius : name==='barriere' || name==='fanions' ? 8 : 5);
        this.sprite('decor',name,a.x,a.y,width,depth);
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
    kart(k:Kart,id:CharacterId,yaw:number,camera:Camera,scale:number,depth:number,impact:boolean,dust:boolean):string|undefined {
        const a=projectPoint(k,camera);
        if(!a) return;
        const stage=this.turns[k.id]=turnStage(yaw,this.turns[k.id]);
        const page=driverPage(id,this.hero), name=pose(k,stage,impact);
        const anchor=this.anchors[page]?.[name];
        if(!anchor) return;
        const player=k.id===0;
        const unit=player ? scale/this.zoom : Math.min(1/this.zoom,4*a.scale/224);
        const width=(player ? 488 : 192)*unit, height=(player ? 512 : 224)*unit;
        const contact=a.y;
        const x=a.x,y=contact-(k.jumpHeight ?? 0)*a.scale;
        const [px,py]=anchor.pivot;
        const fx=(frame:string,dx:number,dy:number,w:number,z:number,ox=.5,oy=.5)=>this.sprite('effets',frame,x+dx,y+dy,w,depth+z,ox,oy);
        this.sprite('effets','ombre',x,contact,width,1.8,.5,.5);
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
                fx('fumee',dx*pulse,dy,width*.35*pulse,.02).setFlipX(i===0).setAlpha(.7).setTint(this.kit==='lot1' ? 0xffffff : this.grass);
        }
        if(k.boostMs || k.specialMs) for(const [ex,ey] of anchor.pots) {
            const dx=(ex-px)*unit,dy=(ey-py)*unit;
            const tint=k.specialMs ? 0x85e6ff : 0xffffff;
            fx('turbo',dx,dy,width*.11,.04).setTint(tint);
            fx('flamme',dx,dy,width*(k.specialMs ? .12 : .17)*pulse,.05,.5,0).setTint(tint);
        }
        if(k.jumpMs) fx('ressort',0,0,width*.23,-.01,.5,.15);
        if(k.shield) fx('bulle',0,-height*.48,Math.min(304/this.zoom,width*1.1),.06).setAlpha(.75);
        if(name==='choc' && !this.reduced) fx('choc',0,0,width*.45,.07);
        if(!player && k.item) fx('icone-'+k.item,width*.48,-height*.75,width*.32,.08);
        return name;
    }
}
