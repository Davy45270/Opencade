import { required } from '../../engines/derapage/access';
import type { Track } from '../../engines/derapage/track';
import { clearance, layout, offset, station, type Site, type Tour } from './places';
import { roadClearance } from './scenery';

// Low painted groups on the shoulders, with a second bank of trees,
// farm equipment and washing behind them. Distances are from the axis.
const windBanks=[
    [5,-26,18,'lieu2','socle1'],[11,22,17,'lieu6','socle5'],
    [15,-27,20,'lieu5','socle4'],[20,26,22,'lieu3','socle2'],
    [27,-29,22,'lieu4','socle3'],[32,24,16,'lieu1','socle0'],
    [38,-27,20,'lieu2','socle1'],[36,-39,18,'lieu4','bosquet7'],
    [44,-31,19,'lieu5','socle4'],[48,26,21,'lieu3','socle2'],
    [57,26,19,'lieu4','socle3'],[62,-32,23,'lieu1','socle0'],
    [68,25,20,'lieu2','socle1'],[72,-27,21,'lieu6','socle5'],
    [80,-31,25,'lieu5','socle4'],[86,25,19,'lieu3','socle2'],
    [92,-28,21,'lieu4','socle3'],[94,-40,26,'lieu3','bosquet4'],
    [3,-32,17,'lieu2','bosquet2'],[5,29,14,'lieu3','lessive'],
    [8,-28,13,'lieu5','chariot'],[10,36,19,'lieu6','bosquet11'],
    [13,-20,11,'lieu3','manche'],[15,23,14,'lieu2','signal1'],
    [17,-36,23,'lieu3','bosquet4'],[19,33,18,'lieu1','tente'],
    [22,-21,12,'lieu6','etal'],[23,26,17,'lieu5','bosquet8'],
    [26,-34,20,'lieu4','bosquet6'],[28,-23,10,'lieu5','bottes'],
    [30,29,13,'lieu1','signal0'],[32,-36,15,'lieu3','signal2'],
    [34,-21,12,'lieu1','tente'],[36,27,17,'lieu5','bosquet9'],
    [38,-34,18,'lieu1','bosquet0'],[41,20,10,'lieu6','etal'],
    [43,-24,14,'lieu5','chariot'],[44,31,20,'lieu2','bosquet3'],
    [47,23,14,'lieu1','signal0'],[50,32,20,'lieu3','bosquet5'],
    [52,-18,9,'lieu1','bac'],[54,22,10,'lieu5','bottes'],
    [57,30,16,'lieu3','lessive'],[59,-20,12,'lieu3','manche'],
    [62,22,12,'lieu6','etal'],[63,-35,19,'lieu2','bosquet2'],
    [66,32,16,'lieu4','bosquet6'],[69,-22,13,'lieu1','signal0'],
    [72,25,11,'lieu3','lessive'],[75,-30,19,'lieu3','bosquet4'],
    [77,20,13,'lieu5','chariot'],[79,-22,11,'lieu3','manche'],
    [81,30,17,'lieu1','bosquet0'],[83,-36,20,'lieu2','bosquet2'],
    [85,-22,12,'lieu1','tente'],[87,22,12,'lieu5','bottes'],
    [90,-30,17,'lieu3','lessive'],[92,29,17,'lieu4','bosquet7'],
    [94,-22,12,'lieu2','signal1'],[95,19,10,'lieu6','etal'],
] as const;

// The near verge follows each bank independently. Keep clumps off
// adjacent stretches of road where normals cross inside a tight bend.
export function pastureSites(track:Track,tour:Tour,page:string) {
    const sites=new Map<Site,{x:number;y:number;width:number;low:boolean}>();
    const feet=layout(track,tour);
    const groups=tour.places.flatMap(p=>p.left.concat(p.right).filter(site=>p.crowd.includes(site[1])));
    function plant(index:number,lateral:number,width:number,name:string) {
        const point=offset(track,station(track,index),lateral);
        const gap=roadClearance(track,point);
        if(gap<width/2+1.6) return;
        // Leave an opening on approach to each animal family.
        if(Math.abs(lateral)<21 && groups.some(site=>{
            const foot=feet.get(site);
            return foot && Math.hypot(point.x-foot.x,point.y-foot.y)<9.5;
        })) width*=.42;
        sites.set([index,name,lateral,width],{...point,width,low:gap<clearance(track,tour,width)});
    }
    for(const [index,lateral,width,sheet,name] of windBanks)
        if(page===sheet) plant(index,lateral,width,name);
    const grasses=[
        ['lieu1','avoine'],['lieu3','touffe2'],['lieu5','prairieVerte'],['lieu2','touffe1'],
        ['lieu6','touffe5'],['lieu1','touffe0'],['lieu4','touffe3'],['lieu5','touffe4'],
    ] as const;
    for(const side of [-1,1]) {
        let index=side<0 ? .2 : .8;
        for(let j=0;index<96;j++) {
            const k=(j*3+Math.floor(j/5)+Math.floor(j/13)+side+1)%grasses.length;
            const size=9+2.5*Math.sin(j*1.72+side);
            const [sheet,tuft]=required(grasses[k]);
            if(page===sheet) plant(index,side*(11.6+size*.5+.6*Math.cos(j*2.7)),size,tuft);
            const [bank,flower]=required(grasses[(k+3)%grasses.length]);
            if(page===bank && j%3!==1)
                plant((index+.53)%96,side*(21+2*Math.sin(j)),size*1.25,flower);
            // Long banks of seed heads on the outer slopes, broken at
            // the watercourse and the approaches to the lookouts.
            if(side<0 && (index<44 || index>62) && j%4!==0 && page===bank)
                plant((index+1.35)%96,-34+3*Math.sin(j),size*1.45,flower);
            index+=1.04+.61*Math.cos(j*2.36+side);
        }
    }
    return sites;
}
