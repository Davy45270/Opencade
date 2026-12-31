import { expect, test } from 'vitest';
import { Engine } from '../src/engines/derapage/engine';
import { at } from '../src/engines/derapage/track';
import { chaseAngle } from '../src/games/derapage/view3d';

// Leaving the road, the camera used to swing round to face it: the kart, drawn
// from behind, then seemed to drive backwards.
test.each([0,2,23,28])('off the road of course %i the kart always drives away from the camera',level=>{
    const track=new Engine(level,28).track;
    for(const index of [5,20,40]) for(const side of [-1,1]) for(const turn of [.4,1,Math.PI/2,2.2,Math.PI]) {
        const from=at(track,index),to=at(track,index+.1);
        const heading=Math.atan2(to.y-from.y,to.x-from.x)+side*turn;
        const vx=Math.cos(heading)*14,vy=Math.sin(heading)*14;
        const kart={x:from.x,y:from.y,angle:heading,vx,vy};
        let camera=heading;
        for(let ms=0;ms<4000;ms+=50) {
            kart.x+=vx*.05;
            kart.y+=vy*.05;
            camera=chaseAngle(track,kart,camera,50);
            // Less than thirty degrees between the camera and the way it goes.
            expect(Math.cos(camera-heading)).toBeGreaterThan(Math.cos(Math.PI/6));
        }
    }
});
