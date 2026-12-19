import { pine } from './pine';
import type { Ground } from './horizon-sprites';
import { crystals, type Motif } from './landscape';
import type { Materials } from './terrain';

export const CRYSTAL_SIZE=256;

/** Original top views, drawn in a 100 × 100 local square. */
export function motif(kind: Motif, theme: Ground, images: Materials): HTMLCanvasElement {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=crystals.some(k=>k===kind) ? CRYSTAL_SIZE : 192;
    const c=canvas.getContext('2d');
    if(!c) return canvas;
    const fir=images.get('sapin');
    if(kind==='pine' && fir) { pine(c,fir,theme!=='bmx');return canvas; }
    c.scale(canvas.width/100,canvas.height/100);
    c.lineJoin=c.lineCap='round';
    const ink='#30273d', gold='#ffbe49', ivory='#fff4c7', red='#dd3732', ice='#ccf6ff';
    const sand=theme==='technique', lava=theme==='volcan';
    const path=(d:string,color:string,stroke=ink,width=1.6)=>{
        const p=new Path2D(d);
        c.fillStyle=color;c.fill(p);
        if(width) { c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p); }
    };
    const oval=(x:number,y:number,w:number,h:number,color:string,rotation=0)=>{
        c.beginPath();c.ellipse(x,y,w,h,rotation,0,Math.PI*2);c.fillStyle=color;c.fill();
    };
    const rect=(x:number,y:number,w:number,h:number,color:string)=>{
        c.fillStyle=color;c.fillRect(x,y,w,h);
    };
    const radial=(n:number,draw:(i:number)=>void)=>{
        c.save();c.translate(50,50);
        for(let i=0;i<n;i++) { draw(i);c.rotate(Math.PI*2/n); }
        c.restore();
    };
    const water=()=>{
        oval(50,51,47,37,'#466e54'); oval(50,49,45,35,'#6cf1d2');oval(51,48,42,32,'#2283af');
        for(let i=0;i<9;i++) oval(50+Math.cos(i*4)*26,26+i*6,7,1,'#b6ffffb0');
    };
    const rock=(x:number,y:number,r:number)=>{
        c.save();c.translate(x,y);c.scale(r/50,r/50);
        path('M-46 6L-27 -31L9 -44L37 -22L45 14L18 40L-24 34Z',sand?'#aa4927':lava?'#211829':'#55445f');
        path('M-46 6L-27 -31L9 -44L37 -22L4 2L-24 34Z',sand?'#e98a3b':lava?'#50374e':'#8c7c97',ink,0);
        path('M-27 -31L9 -44L18 -22L-15 -12L-46 6Z',sand?'#ffcd70':lava?'#77536a':'#cbc0c9',ink,0);
        path('M-13 20L3 1L36 -21L11 6Z',sand?'#ffad44':lava?'#ff5a18':'#b2a1c6',ink,0);
        c.restore();
    };
    const image=images.get(kind);
    if(image) {
        const h=94*image.height/image.width;
        if(kind==='immeuble_dessus') {
            rect(6,23,88,68,'#f3d9a8');
            for(const x of [11,25,39,53,67,81]) {
                rect(x,69,8,18,'#273749');rect(x+1,70,5,8,'#94c1ce');rect(x+3,70,1,13,ivory);
            }
            rect(6,82,88,2,ink);rect(6,89,88,2,ink);
            for(let x=6;x<94;x+=3) rect(x,83,1,7,ink);
            c.drawImage(image,3,5,94,67);
            for(const x of [10,78]) { rect(x,13,11,8,'#dfaa80');rect(x+1,14,9,4,ink); }
        } else if(kind==='lampadaire_dessus') {
            oval(50,74,16,16,ink);oval(50,72,12,12,'#386156');
            rect(45,34,10,41,ink);rect(47,34,3,39,'#88ac92');
            c.drawImage(image,13,0,74,74);oval(50,37,12,12,gold);oval(48,35,8,8,ivory);
        } else if(kind==='colonne_dessus') {
            rect(16,45,68,42,ink);rect(20,50,60,34,ivory);
            rect(24,56,22,25,red);rect(50,56,26,25,'#4ba7cf');
            c.drawImage(image,4,1,92,68);
        } else c.drawImage(image,3,(100-h)/2,94,h);
    } else switch(kind) {
    case 'mansard': case 'courtyard': case 'rotunda': {
        const round=kind==='rotunda', court=kind==='courtyard';
        const zinc=court?'#b4c6da':round?'#829ebe':'#586583';
        const outline=round?'M6 17H94V51A35 35 0 0 1 59 86H6Z':
            court?'M7 6H93V93H7Z':'M3 19H97V81H3Z';
        path(outline,'#ffebc1',ink,3);
        c.save();c.clip(new Path2D(outline));
        // Cream cornice, steep slate skirt and standing seams on the zinc deck.
        const y=court?10:round?21:23, h=court?79:55;
        rect(10,y,80,h,'#39405e');
        rect(10,y,80,h-11,zinc);
        for(let x=14;x<90;x+=5) rect(x,y,1,h-11,'#ffffff45');
        path(`M10 ${String(y)}l14 13H76L90 ${String(y)}Z`,'#d7e5ef');
        path(`M10 ${String(y)}l14 13v${String(h-37)}L10 ${String(y+h-11)}Z`,'#7385a1');
        for(const x of [17,33,49,65,81]) {
            rect(x-4,y+h-16,9,13,ink);
            rect(x-3,y+h-15,7,10,'#ffeac4');
            rect(x-2,y+h-14,5,8,'#75aede');
            rect(x-2,y+h-14,2,5,'#e3faff');
        }
        if(court) {
            path('M26 27H74V65H26Z','#806953');
            rect(30,33,40,32,'#dfcbab');
            oval(49,50,12,10,'#756950');oval(46,47,10,9,'#689852');
            oval(43,44,6,5,'#a8c965');
        }
        if(round) {
            oval(65,55,26,26,ink);oval(65,55,24,24,'#455477');
            oval(62,51,20,19,zinc);oval(58,46,12,10,'#bacfe0');
            for(let i=0;i<8;i++) oval(65,55,24,.6,'#30406099',i*Math.PI/8);
            oval(65,55,6,6,ink);oval(64,54,4,4,gold);
        }
        for(const x of [14,71]) {
            rect(x,y+5,14,9,ink);rect(x+1,y+6,12,7,'#db8762');
            for(let j=3;j<=11;j+=4) oval(x+j,y+9,1.5,2,ink);
        }
        c.restore();break;
    }
    case 'arch': case 'ruin':
        for(let i=0;i<10;i++) {
            c.save();c.translate(50,64);c.rotate((i-4.5)*.32);
            path('M-7 -45L7 -45L5 -25L-5 -25Z',sand?'#db7733':'#79677a');
            rect(-6,-44,12,6,sand?'#ffdc83':'#b9a2a3');
            c.restore();
        }
        for(const x of [9,72]) { rect(x,60,19,21,ink);rect(x+1,60,17,14,sand?'#ed9f46':'#96859d'); }
        break;
    case 'pyramid': case 'pillar': case 'grave':
        path('M50 4L94 50L50 95L6 50Z',sand?'#af5120':'#665673');
        path('M50 4L50 51L6 50Z',sand?'#fff1a8':'#ddcdeb');
        path('M50 4L94 50L50 51Z',sand?'#ed963c':'#917d9f');
        path('M6 50L50 51L50 95Z',sand?'#ffd66d':'#ab9abe');
        if(kind!=='pyramid') {oval(50,50,21,21,ink);oval(49,48,17,17,sand?gold:'#cfc0bc');}
        break;
    case 'dune': case 'drift':
        path('M3 63Q44 8 97 41Q74 76 3 63',sand?'#d57f34':'#84bae6',ink,0);
        path('M3 63Q33 4 97 41Q46 28 3 63',sand?'#ffe89a':'white',ink,0);
        break;
    case 'prism': case 'amethyst': case 'geode': {
        // Each spire has a pale bevel and a separate, translucent reflection
        // down its long face. The pointed ends stay inside the crown disk.
        const blue=['#cffeff','#4dfaff','#137bff','#292694'] as const;
        const violet=['#f5dfff','#bd7aff','#7924ef','#431384'] as const;
        const pink=['#fff1ff','#ff7dfb','#ef19ce','#791082'] as const;
        const spire=(x:number,y:number,angle:number,w:number,h:number,
            [light,bright,mid,dark]:readonly [string,string,string,string])=>{
            c.save();c.translate(x,y);c.rotate(angle);c.scale(w/40,h/100);
            path('M0 -98L19 -76L14 -11L0 0L-16 -14L-19 -73Z',dark,'#261452',2);
            const face=c.createLinearGradient(0,-90,0,0);
            face.addColorStop(0,light);face.addColorStop(.35,bright);face.addColorStop(.82,mid);face.addColorStop(1,dark);
            c.fillStyle=face;c.fill(new Path2D('M0 -98L19 -76L6 -24L0 0L-16 -14L-19 -73Z'));
            path('M-19 -73L-6 -65L0 0L-16 -14Z',mid,ink,0);
            path('M4 -75L19 -76L14 -11L6 -24Z',mid,ink,0);
            path('M0 -98L4 -75L-6 -65L-19 -73Z',light,ink,0);
            path('M0 -98L19 -76L4 -75Z',bright,ink,0);
            path('M-19 -73L-6 -65L4 -75L-6 -62Z','white',ink,0);
            path('M-6 -65L-2 -67L-2 -35L-4 -21Z','#ffffffba',ink,0);
            path('M18 -75L14 -24L13 -61Z',light,ink,0);
            c.restore();
        };
        if(kind==='geode') {
            for(let i=0;i<7;i++) spire(50,50,i*Math.PI*2/7,23,i%2 ? 38 : 49,i%3 ? violet : pink);
            spire(51,66,-.16,29,44,blue);
        } else {
            const cold=kind==='prism';
            spire(47,79,-.67,27,64,cold ? violet : pink);
            spire(52,82,.61,31,73,cold ? blue : violet);
            spire(50,98,cold ? -.13 : .07,41,97,cold ? blue : pink);
            spire(50,93,.7,20,48,cold ? violet : pink);
            spire(43,90,-.79,19,40,cold ? blue : violet);
        }
        path('M44 21L46 29L53 31L46 32L44 41L42 33L35 31L42 29Z','white',ink,0);
        break;
    }
    case 'saucer':
        oval(50,56,48,34,ink);oval(50,55,46,32,'#443689');
        oval(50,50,47,32,'#5ffbff');oval(50,48,46,32,'#29205f');
        oval(50,46,44,29,'#948df5');oval(50,42,40,25,'#d7eaff');
        for(let i=0;i<14;i++) {
            const a=i*Math.PI/7;
            oval(50+40*Math.cos(a),49+26*Math.sin(a),3,2,i%2 ? gold : '#ff47c6');
        }
        oval(50,43,30,22,ink);oval(50,41,27,21,'#2c52bc');
        oval(48,37,23,17,'#23c9ff');oval(41,32,12,5,'#e6ffff',-.46);
        break;
    case 'ember': case 'ice':
        rock(50,56,43);
        radial(4, i=>{
            c.save();c.scale(i%2?.76:1,i%2?.76:1);
            path('M0 -46L13 -20L8 -3L-9 -4L-13 -21Z',lava?'#dc3c1b':'#308edb');
            path('M0 -46L0 -12L-9 -4L-13 -21Z',lava?gold:ice,ink,0);
            path('M0 -46L12 -21L1 -28L-9 -24Z',ivory,ink,0);c.restore();
        });
        oval(50,50,8,8,lava?'#fff396':ice); break;
    case 'dome':
        oval(50,66,46,19,ink);oval(50,63,44,17,'#52ddeb');
        path('M10 60C9 0 91 0 90 60Q50 81 10 60Z','#5866c1');
        oval(37,34,17,7,'#cfffff',-.6);rect(38,59,24,16,ink);rect(42,61,16,12,gold);break;
    case 'kiosk':
        path('M8 28L28 8H72L92 28V72L72 92H28L8 72Z','#22635e');
        path('M8 28L50 42L92 28L72 8H28Z','#61b59c');
        rect(32,34,36,26,'#164346');rect(34,35,32,21,'#92c4b8');break;
    case 'crater': case 'vent': case 'magma': case 'pumpkin':
        oval(50,52,44,36,lava?'#1a1025':'#352145');
        oval(50,49,43,34,lava?'#654055':'#a48ac3');
        oval(50,47,35,27,lava?'#1d1223':'#433068');
        oval(52,52,32,22,lava || kind==='pumpkin'?'#ff5912':'#685797');
        if(lava) for(let i=0;i<7;i++) oval(30+i*6,48+6*Math.cos(i),6,4,gold);
        if(kind==='vent') for(let i=0;i<6;i++) oval(46+i*3,45-i*6,9+i*2,8+i,'#c29da892');
        if(kind==='pumpkin') {oval(51,48,6,9,'#516c29');oval(46,45,5,4,'#a1c439');}
        break;
    case 'fern':
        for(let i=0;i<5;i++){
            c.save();c.translate(50,76);c.rotate((i-2)*.61);c.scale(1,1-Math.abs(i-2)*.16);
            rect(-1,-68,2,68,'#b9d640');
            for(let j=1;j<10;j++) for(const d of [-1,1]) oval(d*6,-j*7,11-j*.65,2.7,d>0?'#84bc32':'#bddb43',-d*.6);
            c.restore();
        }
        break;
    case 'snag':
        // Bare, crooked boughs, with broken ends and a moonlit strip of bark.
        for(const [angle,length] of [[0,1],[1.16,.83],[2.12,1],[3.58,.89],[4.4,1],[5.41,.7]] as const) {
            c.save();c.translate(50,50);c.rotate(angle);c.scale(length,length);
            path('M-6 3L-2 -13L-13 -21L-15 -34L-20 -39L-12 -35L-10 -25L-5 -31L-6 -39L-2 -32L-8 -21L1 -17L6 -29L3 -39L10 -48L7 -39L10 -31L16 -37L21 -36L15 -34L9 -25L4 -12L12 -16L17 -25L15 -15L6 -8L7 2Z','#35203f','#170f32',1.3);
            path('M-5 1L-1 -13L-11 -22L-13 -32L-9 -23L2 -15Z','#ae7081',ink,0);
            c.restore();
        }
        oval(50,50,10,9,'#35203f');oval(48,48,7,6,'#744662');oval(49,49,5,4,'#1b112d');
        break;
    case 'bamboo': case 'cactus':
        radial(11,i=>{
            c.save();c.scale(i%2?.84:1,i%2?.84:1);
            oval(0,-22,8,23,i%2?'#337442':'#659e25',.12);
            oval(-3,-25,2,17,'#cfec65',.12);
            c.restore();
        });
        oval(50,50,8,8,'#c6da41');break;
    case 'mushrooms':
        for(const [x,y,r] of [[25,40,17],[63,36,23],[46,75,13]] as const) {
            oval(x,y+5,r,r,ivory);oval(x,y,r,r,'#b83420');oval(x-3,y-3,r*.8,r*.8,'#f66025');
            for(const [u,v] of [[-.4,-.3],[.4,-.15],[0,.47]] as const) oval(x+u*r,y+v*r,r*.18,r*.16,ivory);
        }
        break;
    case 'flowers': case 'daisies': case 'garden': case 'heather': case 'broom':
        radial(9,i=>{
            oval(0,-21,10,26,'#2d6c3b',.4);
            oval(-4,-26,5,16,'#92bf37',.4);
            const y=i%2?-17:-32;
            oval(0,y,9,9,kind==='heather'?'#c86ddb':kind==='broom'?gold:kind==='daisies'?ivory:red);
            oval(0,y,4,4,gold);
        });break;
    case 'bench':
        for(const x of [18,75]) rect(x,29,6,43,ink);
        for(const y of [31,45,56]) { rect(9,y,82,10,ink);rect(10,y,80,7,'#c27a45');rect(10,y,80,2,'#ffd392'); }
        break;
    case 'bridge': case 'brook': case 'jetty':
        if(kind==='bridge'||kind==='brook') water();
        for(let i=0;i<10;i++){
            rect(6+i*9,33,9,36,ink);rect(7+i*9,34,8,32,i%2?'#e5ad63':'#cb8044');rect(8+i*9,35,1,29,ivory);
        }
        for(const y of [31,66]) {
            rect(4,y,92,6,ink);rect(5,y,90,4,kind==='bridge'?red:'#97532f');
            for(const x of [9,50,91]) {oval(x,y+1,5,5,ink);oval(x,y,4,4,gold);}
        }
        break;
    case 'torii':
        for(const x of [25,75]) {rect(x-6,16,12,68,ink);rect(x-5,18,8,58,red);}
        rect(6,54,88,7,red);
        path('M3 18Q50 34 97 18L91 35H9Z',ink);rect(9,34,82,6,red);rect(44,37,12,18,gold);
        break;
    case 'reeds':
        for(let i=0;i<8;i++) {
            const x=18+i*9,y=28+17*Math.sin(i*4);
            oval(x,60,4,26,i%2?'#8ead3c':'#608531',Math.sin(i)*.45);
            rect(x-1,y,2,68-y,'#e2cb61');oval(x,y,3,8,'#894527');
        }
        break;
    case 'lilies': case 'boat':
        if(kind==='lilies') water();
        if(kind==='boat') {
            path('M6 50Q39 16 89 36L89 64Q39 84 6 50',ivory);
            path('M19 50L80 41L80 59Z','#c84832');rect(53,34,6,32,ivory);
        }
        else radial(7,i=>{oval(0,-30,10,6,'#7fbc39');oval(1,-30,4,3,i%2?ivory:'#ff91bf');});
        break;
    case 'stoneLamp': case 'lamp': case 'lantern':
        oval(50,52,36,36,ink);oval(50,49,33,33,'#587274');
        radial(8,()=>{ rect(-2,-32,4,26,ink); });
        oval(50,50,22,22,gold);oval(48,47,16,16,ivory);oval(46,44,9,9,'white');break;
    case 'cottage':
        rect(10,35,80,51,'#fff9e6');rect(45,64,12,22,'#1c4785');
        for(const x of [18,68]) { rect(x-5,63,24,16,'#2865ab');rect(x,62,14,17,ivory);rect(x+2,64,10,13,'#244366');rect(x+6,64,2,13,ivory); }
        path('M4 57L13 13H86L96 57Z','#324257');
        for(let y=17;y<56;y+=6) rect(13,y,73,1,'#6e8091');
        rect(12,13,75,3,'#9babb4');rect(66,8,11,21,ivory);rect(64,7,15,5,'#91483a');break;
    case 'lighthouse':
        oval(50,82,33,12,'#45586a');oval(50,80,29,10,ivory);
        path('M36 29H64L74 79Q50 92 26 79Z','#fffbea');
        path('M57 30H64L74 79L59 84Z','#a7bec9',ink,0);
        rect(44,68,11,16,'#1a416b');rect(47,45,6,10,ink);
        rect(34,17,32,14,ink);rect(37,18,26,10,gold);rect(43,18,10,10,ivory);
        path('M25 17L50 3L75 17Z',red);rect(26,28,48,5,ink);break;
    case 'sail':
        path('M45 5Q17 30 18 86L74 83Q81 39 45 5Z','#215377');
        path('M44 4L43 78L8 67Q34 42 44 4Z',ivory);
        path('M49 10Q84 47 91 71L51 75Z','white');
        path('M50 50L83 52L87 61L51 59Z',red,ink,0);break;
    case 'chalet': case 'cabin':
        rect(12,13,76,76,'#64372d');
        for(const x of [19,43,67]) rect(x,79,12,7,gold);
        path('M6 18L50 6L94 18V82L50 73L6 82Z','#a8c9e8');
        path('M6 18L50 6V73L6 82Z','white');
        for(let i=0;i<6;i++) rect(10,21+i*10,80,2,'#6281a044');
        rect(47,6,6,71,kind==='cabin'?red:ivory);rect(65,19,14,18,'#914435');rect(64,17,16,10,ink);rect(67,20,10,4,'#bc7a56');break;
    default:
        rock(41,49,43);rock(72,63,23);rock(31,77,13);
        if(kind==='moss') {oval(33,31,20,11,'#689933');oval(37,25,11,6,'#a5cf41');}
    }
    return canvas;
}
