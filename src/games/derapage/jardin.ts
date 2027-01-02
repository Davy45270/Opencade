import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './jardin-blocks';

const districts=[
    ['Grille dorée',0,'ecureuils',10,'ambre'],
    ['Orangerie',25,'lapins',28,'orange'],
    ['Château d’ardoise',37,'colombes',40,'azur'],
    ['Fontaines',48,'canetons',59,'rose'],
    ['Jardins en creux',61,'herissons',69,'corail'],
    ['Parterres au paon',73,'mesanges',89,'bleu'],
] as const;

export function jardin():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:4,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],left:[...required(blocks[i]).left],right:[...required(blocks[i]).right]};
    });
    return {
        folder:'jardin',decor:'pres',sand:'jardin',places,plans,gables,
        lots:{
            2:[13,0,22,18],
            11:[13,0,22,18],
            22:[13,0,22,18],
            25.96:[13,0,22,36],
            30.28:[13,-3,22,24],
            35.56:[13,0,21,36],
            37.88:[13,0,21,36],
            41.84:[13,0,21,18],
            46.68:[13,0,22,24],
            49.04:[13,0,22,18],
            53.72:[13,0,22,18],
            59.44:[13,0,22,18],
            61.96:[15,0,22,18],
            66.28:[13,0,21,18],
            71.56:[13,0,22,18],
            74.84:[15,-3,21,18],
            83.12:[13,0,22,18],
            93.24:[13,0,22,18],
        },
        portraitLots:{
            2:[11,0,29,72],
            11:[11,0,29,60],
            22:[11,0,29,60],
            25.96:[11,0,28,60],
            30.28:[11,-6,28,60],
            35.56:[11,3,28,72],
            37.88:[11,0,27,60],
            41.84:[11,0,29,60],
            46.68:[11,0,29,60],
            49.04:[11,0,29,60],
            53.72:[11,0,29,60],
            59.44:[11,-3,29,72],
            61.96:[11,0,29,60],
            66.28:[11,0,29,72],
            71.56:[11,0,29,72],
            74.84:[11,-6,28,60],
            83.12:[11,0,29,72],
            93.24:[11,0,29,72],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'bacBuis',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['portail','serre','palais','escalier','grotte','paon'],streetRange:74,
    };
}

const bends=[[0,0],[9,0],[16,70],[22,0],[31,36],[35,0],[41,49],[44,65],[49,56],[53,48],[58,0],[61,-64],[66,0],[75,43],[81,0],[96,0]] as const;
export function jardinShift(index:number,width:number) {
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

// Tilt towards the top of the cascade on the long outside bend.
// The kerbs, pool, shadows and sky all use the same lens.
export function gardenHorizon(index:number,width:number) {
    if(width<640) return 212;
    const t=Math.max(0,Math.min(1,(index-37)/6,(59-index)/6));
    return 212+118*t*t*(3-2*t);
}
