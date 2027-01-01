import type { Atlas } from './meadow-atlas';
import type { Batch } from './street-view';
import { required } from '../../engines/derapage/access';
import type { Place, Tour } from './places';
import { blocks, gables, plans } from './ribbon-blocks';

const districts=[
    ['Col des rubans',0,'marmottes',5,'noeuds'],
    ['Belvédère',21,'chevres',24,'voiles'],
    ['Granges',36,'veaux',37,'linge'],
    ['Ravin des cerfs-volants',45,'renards',46,'poissons'],
    ['Plateau des herbes',63,'lievres',73,'epis'],
    ['Prairie des rubans',74,'moutons',82,'roues'],
] as const;

export function ribbon():Tour {
    const places=districts.map(([name,start,group,index,span],i):Place=>{
        const crossings:Place['crossings']=[[index,span,1,2,76]];
        if(!start) crossings.unshift([0,'arrivee',1,2,80]);
        return {name,start,page:'lieu'+String(i+1),surface:'asphalt',petals:0,
            pitch:[6,5],borders:[[3,2,1],[1,2,3]],crossings,
            crowd:[group,group+'B',group+'C'],left:[...required(blocks[i]).left],right:[...required(blocks[i]).right]};
    });
    return {
        folder:'rubans',decor:'pres',sand:'ribbon',places,plans,gables,
        lots:{
            1.68:[10,0,24,18],
            9.24:[10,0,24,18],
            22.2:[10,0,24,18],
            34.2:[10,0,24,18],
            27.6:[10,0,24,18],
            43.92:[10,0,24,18],
            36.72:[12,-18,17,30],
            39.96:[36,4,21,30],
            60.84:[10,0,24,18],
            52.92:[10,0,24,18],
            67.84:[10,0,24,18],
            72.68:[12,-6,22,18],
            83.68:[12,0,24,18],
        },
        portraitLots:{
            1.68:[8,1,33,12],9.24:[11,10,38,20],22.2:[8,0,32,12],34.2:[8,0,30,18],27.6:[12,2,29,0],
            43.92:[9,0,29,14],60.84:[11,1,33,15],67.84:[10,0,32,12],
            52.92:[10,0,38,0],83.68:[14,4,34,40],
        },
        camera:{focal:318,portrait:.425,behind:13.6,landscapeBehind:10},
        border:{height:2.9,margin:1.8,open:'ouvert'},
        resident:{obstacle:'soucheCol',bonus:'bonus'},
        passage:{portrait:15,landscape:15,span:1,approach:22,posts:14},
        landmarks:['moulinet','vigie','coq','carpe','moulin','mat'],streetRange:90,
    };
}

// Ease the optical centre towards each lookout, returning to the
// centreline at the grid. The same shift applies to the road and karts.
const lookouts=[[0,0],[7,20],[27,28],[40,17],[48,60],[66,-33],[84,28],[96,0]] as const;
export function ribbonHorizon(index:number,width:number) {
    // Look up as the flock approaches. Keep the lowest tail above
    // the distant tarmac even at the crest on a wide screen.
    const t=Math.max(0,Math.min(1,(index-56)/8,(80-index)/8));
    return 212+(width<640 ? 46 : 72)*t*t*(3-2*t);
}

export function ribbonShift(index:number,width:number) {
    if(width>=640) return 0;
    for(let i=1;i<lookouts.length;i++) {
        const [end,b]=required(lookouts[i]);
        if(index>end) continue;
        const [start,a]=required(lookouts[i-1]);
        const t=(index-start)/(end-start);
        return (a+(b-a)*t*t*(3-2*t))*Math.min(1,width/296);
    }
    return 0;
}

// The blades and their stand share one painting. Cut along the bottom
// of the blue blade, then rotate just the wheel around the brass pin.
export function spinWheel(batch:Batch,sheet:Atlas,
    x:number,y:number,width:number,frame:number,name:string) {
    const {frame:f,anchor=.5}=required(sheet.frames[name]);
    const small=name==='signal1',pinX=small ? 85 : 149,pinY=small ? 70 : 117;
    const unit=width/f.w,angle=frame*.047,cos=Math.cos(angle),sin=Math.sin(angle);
    const seam=small ?
        [[0,131],[52,131],[76,116],[92,108],[109,115],[119,137],[162,137]] as const :
        [[0,193],[118,193],[119,190],[144,190],[163,211],[178,191],[213,180],[242,205],[253,192],[309,192]] as const;
    const {vertices,indices}=batch;
    function vertex(u:number,v:number,rotate:boolean) {
        const a=u-pinX,b=v-pinY;
        const dx=rotate ? a*cos-b*sin : a,dy=rotate ? a*sin+b*cos : b;
        vertices.push(x+(pinX-f.w*anchor+dx)*unit,y+(dy+pinY-f.h)*unit,
            (f.x+.5+u*(f.w-1)/f.w)/sheet.meta.size.w,(f.y+.5+v*(f.h-1)/f.h)/sheet.meta.size.h);
    }
    for(const rotate of [false,true]) for(let j=1;j<seam.length;j++) {
        const l=required(seam[j-1]),r=required(seam[j]);
        const i=vertices.length/4;
        for(const [u,v] of [l,r]) {
            vertex(u,rotate ? 0 : v,rotate);
            vertex(u,rotate ? v : f.h,rotate);
        }
        indices.push(i,i+1,i+2,0,i+1,i+2,i+3,0);
    }
}

// Unconstrained drift in screen widths. The camera follows the ray when
// the outermost kites would leave the frame on a narrow phone.
export function flightDrift(point:number) {
    return (point-66)*(point<66 ? .375 : .125);
}

export function flightPath(point:number,width:number,top:number,maxHeight:number) {
    const ease=(v:number)=>{
        const t=Math.max(0,Math.min(1,v));
        return t*t*(3-2*t);
    };
    const approach=ease((point-42)/12)*ease((84-point)/12);
    const crest=ease((point-51)/15)*ease((82-point)/16);
    const height=approach*(.40+.60*crest)*maxHeight;
    const h=Math.min(height,Math.max(0,ribbonHorizon(point,width)+20-top));
    const w=h*510/337;
    const drift=flightDrift(point);
    const room=(.48*width-w/2);
    const x=180+room*(width<640 ? .68 : .31)*Math.tanh(drift*2.7);
    return {x,w,h};
}
