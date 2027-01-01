import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './museum-blocks';

const districts=[
    ['Esplanade',0,'pigeons',12,'fanions'],
    ['Marches du musée',18,'ecureuils',19,'pompons'],
    ['Cour carrée',31,'chats',32,'corail'],
    ['Galerie des colonnes',39,'lapins',55,'ors'],
    ['Place des jets',59,'canards',73,'gouttes'],
    ['Jardin de parade',76,'chiens',90,'feuilles'],
] as const;

export function museum():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:0,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],left:[...required(blocks[i]).left],right:[...required(blocks[i]).right]};
    });
    // Trees and street furniture belong to the same resident sheets as
    // the six landmarks. Spread the smaller pieces along the long avenues.
    const [square,steps,court,gallery,jets,garden]=places;
    required(square).left.push([8.6,'platane',2.06,1.21],[27,'platane',2.06,1.20],[47,'platane',2.7,1.42],
        [56,'platane',2.06,1.18],[80.6,'platane',2.8,1.46]);
    required(square).right.push([32,'platane',2.06,1.17],[53,'platane',2.06,1.19],[71,'platane',2.06,1.21],
        [86,'platane',2.06,1.21],[7,'lampe',2.1,.48],[44,'hampe',2.32,.74],[82,'drapeau',2.27,.6]);
    required(steps).right.push([12,'vasque',2.3,.73],[49,'bronze',2.2,.83],[89,'char',2.25,.78]);
    required(court).left.push([12.5,'banc',2.18,.88],[42.4,'banc',2.1,.78],[81,'banc',2.2,.81]);
    required(court).right.push([26.2,'banc',2.2,.86],[51,'banc',2.24,.85],[60,'spirales',2.24,.76]);
    required(gallery).left.push([6.7,'massif',2.1,.8],[25,'massif',2.14,.86],[53.2,'massif',2.1,.9]);
    required(gallery).right.push([15.3,'massif',2.3,.94],[42.2,'massif',2.1,.82],[85,'massif',2.1,.81]);
    required(jets).left.push([22.8,'lanterne',2.2,.65],[50,'lanterne',2.1,.62],[73,'coquillage',2.2,.83]);
    required(garden).right.push([8,'topiaires',2.18,.8],[28.2,'topiaires',2.24,.85],[55.2,'topiaires',2.28,.88]);
    required(square).left.push([16,'lampe',1.9,.61],[40,'lampe',1.85,.56],[53,'lampe',1.94,.67],
        [60,'platane',2.06,1.15],[89,'lampe',1.9,.6]);
    required(square).right.push([21,'platane',2.06,1.17],[39,'lampe',1.98,.65],[56,'lampe',1.96,.6],
        [75,'lampe',1.91,.54],[93,'platane',2.06,1.20]);
    return {
        folder:'musee',decor:'pres',sand:'museum',places,plans,gables,
        // The narrow lens looks down on the roofs. Taller blocks with
        // staggered corners leave sight lines to the six parade landmarks.
        portraitLots:{
            18.55:[17,-12,19,30],
            61.55:[13,12,19,0],
            76.55:[17,-6,15,10],
            2.55:[27,-7,22,10],
            14.7:[17,-9,24,10],
            16.9:[12,18,29,10],
            20.55:[17,2,20,0],
            27.7:[21,-4,19,0],
            29.9:[19,0,27,-10],
            33.55:[18,5,21,0],
            37.9:[21,14,23,0],
            46.25:[18,1,24,0],
            41.55:[17,10,22,0],
            55.7:[18,-18,23,0],
            57.9:[16,4,24,0],
            59.55:[24,7,24,0],
            78.55:[12,6,30,10],
            94.9:[17,0,29,10],
        },
        lots:{
            2.55:[26,-18,15,0],
            14.7:[17,-2,20,0],
            16.9:[14,-2,22,0],
            6.55:[13,7,21,0],
            20.55:[14,0,17,0],
            27.7:[17,-5,17,0],
            29.9:[15,0,22,0],
            18.55:[12,-12,14,20],
            46.25:[23,-4,13,0],
            33.55:[28,1,12,0],
            37.9:[25,19,15,0],
            35.7:[14,-10,15,0],
            41.55:[17,6,16,0],
            55.7:[14,-16,19,0],
            57.9:[13,1,18,0],
            46.55:[14,0,13,0],
            59.55:[24,14,14,0],
            72.7:[23,8,18,0],
            61.55:[12,-7,15,20],
            74.9:[12,-12,15,10],
            78.55:[15,0,25,0],
            94.9:[15,-21,20,0],
            76.55:[17,-5,13,0],
            92.7:[12,-12,15,30],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'borneOr',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['soleil','ancre','lievre','lyre','cascade','jet','paon'],streetRange:110,
    };
}

export function museumSky(width:number,zoom:number) {
    const span=Math.min(width<640 ? 925 : 1400,1.99*2043/zoom);
    const tall=span*723/2043;
    return {span,tall,bottom:Math.min(tall,width<640 ? 323 : 338),overlap:0};
}
