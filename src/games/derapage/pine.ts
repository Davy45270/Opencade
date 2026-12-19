/** Foreshorten the crown towards the tip. Uneven tiers break the radial
 * symmetry of the source and expose the darker underside of each bough. */
export function pine(c: CanvasRenderingContext2D, source: HTMLImageElement, snowy: boolean): void {
    c.save();
    c.scale(c.canvas.width/100,c.canvas.height/100);
    c.fillStyle='#523622';c.fillRect(46,80,8,16);
    for(let i=0;i<4;i++) {
        c.save();c.translate(49+i%2*2,43-i*11);c.scale(1-i*.15,1-i*.1);
        const bough=new Path2D('M0 -9 Q-13 13 -39 24 L-31 26 L-46 36 L-29 34 Q-25 43 -12 40 L-6 47 L5 43 L16 46 L20 39 L37 40 L33 33 L46 33 Q17 17 0 -9Z');
        c.fillStyle='#102f36';c.strokeStyle='#143536';c.lineWidth=3;c.stroke(bough);c.fill(bough);
        c.clip(bough);
        c.drawImage(source,-48,-36,96,86);
        c.fillStyle=snowy?'#194d67ac':'#00463391';c.fill(bough);
        c.fillStyle=snowy?'#c3e6f4':'#48a45c';
        c.fill(new Path2D('M0 -10 L43 28 Q33 34 21 29 Q20 38 8 34 L0 40 L-11 34 Q-26 39 -26 30 L-44 32Z'));
        c.fillStyle=snowy?'#fff':'#9bcc58';
        c.fill(new Path2D('M0 -10 L24 20 L8 17 L15 26 Q6 27 1 22 L-2 32 L-11 23 L-27 28 L-20 19 L-37 23Z'));
        c.restore();
    }
    c.restore();
}
