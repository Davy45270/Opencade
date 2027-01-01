import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './cliff-blocks';

const districts=[
    ['Port',0,'mouettes',9,'pavillons'],
    ['Galeries du rocher',11,'lezards',20,'citrons'],
    ['Corniche',31,'cormorans',38,'nacre'],
    ['Aquarium',39,'poulpes',42,'poissons'],
    ['Villas hautes',52,'chats',63,'roses'],
    ['Épingle des embruns',80,'crabes',91,'etoiles'],
] as const;

export function cliff():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:0,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],left:[...required(blocks[i]).left],right:[...required(blocks[i]).right]};
    });
    return {
        folder:'rocher',decor:'pres',sand:'cliff',places,plans,gables,
        lots:{
            2.55:[30,0,16,0],
            0.55:[20,0,22,20],
            7.7:[32,0,21,0],
            9.9:[24,0,18,0],
            29.9:[24,0,21,0],
            11.55:[20,0,22,0],
            13.55:[30,0,16,0],
            27.7:[32,-14,28,20],
            37.9:[50,-10,19,0],
            31.55:[18,18,17,-20],
            33.55:[12,18,19,0],
            35.7:[18,14,22,-20],
            41.55:[32,10,17,20],
            50.9:[24,0,19,0],
            39.55:[20,0,25,0],
            48.7:[32,-18,22,0],
            54.55:[30,0,18,0],
            78.9:[24,0,20,0],
            52.55:[54,6,26,20],
            76.7:[32,4,21,20],
            94.9:[32,0,19,40],
            80.55:[20,18,24,-20],
            82.55:[16,6,18,-20],
            92.7:[32,-12,21,0],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'bornePort',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['phare','aiguille','dauphin','colonne','belvedere','conque'],streetRange:110,
    };
}
