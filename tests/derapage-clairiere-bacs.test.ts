import { expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { Meadow } from '../src/games/derapage/meadow';
import { meadowScenery } from '../src/games/derapage/scenery';
import { tours } from '../src/games/derapage/places';
import { clairiereShift } from '../src/games/derapage/clairiere';
import { projectPoint, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

test.each([390,844])('at most three hydrangea tubs per lap and one per view at %i',cols=>{
    const track=new Engine(18,28).track,art=new Meadow({} as never,'panda',18);
    const course=required(tours[18]),width=640*cols/(1234-cols);
    art.tour=course;
    const sprite=vi.spyOn(art,'sprite').mockImplementation(()=>({}) as never);
    const tubs=new Set<number>();
    let peak=0;
    try {
        tourCamera(width,course.camera);
        for(const [i,p] of track.points.entries()) {
            const q=required(track.points[(i+1)%96]);
            const camera={...p,angle:Math.atan2(q.y-p.y,q.x-p.x),shift:clairiereShift(i,width)};
            let count=0;
            for(const [j,item] of meadowScenery(track).entries()) {
                if(!item.obstacle) continue;
                const a=projectPoint(item,camera);
                if(!a) continue;
                sprite.mockClear();
                art.obstacle(item,a,182-a.depth,track);
                for(const [,name,x,y,w] of sprite.mock.calls) if(name==='bacFleurs') {
                    tubs.add(j);
                    if(Math.abs(x-180)<width/2+w*.52 && y-w<640) count++;
                }
            }
            peak=Math.max(peak,count);
        }
    } finally { setCameraHeight(7); }
    console.log({cols,tubs:tubs.size,peak});
    expect.soft(tubs.size).toBeLessThanOrEqual(3);
    expect(peak).toBeLessThanOrEqual(1);
});
