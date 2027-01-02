import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './bocage-blocks';

const districts=[
    ['Ferme de granit',0,'veaux',13,'cloches'],
    ['Chemin creux',17,'lapins',25,'lierre'],
    ['Verger',31,'agneaux',39,'fleurs'],
    ['Lande aux ajoncs',53,'bourdons',61,'soleil'],
    ['Mare du moulin',62,'canetons',73,'poissons'],
    ['Marché de printemps',79,'ecureuils',89,'fanions'],
] as const;

export function bocage():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:9,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],left:[...required(blocks[i]).left],right:[...required(blocks[i]).right]};
    });
    return {
        folder:'bocage',decor:'pres',sand:'bocage',places,plans,gables,
        lots:{
            19.36:[15,0,17,18],
            1.76:[13,0,17,48],
            9.68:[15,0,17,18],
            29.92:[13,0,17,24],
            22.72:[13,0,17,18],
            25.96:[17,0,17,24],
            50.36:[15,0,17,18],
            32.76:[13,-6,17,24],
            40.68:[13,3,17,36],
            60.92:[13,-6,17,18],
            58.7:[13,0,17,24],
            60.45:[15,0,17,18],
            76.96:[13,0,17,18],
            63.36:[13,0,17,18],
            69.48:[13,-3,17,18],
            80.36:[13,0,17,18],
            86.48:[13,0,17,24],
            93.96:[13,0,17,18],
        },
        portraitLots:{
            19.36:[17,3,28,72],
            1.76:[13,6,21,60],
            9.68:[11,0,29,60],
            29.92:[17,0,29,72],
            22.72:[11,0,29,60],
            25.96:[11,0,29,48],
            50.36:[15,-6,28,72],
            32.76:[11,-6,23,60],
            40.68:[11,3,29,72],
            60.92:[19,0,29,60],
            58.7:[11,0,29,72],
            60.45:[11,0,29,60],
            76.96:[11,0,29,60],
            63.36:[11,0,29,60],
            69.48:[11,-6,25,24],
            80.36:[11,0,29,60],
            86.48:[11,0,29,60],
            93.96:[11,0,29,60],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'soucheBocage',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['puits','trogne','pommier','vague','moulin','kiosque'],streetRange:74,
    };
}

const bends=[[0,0],[5,55],[26,55],[40,45],[53,45],[68,45],[82,-56],[96,0]] as const;
export function bocageShift(index:number,width:number) {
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
