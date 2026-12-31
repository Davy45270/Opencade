import type Phaser from 'phaser';

type Manager=Phaser.Textures.TextureManager;
const pending=new WeakMap<Manager,{keys:string[];done:Promise<void>;bytes:number}>();
let serial=0;

export function pendingTextures(textures:Manager) {
    return pending.get(textures);
}

/** Release the public key immediately, but keep the source alive until
 * Phaser has submitted the frame. All courses share the same manager. */
export function retireTexture(textures:Manager,key:string,bytes=0):void {
    if(!textures.exists(key)) return;
    const retired='derapage-retired-'+String(++serial);
    textures.renameTexture(key,retired);
    const batch=pending.get(textures);
    if(batch) {
        batch.keys.push(retired);
        batch.bytes+=bytes;
        return;
    }
    const keys=[retired],events=textures.game.events;
    let finish!:()=>void;
    const done=new Promise<void>(resolve=>{ finish=resolve; });
    pending.set(textures,{keys,done,bytes});
    // A render pass is synchronous. If rendering stops, a later task
    // can safely drain the detached sources even without another frame.
    const drain=()=>{
        if(pending.get(textures)?.done!==done) return;
        clearTimeout(timer);
        for(const name of keys) if(textures.exists(name)) textures.remove(name);
        pending.delete(textures);
        finish();
    };
    const timer=setTimeout(()=>{
        events.off('postrender',drain);
        drain();
    },100);
    events.once('postrender',drain);
}
