import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './rain-blocks';

const districts=[
    ['Parvis mouillé',0,'chats',10,'globes'],
    ['Terrasse',12,'renards',24,'cafe'],
    ['Ponton',39,'pigeons',41,'lampions'],
    ['Belvédère',46,'canards',50,'etoiles'],
    ['Galerie vitrée',54,'chiens',68,'pendants'],
    ['Quais',75,'souris',93,'cuivre'],
] as const;

export function rain():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,78]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:0,
            pitch:[8,8],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],crowdWidth:9,...required(blocks[i])};
    });
    return {
        folder:'pluie',decor:'pres',sand:'rain',places,plans,gables,
        camera:{focal:318,portrait:.425,behind:13.6},
        border:{height:2.62,margin:1.8,open:'ouvert'},
        resident:{obstacle:'buisObstacle',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['kiosque','vigie'],streetRange:85,
    };
}
