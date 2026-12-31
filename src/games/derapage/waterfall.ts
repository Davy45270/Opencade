import type Phaser from 'phaser';
import { FALL, FALL_FRAMES, drawFall } from './waterfall-art';
import type { waterfall } from './view3d';

/** Painted once per frame of the loop when the circuit has a waterfall; false without a canvas (tests). */
const texture=(textures:Phaser.Textures.TextureManager,frame:number):string|null=>{
    const name=`derapage-waterfall-${String(frame)}`;
    if(textures.exists(name)) return name;
    if(typeof HTMLCanvasElement==='undefined') return null;
    const canvas=textures.createCanvas(name,FALL.width,FALL.height);
    if(!canvas) return null;
    drawFall(canvas.context,frame);
    canvas.refresh();
    return name;
};
export function placeFall(fall:NonNullable<ReturnType<typeof waterfall>>) {
    const width=Math.abs(fall.right.x-fall.left.x)*FALL.width/FALL.water;
    const height=fall.height*fall.middle.scale*FALL.height/(FALL.foot-FALL.top);
    return {x:fall.middle.x,y:fall.middle.y-height*(FALL.foot/FALL.height-.5),width,height};
}
/** Gives the pictures back once the race has left the circuit; called after the sprites of the last frame are hidden. */
export function dropFall(textures:Phaser.Textures.TextureManager):void {
    for(let i=0;i<FALL_FRAMES;i++) { const name=`derapage-waterfall-${String(i)}`; if(textures.exists(name)) textures.remove(name); }
}
export function fallTexture(textures:Phaser.Textures.TextureManager,time:number):string|null {
    return texture(textures,Math.floor(time/110)%FALL_FRAMES);
}
