import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans, lots, portraitLots } from './brumes-blocks';

const districts=[
    ['Source',0,'pandas',5,'ambre'],
    ['Rocailles',7,'grues',18,'orange'],
    ['Allée de sable',21,'roux',25,'azur'],
    ['Terrasse de chaume',33,'petits',46,'rose'],
    ['Cascade',54,'danseurs',61,'corail'],
    ['Col des bambous',76,'complices',89,'bleu'],
] as const;

export function brumes():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:4,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],...required(blocks[i])};
    });
    return {
        folder:'brumes',decor:'pres',sand:'jardin',places,plans,gables,lots,portraitLots,
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'bacFleurs',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['fontaine','equilibre','spirale','terrasses','chute','pavillon'],streetRange:74,
    };
}

const bends=[[0,0],[2,36],[6,0],[11,-28],[17,0],[23,64],[29,0],[36,0],[40,65],[46,0],[59,0],[64,-66],[70,0],[77,81],[83,0],[96,0]] as const;
export function brumesShift(index:number,width:number) {
    if(width>=640) return 0;
    for(let i=1;i<bends.length;i++) {
        const [end,b]=required(bends[i]);
        if(index>end) continue;
        const [start,a]=required(bends[i-1]);
        const t=(index-start)/(end-start);
        return (a+(b-a)*t*t*(3-2*t))*Math.min(1,width/296);
    }
    return 0;
}
