import { required } from '../../engines/derapage/access';
import type { Track } from '../../engines/derapage/track';
import { clearance, halfWidth, layout, offset, station, type Site, type Tour } from './places';
import { roadClearance } from './scenery';
import { street } from './street';

const districts=[
    ['boutique','pagode','moulin','basalte','cerisier'],
    ['forge','four','moulin','scorie','fourche'],
    ['galerie','pagode','forge','geyser','fourche'],
    ['four','moulin','pagode','prisme','cerisier'],
    ['galerie','moulin','forge','soufre','wagon'],
    ['loge','four','galerie','fougere','cerisier'],
];
type Bank=Map<Site,{x:number;y:number;width:number}>;
const hills=new WeakMap<Track,Map<string,Bank>>();

// The wide lens sees past the shops. Leave space around each workshop
// for a smaller outcrop and a tree, skipping occupied lots inside bends.
export function calderaHills(track:Track,tour:Tour) {
    const cached=hills.get(track);
    if(cached) return cached;
    const result=new Map<string,Bank>();
    const occupied=[...layout(track,tour).values()].map(({x,y,width})=>({x,y,width}));
    const landmarks=[...layout(track,tour)].filter(([site])=>tour.landmarks?.includes(site[1])).map(([,p])=>p);
    for(const {a,b} of street(track,tour)) {
        occupied.push({x:(a.x+b.x)/2,y:(a.y+b.y)/2,width:Math.hypot(a.x-b.x,a.y-b.y)});
    }
    for(const [i,place] of tour.places.entries()) {
        const palette=required(districts[i]),end=tour.places[i+1]?.start ?? track.points.length;
        const group:Bank=new Map();
        result.set(place.page,group);
        for(const side of [-1,1]) {
            let n=i+(side<0 ? 0 : 2);
            for(let index=place.start+(side<0 ? .4 : 1.8);index<end;index+=required([.95,1.4,.85,1.3][n++%4])) {
                const along=station(track,index),half=halfWidth(track,index);
                const radius=required([43,52,38,49,58][n%5]);
                const direction=n%2 ? 1 : -1;
                function plant(slot:number,shift:number,distance:number,width:number) {
                    for(const delta of [0,6,-6,12,-12,18,-18,24]) {
                        const setback=distance+delta;
                        // Keep the outside of the jump open around the dragon.
                        if(setback<22 || (place.page==='lieu4' && side<0 && setback<45)) continue;
                        const p=offset(track,along+shift,side*setback);
                        if(landmarks.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<18)) continue;
                        if(roadClearance(track,p)<clearance(track,tour,width)) continue;
                        // Space the bases (roughly a third of the silhouette).
                        // The road, in contrast, must clear the full rotating disc.
                        if(occupied.some(q=>(q.x-p.x)**2+(q.y-p.y)**2<((width+q.width)*.16)**2)) continue;
                        const world={...p,width};
                        occupied.push(world);
                        group.set([index,required(palette[slot]),setback/half,width/half],world);
                        break;
                    }
                }
                plant(n%3,0,radius,21+n%4*2);
                plant(3,direction*9,24+n%5*2,13);
                plant((n+2)%3,4,32+n%5,18);
                plant(4,-direction*11,23+n%4,11+n%3);
            }
        }
    }
    hills.set(track,result);
    return result;
}
