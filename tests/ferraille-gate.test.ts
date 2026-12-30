import { expect, test } from 'vitest';
import { DT, Engine } from '../src/engines/ferraille/engine';
import { LEVELS } from '../src/engines/ferraille/levels';

const levels=LEVELS.flatMap((l,i)=>l.star==='gate' || l.sequence.includes('gate') ? [i] : []);
const press={ x: 1, y: 0, jump: false, fire: true };

/** Hero dropped in front of the last switch door, everything hostile removed. */
function atDoor(level:number) {
    const engine=new Engine();
    engine.loadLevel(level,28);
    const s=engine.state;
    const door=s.modules?.findLast(m=>m.kind==='gate');
    if(!door) throw new Error('Porte absente');
    s.enemies=[]; s.shots=[]; s.grace=1e9;
    s.hero.x=door.x-60; s.hero.y=door.y-s.hero.h; s.hero.vx=s.hero.vy=0;
    return {engine,s,door};
}

test.each(levels)('level %i: shooting at the closed door opens it without aiming up, once against it',level=>{
    const {engine,s,door}=atDoor(level);
    engine.input(press);
    for(let i=0;i<120 && door.value<18;i++) engine.step(DT);
    expect(door.value).toBeGreaterThanOrEqual(18);
    for(let i=0;i<120 && s.hero.x<=door.x+64;i++) engine.step(DT);
    expect(s.hero.x).toBeGreaterThan(door.x+64);
});

test.each(levels)('level %i: the door stays shut for a hero who does not shoot',level=>{
    const {engine,s,door}=atDoor(level);
    engine.input({...press,fire:false});
    for(let i=0;i<180;i++) engine.step(DT);
    expect(door.value).toBe(0);
    expect(s.hero.x+s.hero.w).toBeLessThanOrEqual(door.x+45);
});

test.each(levels)('level %i: shooting away from the door leaves it shut',level=>{
    const {engine,s,door}=atDoor(level);
    s.facing=-1;
    engine.input({...press,x:0});
    for(let i=0;i<30;i++) engine.step(DT);
    expect(door.value).toBe(0);
});
