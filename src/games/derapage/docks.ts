import { portStreet } from './street-lots';
import type { Place, Site, Tour } from './places';
import { required } from '../../engines/derapage/access';

type Wharf={
    name:string; start:number; end:number; gate:string; spans:(number | [number,number,number?])[]; height:number; span:number;
    street:string[]; cargo:string[]; crowd:string[]; left:Site[]; right:Site[];
    water:[boolean,boolean]; rails:number; railEnd?:number; obstacle:string; berth?:[number,number];
};

function wharf(section:Wharf,i:number,highlights:string[]):Place {
    const {name,start,end,gate,spans,height,span,crowd,street,cargo,water,rails}=section;
    const left=section.left.slice(),right=section.right.slice();
    // Follow the dry quay, keeping the market apron clear.
    for(let j=start;j<end && street.length;j++) {
        if(j>=10 && j<16 || j>=27 && j<35 || j>=37 && j<48) continue;
        left.push([j+.15,required(street[(j-start)%street.length]),2.4,1.3]);
        if(j<17 || j>=50) left.push([j+.46,required(street[(j-start+2)%street.length]),4,1.3]);
    }
    for(let j=start;j<end;j++) {
        const k=j-start;
        // Keep a clear approach on the landmark side. Put the audience
        // across the street instead, leaving the water visible between groups.
        const clear=(sites:Site[])=>sites.some(([at,name])=>highlights.includes(name) && at>=j-(name==='barge' ? 3 : .2) && at<j+3.4);
        const berth=section.berth;
        const reserveLeft=clear(left),reserveRight=clear(right) || Boolean(berth && j>=berth[0] && j<=berth[1]);
        if(reserveLeft && reserveRight) continue;
        const bank=reserveLeft ? right : reserveRight || k%2===0 ? left : right;
        bank.push([j+.35,required(crowd[k%crowd.length]),1.68,.72]);
        if(start===35 || start===50) bank.push([j+.83,required(crowd[k%crowd.length]),1.92,.68]);
        const other=bank===left ? right : left;
        if(!reserveLeft && !reserveRight && (!water[other===left ? 0 : 1] || k%4!==0)) {
            other.push([j+.65,required(cargo[k%cargo.length]),1.7,.84]);
        }
    }
    return {name,page:'lieu'+String(i+1),start,surface:'stone',petals:0,borders:[[3,2,1],[1,2,3]],
        water,rails,obstacle:section.obstacle,railEnd:section.railEnd,crowd,left,right,
        crossings:spans.map(entry=>{
            if(typeof entry==='number') return [entry,gate,height,span];
            const [p,radius,sight]=entry;
            return [p,gate,height,radius,sight];
        })};
}

export function docks():Tour {
    const highlights=['verriere','phare','criee','depot','barge','charrette','loco'];
    const facades=['cafe','voilerie','ecailler','oriel','tourelle','jumelle','colombage','balcon'];
    const sections:Wharf[]=[
        {name:'Quai des maisons hautes',start:0,end:17,water:[false,true],rails:0,
            gate:'pavois',height:1.68,span:1.83,spans:[1.6,5.6,9.6,13.6,16.8],
            street:facades,obstacle:'casiers',cargo:['casiers'],crowd:['phoques'],
            left:[[12.3,'verriere',3.08,2.66]],
            right:[[6.8,'chalut',2.5,1.04],[6.2,'verriere',3.15,2.82],[10,'chalut',2.2,1.5],
                [12.5,'voile',1.87,1.23],[14,'mouettes',1.46,1.3],[16,'voile',2.3,1.44]]},
        {name:'Grues du phare',start:17,end:27,water:[true,true],rails:0,
            gate:'bouees',height:1.78,span:1.88,spans:[19.4,22.1,26.8],
            street:[],obstacle:'futs',cargo:['borne','futs'],crowd:['otaries'],
            left:[[17,'vapeur',2.35,1.4],[21.3,'phare',2.38,1.66],[26.2,'grue',2.38,1.2],[26,'vapeur',2,1.5]],
            right:[[21.4,'conteneurs',2.4,1.9],[22,'vapeur',2.05,1.32],[18.8,'grue',2.447,1.396],[24,'vapeur',1.83,1.06]]},
        {name:'Criée au thon',start:27,end:35,water:[false,true],rails:0,
            gate:'poissons',height:1.57,span:1.83,spans:[29.4,32.4],
            street:['balcon','oriel','jumelle'],obstacle:'casiers',cargo:['filet','casiers'],crowd:['pieuvre'],
            left:[[27.6,'balcon',3,1.3],[32.5,'oriel',3,1.3],[27,'etal',1.93,1.62],[30.9,'criee',2.803,2.15],[34,'etal',1.62,1.12]],
            right:[[29.3,'barque',2.47,1.26],[31.6,'chalut',1.94,1.35],[33.7,'mouettes',1.55,1.5],[34.5,'voile',1.84,1.12]]},
        {name:'Entrepôts de l’horloge',start:35,end:50,water:[false,true],rails:1,railEnd:43,berth:[45,46],
            gate:'signal',height:1.88,span:1.88,spans:[36,39.4,42.5,45],
            street:['colombage','voilerie','jumelle','tourelle','balcon'],obstacle:'borne',cargo:['lampe','borne'],crowd:['crabe'],
            left:[[35.1,'wagon',2.4,1.35],[38.1,'grue',3.3,1.97],[40,'conteneurs',1.75,1.82]],
            right:[[38.5,'crabe',1.9,.78],[40.6,'crabe',1.85,.72],[41.3,'depot',2.38,2],[44.1,'wagon',2.1,1.1]]},
        {name:'Bassin des oranges',start:50,end:74,water:[false,true],rails:0,
            // Leave room for the moored barge. See the first span from
            // farther away across the long gap after the last signal.
            gate:'lanternes',height:1.66,span:1.82,spans:[[51.5,1.975,42],[55.81,1.79],59.5,63.5,67.5,71.5],
            street:['colombage','oriel','ecailler','balcon'],obstacle:'futs',cargo:['futs','filet'],crowd:['marins'],
            left:[[51.4,'marins',1.8,.8],[52.99,'marins',1.85,.75],[52.5,'charrette',2.38,1.18],[55.1,'charrette',2.398,1.35],[60,'charrette',2.38,1.25],
                [65.8,'charrette',2.573,1.449],[72,'charrette',2.38,1.28]],
            right:[[51.2,'voile',2.4,1.04],[56,'barge',1.86,1.45],[58,'mouettes',1.5,1.66],
                [62,'barque',2.3,1.16],[65.5,'barge',1.6,1.32],[70,'barque',2.15,1.25],[73,'voile',2.3,1.4]]},
        {name:'Rails de livraison',start:74,end:96,water:[false,true],rails:-1,
            gate:'grues',height:2.18,span:3.15,spans:[75,79,83,87,91,95],
            street:['voilerie','jumelle','oriel','cafe','tourelle'],obstacle:'borne',cargo:['borne','lampe'],crowd:['macareux'],
            left:[[76.4,'wagon',2.38,1.7],[78.6,'loco',2.38,1.43],[81.5,'wagon',2.38,1.24],
                [86,'loco',2.436,1.44],[89,'wagon',2.38,1.32],[93.4,'loco',2.38,1.85]],
            right:[[76.4,'vapeur',2.45,1.42],[80,'vapeur',1.96,1.45],
                [85,'vapeur',2.4,1.55],[89,'vapeur',2.25,1.55],[94,'vapeur',2.35,1.5]]},
    ];

    return {
        folder:'port',...portStreet,decor:'pres',camera:{focal:318,portrait:.395,behind:13.6},border:{height:3.25},
        passage:{portrait:19.5,landscape:11,span:1.21,approach:22},
        landmarks:[...highlights,'grue','wagon'],stretch:{wagon:1.14},facades,
        coast:{
            afloat:['barge'],boats:['chalut','voile','vapeur','barque'],
            piers:['verriere','grue','conteneurs','phare','depot','wagon'],
            birds:['mouettes'],bank:1.06,
            feet:{pavois:[.80,1],bouees:[.80,1],poissons:[.80,1],lanternes:[.80,1],
                signal:[.77,1],grues:[.59,1]},
        },
        places:sections.map((section,i)=>wharf(section,i,highlights)),
    };
}
