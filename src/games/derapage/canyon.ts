import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks } from './canyon-blocks';

const districts=[
    ['Plateau sec',0,'mouflons',14,'fanions'],
    ['Corniches ocre',18,'ratons',26,'paniers'],
    ['À-pic rose',28,'lievres',41,'rubans'],
    ['Gradins mauves',45,'coyotes',46.5,'escalade'],
    ['Pont de corde',52,'condors',62,'portail'],
    ['Genévriers',78,'marmottes',93,'aiguilles'],
] as const;

export function canyon():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2.4,78]];
        if(span==='portail') crossings.unshift([54,span,1,3,80]);
        if(!start) crossings.unshift([0,'arrivee',1,3,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:0,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],...required(blocks[i])};
    });
    return {
        folder:'combe',decor:'pres',sand:'canyon',places,
        camera:{focal:318,portrait:.425,behind:13.6},
        border:{height:4.15,margin:3,open:'ouvert'},
        resident:{obstacle:'bloc',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['mesa','cascade','doyen'],
        plans:{gare:[198,406,0,0],comptoir:[245,481,0,0],cabane:[153,277,0,0]},
        gables:{gare:['pignonGare',112,234],comptoir:['pignonRoche',127,277],cabane:['pignonBois',150,277]},
        lots:{7:[13,2,23,35],21:[13,2,23,35],91:[14,0,14,22]},
        portraitLots:{7:[10,8,45,20],21:[10,-5,54,55],91:[14,0,20,22]},
    };
}

// Green reserves ground behind the lip, blue selects the deck and alpha
// carries the penumbra. Red remains available for projected shadows.
export function canyonMark(i:number,side:number,sample:number,mark:Uint8Array,k:number) {
    const bridge=i>=54 && i<62;
    const bank=i<18 || (i>=28 && i<54) ? -1 : 1;
    mark[k+1]=!bridge && side*bank>0 ? 44 : 0;
    mark[k+2]=bridge ? 255 : 0;
    const t=Math.max(0,Math.min(1,(sample-54)/8,(85-sample)/11));
    mark[k+3]=Math.round(255*t*t*(3-2*t));
}
