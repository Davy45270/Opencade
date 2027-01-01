import { required } from '../../engines/derapage/access';
import type { Place, Tour, Lot } from './places';
import { blocks, gables, plans } from './alpine-blocks';

const districts=[
    ['Passerelle',0,'vaches',13,'fanions'],
    ['Torrent',19,'chamois',27,'lanternes'],
    ['Bois de mélèzes',29,'marmottes',39,'branches'],
    ['Chalets en encorbellement',45,'chevres',57,'roses'],
    ['Alpage',61,'chiens',74,'sonnailles'],
    ['Belvédère',77,'oiseaux',93,'rubans'],
] as const;

export function alpine():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:0,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            animated:start===77 ? 'scierie' : undefined,crowd:[group,group+'B',group+'C'],...required(blocks[i])};
    });
    const lots:Record<number,Lot>={
        .55:[14,1,16,35],2.55:[27,2,17,82],17.9:[18,1,19,30],
        21.55:[23,0,15,28],27.9:[15,0,16,22],29.55:[13,0,15,38],36:[17,0,17,24],
        45.55:[14,0,19,28],47.55:[19,0,18,30],59.9:[16,0,18,33],
        61.55:[14,0,16,25],63.55:[21,0,15,31],75.9:[15,0,16,52],
        77.55:[14,0,14,32],79.55:[22,0,16,25],
    };
    return {
        folder:'alpin',decor:'pres',sand:'alpine',places,plans,gables,lots,
        camera:{focal:264,portrait:.382,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:3,open:'ouvert'},
        resident:{obstacle:'soucheAlpine',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['pont','pompe','vigie','chapelle','laiterie','scierie'],streetRange:96,
    };
}
