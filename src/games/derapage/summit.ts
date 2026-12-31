import { colStreet } from './street-lots';
import { required } from '../../engines/derapage/access';
import type { Place, Site, Tour } from './places';

type Village = {
    name:string; start:number; end:number; arch:string; animal:string; obstacle:string;
    opposite?:string; landmark:string; point:number; lateral:number; size:number; right?:boolean; houses:string[]; props:string[];
};

// Gaps between the foreground trees on the outside of tight bends.
const frontRow:Record<number,Site>={
    92:[92.85,'rennesD',1.72,.92],94:[94.8,'rennesV',2.13,1.03],11:[11.45,'ecureuilsV',2.83,1.02],36:[36.35,'lievresV',2.73,.91],
    58:[58.3,'renardsD',2.68,.81],61:[61.38,'renardsD',2.03,.96],
};

function village(v:Village,i:number):Place {
    const {name,start,end,arch,animal,obstacle,landmark,point,houses,props}=v;
    const crowd=[animal,animal+'V',animal+'D'];
    const crossings:Place['crossings']=[];
    for(let j=start;j<end;j+=3) crossings.push([j+(j===49 ? -.23 : .65),arch,2.72,3.15]);
    function bank(right:boolean) {
        const sites:Site[]=[];
        const featured=right===Boolean(v.right);
        if(featured) sites.push([point,landmark,v.lateral,v.size]);
        for(let j=start;j<end;j++) {
            const k=j-start,phase=k+(right ? 1 : 0);
            const low=i%2 ? 'bois' : 'falaise';
            const gap=featured ? Math.abs(j-point) : Infinity;
            const approach=featured && j<=point+.5 && gap<(i===2 ? 4 : 2);
            // Alternating roof heights leave the ridgeline visible between hamlets.
            if(!approach && gap>2 && !(featured && i===2 && j>=22 && j<=26)) {
                const house=required(houses[(k+(right ? 2 : 0))%houses.length]);
                if((right || j<87) && !(j>=68 && j<76 && right)) {
                    sites.push([j+(right ? .4 : .15),house,2.8,2.7]);
                }
                for(const shift of [.18,.52,.86]) {
                    sites.push([j+shift,low,1.82,.78]);
                }
            }
            // Keep the taller trees on the outside of the bends. The clock
            // and the sleigh have clear approaches even around the lap seam.
            const between=(a:number,b:number)=>j>=a && j<=b;
            const forest=i===1 || i===4;
            const outside=right ? between(10,16) || between(68,77) || j>=94 :
                between(6,10) || between(18,23) || between(61,64);
            if(gap>4 && forest && phase%3===0) sites.push([j+.62,'sapin',2.1,1.52]);
            if(outside) sites.push([j+.46,phase%2 && forest ? 'sapin' : low,4,3.8]);
            if((outside || between(20,23)) && !between(10,11) && j<90) sites.push([j+.84,low,2.45,1.45]);

            // Low banks of rocks and logs leave the flags above the snow.
            if((gap<=2 || approach) && (i===0 || i===4 || between(12,14) || between(51,52))) {
                sites.push([j+.1,low,1.82,.74],[j+.65,low,1.82,.68]);
            }
            if(j%24>=16 || between(7,9) || between(12,15) || between(24,26) || between(66,72)) {
                sites.push([j+.3,low,2.03,.75],[j+.8,low,2.03,.75]);
            }
            const slope=right ? between(12,18) || between(52,54) || between(66,76) || j>=93 :
                between(6,8) || between(17,22) || between(32,35) || between(63,66);
            if(slope) sites.push([j+.35,low,2.4,1.52],[j+.72,low,2.66,1.72]);
            if(!right && (j===18 || j===19 || j===29)) sites.push([j+.1,low,2.9,1.8]);
            if(!right && (j===4 || j===5)) sites.push([j+.35,low,2.1,.68],[j+.78,low,2.1,.68]);
            const group=frontRow[j];
            if(group && right) sites.push(group);
            if((gap<1.6 && j!==11) || (featured && (j===28 || j===61))) continue;
            // Stagger the three poses on alternate banks.
            if(!group && (phase%2===0 || Math.abs(j-point)<1.6)) {
                const size=required([.77,1.08,.87,1.02,.82,.96][k%6]);
                sites.push([j+(i===1 ? (j<11 ? .55 : .43) : .38),required(crowd[k%3]),j===10 ? 2.94 : i===1 ? 2.26 : 2.03,i===0 ? .9 : i===1 ? 1.15 : size]);
            }
            if(featured && j===60) continue;
            const prop=required(props[phase%props.length]);
            sites.push([j+.91,prop,2.32,prop==='lampe' ? .48 : prop==='poteau' ? .46 : prop==='luge' ? .65 : 1.24]);
        }
        if(!right && v.opposite) sites.push([point+.1,v.opposite,2.95,1.8]);
        return sites;
    }
    return {name,page:'lieu'+String(i+1),start,surface:'asphalt',petals:0,borders:[[3,2,1],[1,2,3]],
        obstacle,crowd,crowdWidth:4,crossings,left:bank(false),right:bank(true)};
}

export function summit():Tour {
    const villages:Village[]=[
        {name:'Chalet du sommet',start:0,end:7,arch:'houx',animal:'ours',obstacle:'tonneaux',landmark:'horloge',point:4.68,lateral:4.335,size:4.08,
            houses:['auberge','cacao','miel','pignon'],props:['lampe','tonneaux']},
        {name:'Slalom des sapins',start:7,end:20,arch:'branches',animal:'ecureuils',obstacle:'sapin',landmark:'etoile',point:12,lateral:4.153,size:3.4,right:true,
            houses:['sapin','bois','refuge','sapin','vigie','bois'],props:['congere']},
        {name:'Lacets des filets',start:20,end:43,arch:'cloches',animal:'lievres',obstacle:'luge',landmark:'bouquetin',point:30.55,lateral:3.655,size:2.72,
            houses:['falaise','pignon','buches','falaise','skis'],props:['poteau','luge']},
        {name:'Front de neige',start:43,end:53,arch:'stalactites',animal:'manchots',obstacle:'tonneaux',landmark:'palais',opposite:'patinoire',point:50.5,lateral:4.064,size:3.57,right:true,
            houses:['tour','cacao','four','auberge','miel'],props:['lampe','marche']},
        {name:'Remontée',start:53,end:87,arch:'cables',animal:'renards',obstacle:'sapin',landmark:'cabine',point:62.76,lateral:4.73,size:1.95,
            houses:['gare','vigie','refuge','pignon','sapin'],props:['congere','poteau']},
        {name:'Col des traîneaux',start:87,end:96,arch:'lampions',animal:'rennes',obstacle:'luge',landmark:'attelage',point:92.1,lateral:4.027,size:3.74,right:true,
            houses:['buches','four','tour','skis','bois'],props:['luge','traineau']},
    ];
    return {folder:'col',...colStreet,decor:'pres',camera:{focal:318,portrait:.395,behind:13.6},
        passage:{portrait:14,landscape:7,span:1.28,approach:19,lintel:1.75},border:{height:5.35,margin:3},
        frost:true,painted:['luge','sapin','tonneaux'],flags:['rouge','bleu'],
        landmarks:villages.map(v=>v.landmark),facades:[...new Set(villages.flatMap(v=>v.houses))],
        places:villages.map(village)};
}
