import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './mountain-blocks';

const districts=[
    ['Bergerie',0,'belles',7,'cloches'],
    ['Pâture',11,'brunes',24,'fanions'],
    ['Fromagerie',31,'tachetees',34,'rubans'],
    ['Rampe de schiste',39,'noires',52,'lampions'],
    ['Châtaigneraie',56,'rousses',59,'feuilles'],
    ['Pont de bois',76,'blanches',89,'flammes'],
] as const;

export function mountain():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:span==='flammes' ? 'wood' : 'asphalt',petals:9,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],left:[...required(blocks[i]).left],right:[...required(blocks[i]).right]};
    });
    return {
        folder:'chevres',decor:'pres',sand:'mountain',places,plans,gables,
        lots:{
            9.68:[13,0,22,18],
            0.88:[15,0,22,18],
            4.84:[13,0,22,18],
            28.6:[13,0,22,18],
            12.6:[15,0,21,18],
            19.8:[13,0,21,36],
            38.04:[13,-3,22,18],
            31.64:[17,0,22,24],
            34.52:[13,3,22,36],
            53.96:[13,0,22,18],
            40.36:[15,0,22,18],
            46.48:[15,-3,21,18],
            57.6:[17,0,20,18],
            64.8:[13,0,22,48],
            73.6:[17,0,20,18],
            93.6:[15,0,21,18],
            77.6:[13,-3,22,24],
            84.8:[15,0,22,18],
        },
        portraitLots:{
            9.68:[11,0,28,72],
            0.88:[13,0,29,60],
            4.84:[11,0,29,60],
            28.6:[11,0,29,72],
            12.6:[11,0,29,72],
            19.8:[11,0,29,60],
            38.04:[15,3,29,72],
            31.64:[11,-6,29,60],
            34.52:[11,6,29,60],
            53.96:[11,0,29,72],
            40.36:[11,0,28,48],
            46.48:[15,-6,29,60],
            57.6:[11,3,29,72],
            64.8:[11,0,29,72],
            73.6:[13,-3,29,72],
            93.6:[13,3,29,72],
            77.6:[13,0,22,60],
            84.8:[11,0,28,60],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'soucheMontagne',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['clocher','girouette','meules','aiguille','doyen','vigie'],streetRange:94,
    };
}

const bends=[[0,25],[2,34],[17,26],[31,34],[47,30],[66,-60],[78,45],[89,10],[96,25]] as const;
export function mountainShift(index:number,width:number) {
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
