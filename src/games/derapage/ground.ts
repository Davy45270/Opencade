import { Random } from '../../engines/shared/random';
import type { Ground } from './horizon-sprites';

const palette: Record<Ground, readonly [string,string,string]> = {
    rapide:['#79ae32','#216334','#e9ed68'], urbaine:['#a29a95','#625f6e','#fff3cd'],
    technique:['#e9ad61','#b4552d','#ffe499'], ovales:['#574581','#30256a','#b48af0'],
    nature:['#416438','#202e24','#bea154'], bambou:['#79a545','#166355','#ffe29f'],
    feuilles:['#554061','#341d49','#ec7640'], quais:['#408cb2','#146692','#94f6ee'],
    falaises:['#87964c','#4e603d','#dbc379'], slalom:['#d6f1ff','#6ea2d6','#ffffff'],
    volcan:['#392b45','#170f28','#935660'], bmx:['#9b744d','#6e4f33','#c49a6a'],
};

/** Render a seamless 384 logical pixel tile at twice the world raster scale. */
export function ground(theme: Ground, grass?: HTMLImageElement): HTMLCanvasElement {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=768;
    const ctx=canvas.getContext('2d');
    if (!ctx) return canvas;
    const [base,dark,light]=palette[theme], random=new Random(798);
    const rand=()=>random.next();
    ctx.scale(2,2);
    ctx.fillStyle=base; ctx.fillRect(0,0,384,384);
    if(grass && theme==='rapide') {
        ctx.globalAlpha=.76;
        for(const x of [0,192]) for(const y of [0,192]) ctx.drawImage(grass,x,y,192,192);
    }
    if(theme==='urbaine') {
        // A repeating arc of small granite setts, with a half-pixel joint.
        ctx.fillStyle='#817b75'; ctx.fillRect(0,0,384,384);
        for(let j=-1;j<49;j++) for(let i=0;i<48;i++) {
            const x=i*8, y=j*8+5*Math.cos(x*Math.PI/32);
            const slope=5*Math.cos((x+8)*Math.PI/32)-5*Math.cos(x*Math.PI/32);
            ctx.save();ctx.translate(x,y);ctx.transform(1,slope/8,0,1,0,0);
            ctx.fillStyle=rand()<.5?'#bcb6ab':'#aaa49e';
            ctx.beginPath();ctx.roundRect(.2,.2,7.6,7.6,1.3);ctx.fill();
            ctx.fillStyle='#fff5dc77';ctx.fillRect(1,.5,6,.7);
            ctx.restore();
        }
    }
    if(theme==='nature'||theme==='falaises') {
        for(let i=0;i<520;i++) {
            const x=rand()*384,y=rand()*384;
            ctx.fillStyle=theme==='nature' ? (rand()<.5?'#b68b49':'#809331') : (rand()<.5?'#b46598':'#eec940');
            for(let j=0;j<8;j++) {
                ctx.beginPath();ctx.ellipse(x+rand()*12,y+rand()*7,theme==='nature'?3:1.6,1,rand()*5,0,Math.PI*2);ctx.fill();
            }
        }
    }
    for(let i=0;i<85;i++) {
        const x=rand()*384,y=rand()*384,r=10+rand()*55;
        const color=rand()<.5 ? dark : light;
        for(const dx of [-384,0,384]) for(const dy of [-384,0,384]) {
            if(x+dx < -r || x+dx>384+r || y+dy < -r || y+dy>384+r) continue;
            const glow=ctx.createRadialGradient(x+dx,y+dy,0,x+dx,y+dy,r);
            glow.addColorStop(0,color);glow.addColorStop(1,color+'00');
            ctx.fillStyle=glow;ctx.globalAlpha=theme==='falaises' ? .65 : .35;
            ctx.fillRect(x+dx-r,y+dy-r,2*r,2*r);
        }
    }
    for(let i=0;i<4500;i++) {
        ctx.fillStyle=rand()<.5 ? dark : light;
        ctx.globalAlpha=.1+rand()*.28;
        const x=rand()*384,y=rand()*384;
        if(theme==='feuilles' && i%5===0) {
            ctx.beginPath();ctx.ellipse(x,y,3,1,rand()*6,0,Math.PI*2);ctx.fill();
        } else ctx.fillRect(x,y,theme==='quais' ? 8*rand() : 1+rand()*1.7,.5+rand());
    }
    if (theme === 'technique') {
        // Periodic in both directions. The extra rows wrap crests across the tile seam.
        for (let row = -3; row < 35; row++) {
            const phase = row * Math.PI / 16;
            const dune = row % 4 === 0;
            for (const shade of [true, false]) {
                ctx.strokeStyle = shade ? dark : '#fff1aa';
                ctx.lineWidth = shade ? (dune ? 7 : 2.5) : (dune ? 3 : 1.5);
                ctx.globalAlpha = shade ? (dune ? .29 : .17) : (dune ? .64 : .38);
                ctx.beginPath();
                for (let x = 0; x <= 384; x += 3) {
                    const u = x * Math.PI / 192;
                    const y = row * 12 + 19*Math.sin(u + phase) + 6*Math.sin(3*u - phase)
                        + (shade ? ctx.lineWidth/2 : -ctx.lineWidth/2);
                    if (x === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.stroke();
            }
        }
    }
    if(theme==='bambou' || theme==='quais') {
        for(let i=0;i<48;i++) {
            ctx.strokeStyle=i%2 ? dark : light;ctx.globalAlpha=.24;
            ctx.beginPath();ctx.moveTo(0,i*8);
            ctx.bezierCurveTo(120,i*8+32,264,i*8-32,384,i*8);ctx.stroke();
        }
    }
    if(theme==='volcan') {
        for(let i=0;i<4;i++) {
            const path=new Path2D(), start=48+i*96;
            path.moveTo(start,0);
            for(let y=8;y<384;y+=8) path.lineTo(start+Math.sin(y*Math.PI/96)*26+rand()*16,y);
            path.lineTo(start,384);
            for(const [color,width] of [['#fa301b44',16],['#ff4a14',5],['#ffcb36',1.8]] as const) {
                ctx.globalAlpha=1;ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(path);
            }
        }
    }
    return canvas;
}
