import { required } from '../../engines/derapage/access';
import type { Tour } from './places';

// Stagger the tall canes behind the flowering clumps. The two rows
// share the road and shortcut clearance checks of the foreground.
export function groves(tour:Tour) {
    const foliage=new Set<string>();
    for(const [i,place] of tour.places.entries()) {
        const stem=required(['portique','allee','rocaille','repas','rondins','bassin'][i]);
        const end=tour.places[i+1]?.start ?? 96;
        const focus=required([0,21,36,55,72,84][i]);
        for(const bank of [place.left,place.right]) {
            const left=bank===place.left;
            for(const site of bank) {
                if(!site[1].startsWith(stem)) continue;
                if(site[3]<1.4) site[3]*=1.38;
                // Keep the approach clear on the inside of the sight line.
                if(left && site[0]>=focus-4 && site[0]<focus && site[1].startsWith(stem+'T')) site[2]=6;
            }
            for(let j=place.start;j<end;j++) {
                if(!left && j>=65 && j<=79) continue;
                const n=j+(left ? 0 : 3);
                const gap=left && j>focus && j<=focus+3;
                const sight=left && j>=focus-4 && j<=focus;
                const shoot=(variant:number)=>stem+'T'+String((n+variant)%6);
                if(!bank.some(([p,,d])=>Math.abs(p-j-.87)<.38 && d<2.1)) {
                    bank.push([j+.87,shoot(2),1.85,sight ? .82 : 1.48+n%3*.14]);
                }
                if(!gap && n%3===0) bank.push([j+.46,stem+String(1+(n/3)%3),5.5+n%5*.25,3.25+n%4*.32]);
                if(gap || sight) continue;
                if(!bank.some(([p,k,d])=>Math.abs(p-j-.72)<.95 && k.startsWith(stem+'T') && d>2.1)) {
                    bank.push([j+.72,shoot(0),3.4+n%4*.19,2.8+n%3*.28]);
                }
                if(n%2===1) bank.push([j+.05,shoot(4),4.8+n%3*.3,3.25+n%4*.25]);
            }
            // Keep a low foreground in front of the cubs and plant
            // taller groups behind them, offset to either side.
            const cub=bank.find(([,key])=>['bienvenue','reveil','roulade','bain'].includes(key));
            if(cub) for(const site of bank) {
                if(site[0]<cub[0] && site[0]>cub[0]-3.4 && site[1].startsWith(stem)) site[2]=site[0]>cub[0]-1.5 ? 6.4 : 3.65;
            }
            for(const start of left ? [1,17,32,51,68,80] : [51,80]) {
                if(start<place.start || start>=end) continue;
                for(const [j,l,w] of [[.35,3.8,1.52],[.85,4.2,2.4],[1.12,3.72,1.65],[1.55,5.45,3.7],[2,5.25,3.8],[2.65,6.85,4.3],[3.3,7.8,4.2],[3.6,6.1,3.2],[4.4,5.1,2.8],[6,6.6,4.1]] as const) {
                    if(left && start===80 && j===2) continue;
                    const variant=Math.floor(start+j*3)%6;
                    bank.push([start+j,stem+(j===2 || j===3.3 ? String(1+variant%3) : 'T'+String(variant)),l,w]);
                }
            }
            if(left && stem==='rondins') bank.push([69.5,'rondinsT5',2.9,1.67],[70.2,'rondinsT0',3.8,1.5],[71.2,'rondinsT2',4.2,1.72]);
            const rank=(name:string)=>tour.landmarks?.includes(name) ? 0 : place.crowd.includes(name) ? 1 : 2;
            bank.sort((a,b)=>rank(a[1])-rank(b[1]));
            for(const [,name] of bank) if(name.startsWith(stem)) foliage.add(name);
        }
    }
    tour.facades=[...foliage];
}
