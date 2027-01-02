import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans, lots, portraitLots } from './tesselles-blocks';

const districts=[
    ['Quai de mosaïque',0,'mouettes',3,'ambre'],
    ['Fanions',11,'chats',18,'orange'],
    ['Pointe nord',27,'poissons',28,'azur'],
    ['Rampe aux conteneurs',38,'crabes',42,'rose'],
    ['Trois grues',56,'poulpes',65,'corail'],
    ['Hangars en vagues',67,'pelicans',89,'bleu'],
] as const;

export function tesselles():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:4,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],...required(blocks[i])};
    });
    return {
        folder:'tesselles',decor:'pres',sand:'regate',places,plans,gables,lots,portraitLots,
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'bacFleurs',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['vague','beffroi','thon','convoyeur','vigie','halle'],streetRange:74,
    };
}

const bends=[[0,0],[4,58],[8,-21],[10,0],[15,-54],[23,0],[30,37],[35,0],[41,-77],[45,3],[49,0],[57,18],[61,-28],[67,0],[76,66],[85,0],[96,0]] as const;
export function tessellesShift(index:number,width:number) {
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
