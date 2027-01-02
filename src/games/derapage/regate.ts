import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './regate-blocks';

const districts=[
    ['Quai de granit',0,'mouettes',8,'corail'],
    ['Balises',10,'crabes',13,'emeraude'],
    ['Criée',24,'phoques',31,'marine'],
    ['Digue',49,'macareux',59,'ecume'],
    ['Voilerie',60,'chats',68,'ambre'],
    ['Tribune',88,'pelicans',93,'pavois'],
] as const;

export function regate():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:4,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],left:[...required(blocks[i]).left],right:[...required(blocks[i]).right]};
    });
    return {
        folder:'regate',decor:'pres',sand:'regate',places,plans,gables,
        lots:{
            0.8:[13,0,22,18],
            4.4:[13,0,22,18],
            8.8:[13,0,22,18],
            11.12:[13,0,22,18],
            16.16:[13,0,22,18],
            22.32:[13,0,22,18],
            26:[13,0,22,18],
            35:[13,0,22,18],
            46:[13,0,22,24],
            49.88:[13,0,22,18],
            53.84:[13,0,22,18],
            58.68:[13,0,22,18],
            62.24:[13,0,22,18],
            72.32:[26,-5,22,18],
            84.64:[13,0,22,18],
            88.64:[13,0,22,18],
            91.52:[13,-3,22,18],
            95.04:[13,0,22,18],
        },
        portraitLots:{
            0.8:[11,0,29,60],
            4.4:[11,0,29,60],
            8.8:[11,0,29,60],
            11.12:[11,0,29,60],
            16.16:[11,0,29,60],
            22.32:[11,-3,28,72],
            26:[11,0,29,72],
            35:[11,0,29,60],
            46:[11,-3,29,60],
            49.88:[11,0,29,60],
            53.84:[11,0,29,60],
            58.68:[11,0,29,60],
            62.24:[11,0,29,72],
            72.32:[26,-5,29,60],
            84.64:[11,0,29,60],
            88.64:[11,-3,29,60],
            91.52:[11,-3,29,60],
            95.04:[11,0,29,60],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'tonneauPort',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['phare','feux','chalutier','regate','carenage','gradins'],streetRange:74,
    };
}

const bends=[[0,12],[3,53],[10,10],[15,58],[23,-52],[32,54],[41,0],[49,64],[55,66],[60,0],[68,-46],[79,-48],[91,40],[96,12]] as const;
export function regateShift(index:number,width:number) {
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
