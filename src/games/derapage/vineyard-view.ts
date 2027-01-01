import type { Track } from '../../engines/derapage/track';
import { passageMesh } from './cliff-view';
import type { Atlas } from './meadow-atlas';
import { layout, offset, station, type Site, type Tour } from './places';
import { street } from './street';
import { roadClearance } from './scenery';
import { BEHIND, FOCAL, HORIZON, type Camera } from './view3d';

// The two painted bows face the road normal. Between them the camera
// passes under overlapping vines, with daylight beyond the yellow grapes.
export function trellis(track:Track,sheets:Map<string,Atlas>,camera:Camera,along:number,width:number,zoom:number) {
    const {vertex,face,batches}=passageMesh(sheets,camera,width);
    const start=station(track,12),end=station(track,16);
    if(along>=end+BEHIND || along<start-80) return batches;
    const ring=(i:number,d:number)=>offset(track,station(track,i),d);
    for(const [i,name,span,ratio] of [[12,'voute',68,372/842],[16,'clairiere',95,293/638]] as const) {
        const s=station(track,i);
        if(along>=s+BEHIND) continue;
        const size=width<640 ? span : i===12 ? 35 : 44;
        const frame=sheets.get('lieu1')?.frames[name];
        if(!frame) continue;
        const {w,h}=frame.frame;
        const approach=Math.max(0,Math.min(1,(along-s+10)/12));
        const rise=approach*approach*(width<640 ? 64 : 21)+(i===12 && width<640 ? 18*approach : 0);
        const point=(u:number,v:number)=>vertex(ring(i,size*(u-.5)),size*ratio*(1-v)+rise*Math.min(1,2*(1-v)),u,v);
        for(const [x,y,X,Y] of frame.boxes ?? []) {
            face('lieu1',name,[point(x/w,y/h),point(x/w,Y/h),
                point(X/w,Y/h),point(X/w,y/h)],1);
        }
    }
    // As the trailing camera enters, the hanging branches pass overhead.
    // Sample the intact lower silhouette of the fruit, with the dense
    // middle of the foliage extending beyond the upper edge of the lens.
    const t=Math.max(0,Math.min(1,(along-start+6)/6,(end+6-along)/6));
    if(!t) return batches;
    const run=along-start,scale=Math.min(1.97/zoom,1.08);
    const period=280*scale;
    const drift=(camera.shift ?? 0)+period*.19*Math.sin(run*.17+camera.angle);

    const centre=offset(track,along,0);
    const side=(camera.y-centre.y)*Math.cos(camera.angle)-(camera.x-centre.x)*Math.sin(camera.angle);
    const slide=drift-side*FOCAL/BEHIND;
    const reach=Math.ceil((width/2+Math.abs(slide))/period)+1;
    const cover=t*t*(3-2*t);
    // Stagger the two curtains in depth. The nearer one hides the top
    // of the second, so the grapes hang lower on a tall screen.
    for(const back of [false,true]) {
        const z=BEHIND+(back ? 2 : 0);
        const phase=back ? period*.42*Math.cos(run*.13) : 0;
        const leaf=(x:number,u:number,v:number,y:number)=>({
            x:(x-(camera.shift ?? 0))*z/FOCAL,y:(372*scale*v-y-HORIZON)*z/FOCAL,z,u,v,
        });
        const edge=(j:number)=>{
            const drop=back ? (width<640 ? .12 : .082)+.02*Math.sin(2.4*j+run*.19) : 0;
            return 372*scale*(.535-cover*(.37+drop));
        };
        for(let j=-reach;j<=reach;j++) {
            const x=slide+j*period+phase;
            const l=x-period/2,r=x+period/2;
            if(l>width/2 || r< -width/2) continue;
            // Mirror each neighbour about its shared cut, between bunches.
            const u=j%2 ? .666 : .334,yl=edge(j),yr=edge(j+1);
            face('lieu1','voute',[leaf(l,u,0,yl),leaf(l,u,.4,yl),
                leaf(r,1-u,.4,yr),leaf(r,1-u,0,yr)],back ? .76 : .94);
        }
    }
    return batches;
}

// Small roadside flowers leave the foreground clear at the animal groups.
export function vineRows(track:Track,tour:Tour,page:string) {
    const sites=new Map<Site,{x:number;y:number;width:number;low:boolean}>();
    const animals=animalGroups(track,tour);
    const sheet=Number(page.slice(4))-1;
    for(const side of [-1,1]) for(let j=0;j*1.36<96;j++) {
        if((j*5+Math.floor(j/5)+side+1)%6!==sheet) continue;
        const i=j*1.36+.38+.32*Math.sin(2.4*j+side);
        if(i>=96) continue;
        const width=7+1.6*Math.cos(1.7*j+side);
        const lateral=side*(11.7+width*.5+.82*Math.sin(i));
        const point=offset(track,station(track,i),lateral);
        if(roadClearance(track,point)<width/2+1.55 || animals.some(([,p])=>Math.hypot(p.x-point.x,p.y-point.y)<9)) continue;
        sites.set([i,'touffe'+String(sheet),lateral,width],{...point,width,low:true});
    }
    return sites;
}

function animalGroups(track:Track,tour:Tour) {
    const crowd=new Set(tour.places.flatMap(p=>p.crowd));
    return [...layout(track,tour)].filter(([[,name]])=>crowd.has(name));
}

type Row={x:number;y:number;width:number;plant:'cep'|'cepOr';light:number;wall?:string;page?:string};
const slopes=new WeakMap<Track,Row[]>();
export function terracesAlong(track:Track,tour:Tour) {
    const cached=slopes.get(track);
    if(cached) return cached;
    const rows:Row[]=[];
    const groups=animalGroups(track,tour);
    for(const side of [-1,1]) for(let j=0;j<68;j++) {
        const index=(j+.21*side+.14*Math.sin(j*3.7)+68)%68*96/68;
        const width=7+1.6*Math.sin(2.6*j+side);
        const p=offset(track,station(track,index),side*(12+width/2+Math.sin(j*.77)));
        if(roadClearance(track,p)<width/2+1.5 || groups.some(([,q])=>Math.hypot(p.x-q.x,p.y-q.y)<9)) continue;
        if(side<0 && ((index>40 && index<45) || (index>67 && index<72))) continue;
        const k=j%2;
        rows.push({...p,width,page:'lieu'+String(1+k*3),wall:'socle'+String(k*3),
            light:.95+.08*Math.sin(1.7*j+side),plant:k ? 'cepOr' : 'cep'});
    }

    // Invert the rotation and bend of the furrows in the ground shader.
    // These rows run across the hillside independently of bends in the road.
    // Leave room for both versions of the farm fronts. A vine rooted
    // inside a house would poke through its doors on a passing camera.
    const fronts=[...street(track,tour),...street(track,tour,true)];
    const reach=Math.max(...track.points.map(p=>Math.hypot(p.x,p.y)))+140;
    for(let i=-Math.ceil(reach/9);i*9<reach;i++) {
        for(let j=-Math.ceil(reach/8);j*8<reach;j++) {
            const seed=i*17+j*31;
            const along=j*8+2.7*Math.cos(i)+.76*Math.sin(seed*1.3);
            const across=(i+.5)*9-1.6*Math.sin(.07*along);
            const x=.8*along-.6*across,y=.6*along+.8*across;
            const gap=roadClearance(track,{x,y});
            if(gap<12 || gap>96) continue;
            if(fronts.some(({a,b})=>{
                const dx=b.x-a.x,dy=b.y-a.y;
                const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)));
                return Math.hypot(x-a.x-t*dx,y-a.y-t*dy)<4;
            })) continue;
            const width=8.3+1.8*Math.sin(seed*.53);
            // Low retaining walls break up long uninterrupted runs.
            const ledge=i%4===0 && Math.sin(j*.73+i)>-.35 && gap<48;
            rows.push({x,y,width,light:.94+.09*Math.sin(seed*.89),plant:(i+j)%2 ? 'cep' : 'cepOr',
                ...(ledge ? {page:'lieu4',wall:'socle3'} : {})});
        }
    }
    slopes.set(track,rows);
    return rows;
}
