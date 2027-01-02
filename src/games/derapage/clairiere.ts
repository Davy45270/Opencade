import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans, lots, portraitLots } from './clairiere-blocks';

const districts=[
    ['Cave',0,'blaireaux',9,'ambre'],
    ['Murs clairs',12,'chouettes',16,'orange'],
    ['Vignes',22,'ecureuils',31,'azur'],
    ['Clairière',40,'faons',56,'rose'],
    ['Pressoir',63,'herissons',70,'corail'],
    ['Ruisseau',73,'canards',80,'bleu'],
] as const;

export function clairiere():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:4,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],...required(blocks[i])};
    });
    return {
        folder:'clairiere',decor:'pres',sand:'jardin',places,plans,gables,lots,portraitLots,
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:3,open:'ouvert'},
        resident:{obstacle:'bacFleurs',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['voute','tour','cep','vernisse','vis','roue'],streetRange:74,
        autumn:true,
    };
}

const bends=[[0,0],[3,64],[7,0],[12,0],[15,-70],[19,0],[25,0],[29,47],[33,0],[37,15],[39,55],[40,70],[41,78],[42,76],[43,51],[46,0],[60,0],[64,77],[68,0],[80,0],[84,-58],[89,0],[96,0]] as const;
export function clairiereShift(index:number,width:number) {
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
