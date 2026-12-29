/* global console */
import { humanRun } from './derapage-human.js';
import assert from 'node:assert/strict';
const { Engine }=await import('../src/engines/derapage/engine.ts');
const { bendAt, nearest, wrap }=await import('../src/engines/derapage/track.ts');
const { analogSteer, FULL_DEFLECTION }=await import('../src/engines/derapage/physics.ts');
const { Random }=await import('../src/engines/shared/random.ts');

// Solo time trials isolate the controls from contact with the pack. Z36 supplies
// heading noise, nine-frame observation cadence and one observation of delay.
// Endpoint jitter is uniform ±3 px per axis, held until the next sample.
// Both thumb displacement and endpoint noise are in CSS pixels.
// Portrait fills the space between the 52 px HUD and the 92 px controls.
for(const [width,height] of [[390,844],[360,740]]) {
    const originX=width/2, canvasHeight=height-92-52, originY=canvasHeight*.75;
    const move=(x,y)=>{
        assert(x>=0 && x<=width && y>=96*canvasHeight/640 && y<=canvasHeight,'thumb inside steering area');
        return {dx:x-originX,dy:y-originY};
    };
    for(const range of [0,40,60]) for(const manual of [false,true]) {
        let turns=0,hits=0,straight=0,frames=0,error=0,time=0;
        const levels=[0,2,4,9,14,17,19,26,28,29];
        for(const level of levels) {
            const random=new Random(67);
            let held=0,steer=0,heading,extended=false,desired=false,hit=false,previous=false;
            class Trial extends Engine {
                get kartCount() {return 1;}
                input(command) {
                    const k=this.karts[0], t=this.track, n=nearest(t,k);
                    const bend=bendAt(t,n.index);
                    if(this.frames%9===0) {
                        // Request slip in bends on laps 1 and 3. Lap 2 is a no-slip control.
                        const wanted=bend>4/96 && k.lap!==1;
                        if(wanted && !desired) { turns++; hit=false; }
                        desired=wanted;
                        const jitter=()=>6*random.next()-3;
                        const reach=FULL_DEFLECTION;
                        const {dx:x,dy:y}=move(originX+reach*Math.cos(command.heading)+jitter(),originY+reach*Math.sin(command.heading)+jitter());
                        heading=Math.atan2(y,x);
                        extended=Math.hypot(x,y)>=34; // 80% of the former 10–40 px range
                        // A relative command holds 1.25 times the observed angular error.
                        const demand=Math.max(-1,Math.min(1,wrap(command.heading-k.angle)*1.25));
                        const {dx}=move(originX+Math.sign(demand)*(6+Math.abs(demand)*(range-6))+jitter(),originY);
                        if(range) steer=range===FULL_DEFLECTION?analogSteer(dx):Math.sign(dx)*Math.min(1,Math.max(0,Math.abs(dx)-6)/(range-6));
                    }
                    const strong=range?Math.abs(steer)>=.85:extended && Math.abs(wrap(heading-k.angle))>=1.02;
                    held=strong?held+1:0;
                    const drift=manual?desired:held>=15;
                    super.input(range?{steer,drift,bonus:false,assist:command.assist}:{...command,heading,drift});
                }
                step(ms) {
                    super.step(ms);
                    const k=this.karts[0],t=this.track,n=nearest(t,k);
                    frames++; error+=nearest({...t,points:t.racingLine},k).distance;
                    if(k.driftMs>0 && !previous) {
                        if(bendAt(t,n.index)<=4/96) straight++;
                        else if(desired && !hit) {hits++;hit=true;}
                    }
                    previous=k.driftMs>0;
                    if(k.lap===3) time+=k.finishMs;
                }
            }
            assert.equal(humanRun(level,true,undefined,Trial).laps,3,String(level));
        }
        console.log(width,height,range||'absolu',manual?'bouton':'auto',
            (time/(levels.length*3000)).toFixed(3),'s/tour',(error/frames).toFixed(4),'écart',hits+'/'+turns,'virages',straight,'en ligne droite');
    }
}
