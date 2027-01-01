import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './marsh-blocks';

const districts=[
    ['Roselière',0,'canetons',16,'epis'],
    ['Port des barques',22,'loutres',24,'flotteurs'],
    ['Chenal de l’écluse',36,'herons',38,'lanternes'],
    ['Pointe des saules',47,'rainettes',49,'frondes'],
    ['Passerelle',57,'colverts',60,'fanions'],
    ['Nichoirs',71,'troglodytes',78,'nids'],
] as const;

export function marsh():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:span==='fanions' ? 'wood' : 'asphalt',petals:0,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],left:[...required(blocks[i]).left],right:[...required(blocks[i]).right]};
    });
    return {
        folder:'roseaux',decor:'pres',sand:'marsh',places,plans,gables,
        lots:{
            19.36:[14,0,21,6],
            1.76:[14,0,21,6],
            9.68:[14,0,21,6],
            23.12:[14,0,21,6],
            34.32:[14,0,21,6],
            28.16:[16,0,21,6],
            45.68:[14,0,21,6],
            36.88:[18,0,19,6],
            58.12:[16,0,19,6],
            63.16:[14,0,21,6],
            93.0:[14,0,21,6],
            73.0:[16,0,21,6],
            82.0:[15,0,21,6],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'soucheMarais',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['cygne','guet','ecluse','patriarche','cloche','colonie'],streetRange:94,
    };
}

const bends=[[0,0],[9,38],[27,12],[39,34],[51,-15],[62,14],[84,4],[96,0]] as const;
export function marshShift(index:number,width:number) {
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
