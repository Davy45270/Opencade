import type { Place, Tour } from './places';
import { required } from '../../engines/derapage/access';
import { blocks } from './fair-blocks';

const districts=[
    ['Carrousel',0,12,'etoiles','otaries','nacelles'],
    ['Chicanes de toile',12,32,'triangles','lapins','lune'],
    ['Miroirs',32,43,'diamants','chats','soleil'],
    ['Confiseries',43,55,'bonbons','hamsters','glace'],
    ['Orgue',55,72,'notes','grenouilles','orgue'],
    ['Drapeaux',72,96,'fanions','renards','moulin'],
] as const;

export function fair():Tour {
    const places=districts.map(([name,start,end,flags,troupe],i):Place=>{
        const crossings:Place['crossings']=[];
        for(let point=start;point<end;point+=3) {
            crossings.push([point ? point+.4 : 0,flags,1,2.4,74]);
        }
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:0,
            pitch:[10,8],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[troupe,troupe+'D',troupe+'F'],...required(blocks[i]),planter:'bac'+flags};
    });
    return {
        folder:'fete',decor:'pres',sand:'fair',places,
        camera:{focal:390,portrait:.48,portraitHorizon:294,behind:14,landscapeBehind:11.55},
        courtyards:{setback:.15,pitch:[12,10],openings:[],outer:{setback:13.6,pitch:[56,31]}},
        border:{height:2.35,margin:3,open:'ouvert'},
        resident:{obstacle:'tonneau',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:20},
        landmarks:districts.map(d=>d[5]),
        facades:places.flatMap(p=>p.left.concat(p.right).filter(([,name])=>!p.crowd.includes(name)).map(site=>site[1])),
    };
}
