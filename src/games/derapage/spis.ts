import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './spis-blocks';

const districts=[
    ['Ponton des couleurs',0,'mouettes',11,'orange'],
    ['Loge des juges',14,'crabes',21,'jadeVert'],
    ['Cale des spis',31,'phoques',32,'fuchsia'],
    ['Chronométrage',44,'macareux',49,'indigo'],
    ['Jetée du phare',56,'chats',73,'ambre'],
    ['Stands',87,'loutres',93,'pavois'],
] as const;

export function spis():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:4,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],left:[...required(blocks[i]).left],right:[...required(blocks[i]).right]};
    });
    return {
        folder:'spis',decor:'pres',sand:'regate',places,plans,gables,
        lots:{
            1.12:[13,0,22,18],
            6.16:[13,0,22,18],
            12.32:[13,0,22,18],
            15.36:[13,0,22,18],
            21.48:[13,0,22,18],
            28.96:[13,0,22,18],
            32.04:[13,0,22,18],
            36.72:[13,0,22,18],
            42.44:[13,0,22,18],
            44.96:[13,0,22,18],
            49.28:[13,0,22,18],
            54.56:[13,0,22,18],
            58.48:[13,0,22,18],
            69.64:[13,0,22,18],
            83.28:[13,0,22,18],
            87.72:[13,-3,22,18],
            90.96:[13,0,22,18],
            94.92:[13,0,22,18],
        },
        portraitLots:{
            1.12:[11,0,29,60],
            6.16:[11,0,29,60],
            12.32:[11,0,29,60],
            15.36:[11,0,29,60],
            21.48:[11,0,29,60],
            28.96:[11,0,28,60],
            32.04:[11,0,29,60],
            36.72:[11,0,29,60],
            42.44:[11,0,29,60],
            44.96:[11,0,29,60],
            49.28:[11,0,29,60],
            54.56:[11,0,29,60],
            58.48:[11,0,29,60],
            69.64:[11,0,29,60],
            83.28:[11,0,29,72],
            87.72:[11,-6,28,60],
            90.96:[11,0,28,60],
            94.92:[11,0,29,60],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'tonneauSpi',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['girouette','loge','spi','montre','phare','tribune'],streetRange:74,
    };
}

const bends=[[0,12],[4,55],[11,8],[19,-83],[27,0],[35,67],[39,62],[47,62],[55,0],[66,-64],[77,-12],[91,63],[96,12]] as const;
export function spisShift(index:number,width:number) {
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
