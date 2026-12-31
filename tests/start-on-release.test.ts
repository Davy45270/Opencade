import { afterEach, expect, test, vi } from 'vitest';
import { PlaySession, setupPause } from '../src/shell/pause';
import { Inputs } from '../src/shell/input';

afterEach(()=>{ vi.unstubAllGlobals(); });
function touch(type:string,pointerId=1):Event {
    const event=new Event(type,{cancelable:true});
    Object.defineProperties(event,{pointerId:{value:pointerId},pointerType:{value:'touch'}});
    return event;
}
function stage(onRelease:boolean) {
    const area=new EventTarget(), page=Object.assign(new EventTarget(),{ hidden:false, body:{classList:{toggle(){ /* no page */ }}},
        querySelector:(selector:string)=>selector==='#play-area' ? area : null, querySelectorAll:()=>[] });
    vi.stubGlobal('document',page); vi.stubGlobal('window',new EventTarget()); vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener(){ /* fixed */ },removeEventListener(){ /* fixed */ }}));
    const session=new PlaySession(true); session.startOnRelease=onRelease;
    setupPause(new Inputs(),session);
    const seen:string[]=[];
    for(const type of ['pointerdown','pointermove','pointerup']) area.addEventListener(type,()=>{ seen.push(type); });
    return {area,session,seen};
}
test('the touch that starts a kart race begins it on release, is marked for the game and still reaches the page',()=>{
    const {area,session,seen}=stage(true);
    area.dispatchEvent(touch('pointerdown'));
    expect(session.state).toBe('ready');
    expect(session.startingTouch).toBe(1);
    // The page listens to it to switch the sound on.
    expect(seen).toContain('pointerdown');
    area.dispatchEvent(touch('pointerup',2));
    expect(session.state).toBe('ready');
    area.dispatchEvent(touch('pointerup'));
    expect(session.state).toBe('playing');
    area.dispatchEvent(touch('pointerdown'));
    expect(session.startingTouch).toBeNull();
});
test('elsewhere the first touch still starts at once and reaches the game',()=>{
    const {area,session,seen}=stage(false);
    area.dispatchEvent(touch('pointerdown'));
    expect(session.state).toBe('playing');
    expect(seen).toContain('pointerdown');
});
test('a second finger does not take the start away from the first',()=>{
    const {area,session}=stage(true);
    area.dispatchEvent(touch('pointerdown',1));
    area.dispatchEvent(touch('pointerdown',2));
    area.dispatchEvent(touch('pointercancel',2));
    expect(session.startingTouch).toBe(1);
    area.dispatchEvent(touch('pointerup',1));
    expect(session.state).toBe('playing');
});
