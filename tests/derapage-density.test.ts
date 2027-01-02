import { street } from '../src/games/derapage/street';
import { moorings } from '../src/games/derapage/coast';
import { tourFoot } from '../src/games/derapage/feet';
import { alphaMask } from './derapage-alpha';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { required } from '../src/engines/derapage/access';
import { Engine } from '../src/engines/derapage/engine';
import { at, type Track } from '../src/engines/derapage/track';
import { playerScale } from '../src/games/derapage/meadow';
import { riverView } from '../src/games/derapage/tour-ground';
import { bridgeAxis, groundField, SDF_RANGE } from '../src/games/derapage/ground3d';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { PANORAMA_OVERLAP, URBAN_MARGIN, layout, obstaclePlace, placePair, tours } from '../src/games/derapage/places';
import { tourBatches } from '../src/games/derapage/tour-view';
import { meadowScenery } from '../src/games/derapage/scenery';
import { projectPoint, FAR, BEHIND, FOCAL, HORIZON, setCameraHeight, tourCamera } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000});

afterEach(()=>{ setCameraHeight(7); });
const rows=160;

const highlights=new Map<number,string[]>([
    [3,['verriere']],[10,['verriere']],[20,['phare']],[29,['criee']],[40,['depot']],
    [54,['charrette','barge']],[64,['charrette','barge']],[84,['loco']],
]);

const summits=new Map<number,string[]>([
    [3,['horloge']],[11,['etoile']],[28,['bouquetin']],[48,['palais']],[49,['palais']],[60,['cabine']],[61,['cabine']],[91,['attelage']],
]);

const rain=new Map<number,string[]>([
    [91,['magasin']],[23,['rotonde']],[41,['kiosque']],[45,['vigie']],[57,['eventail']],[79,['escale']],
]);
const rocher=new Map<number,string[]>([
    [0,['phare']],[18,['aiguille']],[31,['dauphin']],[44,['colonne']],[69,['belvedere']],[91,['conque']],
]);
const museum=new Map<number,string[]>([
    [1,['soleil']],[20,['ancre']],[34,['lievre']],[45,['lyre']],[63,['cascade']],[78,['paon']],
]);
const lavender=new Map<number,string[]>([
    [7,['pigeonnier']],[18,['moulin']],[35,['alambic']],[51,['fontaine']],[67,['sechoir']],[78,['char']],
]);
const alpine=new Map<number,string[]>([
    [7,['pont']],[19,['pompe']],[40,['vigie']],[53,['chapelle']],[66,['laiterie']],[83,['scierie1']],
]);
const gorges=new Map<number,string[]>([
    [0,['roue']],[19,['lampes']],[35,['maison']],[47,['marches']],[57,['aigle']],[76,['arche']],
]);
const canyon=new Map<number,string[]>([
    [3,['gare']],[17,['comptoir']],[30,['mesa']],[46,['cascade']],[82,['doyen']],
]);
const fair=new Map<number,string[]>([
    [1,['nacelles']],[19,['lune']],[35,['soleil']],[44,['glace']],[60,['orgue']],[80,['moulin']],
]);
const arches=new Map<number,string[]>([
    [0,['sechoir']],[16,['carriole']],[28,['palmier']],[44,['cierge']],[56,['coque']],[81,['misaine']],
]);
const park=new Map<number,string[]>([
    [17,['grues']],[32,['equilibre']],[51,['gourmand']],[68,['guetteurs']],[80,['cascade']],
]);
const caldera=new Map<number,string[]>([
    [6,['orgue']],[26,['volcan']],[36,['samovar']],[43,['dragon']],[45,['dragon']],[53,['treuil']],[84,['baobab']],
]);

const canals=new Map<number,string[]>([
    [4,['soleil']],[20,['lessive']],[40,['galerie']],[48,['proue']],[51,['proue']],[63,['halle']],[75,['carnaval']],[65,['halle']],[84,['carnaval']],
]);

test('the caldera has a single dome and an opening in each place',()=>{
    const tour=required(tours[26]);
    const sites=tour.places.flatMap(p=>p.left.concat(p.right));
    expect(sites.filter(([,name])=>name==='dome')).toHaveLength(1);
    // A window extends for three complete segments without tall buildings.
    const windows=tour.places.filter((place,i)=>{
        const end=tour.places[i+1]?.start ?? 96;
        return [place.left,place.right].some(bank=>{
            const houses=bank.filter(([,name])=>tour.plans?.[place.page+'/'+name] && tour.facades?.includes(name) && !tour.relief?.includes(name));
            for(let j=place.start;j<=end-3;j++) {
                if(!houses.some(([x])=>x>=j && x<j+3)) return true;
            }
            return false;
        });
    });
    expect(windows).toHaveLength(6);
});

test.each([1,2,3,4,5,6,7,8,9,10,11,12,13,14,17,21,23,24,26,27,28,29])('neighbouring places on course %i share no spectators, props or boats, including across the line',level=>{
    const tour=required(tours[level]);
    for(const swaps of tour.portraitProps ? [undefined,tour.portraitProps] : [undefined]) {
        const sets=tour.places.map(place=>new Set([
            ...place.left.concat(place.right).map(site=>swaps?.get(site)?.[1] ?? site[1]).filter(name=>!tour.facades?.includes(name) || level!==2),
            ...place.crossings.map(c=>c[1]),...(tour.resident ? [] : [required(place.obstacle)]),
        ]));
        for(const [i,set] of sets.entries()) {
            const next=required(sets[(i+1)%sets.length]);
            expect([...set].filter(name=>next.has(name))).toEqual([]);
        }
    }
});

// Independent of the renderer's interval union. Measure the minimum
// distance between a horizontal foot and every centreline segment.
function intersectsRoad(track:Track,index:number,angle:number,kerb:number) {
    const p=required(track.points[index]),cos=Math.cos(angle),sin=Math.sin(angle);
    const points=track.points.map(a=>({
        x:(a.y-p.y)*cos-(a.x-p.x)*sin,
        z:(a.x-p.x)*cos+(a.y-p.y)*sin,
    }));
    return (left:number,right:number,scale:number)=>{
        const z=FOCAL/scale-BEHIND,lo=(left-180)/scale,hi=(right-180)/scale;
        return points.some((a,i)=>{
            const b=required(points[(i+1)%points.length]);
            const radius=required(track.widths[i])/2+kerb-1.4;
            const y=a.z-z,v=b.z-z;
            if(Math.min(y,v)>radius || Math.max(y,v)<-radius) return false;
            const dx=b.x-a.x,dy=b.z-a.z;
            const distance=(x:number)=>{
                const u=Math.max(0,Math.min(1,((x-a.x)*dx-y*dy)/(dx*dx+dy*dy)));
                return Math.hypot(a.x+u*dx-x,y+u*dy);
            };
            const cross=a.x-y*dx/dy;
            return (y*v<=0 && cross>=lo && cross<=hi) ||
                Math.min(distance(lo),distance(hi),Math.hypot(y,Math.max(0,lo-a.x,a.x-hi)),
                    Math.hypot(v,Math.max(0,lo-b.x,b.x-hi)))<radius-1e-5;
        });
    };
}

function measure(level:number) {
    const track=new Engine(level,28).track,tour=required(tours[level]);
    const field=groundField(track,1024,true,tour);
    const axis=bridgeAxis(track,tour),[bx=0,by=0,dx=0,dy=0]=axis;
    const pages=new Map<string,Atlas>(),alpha=new Map<string,Buffer>();
    for(const page of ['piste',...(tour.coast || tour.resident || tour.painted ? ['obstacles'] : []),...tour.places.map(p=>p.page)]) {
        const path='public/derapage/'+(page==='obstacles' && !tour.resident && !tour.painted ? 'commun' : tour.folder)+'/'+page;
        pages.set(page,JSON.parse(readFileSync(path+'.json','utf8')) as Atlas);
        if((level===17 || level===14 || level===24 || level===29) && page.startsWith('lieu')) required(pages.get(page)).resident=level===29 && page==='lieu5' ? .74 : .8;
        if(level===4 && page.startsWith('lieu')) required(pages.get(page)).resident=page==='lieu1' ? 1 : .75;
        if(level===1 && page.startsWith('lieu')) required(pages.get(page)).resident=page==='lieu1' ? 1 : .76;
        if(level===8 && page.startsWith('lieu')) required(pages.get(page)).resident=page==='lieu1' ? 1 : .754;
        if(level===27 && page.startsWith('lieu')) required(pages.get(page)).resident=page==='lieu1' ? 1 : .755;
        if(level===21 && page.startsWith('lieu')) required(pages.get(page)).resident=page==='lieu1' || page==='lieu5' ? 1 : page==='lieu2' ? .92 : .675;
        if(level===3 && page.startsWith('lieu')) required(pages.get(page)).resident=required([.73,.78,.84,.69,1,.655][Number(page.slice(4))-1]);
        alpha.set(page,alphaMask(path+'.webp'));
    }
    const aspects=new Map<string,number>();
    return [844,390].map(height=>{
        const houses=new Map((tour.plans ? street(track,tour,height===844) : []).map(o=>[o.site,o]));
        const width=640*(1234-height)/height,cols=2*Math.round(width/8);
        const cameraHeight=tourCamera(width,tour.camera);
        const groundTop=HORIZON+PANORAMA_OVERLAP;
        const half=220*playerScale((1234-height)*3,height*3,3)*BEHIND/(FOCAL*height*3/640);
        const kerb=tour.border?.margin ? tour.border.margin+half : tour.coast && track.circuit.theme.urban ? URBAN_MARGIN+half : 1.4;
        const bare=[0,0],total=[0,0],water=[0,0];
        let peak=0,accessories=0,checked=0;
        let spectators=0,lamps=0,screens=0,animalHeight=0,facadeScale=0,planeScale=0,centralScale=0;
        const waterViews=new Map<string,number>(),visibility:Record<string,number>={},sizes:Record<string,number>={};
        const signs=meadowScenery(track).filter(item=>item.kind==='sign');
        const obstacles=meadowScenery(track).filter(item=>item.obstacle);
        let passages=0,landmarks=0,crowds=0;
        const groups:Record<string,number>={};
        for(const [index,p] of track.points.entries()) {
            const along=required(track.distances[index]),q=at(track,along+2);
            const angle=Math.atan2(q.y-p.y,q.x-p.x);
            const places=tour.places;
            const sheets=new Map(['piste',...places.map(place=>place.page)].map(k=>[k,required(pages.get(k))]));
            const camera={...p,angle};
            const touches=intersectsRoad(track,index,angle,kerb);
            const checkFoot=(left:number,right:number,scale:number,name:string)=>{
                if(touches(left,right,scale)) throw new Error([tour.folder,height,index,name,left,right].join(' '));
                checked++;
            };
            for(const sign of signs) {
                const a=projectPoint(sign,camera);
                if(!a) continue;
                const radius=sign.radius*a.scale;
                const x=a.x;
                checkFoot(x-radius,x+radius,a.scale,'sign');
            }
            const before=checked;
            // Recover each foot from vertical atlas strips before wind and spray displace them.
            const batches=tourBatches(track,tour,sheets,camera,along,width,index*17,level===1,height*3/640,half);
            // Clipped area of the two triangles of each vertical quad.
            // Ignore the opaque panorama and the tiny particle pass.
            const left=180-width/2,right=left+width;
            for(const {page,vertices:v,rail} of batches) {
                if(page==='piste' && !rail) continue;
                for(let j=0;j<v.length;j+=16) {
                    const x=required(v[j]),X=required(v[j+8]);
                    const span=Math.min(right,Math.max(x,X))-Math.max(left,Math.min(x,X));
                    if(span<=0) continue;
                    for(const k of [j,j+8]) {
                        const y=required(v[k+1]),Y=required(v[k+5]);
                        const rows=Math.min(640,Math.max(y,Y))-Math.max(0,Math.min(y,Y));
                        screens+=span*Math.max(0,rows)/(2*width*640*track.points.length);
                    }
                }
            }
            const lateral=new Set(batches);
            const current=required(placePair(tour,index)[0]);
            // Physical props use the same anchored foot as Meadow.obstacle.
            if(current.obstacle || tour.resident) for(const item of obstacles) {
                const a=projectPoint(item,{...p,angle});
                if(!a) continue;
                const local=required(obstaclePlace(tour,sheets,required(item.obstacle).segment));
                const page=local.page,sheet=required(pages.get(page));
                const f=required(sheet.frames[required(local.obstacle)]).frame,{w,h}=sheet.meta.size;
                const {width,origin}=tourFoot(page,required(local.obstacle),item.radius);
                const size=width*a.scale;
                const vertices=[];
                for(const u of [0,1]) for(const v of [0,1]) {
                    vertices.push(a.x+(u-origin)*size,a.y+(v-1)*size*f.h/f.w,(f.x+u*f.w)/w,(f.y+v*f.h)/h);
                }
                const barrel=level===1 || level===4 || level===8 || level===27 || level===21 || level===3 || level===14 || level===24 || level===29;
                const batch={page,vertices,depth:barrel ? 3+100/(1+a.depth) : FAR-a.depth+2,indices:[]};
                batches.push(batch);
                if(barrel) lateral.add(batch);
            }
            // Rasterize the actual trimmed quads back to front. Exclude sky,
            // particles, reflections and the lower posts of overhead spans.
            const visible=new Uint8Array(cols*rows),depths=new Float64Array(cols*rows).fill(Infinity);
            const subjects:{id:number;area:number;name:string}[]=[];
            const weights=new Float32Array(visible.length).fill(1);
            const phase=(b:typeof batches[number])=>!lateral.has(b) ? 2 : (b.alpha ?? 1)<1 ? 1 : 0;
            const eye={x:p.x-BEHIND*Math.cos(angle),y:p.y-BEHIND*Math.sin(angle)};
            for(const batch of batches.sort((a,b)=>phase(a)-phase(b) || a.depth-b.depth)) {
                const {page,vertices:v,depth}=batch;
                if((batch.floorDepths && batch.rockMap) || (page==='piste' && !batch.rail) || depth<=2) continue;
                const place=page==='obstacles' || page==='piste' ? current : required(places.find(l=>l.page===page));
                const sheet=required(pages.get(page)),mask=required(alpha.get(page));
                const {w,h}=sheet.meta.size;
                const [name,{frame:f}]=required(Object.entries(sheet.frames).find(([,item])=>{
                    const x=required(v[2])*w,y=required(v[3])*h,b=item.frame;
                    return x>=b.x-.001 && x<b.x+b.w && y>=b.y-.001 && y<b.y+b.h;
                }));
                const kind=place.crossings.some(c=>c[1]===name || 'pilier'+c[1]===name || c[1]+'Haut'===name) ? 2 :
                    tour.landmarks?.includes(name) ? 3 : place.crowd.includes(name.slice(0,-1)) ? 4 : 1;
                if(level===23 && kind===2 && height===844) {
                    expect(Math.min(...v.filter((_,k)=>k%4===1))*height/640).toBeGreaterThanOrEqual(106);
                }
                if(level===28 && (name==='houx' || name==='lampions')) {
                    const top=Math.min(...v.filter((_,k)=>k%4===1));
                    expect(top*height/640).toBeGreaterThanOrEqual(48);
                }
                // Each endpoint has its own depth. Invert every surviving
                // texture coordinate against the fixed, uncut original.
                if(level===26 && batch.plane?.wall) throw new Error('Unexpected gable on '+name);
                if(batch.plane && !batch.plane.wall) {
                    const house=required(houses.get(batch.plane.site));
                    const reverse=(house.a.y-eye.y)*(house.b.x-eye.x)>(house.a.x-eye.x)*(house.b.y-eye.y);
                    if(level===26 && reverse) throw new Error('Back of '+name);
                    for(let j=0;j<v.length;j+=4) {
                        const z=required(batch.plane.z[j>>3]);
                        const u=(required(v[j+2])*w-f.x-.5)/(f.w-1);
                        const t=(required(v[j+3])*h-f.y-.5)/(f.h-1)*(name==='eventail' ? 2 : 1);
                        const r=reverse ? 1-u : u;
                        const x=house.a.x+r*(house.b.x-house.a.x)-camera.x;
                        const y=house.a.y+r*(house.b.y-house.a.y)-camera.y;
                        const across=y*Math.cos(angle)-x*Math.sin(angle);
                        const depth=x*Math.cos(angle)+y*Math.sin(angle)+BEHIND;
                        const rise=cameraHeight-(1-t)*house.height;
                        if(Math.abs(depth-z)>1e-6 || Math.abs((required(v[j])-180)*z-across*FOCAL)>1e-6 ||
                            Math.abs((required(v[j+1])-HORIZON)*z-rise*FOCAL)>1e-6) throw new Error('Unanchored '+name);
                        const pixels=house.height*FOCAL*height/(640*(f.h-1)*(level===1 || level===4 || level===8 || level===21 || level===27 ? sheet.resident ?? 1 : 1));
                        // Dynamic materials are measured per fragment by the composed GLES probe.
                        if(batch.rockMap) { checked++; continue; }
                        planeScale=Math.max(planeScale,pixels/z);
                        // Inverse depth is affine across the projected facade. Clip
                        // both ends to the central two thirds of the phone screen.
                        if(j%16===0) {
                            const a=required(v[j]),b=required(v[j+8]),Z=required(batch.plane.z[(j>>3)+1]);
                            const l=Math.max(Math.min(a,b),180-width/3),r=Math.min(Math.max(a,b),180+width/3);
                            if(l<r) for(const x of [l,r]) {
                                const u=(x-a)/(b-a);
                                centralScale=Math.max(centralScale,pixels*((1-u)/z+u/Z));
                            }
                        }
                        checked++;
                    }
                }
                // Recover the base of the full billboard from its trimmed UVs.
                // Measure it against every road segment, including other bends.
                const cliff=batch.rockDepths;
                if(cliff) {
                    for(let j=4;j<v.length;j+=8) {
                        const z=required(cliff[j/4]);
                        if(Math.abs(required(v[j+1])-HORIZON-cameraHeight*FOCAL/z)<1e-5)
                            checkFoot(required(v[j]),required(v[j]),FOCAL/z,name);
                    }
                }
                if(page!=='obstacles' && !cliff && !batch.curtain && !batch.plane && !batch.rail && lateral.has(batch) && kind!==2 && !name.startsWith('bord') && !tour.coast?.birds.includes(name)) {
                    const signed=(required(v[8])-required(v[0]))/((required(v[10])-required(v[2]))*w);
                    const sx=Math.abs(signed);
                    const sy=(required(v[5])-required(v[1]))/((required(v[7])-required(v[3]))*h);
                    const foot=required(v[1])+(f.y+f.h-.5-required(v[3])*h)*sy;
                    const x=required(v[0])+(f.x+f.w/2-required(v[2])*w)*signed-(f.w-1)*sx/2;
                    const scale=(foot-HORIZON)/(cameraHeight-(tour.hazards && kind===4 ? tour.border?.height ?? 0 : 0));
                    checkFoot(x,x+(f.w-1)*sx,scale,name);
                    // Invert the submitted bottom edge, independently of the
                    // site category and its lateral distance from the track.
                    if(Math.abs(depth-(3+100/(1+FOCAL/scale)))>1e-6) {
                        throw new Error([level,index,name,height,'depth',depth].join(' '));
                    }
                    if(kind===4) animalHeight=Math.max(animalHeight,sy*(f.h-1)*height/640);
                    if(tour.facades?.includes(name)) facadeScale=Math.max(facadeScale,
                        sx*(f.w-1)/f.w*height/640,sy*(f.h-1)/f.h*height/640);
                    const key=page+'/'+name,aspect=sx/sy;
                    if(Math.abs((aspects.get(key) ?? aspect)-aspect)>1e-6) {
                        throw new Error([level,index,name,height,'aspect',aspect].join(' '));
                    }
                    aspects.set(key,aspect);
                    if(kind===3) {
                        const centre=x+(f.w-1)*sx*(sheet.frames[name]?.anchor ?? .5);
                        const anchored=[-1,1].some(side=>(side<0 ? place.left : place.right).some(site=>{
                            const [,sprite]=site;
                            if(sprite!==name) return false;
                            const world=moorings(track)?.get(site) ??
                                layout(track,tour).get(site);
                            if(!world) return false;
                            const projected=projectPoint(world,camera);
                            return projected && Math.hypot(projected.x-centre,projected.y-foot)<1e-6;
                        }));
                        expect(anchored,[level,index,name,height].join(' ')).toBe(true);
                    }
                }
                let label=kind===1 && !((level===1 || level===4 || level===8 || level===21 || level===27) && batch.plane) && !cliff && !batch.rail && !name.startsWith('bord') && !tour.facades?.includes(name) ? 5 : kind;
                if(tour.facades && (kind===4 || name==='lampe')) {
                    const scale=(required(v[5])-required(v[1]))/((required(v[7])-required(v[3]))*h);
                    const foot=required(v[1])+(f.y+f.h-.5-required(v[3])*h)*scale;
                    const kart=Math.min(224*640/(height*3),4*(foot-HORIZON)/(cameraHeight-(tour.hazards && kind===4 ? tour.border?.height ?? 0 : 0)));
                    const ratio=scale*(f.h-1)/kart;
                    if(kind===4) spectators=Math.max(spectators,ratio);
                    else lamps=Math.max(lamps,ratio);
                }
                if((level===1 || level===4 || level===8 || level===27 || level===21 || level===3 || level===14 || level===24 || level===29) && kind===4 && place===current) label=255;
                if(batch.plane?.wall) label=1;
                else if(!batch.curtain && (level===4 ? rocher : level===1 ? museum : level===8 ? lavender : level===27 ? alpine : level===21 ? rain : level===29 ? gorges : level===24 ? canyon : level===14 ? fair : level===3 ? arches : level===2 ? highlights : level===17 ? park : level===23 ? canals : level===26 ? caldera : summits).get(index)?.includes(name)) {
                    // Measure the entire painting, including off-screen and
                    // occluded columns. A planted column has its own depth.
                    const key=String(index)+' '+name;
                    let area=0,rise=0;
                    if(cliff) {
                        // Include the matching crown in the height of the facade.
                        // Visibility below still requires the lamps themselves.
                        const a=required(cliff[0]),b=required(cliff[2]);
                        const crown=batches.find(other=>other.rockDepths && other!==batch &&
                            Math.abs(required(other.vertices[0])-required(v[0]))<1e-5 &&
                            Math.abs(required(other.vertices[8])-required(v[8]))<1e-5);
                        if(crown) rise=Math.max(required(v[5])-required(crown.vertices[1]),
                            required(v[13])-required(crown.vertices[9]));
                        const u=(required(v[2])*w-f.x-.5)/(f.w-1),U=(required(v[10])*w-f.x-.5)/(f.w-1);
                        const width=(required(v[8])-required(v[0]))/(U-u);
                        const height=(required(v[5])-required(v[1]))*(f.h-1)/((required(v[7])-required(v[3]))*h);
                        for(let x=0;x<f.w;x++) {
                            const z=a+(b-a)*((x+.5)/f.w-u)/(U-u);
                            rise=Math.max(rise,height*a/z);
                            for(let y=f.y;y<f.y+f.h;y++) if(required(mask[y*w+f.x+x])>=128)
                                area+=Math.abs(width)*a*b/(f.w*z*z)*height*a/(f.h*z);
                        }
                    } else if(batch.plane) {
                        const house=required(houses.get(batch.plane.site));
                        const a=projectPoint(house.a,camera),b=projectPoint(house.b,camera);
                        if(a && b) {
                            rise=house.height*Math.max(a.scale,b.scale);
                            for(let x=0;x<f.w;x++) {
                                const u=(x+.5)/f.w,r=a.x>b.x ? 1-u : u;
                                const z=a.depth*(1-r)+b.depth*r;
                                const span=Math.abs(b.x-a.x)*a.depth*b.depth/(f.w*z*z);
                                for(let y=f.y;y<f.y+f.h;y++) if(required(mask[y*w+f.x+x])>=128)
                                    area+=span*house.height*FOCAL/(z*f.h);
                            }
                        }
                    } else {
                        const signed=(required(v[8])-required(v[0]))/((required(v[10])-required(v[2]))*w);
                        const sx=Math.abs(signed);
                        const sy=(required(v[5])-required(v[1]))/((required(v[7])-required(v[3]))*h);
                        rise=sy*(f.h-1);
                        for(let y=f.y;y<f.y+f.h;y++) for(let x=f.x;x<f.x+f.w;x++) {
                            if(required(mask[y*w+x])>=128) area+=sx*sy;
                        }
                    }
                    if(area>0) {
                        sizes[key]=Math.max(sizes[key] ?? 0,level===23 ? rise/6.4 : Math.round(rise/6.4));
                        label=6+subjects.length;
                        subjects.push({name,id:label,area:area*cols/width/4});
                    }
                }
                for(let j=0;j<v.length;j+=16) {
                    const x=(required(v[j])-180)*cols/width+cols/2,X=(required(v[j+8])-180)*cols/width+cols/2;
                    for(let i=Math.max(0,Math.round(Math.min(x,X)));i<Math.min(cols,Math.round(Math.max(x,X)));i++) {
                        const u=(i+.5-x)/(X-x);
                        const mix=(k:number)=>required(v[j+k])*(1-u)+required(v[j+k+8])*u;
                        const z=batch.plane?.z ?? batch.edgeDepths;
                        const a=cliff?.[j/4] ?? z?.[j/8] ?? 1,b=cliff?.[j/4+2] ?? z?.[j/8+1] ?? 1;
                        const distance=z || cliff ? 1/((1-u)/a+u/b) : depth>3 ? 100/(depth-3)-1 : Infinity;
                        if(z && distance<2) continue;
                        const texture=z || cliff ? u*distance/b : u;
                        const y=mix(1)/4,Y=mix(5)/4,tx=Math.floor(w*(required(v[j+2])*(1-texture)+required(v[j+10])*texture)),top=h*mix(3),bottom=h*mix(7);
                        for(let r=Math.max(0,Math.round(y));r<Math.min(rows,Math.round(Y));r++) {
                            const ty=Math.floor(top+(bottom-top)*(r+.5-y)/(Y-y));
                            const cell=r*cols+i;
                            if(required(mask[ty*w+tx])<128) continue;
                            const opacity=batch.alpha ?? 1;
                            if((tour.plans || tour.courtyards) && lateral.has(batch)) {
                                if(distance>required(depths[cell])) continue;
                                if(opacity===1) depths[cell]=distance;
                            }
                            // Credit the largest surviving contribution after source-over.
                            const behind=required(weights[cell])*(1-opacity);
                            weights[cell]=Math.max(behind,opacity);
                            if(behind>opacity) continue;
                            visible[cell]=kind===2 && (name.startsWith('pilier') || (!name.endsWith('Haut') && ty>f.y+.45*f.h)) ? 1 : label;
                        }
                    }
                }
            }
            expect(checked).toBeGreaterThan(before);
            const counts=new Uint32Array(6+subjects.length);
            const wet=[0,0];
            // Invert the ground projection and exclude asphalt and kerbs
            // with the same signed distance field as the fragment shader.
            const [length=0,inverse=0,open=0,near=0]=riverView(axis,p);
            let present=0;
            const exposed=[0,0];
            const cos=Math.cos(angle),sin=Math.sin(angle);
            for(let r=0;r<rows;r++) {
                const screenY=(r+.5)*4,depth=cameraHeight*FOCAL/(screenY-HORIZON);
                for(let i=0;i<cols;i++) {
                    const id=required(visible[r*cols+i]);
                    if(id===255) {
                        counts[4]=required(counts[4])+1;
                        present++;
                    } else counts[id]=required(counts[id])+1;
                    if(screenY<groundTop) continue;
                    const side=((i+.5)/cols-.5)*width*depth/FOCAL;
                    const cell=(x:number)=>Math.max(0,Math.min(field.size-1,Math.floor(x*field.size/field.extent)));
                    const a=cell(p.x+(depth-BEHIND)*cos-side*sin-field.x);
                    const b=cell(p.y+(depth-BEHIND)*sin+side*cos-field.y);
                    if((required(field.data[4*(b*field.size+a)])/127.5-1)*SDF_RANGE<=kerb) continue;
                    const bank=i<cols/2 ? 0 : 1;
                    total[bank]=required(total[bank])+1;
                    if(id) continue;
                    const mark=4*((b>>2)*field.markSize+(a>>2));
                    const x=p.x+(depth-BEHIND)*cos-side*sin-bx,y=p.y+(depth-BEHIND)*sin+side*cos-by;
                    const longitudinal=(x*dx+y*dy)*inverse,across=Math.abs(y*dx-x*dy)*inverse;
                    const edge=Math.min(longitudinal,length-longitudinal);
                    const river=near>.5 && (open>.5 ? edge+1.65*Math.max(0,across-20)>0 : edge>0 && across<21) &&
                        !(required(field.mark[mark+2])>220 && required(field.mark[mark+1])>175);
                    // Painted crop rows and the distant panorama occupy
                    // the verge even where no vertical prop covers the pixel.
                    if(level===4) {
                        const distance=(required(field.data[4*(b*field.size+a)])/127.5-1)*40;
                        if(required(field.mark[mark+1])>8 && distance>=4) {
                            water[bank]=required(water[bank])+1;
                            continue;
                        }
                        const phase=(k:number)=>required(field.mark[mark+k])/127.5-1;
                        if(distance<16 && Math.hypot(phase(2),phase(3))>.98) continue;
                        if(depth>94) continue;
                    }
                    if(level===1) {
                        // Count the continuous painted slab runs, planted margins and pools.
                        const d=(required(field.data[4*(b*field.size+a)])/127.5-1)*SDF_RANGE;
                        const phase=(k:number)=>required(field.mark[mark+k])/127.5-1;
                        if(d>=7 && d<=13 && required(field.mark[mark+1])>128) {
                            water[bank]=required(water[bank])+1;
                            continue;
                        }
                        if(d<20 && Math.hypot(phase(2),phase(3))>.98) continue;
                        if(d>24 && screenY<(height===844 ? 298 : 310)) continue;
                    }
                    if(level===8) {
                        const distance=(required(field.data[4*(b*field.size+a)])/127.5-1)*40;
                        const phase=(k:number)=>required(field.mark[mark+k])/127.5-1;
                        const planted=distance<24 && Math.hypot(phase(2),phase(3))>.97;
                        if(planted || (distance>=8 && screenY<(height===844 ? 273 : 389))) continue;
                    }
                    const abyss=level===24 && (required(field.data[4*(b*field.size+a)])/127.5-1)*SDF_RANGE>
                        kerb+.35+24*required(field.mark[mark+1])/255;
                    if(level===27 ? required(field.mark[mark+1])>128 ||
                        (required(field.mark[mark+2])<10 && screenY<(height===844 ? 265 : 415) && (required(field.data[4*(b*field.size+a)])/127.5-1)*SDF_RANGE>13) : level===24 ? abyss : level===21 ? required(field.mark[mark+1])>128 && (required(field.data[4*(b*field.size+a)])/127.5-1)*SDF_RANGE>13 : tour.coast ? required(field.mark[mark+1])>128 : river) {
                        water[bank]=required(water[bank])+1;
                        wet[bank]=required(wet[bank])+1;
                    }
                    else {
                        bare[bank]=required(bare[bank])+1;
                        exposed[bank]=required(exposed[bank])+1;
                    }
                }
            }
            for(const {id,area,name} of subjects) {
                const size=required(counts[id]);
                counts[3]=required(counts[3])+size;
                const key=String(index)+' '+name;
                visibility[key]=Math.max(visibility[key] ?? 0,Math.min(100,Math.floor(100*size/area)));
            }
            if(Math.max(...wet)>=.04*rows*cols) waterViews.set(current.page,(waterViews.get(current.page) ?? 0)+1);
            accessories=Math.max(accessories,required(counts[4])+required(counts[5]));
            peak=Math.max(peak,...exposed);
            if(level===1 || level===4 || level===8 || level===27 || level===21 || level===3 || level===14 || level===24 || level===29) groups[current.page]=Math.max(groups[current.page] ?? 0,present);
            if(required(counts[2])>=8) passages++;
            if(required(counts[3])>=20) landmarks++;
            if(required(counts[4])>=8) crowds++;
        }
        if(level===1 || level===4 || level===8 || level===21 || level===27) {
            // This projection measures vertical CSS pixels only. The composed
            // GLES test also measures horizontal stretch at physical resolution.
            expect(3*planeScale).toBeLessThanOrEqual(height===844 ? 9.67 : 25.88);
            expect(3*centralScale).toBeLessThanOrEqual(height===844 ? 9.67 : 25.88);
        } else {
            expect(centralScale).toBeLessThanOrEqual(2);
            if(height===844) expect(planeScale).toBeLessThanOrEqual(2);
        }
        expect(animalHeight).toBeLessThanOrEqual(90);
        expect(facadeScale).toBeLessThanOrEqual(2.00001);
        expect(screens).toBeLessThanOrEqual(height===844 ? .9 : 1.4);
        const share=(n:number,i:number)=>Math.round(n*1000/required(total[i]))/10;
        return {level:level+1,height,checked,screens,animalHeight,facadeScale,planeScale,centralScale,bare:bare.map(share),water:water.map(share),
            visibility,sizes,groups,spectators,lamps,waterViews:[...waterViews.values()].filter(n=>n>=3).length,
            accessories:Math.round(accessories*1000/(rows*cols))/10,
            peakScreen:Math.round(1000*peak/(cols*rows))/10,passages,landmarks,crowds};
    });
}

test('the port keeps the verges populated in both orientations over a full lap',()=>{
    const meadow=measure(0),port=measure(2);
    console.log([...meadow,...port]);
    for(const [i,result] of port.entries()) {
        const reference=required(meadow[i]);
        expect(result.spectators).toBeLessThanOrEqual(1.20001);
        expect(result.lamps).toBeLessThanOrEqual(2.00001);
        expect(result.accessories).toBeLessThan(12);
        expect(result.waterViews).toBeGreaterThanOrEqual(3);
        for(const [point,names] of highlights) for(const name of names) {
            const key=String(point)+' '+name;
            expect(result.sizes[key],key).toBeGreaterThanOrEqual(name==='barge' ? 10 : name==='charrette' ? 14 : 15);
            expect(result.visibility[key],key).toBeGreaterThanOrEqual(60);
        }
        expect(result.passages).toBeGreaterThanOrEqual(Math.max(90,reference.passages));
        expect(result.peakScreen).toBeLessThan(25);
        expect(result.crowds).toBe(96);
        expect(result.landmarks).toBeGreaterThanOrEqual(reference.landmarks);
        for(const side of [0,1]) expect(result.bare[side]).toBeLessThanOrEqual(required(reference.bare[side]));
    }
},60000);

test('the mountain course keeps its crossings, crowds and landmarks visible',()=>{
    const snow=measure(28);
    console.log(snow);
    for(const result of snow) {
        expect(result.spectators).toBeLessThanOrEqual(1.20001);
        expect(result.lamps).toBeLessThanOrEqual(2.00001);
        // Compare both banks together, using the port's dry, uncovered
        // percentages for the same two lenses and resolution.
        // Drawings held at twice their pixels leave up to two more points.
        const quay=result.height===844 ? 15.8+24.2 : 17.7+13.8+2;
        expect(result.bare.reduce((a,b)=>a+b,0)).toBeLessThanOrEqual(quay);
        expect(result.accessories).toBeLessThan(12);
        for(const [point,names] of summits) for(const name of names) {
            const key=String(point)+' '+name;
            expect(result.sizes[key],key).toBeGreaterThanOrEqual(20);
            const prominent=result.height===390 && (name==='palais' || name==='cabine');
            // The arch facing the lens hides the ibex for two of its sixty views.
            expect(result.visibility[key],key).toBeGreaterThanOrEqual(prominent ? 80 : name==='bouquetin' ? 58 : 60);
        }
        expect(result.passages).toBeGreaterThanOrEqual(90);
        expect(result.crowds).toBe(96);
        expect(result.peakScreen).toBeLessThan(25);
    }
},60000);

test.each([23,26])('course %i keeps the six landmarks in view and the banks populated',level=>{
    const tour=required(tours[level]);
    for(const place of tour.places) for(const name of place.crowd) {
        expect(place.left.concat(place.right).filter(site=>site[1]===name).length).toBeLessThanOrEqual(2);
    }
    const results=measure(level);
    console.log(JSON.stringify(results));
    for(const result of results) {
        expect(result.spectators).toBeLessThanOrEqual(1.20001);
        expect(result.lamps).toBeLessThanOrEqual(2.00001);
        expect(result.accessories).toBeLessThan(12);
        expect(result.peakScreen).toBeLessThan(25);
        expect(result.passages).toBeGreaterThanOrEqual(90);
        expect(result.crowds).toBeGreaterThanOrEqual(90);
        if(level===23) expect(result.waterViews).toBeGreaterThanOrEqual(3);
        if(level===26) {
            expect(result.sizes['45 dragon']).toBeGreaterThanOrEqual(25);
            expect(result.visibility['45 dragon']).toBeGreaterThanOrEqual(95);
        }
        expect(result.bare.reduce((a,b)=>a+b,0)).toBeLessThanOrEqual(result.height===844 ? 15.8+24.2 : 17.7+13.8);
        for(const [point,names] of level===23 ? canals : caldera) for(const name of names) {
            const key=String(point)+' '+name;
            expect(result.sizes[key],key).toBeGreaterThanOrEqual(20);
            expect(result.visibility[key],key).toBeGreaterThanOrEqual(60);
        }
    }
},60000);

test.each([1,3,4,8,14,17,21,24,27,29])('banks and landmarks on course %i',level=>{
    const results=measure(level);
    console.log(JSON.stringify(results));
    for(const result of results) {
        expect(result.spectators).toBeLessThanOrEqual(1.20001);
        expect(result.accessories).toBeLessThan(12);
        expect(result.peakScreen).toBeLessThan(25);
        expect(result.bare.reduce((a,b)=>a+b,0)).toBeLessThanOrEqual(result.height===844 ? 40 : 31.5);
        if(level===1 || level===4 || level===8 || level===27 || level===21 || level===3 || level===14 || level===24 || level===29) for(const page of ['lieu1','lieu2','lieu3','lieu4','lieu5','lieu6']) expect(result.groups[page],page).toBeGreaterThanOrEqual(10);
        for(const [point,names] of level===4 ? rocher : level===1 ? museum : level===8 ? lavender : level===27 ? alpine : level===21 ? rain : level===29 ? gorges : level===24 ? canyon : level===14 ? fair : level===3 ? arches : park) for(const name of names) {
            const key=String(point)+' '+name;
            expect(result.sizes[key],key).toBeGreaterThanOrEqual(20);
            expect(result.visibility[key],key).toBeGreaterThanOrEqual(60);
        }
    }
},60000);
