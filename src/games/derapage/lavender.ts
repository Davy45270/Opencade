import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './lavender-blocks';

const districts=[
    ['Mas ocre',0,'anes',15,'flammes'],
    ['Blés verts',19,'chevres',20,'epis'],
    ['Lavandes',28,'cigales',41,'bouquets'],
    ['Allée des cyprès',44,'lapins',57,'pampres'],
    ['Séchoir',60,'geais',74,'poivrons'],
    ['Chariots',77,'chats',89,'soleils'],
] as const;

export function lavender():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:0,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],...required(blocks[i])};
    });
    return {
        folder:'lavandes',decor:'pres',sand:'lavender',places,plans,gables,
        lots:{
            2.55:[22,0,11,45],12:[11,6,13,20],17.9:[18,0,14,30],
            19.55:[14,0,12,25],26.9:[19,0,20,40],27.32:[22,-8,14,5],
            28.55:[14,-2,11,15],30.55:[21,0,13,35],
            44.55:[14,0,14,5],46.55:[22,16,16,20],
            60.55:[14,0,13,30],62.55:[23,0,12,35],75.9:[16,-6,13,15],79.55:[23,0,11,30],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:3,open:'ouvert'},
        resident:{obstacle:'soucheFleurie',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['pigeonnier','moulin','alambic','fontaine','sechoir','char'],streetRange:96,
    };
}

export function lavenderSky(width:number,zoom:number) {
    const span=Math.min(width<640 ? 1000 : 1500,1.99*1923/zoom);
    const tall=span*723/1923;
    return {span,tall,bottom:Math.min(tall,width<640 ? 347 : 463),overlap:120/2043};
}
