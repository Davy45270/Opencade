import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './vineyard-blocks';

const districts=[
    ['Treille au coq',0,'anons',5,'feuilles'],
    ['Restanques',21,'chevres',24,'flammeches'],
    ['Vignes à la corne',38,'renards',40,'raisins'],
    ['Grange haute',46,'chats',52,'etoiles'],
    ['Cour du pressoir',63,'lapins',65,'lampions'],
    ['Puits',75,'moineaux',84,'fleurs'],
] as const;

export function vineyard():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:span==='lampions' ? 'wood' : 'asphalt',petals:14,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],left:[...required(blocks[i]).left],right:[...required(blocks[i]).right]};
    });
    return {
        folder:'vendanges',decor:'pres',sand:'vineyard',places,plans,gables,
        lots:{
            18.48:[13,11,22,12],
            1.68:[14,0,22,12],
            9.24:[12,0,22,12],
            35.96:[12,-12,21,12],
            22.36:[12,-12,20,12],
            28.48:[30,2,22,24],
            45.04:[14,21,22,12],
            38.64:[13,-9,22,12],
            41.52:[12,-4,20,0],
            60.96:[12,0,21,12],
            47.36:[28,0,22,24],
            53.48:[20,8,20,-20],
            73.56:[17,14,21,24],
            63.96:[12,0,22,72],
            68.28:[12,0,22,72],
            76.68:[14,0,20,12],
            93.48:[12,0,22,12],
            84.24:[14,0,22,12],
        },
        portraitLots:{
            18.48:[13,11,24,72],
            1.68:[10,0,30,72],
            9.24:[13,0,31,12],
            35.96:[23,-13,27,12],
            22.36:[10,-12,22,12],
            45.04:[14,21,25,24],
            38.64:[11,0,28,12],
            41.52:[10,-4,22,0],
            60.96:[12,0,30,72],
            53.48:[18,8,21,-20],
            73.56:[17,20,26,72],
            63.96:[24,0,32,12],
            68.28:[20,0,22,12],
            76.68:[14,-6,32,72],
            93.48:[10,0,31,72],
            84.24:[20,0,31,12],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'tonneauVigne',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['coq','marches','corne','grange','vis','margelle'],streetRange:94,
    };
}

const bends=[[0,0],[11,20],[22,32],[40,24],[49,24],[67,20],[85,7],[96,0]] as const;
export function vineyardShift(index:number,width:number) {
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
