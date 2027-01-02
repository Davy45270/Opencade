import { required } from '../../engines/derapage/access';
import type { Track, Vec } from '../../engines/derapage/track';
import { banks } from './tesselles-blocks';

export function inlet(index:number) {
    return (index>=14 && index<30) || (index>=56 && index<85);
}

// Green encodes water, paving and the tiled inner walk. Use the same
// distance along the mitred road as the kerbs, including the closing edge.
export function quayMark(t:Track,index:number,s:number,right:boolean,d:number) {
    if(index<0 || d>14) return 0;
    const a=required(banks[2*index+Number(right)]),b=required(banks[(2*index+2+Number(right))%banks.length]);
    const start=required(t.distances[index]);
    const f=(s-start)/(required(t.distances[index+1])-start);
    const path=a[0]+f*(b[0]-a[0]);
    // Trim the inside of the turning basin before adjacent normals meet.
    const edge=path+(right ? .58 : .68)*(a[1]+f*(b[1]-a[1]));
    return d>edge ? 0 : d<path ? 255 : a[2]==='lattes' ? 164 : 211;
}

type BankMap={mark:Uint8Array;markSize:number;x:number;y:number;extent:number};
const maps=new WeakMap<Track,BankMap>();
export function registerBank(t:Track,{mark,markSize,x,y,extent}:BankMap) {
    maps.set(t,{mark,markSize,x,y,extent});
}
export function bankMap(t:Track) {
    return maps.get(t);
}

// The GPU samples at texel centres with LINEAR filtering. At an inlet
// the two adjoining texels may belong to opposite sides of the quay.
export function waterAt(t:Track,p:Vec) {
    const field=bankMap(t);
    if(!field) return undefined;
    const {mark,markSize:n,x,y,extent}=field;
    const u=(p.x-x)*n/extent-.5,v=(p.y-y)*n/extent-.5;
    const i=Math.floor(u),j=Math.floor(v);
    const row=(r:number)=>{
        const k=4*(r*n+i)+1;
        return (mark[k] ?? 0)*(1-u+i)+(mark[k+4] ?? 0)*(u-i);
    };
    return row(j)*(1-v+j)+row(j+1)*(v-j)<=127.5;
}
