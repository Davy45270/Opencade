/* global console */
import './ts-loader.js';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
const { Engine, FIXED_MS } = await import('../src/engines/derapage/engine.ts');
const { createDemo } = await import('../src/engines/derapage/demo.ts');
const { gateLine } = await import('../src/engines/derapage/track.ts');
const { mechanics } = await import('../tests/derapage-cases.ts');
const errors = [];
function scenario(name, run) {
    try { run(); console.log(name, 'OK'); }
    catch (error) { console.error(name, error.message.slice(0,200)); errors.push(name); }
}
for (const test of mechanics) scenario(test.name, () => test.run((ok,msg)=>assert(ok,msg)));

function finish(e,id=0) {
    const {a,b} = gateLine(e.track,0), angle = Math.atan2(b.x-a.x,a.y-b.y);
    const dx=Math.cos(angle), dy=Math.sin(angle);
    Object.assign(e.karts[id],{x:(a.x+b.x)/2-.1*dx,y:(a.y+b.y)/2-.1*dy,
        angle,vx:24*dx,vy:24*dy,lap:2,gate:0,passed:35});
    e.step(FIXED_MS);
    assert.equal(e.karts[id].lap,3);
}
const { readSave,recordCircuitLap }=await import('../src/shell/storage.ts');
scenario('Entraînements indépendants',()=>{
    let raw=null;
    const storage={getItem:()=>raw,setItem:(_,value)=>{raw=value;}};
    const save=readSave(storage,'derapage',30);
    const records={};
    for (const level of [28,29]) {
        const e=new Engine(level);
        e.frames=60*(level-27);
        finish(e);
        assert.equal(e.cup.races,0);
        assert.deepEqual(e.snapshot().cup.order,[]);
        assert(e.bestLapMs>0);
        records[e.track.circuit.name]=e.bestLapMs;
        assert(recordCircuitLap(storage,save,level,e.bestLapMs));
    }
    assert.deepEqual(readSave(storage,'derapage',30).circuitRecords,records);
});
scenario('Coupe consécutive et sélection explicite',()=>{
    const e=new Engine();
    finish(e); e.loadLevel(1); finish(e);
    assert.equal(e.cup.races,2);
    e.loadLevel(3); assert.equal(e.cup.races,0);
    finish(e); e.loadLevel(2); assert.equal(e.cup.races,0);
    e.loadLevel(0); finish(e); e.loadLevel(1,28,true); assert.equal(e.cup.races,0);
    finish(e); e.loadLevel(1); assert.equal(e.cup.races,0);
    finish(e); e.loadLevel(2); e.loadLevel(3); assert.equal(e.cup.races,0);
});
scenario('Démo niveau 3, mouvement avant 600 ms et reprise après 300 pas',()=>{
    const d=createDemo(), x=d.engine.karts[0].x;
    assert.equal(d.engine.level,2);
    d.step(); assert.equal(d.engine.frames,4); assert.notEqual(d.engine.karts[0].x,x);
    for(let i=1;i<300;i++) d.step();
    assert.equal(d.restarts,0);
    d.step(); assert.equal(d.restarts,1); assert.equal(d.engine.frames,4); assert.equal(d.engine.level,2);
});
scenario('Z15 deux minutes en blocs, pas et fragments irréguliers',()=>{
    const e=new Engine();
    e.advance(120000);
    assert.equal(e.frames,7200);
    for(const parts of [[1000],Array(60).fill(FIXED_MS),[13,47,901,39]]) {
        const b=new Engine();
        for(let i=0;i<120;i++) for(const ms of parts) b.advance(ms);
        assert.deepEqual(b.snapshot(),e.snapshot());
    }
});
scenario('Z15 durée finie excessive rejetée sans mutation',()=>{
    const e=new Engine(), before=e.snapshot();
    assert.throws(()=>runInNewContext('e.advance(Number.MAX_VALUE)',{e},{timeout:500}),RangeError);
    assert.deepEqual(e.snapshot(),before);
});
scenario('Commandes non finies rejetées avant mutation',()=>{
    for(const mode of [undefined,'joystick']) for(const field of ['steer','heading']) for(const value of [NaN,Infinity,-Infinity]) {
        const e=new Engine(), before=e.snapshot();
        assert.throws(()=>e.input({mode,steer:0,bonus:true,drift:true,[field]:value}),RangeError);
        assert.deepEqual(e.snapshot(),before);
    }
});
scenario('Les arrivants quittent les interactions',()=>{
    const e=new Engine();
    finish(e,1);
    const k=e.karts[1], crate=e.crates[0];
    Object.assign(crate,{x:k.x,y:k.y});
    const frozen=structuredClone(k);
    e.step(FIXED_MS);
    assert.equal(crate.cooldown,0);
    assert.deepEqual(k,frozen);
    k.item='flaque';
    Object.assign(e.karts[0],{x:k.x-1,y:k.y});
    e.step(8500);
    assert.equal(k.item,'flaque'); assert.equal(e.puddles.length,0);
    assert.deepEqual(k,{...frozen,item:'flaque'});
});
const { physics, collide, resolveRail }=await import('../src/engines/derapage/physics.ts');
const { checkpoint, ranking }=await import('../src/engines/derapage/race.ts');
const { updateItems }=await import('../src/engines/derapage/items.ts');
const { createTrack, nearest, distance, at, difficulty, validateTrack }=await import('../src/engines/derapage/track.ts');
const neutral={steer:0,drift:false,bonus:false};
const kart=new Engine().karts[0];
function flat() {
    const t=createTrack(0);
    t.trees=[]; t.widths.fill(10000); t.walls.fill(false);
    return t;
}
const close=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} ≠ ${b}`);
const move=(k,t,input=neutral)=>physics(k,input,t,1/60,.45);
scenario('Dérapage absolu indépendant des axes',()=>{
    const t=flat();
    for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2]) {
        const k={...kart,angle,vx:20*Math.cos(angle),vy:20*Math.sin(angle)};
        const input={...neutral,mode:'joystick',drift:true,steer:Math.cos(angle)};
        for(let i=0;i<36;i++) move(k,t,{...input,heading:angle});
        assert.equal(k.driftMs,0);
        move(k,t,{...input,heading:angle+.3});
        close(k.angle-angle,.3*5*1.22/60); close(k.driftMs,FIXED_MS);
        move(k,t,{...input,heading:k.angle+1});
        close(k.angle-angle,(.3*5*1.22+3.2)/60);
    }
});
scenario('Z07 marge des portes intermédiaires et arrivée finie',()=>{
    for(const level of [0,2,29]) {
        const t=createTrack(level);
        for(let gate=0;gate<12;gate++) for(const side of [-1,1]) for(const dir of [-1,1])
            for(const extra of [-.01,1.19,1.21,...(level===2 && gate===10 ? [10.4696-t.widths[80]/2] : []),
                ...(level===29 && gate===5 ? [6.2833-t.widths[40]/2] : [])]) {
                const {a,b}=gateLine(t,gate), w=t.widths[gate*8];
                const nx=(a.x-b.x)/w,ny=(a.y-b.y)/w;
                const point=d=>({x:(a.x+b.x)/2+nx*side*(w/2+extra)+ny*d,y:(a.y+b.y)/2+ny*side*(w/2+extra)-nx*d});
                const k={...kart,...point(dir),gate};
                checkpoint(k,point(-dir),t,100);
                assert.equal(k.passed,Number(dir>0 && extra<(gate===0 ? 0 : 1.2)));
            }
    }
});
scenario('Z05 amas à trois et cinq, ordres et vitesses',()=>{
    for(const count of [3,5]) for(const speed of [0,20]) for(const sign of [-1,1]) {
        const e=new Engine();
        e.karts.length=count;
        e.track=flat();
        for(const k of e.karts) Object.assign(k,{x:sign*k.id,y:0,angle:0,vx:speed});
        e.step(FIXED_MS);
        for(const a of e.karts) for(const b of e.karts) if(a!==b) assert(distance(a,b)>=2.4-1e-6,String(distance(a,b)));
    }
});
for(const tree of [true,false]) scenario(tree?'Séparation contre tronc':'Séparation contre mur rural',()=>{
    const e=new Engine(),t=e.track,[a,b]=e.karts;
    e.karts.length=2;
    const p=at(t,20), n=nearest(t,p);
    const point=d=>({x:p.x+n.nx*d,y:p.y+n.ny*d});
    t.walls.fill(!tree); t.trees=tree ? [{...point(13.201),radius:2}] : [];
    const edge=tree ? 10 : t.widths[n.index]/2+2.99;
    Object.assign(a,point(edge)); Object.assign(b,point(edge-1));
    e.step(FIXED_MS);
    assert(distance(a,b)>=2.4-1e-6);
    if(tree) assert(distance(a,t.trees[0])>=3.2-1e-6);
    else assert(nearest(t,a).distance<=t.widths[n.index]/2+3);
});
for(const obstacle of ['arbre','rail','kart','flaque']) scenario('Bulle contre '+obstacle,()=>{
    for(const shield of [false,true]) {
        const k={...kart,x:0,y:0,angle:0,vx:24,shield};
        if(obstacle==='arbre' || obstacle==='rail') {
            const t=obstacle==='arbre' ? flat() : createTrack(2);
            if(obstacle==='arbre') {
                t.trees=[{x:3.3,y:0,radius:2}];
                move(k,t);
                assert(k.x<=.1);
            } else {
                const p=at(t,20),n=nearest(t,p);
                Object.assign(k,{x:p.x+n.nx*13,y:p.y+n.ny*13,angle:Math.atan2(n.ny,n.nx),vx:24*n.nx,vy:24*n.ny});
                resolveRail(k,t);
                assert(nearest(t,k).distance<t.widths[n.index]/2);
            }
            assert.equal(k.shield,false);
            if(shield) close(Math.hypot(k.vx,k.vy),24);
            for(let i=0;i<60;i++) move(k,t);
            if(shield) {
                assert.equal(k.hits,0);
                assert(Math.hypot(k.vx,k.vy)>=.9*24);
            } else assert(k.hits>=1);
            continue;
        } else if(obstacle==='kart') {
            const b={...k,x:2,vx:0,shield:false}; collide(k,b); close(distance(k,b),2.4);
        } else {
            updateItems([k],[],[{x:0,y:0,owner:1,remaining:6000}],[0],null,FIXED_MS);
            assert.equal(k.slipMs,shield ? 0 : 1100);
        }
        assert.equal(k.shield,false);
        assert.equal(k.hits,shield || obstacle==='flaque'?0:1);
        if(shield) {close(k.vx,24); close(k.vy,0); close(k.angle,0);}
    }
});
scenario('Flaque absorbée par une bulle : plus aucune victime dans le même pas',()=>{
    const a={...kart,id:0,x:-1.25,y:0,angle:0,vx:0,shield:true}, b={...kart,id:1,x:1.25,y:0,angle:0,vx:0,shield:false};
    const puddles=[{x:0,y:0,owner:2,remaining:6000}];
    updateItems([a,b],[],puddles,[0,1,2],null,FIXED_MS);
    assert.equal(a.shield,false); assert.equal(puddles.length,0);
    assert.equal(b.slipMs,0,'absorbed puddle must not hit a second kart');
});
scenario('Norme de la vitesse en virage',()=>{
    const t=flat();
    for(const limit of [24,32]) for(const drift of [false,true]) {
        const k={...kart,angle:0,vx:limit,boostMs:limit===32 ? 4000 : 0};
        for(let i=0;i<180;i++) {
            move(k,t,{...neutral,mode:'joystick',heading:k.angle+(i%2?.2:1),steer:1,drift});
            assert(Math.hypot(k.vx,k.vy)<=limit+1e-9,String(Math.hypot(k.vx,k.vy)));
        }
    }
});
scenario('Z19 bande construite maintenue 55 pas sans recharge',()=>{
    const t=createTrack(2), strip=t.boosts[0], p=at(t,t.distances[strip.index]+1);
    assert.equal(strip.radius,2.5);
    const k={...kart,angle:0,vx:24};
    for(let i=1;i<=55;i++) {
        Object.assign(k,p); move(k,t);
        assert(k.stripActive);
        close(k.vx,i<=54?32:24);
        if(i>=54) assert.equal(k.boostMs,0);
    }
});
scenario('Expiration après 42, 66 et 84 pas',()=>{
    for(const [key,ms,steps] of [['boostMs',700,42],['slipMs',1100,66],['boostMs',1400,84]]) {
        const k={...kart,[key]:ms},t=flat();
        for(let i=0;i<steps;i++) { assert(k[key]>0); move(k,t); }
        assert.equal(k[key],0);
    }
});
scenario('Turbo simultané au relâchement',()=>{
    for(const driftMs of [600,1400]) {
        const e=new Engine(),k=e.karts[0];
        Object.assign(k,{driftMs,item:'turbo'});
        e.input({...neutral,bonus:true}); e.step(FIXED_MS);
        close(k.boostMs,1800-FIXED_MS);
    }
});
const { rival }=await import('../src/engines/derapage/ai.ts');
scenario('Cible effective sur une même ligne droite sans retard',()=>{
    const t=createTrack(0);
    for(let i=0;i<20;i++) t.points[i]={x:t.distances[i],y:0};
    t.racingLine=t.points;
    const k={...kart,x:25,y:0,angle:0,vx:18};
    for(let level=0;level<30;level++) {
        const speeds=[1,2,3,4].map(id=>{
            const driver={...k,id};
            return rival(driver,[driver],t,level,0,FIXED_MS).speed;
        });
        close(speeds.reduce((sum,v)=>sum+v,0)/4,15+.23*level);
    }
});
scenario('Ligne idéale à 99 % autour du barycentre des 96 sommets',()=>{
    for(const level of [0,4,10,29]) {
        const t=createTrack(level);
        for(const key of ['x','y']) {
            const center=t.points.reduce((sum,p)=>sum+p[key],0)/96;
            t.points.forEach((p,i)=>close(t.racingLine[i][key]-center,.99*(p[key]-center)));
        }
    }
});
scenario('Perte en virage rapide, identique pour les cinq pilotes',()=>{
    for(const id of [0,1,2,3,4]) for(const steer of [.25,.5,1]) {
        const k={...kart,id,vx:20,vy:0,angle:0};
        move(k,flat(),{...neutral,steer});
        const forward=20*Math.cos(steer*2.4/60);
        const loss=80*Math.max(0,steer*2.4-.9)/60;
        close(k.vx*Math.cos(k.angle)+k.vy*Math.sin(k.angle),forward+(12-forward*.12)/60-loss);
    }
});
scenario('Arrivée manquée, retour avec aide sans tour ni effacement de pénalité',()=>{
    for(const assist of [true,false]) {
        const e=new Engine(28), k=e.karts[0], t=e.track;
        e.karts.length=1;
        Object.assign(k,at(t,4),{gate:0,passed:11,penaltyMs:2000});
        e.input({...neutral,assist,mode:'joystick',heading:k.angle});
        e.step(FIXED_MS);
        assert.equal(e.recoveries,Number(assist));
        assert.equal(k.passed,11); assert.equal(k.lap,0); assert.equal(k.penaltyMs,2000);
        assert.equal(nearest(t,k).along>t.length-10,assist);
    }
});
scenario('Aide sans cap demandé : aucun retour, position et vitesse continues',()=>{
    const e=new Engine(28), k=e.karts[0], t=e.track;
    e.karts.length=1;
    Object.assign(k,at(t,4),{gate:0,passed:11,penaltyMs:2000});
    const before={x:k.x,y:k.y,vx:k.vx,vy:k.vy};
    e.input({...neutral,assist:true,mode:'joystick',heading:undefined});
    e.step(FIXED_MS);
    assert.equal(e.recoveries,0);
    assert(Math.hypot(k.x-before.x,k.y-before.y)<1,'no teleport without a requested heading');
    assert(nearest(t,k).along<10,'kart stays where it was');
});
scenario('Retour avant une porte manquée, sans crédit gratuit',()=>{
    for(const level of [2,10,15]) {
        const e=new Engine(level), k=e.karts[1], t=e.track;
        const s=t.distances[40];
        Object.assign(k,at(t,s+4),{gate:5,passed:4});
        e.step(FIXED_MS);
        assert.equal(k.passed,4); assert(nearest(t,k).along<s);
        for(let i=0;i<120 && k.passed===4;i++) e.step(FIXED_MS);
        assert.equal(k.passed,5);
    }
});
function remeasure(t) {
    t.distances=[0];
    for(const [i,p] of t.points.entries())
        t.distances.push(t.distances[i]+distance(p,t.points[(i+1)%96]));
    t.length=t.distances[96];
}
scenario('Z12 contact entre centre et bord, sans auto-intersection des trois contours',()=>{
    // A circular centre (radius 60) and its two concentric offsets. At one vertex
    // extend the inward normal to touch the opposite centre segment, then cross it.
    const t=createTrack(0);
    t.points=t.points.map((_,i)=>({x:60*Math.cos(i*Math.PI/48),y:60*Math.sin(i*Math.PI/48)}));
    remeasure(t);
    t.widths.fill(180);
    assert(validateTrack(t));
    for(const width of [240,260]) {
        t.widths[0]=width;
        assert(!validateTrack(t));
    }
});
for(const [name,mutate] of [
    ['portes absentes',t=>{t.gates=[];}],
    ['largeur non finie',t=>t.widths.fill(NaN)],
    ['largeur manquante',t=>t.widths.pop()],
    ['segment nul',t=>{t.points[4]=t.points[3];}],
    ['fermeture incohérente',t=>{t.distances[96]+=1;}],
    ['tangence',t=>{t.points[4]=t.points[20];}],
    ['recouvrement',t=>{t.points[4]=t.points[20];t.points[5]=t.points[21];}],
    ['bord traversant le centre',t=>{t.widths[12]=500;}],
]) scenario('Z12 rejet '+name,()=>{
    const t=createTrack(0); mutate(t);
    if (name!=='fermeture incohérente') remeasure(t);
    assert.equal(validateTrack(t),false);
});
scenario('Z01 frottement longitudinal de 0,12 par seconde',()=>{
    for(const vx of [5,15,20]) {
        const k={...kart,vx,angle:0};
        move(k,flat());
        close((12-(k.vx-vx)*60)/vx,.12);
    }
});
scenario('Z05 transfert de 85 % de la vitesse relative normale',()=>{
    const a={...kart,x:0,y:0,vx:12,vy:4}, b={...kart,id:1,x:1,y:0,vx:-8,vy:2};
    collide(a,b); close(a.vx,12-.85*20); close(b.vx,-8+.85*20);
    assert.deepEqual([a.vy,b.vy],[4,2]);
});
scenario('Z14 extrêmes de difficulté du niveau 30',()=>{
    const d=difficulty(29);
    for(const [key,value] of Object.entries({width:12.17,aiSpeed:21.67,error:.035,brakeDelay:.102,bend:.0585,wallFraction:.70,grassGrip:.421}))
        close(d[key],value);
    const t=createTrack(29); t.walls.fill(false); t.trees=[];
    const k={...kart,x:1000,y:1000,vx:24,angle:0,boostMs:900};
    physics(k,neutral,t,1/60,d.grassGrip);
    close(Math.hypot(k.vx,k.vy),24*.421);
});
scenario('Adhérence en dérapage de 1,4 par seconde',()=>{
    const k={...kart,vx:14,vy:5,angle:0};
    move(k,flat(),{...neutral,steer:.6,drift:true});
    const side=(x,y)=>-x*Math.sin(k.angle)+y*Math.cos(k.angle);
    close(side(k.vx,k.vy),side(14,5)*Math.exp(-1.4/60));
});
scenario('Arrivants triés par temps puis identifiant',()=>{
    const e=new Engine();
    for(const [id,time] of [3000,null,2000,1000,2000].entries()) e.karts[id].finishMs=time;
    assert.deepEqual(ranking([...e.karts].reverse(),e.track),[3,2,4,0,1]);
});
scenario('Caisses aux sommets 16, 40, 64 et 88',()=>{
    for(let i=0;i<30;i++) {
        const e=new Engine(i);
        assert.deepEqual(e.crates,[16,40,64,88].map(j=>({...e.track.points[j],cooldown:0})));
    }
});
scenario('Joystick relâché, conservation du dernier cap sans cible',()=>{
    const e=new Engine(), k=e.karts[0];
    e.input({...neutral,mode:'joystick',heading:k.angle+1}); e.step(100);
    const angle=k.angle;
    e.input({...neutral,mode:'joystick',assist:true}); e.step(500);
    assert.equal(k.angle,angle);
});
scenario('Spline fermée, 40 échantillons par tronçon et 96 abscisses équidistantes',()=>{
    for(const level of [0,11,29]) {
        const t=createTrack(level), c=t.circuit.controls, dense=[];
        // Evaluate the two cubic bases independently, then walk the dense polyline.
        for(let i=0;i<c.length;i++) for(let j=0;j<40;j++) {
            const u=j/40,v=1-u,blend=2.75*.0015*level;
            const smooth=[v**3/6,(4-6*u*u+3*u**3)/6,(4-6*v*v+3*v**3)/6,u**3/6];
            const cubic=[-u*v*v/2,1-2.5*u*u+1.5*u**3,1-2.5*v*v+1.5*v**3,-u*u*v/2];
            const axis=d=>smooth.reduce((sum,w,h)=>sum+((1-blend)*w+blend*cubic[h])*c[(i+h+c.length-1)%c.length][d],0);
            dense.push({x:axis(0),y:axis(1)});
        }
        dense.push(dense[0]);
        const lengths=dense.slice(1).map((p,i)=>distance(p,dense[i]));
        const stride=lengths.reduce((sum,len)=>sum+len,0)/96;
        assert.equal(t.points.length,96);
        let edge=0,rest=0;
        for(const p of t.points) {
            while(rest>lengths[edge]) rest-=lengths[edge++];
            for(const axis of ['x','y']) close(p[axis],dense[edge][axis]+(dense[edge+1][axis]-dense[edge][axis])*rest/lengths[edge]);
            rest+=stride;
        }
    }
});
scenario('Pas de plafond herbe en ville entre bord et rail',()=>{
    for(let level=0;level<30;level++) {
        const t=createTrack(level);
        if(!t.circuit.theme.urban) continue;
        const p=at(t,20), n=nearest(t,p), d=t.widths[n.index]/2+1;
        const k={...kart,x:p.x+d*n.nx,y:p.y+d*n.ny,angle:0,vx:24};
        assert(nearest(t,k).distance>t.widths[n.index]/2);
        move(k,t); close(k.vx,24);
    }
});
scenario('Neige profonde à 28 % même sous boost',()=>{
    const t=createTrack(28); t.walls.fill(false); t.trees=[];
    for(const boostMs of [0,900]) {
        const k={...kart,x:1000,y:1000,vx:24,angle:0,boostMs};
        move(k,t); close(Math.hypot(k.vx,k.vy),24*.28);
    }
});
scenario('Ordre des trente circuits après échange du premier et du cinquième',()=>{
    const names=['La Flèche des prés','Autour des Invalides','Les Docks clairs','La Cour des arches','Le Rocher',
        'Le Grand détour','Les Deux horizons','Le Vent des plaines','Les Trois replis','La Clef des champs',
        'Le Ruban plié','Les Coudes de cuivre','La Grande ellipse','Le Bol incliné','L’Anneau des vents',
        'Le Triangle arrondi','La Côte des Ardennes','Bambou Express','La Clairière brisée','Feuilles Folles',
        'Les Pavés du levant','La Terrasse des quais','Le Passage des halles','Les Balcons de pierre','La Combe des échos',
        'Le Serpent des joncs','Volcan Turbo','Les Sept lacets','La Descente en ruban','Le Petit guidon'];
    assert.deepEqual(Array.from({length:30},(_,i)=>createTrack(i).circuit.name),names);
});
const { Random }=await import('../src/engines/shared/random.ts');
scenario('Élan rival une fois par tour, retard >2, vitesse >16 et braquage <0,12',()=>{
    for(const [behind,speed,turn,used,expected] of [
        [2,17,0,false,false],[3,16,0,false,false],[3,17,.121,false,false],
        [3,17,-.121,false,false],[3,16.01,.119,false,true],[3,17,-.119,false,true],[3,17,0,true,false],
    ]) {
        const e=new Engine(), t=e.track, k=e.karts[1];
        e.karts.length=2;
        e.karts[0].passed=behind;
        Object.assign(k,at(t,20),{lap:1,specialLap:used?1:0,vx:speed,vy:0,angle:0});
        const noise=new Random(28).next()*2-1;
        const steer=()=>rival(k,e.karts,t,0,noise,FIXED_MS).input.steer;
        const target=at(t,28+speed*.45,true);
        k.angle=Math.atan2(target.y-k.y,target.x-k.x);
        for(let i=0;i<4;i++) k.angle+=(steer()-turn)/2.8;
        close(steer(),turn);
        e.step(FIXED_MS);
        close(k.specialMs,expected?800-FIXED_MS:0);
    }
});
const { derapageEffects }=await import('../src/games/derapage/sound.ts');
scenario('Paramètres des cinq effets synthétiques sans sortie audio',()=>{
    for(const name of ['engine','drift','boost','impact','grass']) {
        const effect=derapageEffects[name]();
        assert(effect.frequency>0 && effect.duration>0);
        assert(['sine','square','triangle','sawtooth'].includes(effect.type));
    }
});
assert.deepEqual(errors,[]);
