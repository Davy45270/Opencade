/** The picture frames the curtain with rocks: it is wider and taller than the water itself. */
export const FALL={width:880,height:660,water:600,foot:620,top:92};
export const FALL_FRAMES=3;
/** One frame of the waterfall of Bambou Express: water, foam, then mossy boulders around it. */
export function drawFall(c:CanvasRenderingContext2D,frame:number):void {
    const left=(FALL.width-FALL.water)/2, right=left+FALL.water, {top,foot}=FALL, tall=foot-top;
    const disc=(x:number,y:number,rx:number,ry:number,colour:string|CanvasGradient)=>{
        c.fillStyle=colour; c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2); c.fill();
    };
    const water=c.createLinearGradient(0,top,0,foot);
    water.addColorStop(0,'#e6fbffeb'); water.addColorStop(.16,'#8fe0f5cc'); water.addColorStop(.7,'#46b4dcc4'); water.addColorStop(1,'#d5f7ffe6');
    c.fillStyle=water; c.fillRect(left,top,FALL.water,tall);
    // Long soft folds, then thin bright threads falling a third of their gap per frame.
    for(let i=0;i<13;i++) {
        const x=left+(i+.5)*FALL.water/13, wide=16+9*(i%3);
        c.fillStyle=i%2 ? '#2b93c23d' : '#c9f5ff57';
        c.beginPath(); c.moveTo(x-wide*.3,top); c.quadraticCurveTo(x-wide*.75,top+tall*.5,x-wide*.55,foot);
        c.lineTo(x+wide*.55,foot); c.quadraticCurveTo(x+wide*.75,top+tall*.5,x+wide*.3,top); c.fill();
    }
    c.lineCap='round';
    for(let i=0;i<26;i++) {
        const x=left+(i+.5)*FALL.water/26+6*Math.sin(i*2.4), gap=210;
        for(let y=top-gap+((i*83)%gap)+frame*gap/FALL_FRAMES;y<foot;y+=gap) {
            const from=Math.max(top,y), to=Math.min(foot,y+58+34*(i%3));
            if(to<=from) continue;
            c.strokeStyle='#f6ffffd9'; c.lineWidth=3+(i%3)*1.6;
            c.beginPath(); c.moveTo(x,from); c.lineTo(x,to); c.stroke();
        }
    }
    for(let i=0;i<15;i++) {
        const x=left+(i+.5)*FALL.water/15, r=31+8*Math.sin(i*1.9+frame*2.1);
        disc(x,foot-2,r*1.25,r*.62,'#bfeefaf2'); disc(x-3,foot-8,r,r*.45,'#fbffff');
    }
    const boulder=(x:number,y:number,rx:number,ry:number,moss:boolean)=>{
        disc(x,y,rx+7,ry+7,'#26332f');
        const stone=c.createRadialGradient(x-rx*.35,y-ry*.45,2,x,y,rx*1.15);
        stone.addColorStop(0,'#c3cdbf'); stone.addColorStop(.45,'#8b9a94'); stone.addColorStop(1,'#4d5d61');
        disc(x,y,rx,ry,stone);
        if(!moss) return;
        c.save(); c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2); c.clip();
        for(let i=-3;i<=3;i++) disc(x+i*rx*.3,y-ry*.72+Math.abs(i)*ry*.05,rx*.24,ry*(.42+.12*Math.abs(i%2)),i%2 ? '#5f9d38' : '#7cb944');
        disc(x-rx*.2,y-ry*.86,rx*.5,ry*.16,'#b5e06a');
        c.restore();
    };
    for(const [edge,out] of [[left,-1],[right,1]] as const) {
        boulder(edge+out*34,top+70,66,58,false); boulder(edge+out*18,top+176,58,66,true);
        boulder(edge+out*44,top+290,72,64,false); boulder(edge+out*22,top+392,64,62,true);
        boulder(edge+out*46,foot-46,86,66,true);
    }
    for(const [x,y,rx,ry] of [[left+10,78,82,48],[right-8,76,80,50],[left+158,62,88,44],[right-170,60,90,46],[FALL.width/2,52,98,46]] as const) boulder(x,y,rx,ry,true);
}
