import { describe, expect, test } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { at } from '../src/engines/derapage/track';
import { clearScale, leadY, rivalSize, topScale } from '../src/games/derapage/kart-sprites';

// CSS centre of the boost button from the right and bottom edges, its half side and rounded corners (style.css).
const HALF=28, CORNER=12, AHEAD=52;
/** The buttons from above, in units of the picture: Élan, Bonus, Dérapage, from the right and bottom edges in style.css. */
function buttons(width:number,height:number,inset:number) {
    const css=height/640, upright=height>width;
    const places=upright ? [[6+92+28,6+28,HALF],[6+152+28,6+28,HALF],[6+44,6+44,44]] : [[6+60+28,6+94+28,HALF],[6+28,6+94+28,HALF],[6+44,6+44,44]];
    return (places as [number,number,number][]).map(([right,bottom,half])=>({x:180+(width/2-right)/css,y:(height-bottom-inset)/css,half:half/css}));
}
test('the kart sits at 460 heading up, 330 sideways, 200 down',()=>{
    for(const [angle,y] of [[-Math.PI/2,460],[0,330],[Math.PI,330],[Math.PI/2,200]] as const) expect(leadY(angle)).toBeCloseTo(y);
});
describe.each([[360,480,3,0],[360,520,2,0],[360,640,3,0],[360,700,3,0],[360,740,3,0],[390,844,3,34],[600,836,1.35,0],[667,375,2,0],[844,390,3,0]])('%ix%i',(width,height,dpr,inset)=>{
    test('on the thirty circuits no button covers the next 52 metres of road, over its whole width',()=>{
        const css=height/640, zoom=css*dpr, page=buttons(width,height,inset), corner=CORNER/css;
        let worst=Infinity, place='', smallest=Infinity;
        for(let level=0;level<30;level++) {
            const t=new Engine(level).track, scale=Math.min(topScale(zoom,dpr),...page.map(button=>clearScale(button,t)));
            smallest=Math.min(smallest,scale/topScale(zoom,dpr));
            for(let along=.5;along<t.length;along+=3.7) {
                const middle=at(t,along), next=at(t,along+1), angle=Math.atan2(next.y-middle.y,next.x-middle.x);
                const own=required(t.widths[t.distances.findIndex(d=>d>along)-1])/2;
                for(const across of [-.85,-.6,0,.6,.85]) for(let far=4;far<=AHEAD;far+=2) {
                    const kart={x:middle.x-Math.sin(angle)*own*across,y:middle.y+Math.cos(angle)*own*across};
                    const p=at(t,along+far), q=at(t,along+far+1), long=Math.hypot(q.x-p.x,q.y-p.y);
                    const half=required(t.widths[t.distances.findIndex(d=>d>(along+far)%t.length)-1])/2;
                    for(const side of [-1,-.5,0,.5,1]) {
                        const x=180+(p.x-(q.y-p.y)/long*half*side-kart.x)*scale, y=leadY(angle)+(p.y+(q.x-p.x)/long*half*side-kart.y)*scale;
                        for(const button of page) {
                        const gap=Math.hypot(Math.max(0,Math.abs(x-button.x)-button.half+corner),Math.max(0,Math.abs(y-button.y)-button.half+corner))-corner;
                        if(gap<worst) { worst=gap; place=`circuit ${String(level+1)} ${String(along)} +${String(far)} ${String(side)}`; }
                        }
                    }
                }
            }
        }
        expect(worst,place).toBeGreaterThan(0);
        // Worst circuit: today's phones lose a tenth of the size of the road, short screens up to a half.
        expect(smallest).toBeGreaterThan(height>=740 ? .85 : height>=640 ? .75 : .45);
    });
});
test('without the painted sets a rival stays within two screen pixels per painted one',()=>{
    for(const zoom of [390*3/640,844*3/640,932*3/640]) {
        expect(.92*rivalSize(90,zoom)*zoom/84).toBeLessThanOrEqual(2+1e-9);
        expect(rivalSize(5,zoom)).toBe(5);
    }
});
