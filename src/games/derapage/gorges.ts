import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks } from './gorges-blocks';

const districts=[
    ['Carreau de mine',0,'anes',8,'veilleuses'],
    ['La fente',10,'damans',17,'glands'],
    ['Maison des eaux',39,'fennecs',45,'fanions'],
    ['Les cent marches',48,'chevres',54,'linge'],
    ['Aigle de grès',57,'aigles',71,'plumes'],
    ['Les sables rouges',76,'dromadaires',91,'fete'],
] as const;

export function gorges():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2.4,78]];
        if(!start) crossings.unshift([0,'arrivee',1,3,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:0,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],...required(blocks[i])};
    });
    const rose:[string,number,number]=['pignonRose',120,227];
    const ochre:[string,number,number]=['pignonOcre',138,256];
    return {
        folder:'gorges',decor:'pres',sand:'gorges',places,
        camera:{focal:318,portrait:.425,behind:13.6},
        border:{height:3.55,margin:3,open:'ouvert'},
        resident:{obstacle:'gresRouge',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['aigle','arche','duneHaute','duneDouble','duneLisse','cirque','crete'],
        streetRange:92,
        plans:{roue:[312,431,0,0],maison:[282,420,0,0],marche:[190,227,0,0],teintures:[151,227,0,0],
            lanternes:[106,227,0,0],bassin:[170,227,0,0],jardin:[130,227,0,0],marches:[278,444,0,0],
            ruches:[170,256,0,0],tapis:[183,256,0,0],canal:[178,256,0,0],auvent:[143,256,0,0]},
        gables:{roue:['pignonBois',174,248],maison:['pignonRose',44,227],marche:rose,teintures:rose,lanternes:rose,
            bassin:rose,jardin:rose,marches:ochre,ruches:ochre,tapis:ochre,canal:ochre,auvent:ochre},
        lots:{4:[11,4,21,40],39:[10,4,28,75],41:[11,0,12,25],43:[13,0,12,30],44:[12,0,6,12],
            46:[11,0,14,30],47:[9,0,8,10],48:[10,5,10,20],51:[12,3,25,35],53:[11,0,13,30],
            56:[11,0,12,25],56.3:[11,0,12,25]},
        portraitLots:{4:[10,4,46,48],39:[10,6,54,70],51:[10,3,53,51]},
    };
}
