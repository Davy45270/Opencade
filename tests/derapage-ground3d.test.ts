import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, openSync, closeSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Engine } from '../src/engines/derapage/engine';
import { kartFootprint, nearest } from '../src/engines/derapage/track';
import { hazardZones, clipNear, decodeDistance, encodeDistance, GROUND_FRAGMENT, tourShader, groundField, meadowMaterials, SDF_RANGE } from '../src/games/derapage/ground3d';
import { BEHIND, tourCamera, FOCAL, HORIZON, groundPolygon, projectPoint, setCameraHeight, CAMERA_HEIGHT } from '../src/games/derapage/view3d';

vi.setConfig({testTimeout:20000,hookTimeout:60000});

describe('sol 3D par champ de distance', () => {
    it('code la distance sur 16 bits, linéairement, à moins d’un millième d’unité près', () => {
        for (const d of [-SDF_RANGE, -7.3, -.01, 0, .004, 1.4, 12.5, SDF_RANGE]) {
            const [hi, lo] = encodeDistance(d);
            expect(Math.abs(decodeDistance(hi, lo) - d)).toBeLessThan(.001);
        }
        // Linear decoding: the mean of two codes decodes to the mean of the distances (bilinear filtering stays exact).
        const a = encodeDistance(-.37), b = encodeDistance(.81);
        expect(decodeDistance((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)).toBeCloseTo(.22, 3);
    });
    it('le champ donne la distance au bord de la route, celle des capsules jointes de la vue de dessus', () => {
        for (const level of [0, 1, 17, 26]) {
            const t = new Engine(level, 28).track, field = groundField(t, 256), texel = field.extent / field.size;
            for (let k = 0; k < 400; k++) {
                const i = (k * 7919) % (field.size * field.size), x = i % field.size, y = Math.floor(i / field.size);
                const world = { x: field.x + (x + .5) * texel, y: field.y + (y + .5) * texel };
                // Exhaustive oracle: the union of the capsules drawn by the top view, each segment at its own width.
                let exact = Infinity;
                t.points.forEach((a, j) => {
                    const b = t.points[(j + 1) % t.points.length] ?? a, dx = b.x - a.x, dy = b.y - a.y;
                    const u = Math.max(0, Math.min(1, ((world.x - a.x) * dx + (world.y - a.y) * dy) / (dx * dx + dy * dy)));
                    exact = Math.min(exact, Math.hypot(world.x - a.x - dx * u, world.y - a.y - dy * u) - (t.widths[j] ?? 16) / 2);
                });
                const expected = Math.max(-SDF_RANGE, Math.min(SDF_RANGE, exact));
                const stored = decodeDistance(field.data[i * 4] ?? 0, field.data[i * 4 + 1] ?? 0);
                expect(Math.abs(stored - expected)).toBeLessThan(.002);
                // Never farther from the road than the nearest centre-line segment says.
                const n = nearest(t, world);
                expect(stored).toBeLessThanOrEqual(Math.min(SDF_RANGE, n.distance - (t.widths[n.index] ?? 16) / 2) + .002);
            }
        }
    });
    it('un polygone au sol est coupé au plan proche au lieu de disparaître', () => {
        const camera = { x: 0, y: 0, angle: 0 };
        const square = [{ x: -10, y: -2 }, { x: 10, y: -2 }, { x: 10, y: 2 }, { x: -10, y: 2 }];
        expect(square.map(p => projectPoint(p, camera)).some(p => p === null)).toBe(true);
        const clipped = clipNear(square, p => p.x + BEHIND, 2);
        expect(clipped.length).toBe(4);
        expect(Math.min(...clipped.map(p => p.x))).toBeCloseTo(2 - BEHIND, 9);
        setCameraHeight(CAMERA_HEIGHT.shader);
        try {
            const screen = groundPolygon(square, camera);
            expect(screen).not.toBeNull();
            // Its near edge reaches the bottom of the view, below the player's kart (y ≈ 597).
            expect(Math.max(...(screen ?? []).map(p => p.y))).toBeGreaterThan(640);
        } finally { setCameraHeight(CAMERA_HEIGHT.graphics); }
    });
});

describe('sol 3D : tunnel et relief transmis au shader', () => {
    const markAt = (level: number, index: number): { r: number; g: number } => {
        const t = new Engine(level).track, field = groundField(t, 256), p = t.points[index];
        if (!p) throw new Error('piste');
        const m = field.markSize, i = Math.floor((p.x - field.x) / field.extent * m), j = Math.floor((p.y - field.y) / field.extent * m);
        const k = (j * m + i) * 4;
        return { r: field.mark[k] ?? -1, g: field.mark[k + 1] ?? -1 };
    };
    it('E2888 : la chaussée d’un tunnel est marquée sombre, pas le reste de la piste', () => {
        const start = 11;
        expect(markAt(4, start + 3).r).toBe(255);
        expect(markAt(4, (start + 40) % 96).r).toBe(0);
        expect(GROUND_FRAGMENT).toMatch(/uniform sampler2D uMark;/);
        expect(GROUND_FRAGMENT).toMatch(/road = mix\(road, TUNNEL[^;]*mark\.r\);/);
    });
    it('E0028 : en forêt, l’altitude module la teinte du sol, jamais celle de la chaussée', () => {
        const t = new Engine(16).track, h = t.points.map((_, i) => t.heights[i] ?? 0);
        const high = h.indexOf(Math.max(...h)), low = h.indexOf(Math.min(...h));
        expect(markAt(16, high).g - markAt(16, low).g).toBeGreaterThan(150);
        for (const i of [0, 30, 60]) expect(Math.abs(markAt(0, i).g - 128)).toBeLessThanOrEqual(1);
        expect(GROUND_FRAGMENT).toMatch(/ground \*= 1\. \+ \(mark\.g \* 2\. - 1\.\)/);
        // The relief is applied before the road is laid: the asphalt keeps its own tint.
        expect(GROUND_FRAGMENT.indexOf('ground *= 1.')).toBeLessThan(GROUND_FRAGMENT.indexOf('vec3 road ='));
    });
});

const hasConvert=spawnSync('convert',['-version'],{stdio:'ignore'}).status===0;
if(!hasConvert) process.stderr.write('Saut des deux tests de pixels WebP — convert indisponible.\n');
it.skipIf(!hasConvert)('échantillonne les couleurs peintes après le retournement vertical de Phaser', () => {
    const file = 'public/derapage/lot1/piste';
    const { frames, meta } = JSON.parse(readFileSync(file + '.json', 'utf8')) as {
        frames: Record<string, { frame: { x:number; y:number; w:number; h:number } }>;
        meta: { size: { w:number; h:number } };
    };
    const { w:width, h:height } = meta.size;
    const rgba = execFileSync('convert', [file + '.webp', '-depth', '8', 'rgba:-'],
        { maxBuffer: width * height * 5, stdio: ['ignore','pipe','pipe'] });
    expect(rgba.length).toBe(width * height * 4);
    const materials = meadowMaterials(name => {
        const cut = frames[name]?.frame;
        if (!cut) throw new Error(name);
        return { cutX:cut.x, cutY:cut.y, cutWidth:cut.w, cutHeight:cut.h, source:{width,height} };
    });
    // At either end of a repeat, the painted asphalt must still read as violet.
    const [u,v,du,dv]=materials.uAsphalt;
    const x0=Math.round(u*width-.5),x1=Math.round((u+du)*width-.5);
    const y0=Math.round((1-v)*height-.5),y1=Math.round((1-v-dv)*height-.5);
    let minBlue=255;
    for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) {
        if(x!==x0 && x!==x1 && y!==y0 && y!==y1) continue;
        const i=(y*width+x)*4;
        minBlue=Math.min(minBlue,rgba.readUInt8(i+2)-rgba.readUInt8(i+1));
    }
    expect(minBlue).toBeGreaterThan(25);
    // Mirror atlas() and the linear filter, spanning negative and positive repeats.
    const fract = (x:number) => x - Math.floor(x);
    const mean = ([u,v,du,dv]: typeof materials.uGrass) => {
        const w = Math.round(Math.abs(du)*width)+1, h = Math.round(Math.abs(dv)*height)+1;
        const sums = new Float64Array(4);
        for (let j=0;j<h;j++) for (let i=0;i<w;i++) {
            const x = (u + fract(-1+(i+.5)/w)*du)*width - .5;
            const y = (1 - (v + fract(2+(j+.5)/h)*dv))*height - .5;
            for (let dy=0;dy<2;dy++) for (let dx=0;dx<2;dx++) {
                const weight = (dx ? fract(x) : 1-fract(x)) * (dy ? fract(y) : 1-fract(y));
                const offset = ((Math.floor(y)+dy)*width+Math.floor(x)+dx)*4;
                const alpha = rgba.readUInt8(offset+3);
                for (let c=0;c<3;c++)
                    sums[c] = (sums[c] ?? 0) + weight * rgba.readUInt8(offset+c) * alpha/255;
                sums[3] = (sums[3] ?? 0) + weight * alpha;
            }
        }
        return Array.from(sums, sum => Math.round(sum/(w*h)));
    };
    expect([mean(materials.uAsphalt),mean(materials.uGrass),mean(materials.uStripe)])
        .toEqual([[68,62,115,255],[99,159,14,255],[241,146,146,255]]);
},20000);

it('R02 rejects black ground, even with no stair steps',async()=>{
    const {measureGround}=await import('./derapage-pixels');
    const width=1170,height=2532;
    const data=new Uint8ClampedArray(width*height*4);
    for(let i=3;i<data.length;i+=4) data[i]=255;
    const m=await measureGround({width,height,data,canvas:{width,height,cssWidth:390,cssHeight:844}});
    expect(m).toMatchObject({rows:0,edges:0,roadDeviation:0,lowerFilled:0});
});

it('every shipped page has a verified digest',async()=>{
    const {hashes}=await import('../src/games/derapage/painting-hashes');
    const {createHash}=await import('node:crypto');
    for(const [file,expected] of Object.entries(hashes))
        expect(createHash('sha256').update(readFileSync('public/derapage/'+file)).digest('hex'),file).toBe(expected);
});

it.skipIf(!hasConvert)('actual road and verge pixels contrast by at least 70 luma levels in each kit',async()=>{
    const {kits,MeadowAtlas}=await import('../src/games/derapage/meadow-atlas');
    const {contrastLift}=await import('../src/games/derapage/ground3d');
    for(const kit of new Set(kits)) {
        const path='public/derapage/'+kit+'/';
        const palette=kit==='lot1' ? new MeadowAtlas({} as never,'panda').palette :
            (JSON.parse(readFileSync(path+'ancres.json','utf8')) as {moyennes:import('../src/games/derapage/meadow-atlas').Palette}).moyennes;
        const {frames,meta}=JSON.parse(readFileSync(path+'piste.json','utf8')) as {
            frames:Record<string,{frame:{x:number;y:number;w:number;h:number}}>;meta:{size:{w:number;h:number}};
        };
        const {w,h}=meta.size;
        const pixels=execFileSync('convert',[path+'piste.webp','-depth','8','rgb:-'],{maxBuffer:w*h*4,stdio:['ignore','pipe','pipe']});
        const lift=contrastLift(palette);
        function luma(name:keyof typeof palette,offset=0):number {
            const rect=frames[name]?.frame;
            if(!rect) throw new Error(name);
            const sums=[0,0,0];
            let brightness=0;
            for(let y=rect.y;y<rect.y+rect.h;y++) for(let x=rect.x;x<rect.x+rect.w;x++) {
                const index=3*(y*w+x);
                for(let c=0;c<3;c++) {
                    const value=pixels.readUInt8(index+c);
                    sums[c]=(sums[c] ?? 0)+value;
                    brightness+=Math.min(255,value+255*offset)*([.2126,.7152,.0722][c] ?? 0);
                }
            }
            const n=rect.w*rect.h;
            for(const [c,sum] of sums.entries()) expect(Math.abs(sum/n-(palette[name][c] ?? 0)),kit+name).toBeLessThan(1);
            return brightness/n;
        }
        const road=luma('bitume',lift[0]),ground=luma('herbe',lift[1]);
        expect(Math.abs(road-ground),kit).toBeGreaterThanOrEqual(70);
        const stripe=luma('vibreur');
        expect(stripe+(255-stripe)*(lift[2] ?? 0)-road,kit).toBeGreaterThan(30);
    }
},20000);

it('all painted boost disks point along their own track and use the physical radius',async()=>{
    const {padUniforms}=await import('../src/games/derapage/ground3d');
    for(let level=0;level<30;level++) {
        const t=new Engine(level).track, pads=padUniforms(t);
        for(const [i,b] of t.boosts.entries()) {
            const [x,y,tx=0,ty=0]=pads['uPad'+String(i)] ?? [];
            expect([x,y]).toEqual([b.x,b.y]);
            expect(Math.hypot(tx,ty)*b.radius).toBeCloseTo(1);
            const next=t.points[(b.index+1)%96];
            if(!next) throw new Error('point');
            expect(Math.atan2(ty,tx)).toBeCloseTo(Math.atan2(next.y-b.y,next.x-b.x));
            expect(GROUND_FRAGMENT).toContain('padColor(color,w,uPad'+String(i)+')');
        }
    }
});

it('painted hazards, bridges, slalom, berms and quays keep world coordinates',async()=>{
    const {draw3d}=await import('../src/games/derapage/view3d');
    const {kartFootprint}=await import('../src/engines/derapage/track');
    const {harbours}=await import('../src/games/derapage/landscape');
    const {required}=await import('../src/engines/derapage/access');
    type Point={x:number;y:number};
    function check(e:Engine,target:Point,ink:number) {
        const snapshot=e.snapshot(),camera=required(snapshot.karts[0]);
        Object.assign(camera,{x:target.x-24,y:target.y,angle:0});
        const expected=required(projectPoint(target,camera) ?? undefined);
        const vertices:Point[]=[];
        let color=0;
        const graphics=new Proxy({}, {get:(_,key)=>(...args:unknown[])=>{
            if(key==='fillStyle' || key==='lineStyle') color=Number(args[key==='fillStyle' ? 0 : 1]);
            if(color!==ink) return;
            if(key==='fillPoints') vertices.push(...args[0] as Point[]);
            if(key==='lineBetween') vertices.push({x:Number(args[0]),y:Number(args[1])});
        }});
        draw3d(graphics as never,snapshot,()=>{},undefined,undefined,undefined,undefined,true,undefined,360,0,0,true,true);
        if(ink===0xffe6a1) {
            expect(vertices.some(v=>Math.hypot(v.x-expected.x,v.y-expected.y)<1e-5)).toBe(true);
            vertices.length=0;
            draw3d(graphics as never,snapshot,()=>{},undefined,undefined,undefined,undefined,true,undefined,360,0,0,true,true,undefined,true,false,false,true);
            expect(vertices).toHaveLength(0);
            draw3d(graphics as never,snapshot,()=>{},undefined,undefined,undefined,undefined,true,undefined,360,0,0,true,true,undefined,true,false,false,true,false);
            expect(vertices.some(v=>Math.hypot(v.x-expected.x,v.y-expected.y)<1e-5)).toBe(true);
            return;
        }
        if(ink===0xd0a267) {
            expect(vertices.length).toBeGreaterThan(0);
            vertices.length=0;
            draw3d(graphics as never,snapshot,()=>{},undefined,undefined,undefined,undefined,true,undefined,360,0,0,true,true,undefined,true,false,true);
            expect(vertices).toHaveLength(0);
            return;
        }
        if(e.track.circuit.gap && ink===0x845934) {
            // The shader draws the hole and both detours. The fallback timber
            // would cover all three with an opaque rectangle.
            expect(vertices.length).toBeGreaterThan(0);
            vertices.length=0;
            draw3d(graphics as never,snapshot,()=>{},undefined,undefined,undefined,undefined,true,undefined,360,0,0,true,true,undefined,true,true);
            expect(vertices).toHaveLength(0);
            return;
        }
        expect(vertices.some(v=>Math.hypot(v.x-expected.x,v.y-expected.y)<1e-5),e.track.circuit.name+' '+ink.toString(16)).toBe(true);
    }
    for(const level of [4,17,19,26,27,28,29]) {
        const e=new Engine(level),t=e.track;
        for(const [kind,color] of [['ramp',level===26 ? 0x482733 : 0x73371e],['gap',0x211b2b]] as const) {
            for(const i of kind==='ramp' ? t.circuit.jumps : t.circuit[kind] ?? []) {
                const f=kartFootprint(t,i,kind);
                check(e,{x:f.a.x+f.nx*f.half,y:f.a.y+f.ny*f.half},color);
            }
        }
        for(const gate of t.slalom) check(e,{x:gate.x-gate.nx*gate.half,y:gate.y-gate.ny*gate.half},t.slalom.indexOf(gate)%2 ? 0x3285e8 : 0xe64049);
        for(const {a,b} of t.bermEdges) {
            const len=Math.hypot(b.x-a.x,b.y-a.y);
            check(e,{x:a.x+(b.y-a.y)/len,y:a.y-(b.x-a.x)/len},0xffe6a1);
        }
        for(const p of harbours(t)) check(e,{x:p.x-6.5,y:p.y-4.5},0x218abb);
        if(level===17 || level===19 || level===26) {
            const f=kartFootprint(t,level===17 ? 27 : level===19 ? 78 : 49,'ramp');
            check(e,{x:f.a.x-f.nx*f.half,y:f.a.y-f.ny*f.half},0x845934);
        }
        if(level===17) {
            const a=required(t.points[65]),b=required(t.points[79]),angle=Math.atan2(b.y-a.y,b.x-a.x);
            check(e,{x:a.x-2*Math.sin(angle),y:a.y+2*Math.cos(angle)},0xd0a267);
        }
    }
});

it('painted mark texture preserves tunnel entrances and elevation',()=>{
    for(const level of [4,16,19,28,29]) {
        const t=new Engine(level).track,field=groundField(t,512,true),size=field.markSize;
        const channel=(i:number,c:number)=>{
            const p=t.points[i];
            if(!p) throw new Error('point');
            const x=Math.floor((p.x-field.x)*size/field.extent),y=Math.floor((p.y-field.y)*size/field.extent);
            return field.mark[(y*size+x)*4+c] ?? -1;
        };
        for(const start of level===4 ? [11,24] : t.circuit.tunnel.map(section=>Math.floor(section*96/t.circuit.controls.length))) {
            expect(channel(start+3,0)).toBe(255);
            expect(channel(start+40,0)).toBe(0);
        }
        expect(channel(25,2)).toBe(0);
        if(t.circuit.elevation.length) expect(channel(t.heights.indexOf(Math.max(...t.heights)),1)-
            channel(t.heights.indexOf(Math.min(...t.heights)),1)).toBeGreaterThan(150);
    }
    const painted=GROUND_FRAGMENT.split('if (uFinish.z')[1]?.split('return;')[0] ?? '';
    expect(painted).toContain('TUNNEL');
    expect(painted).toContain('mark.g');
    expect(painted).not.toContain('mark.b');
    expect(painted).toContain('uSurface');
    expect(painted).toContain('uChecks');
});

it('R02 distinguishes a continuous painted kerb from a stepped one',async()=>{
    const {measureGround}=await import('./derapage-pixels');
    const width=1080,height=1920,canvas={width,height,cssWidth:360,cssHeight:640};
    const data=new Uint8ClampedArray(width*height*4);
    for(const broken of [false,true]) {
        for(let y=0;y<height;y++) {
            const half=105+(y-750)*.5+(broken && y>=950 ? 80 : 0);
            for(let x=0;x<width;x++) {
                const d=Math.abs(x-width/2)-half,i=4*(y*width+x);
                const grain=(x*17+y*13)%21-10;
                const rgb=d<0 ? [68+grain,62+grain,115+grain] : d<9 ?
                    (y%24<12 ? [255,250,242] : [232,45,34]) : [99,159,14];
                data.set(rgb,i);
                data[i+3]=255;
            }
        }
        const m=await measureGround({width,height,canvas,data});
        // At DPR 3 the probe covers 436 rows, all with both kerbs in view.
        expect(m.edges).toBe(436);
        expect(m.roadDeviation).toBeGreaterThanOrEqual(3.8);
        if(broken) expect(m.edgeStep).toBeGreaterThan(2);
        else expect(m.edgeStep).toBeLessThanOrEqual(2);
    }
});

it('leaf and lava ink covers exactly the nearest active footprint',async()=>{
    const {paintSurface}=await import('../src/games/derapage/track-art');
    const {kartFootprint}=await import('../src/engines/derapage/track');
    type Point={x:number;y:number};
    function inside(poly:Point[],q:Point) {
        let odd=false;
        for(const [j,a] of poly.entries()) {
            const b=poly[(j+1)%poly.length];
            if(b && (a.y>q.y)!==(b.y>q.y) && q.x<a.x+(b.x-a.x)*(q.y-a.y)/(b.y-a.y)) odd=!odd;
        }
        return odd;
    }
    for(const [level,kind,x,y] of [[19,'leaves',-25.01613,51.62407],[26,'lava',-9.446789,62.376659]] as const) {
        const t=new Engine(level).track;
        const ink:Point[][]=[];
        for(const i of t.circuit[kind] ?? []) {
            const f=kartFootprint(t,i,kind);
            const polygons:Point[][]=[];
            paintSurface(t,i,kind,p=>{polygons.push(p);});
            ink.push(...polygons);
            const mismatches:Point[]=[];
            for(let u=-.015;u<1.02;u+=.01) for(let v=-1.05;v<1.1;v+=.1) {
                const q={x:f.a.x+u*(f.b.x-f.a.x)+v*f.nx*f.half,y:f.a.y+u*(f.b.y-f.a.y)+v*f.ny*f.half};
                if(polygons.some(p=>inside(p,q))!==(f.contains(q) && nearest(t,q).index===i)) mismatches.push(q);
            }
            expect(mismatches).toEqual([]);
        }
        expect(ink.some(p=>inside(p,{x,y}))).toBe(false);
    }
});

it('raised rails follow the collidable sides and cast a wider shadow',async()=>{
    const {railSections}=await import('../src/games/derapage/track-art');
    const {required}=await import('../src/engines/derapage/access');
    for(const level of [1,16,17,19,21,25,26,29]) {
        const t=new Engine(level).track,rails=railSections(t);
        expect(rails.length).toBe(level===17 ? 85 : t.walls.filter(Boolean).length*2);
        const [start,end]=required(rails[0]).inside;
        const a=required(start),b=required(end),p=required(t.points[0]),q=required(t.points[1]);
        const offset=(v:typeof p)=>Math.abs((v.x-p.x)*(q.y-p.y)-(v.y-p.y)*(q.x-p.x))/Math.hypot(q.x-p.x,q.y-p.y);
        expect(offset(a)).toBeCloseTo(required(t.widths[0])/2+(t.circuit.theme.urban ? 1.8 : 3));
        expect(offset(b)).toBeGreaterThan(0);
        expect(offset(required(rails[0]?.outside[0]))-offset(a)).toBeCloseTo(.42);
        expect(offset(required(rails[0]?.shadow[0]))).toBeLessThan(offset(a));
    }
});

it('slalom pennants point into the opening even on passed gates',async()=>{
    const {paintedPole}=await import('../src/games/derapage/track-art');
    for(const direction of [-1,1]) {
        const flags:{x:number}[][]=[],colors:number[]=[];
        const g={fillStyle:()=>{},fillPoints:(p:{x:number}[])=>flags.push(p),lineStyle:(_:number,c:number)=>colors.push(c),lineBetween:()=>{}};
        paintedPole(g as never,{x:40,y:100,scale:6},0x49e087,direction);
        expect(new Set(colors).size).toBeGreaterThan(3);
        expect(flags).toHaveLength(2);
        expect(flags.every(p=>p.length===3 && p.every(v=>(v.x-40)*direction>=0) && p.some(v=>(v.x-40)*direction>8))).toBe(true);
    }
});

it('timber and dirt jumps have grain and a bright lip at takeoff',async()=>{
    const {paintSurface}=await import('../src/games/derapage/track-art');
    const {kartFootprint}=await import('../src/engines/derapage/track');
    for(const level of [26,29]) {
        const t=new Engine(level).track;
        for(const i of t.circuit.jumps) {
            const f=kartFootprint(t,i,'ramp');
            const colors:number[]=[],edges:number[]=[];
            paintSurface(t,i,'ramp',(points,color)=>{
                colors.push(color);
                if(color===0xfffcde) for(const p of points)
                    edges.push(((p.x-f.a.x)*f.ny-(p.y-f.a.y)*f.nx)/Math.hypot(f.b.x-f.a.x,f.b.y-f.a.y));
            });
            expect(colors.filter(c=>c===(level===26 ? 0x854020 : 0xa45533)).length).toBeGreaterThan(40);
            expect(Math.min(...edges)).toBeCloseTo(level===26 ? .8 : 0);
        }
    }
});

it('uses the physical lava edges, jump and hole at the five bends and the launch',()=>{
    const track=new Engine(26,28).track;
    expect(new Set(track.heights)).toEqual(new Set([0]));
    expect(track.walls.filter(Boolean)).toHaveLength(60);
    expect(track.boosts.map(b=>b.index)).toEqual([4,14,24,54,63,74,84]);
    const zones=hazardZones(track);
    expect(zones.map(z=>z.kind)).toEqual(['lava','lava','lava','lava','lava','ramp','gap']);
    for(const [i,index] of [20,21,22,60,61,48,49].entries()) {
        const zone=zones[i];
        if(!zone) throw new Error('Missing ground tile');
        const {kind,axis:[x=0,y=0,nx=0,ny=0],size:[half=0,length=0,road=0,shift=0],clip:[a=0,b=0]}=zone;
        const f=kartFootprint(track,index,kind);
        expect(half/road).toBeCloseTo(kind==='gap' ? .575 : kind==='ramp' ? 1 : .2);
        for(const u of [-.01,.001,.04,.5,.96,.999,1.01]) for(const v of [-1.01,-.99,0,.99,1.01]) {
            const across=v*half,along=u*length;
            const p={x:x+ny*along+nx*across,y:y-nx*along+ny*across};
            const active=kind!=='lava' || nearest(track,p).index===index;
            const clipped=kind==='lava' && (along<(across+shift)*a || along>=length+(across+shift)*b);
            expect(u>=0 && u<1 && Math.abs(v)<1 && !clipped).toBe(active && f.contains(p));
        }
    }
});

function missingGles(dir:string,flags:string[]) {
    const checkFile=join(dir,'check.c');
    const webp=flags.includes('-lwebp') ? '#include <webp/decode.h>\n' : '';
    writeFileSync(checkFile,webp+'#include "derapage-egl.h"\nint main(void){return start(1,1);}');
    const check=spawnSync('cc',['-Itests',checkFile,...flags],{stdio:['ignore','pipe','pipe']});
    if(check.error && 'code' in check.error && check.error.code==='ENOENT') return 'cc indisponible';
    if(check.error) throw check.error;
    if(check.status!==0) return 'EGL/GLES indisponible — '+check.stderr.toString();
    const binary=flags[1];
    if(!binary) throw new Error('Missing probe path');
    const context=spawnSync(binary,[],{stdio:['ignore','pipe','pipe'],
        env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}});
    if(context.error) throw context.error;
    if(context.status===4 || context.status===5) return 'contexte EGL hors écran indisponible';
    expect(context.status).toBe(0);
}

// Optional workstation probe. CI also checks the actual atlas in the canvas screenshot.
describe('offscreen GLES pixels',()=>{
    const samples:number[][]=[],bridge:number[][]=[],hazards:number[][]=[];
    function probePixels() {
        const dir=mkdtempSync(join(tmpdir(),'derapage-gl-'));
        try {
            const probe=join(dir,'pixels');
            const flags=['-o',probe,'-lEGL','-lGLESv2'];
            const reason=missingGles(dir,flags);
            if(reason) return reason;
            execFileSync('cc',['tests/derapage-ground.c',...flags],{stdio:['ignore','pipe','pipe']});
            const shader=join(dir,'ground.frag');
            const track=new Engine(26,28).track;
            const volcano=tourShader(track.boosts.length,false,false,false,hazardZones(track));
            for(const [fragment,rows] of [[GROUND_FRAGMENT,samples],[tourShader(0),bridge],[volcano,hazards]] as const) {
                writeFileSync(shader,fragment);
                const fd=openSync(shader,'r');
                const result=spawnSync(probe,{stdio:[fd,'pipe','pipe'],encoding:'utf8',
                    env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}});
                closeSync(fd);
                if(result.status===4 || result.status===5) return 'contexte EGL hors écran indisponible';
                if(result.error) throw result.error;
                if(result.status!==0) throw new Error('GLES probe failed '+String(result.status)+result.stderr);
                rows.push(...result.stdout.trim().split('\n').map(line=>line.split(' ').map(Number)));
            }
        } finally { rmSync(dir,{recursive:true}); }
    }
    let reason:string|undefined;
    beforeEach(ctx=>{
        if(!samples.length && !reason) {
            reason=probePixels();
            if(reason) process.stderr.write('Saut des tests GLES — '+reason+'\n');
        }
        if(reason) ctx.skip(reason);
    });
    it('samples lava, both decks, the hole and the ramp with separate atlas cuts',()=>{
        expect(hazards).toEqual([[240,125,22],[32,48,96],[0,0,0],[32,48,96],[255,255,255]]);
    },20000);
    it('keeps the stripe visible across both material transitions on the bridge',()=>{
        expect(bridge).toHaveLength(17*3);
        for(const rgb of bridge) expect(rgb).toEqual([240,125,22]);
    });
    it('replaces blue asphalt with orange inside an active disk',()=>{
        expect(samples.slice(0,2)).toEqual([[240,125,22],[32,48,96]]);
    });
    it('leaves the lower left clear after pad two on course 30 at 7.4 s',()=>{
        expect(samples[2]).toEqual(samples[3]);
        expect(samples[2]).toEqual([32,48,96]);
    });
    it('blends painted checks into two alternating wide rows',()=>{
        const [dark,light,farDark,farLight]=samples.slice(4,8);
        expect(dark).toEqual([0,0,0]);
        expect(light).toEqual([255,255,255]);
        expect(farDark).toEqual(farLight);
        const [a,b,c,d]=samples.slice(8,12).map(rgb=>rgb[0] ?? -1);
        expect(a).toBeLessThan(50);
        expect(b).toBeGreaterThan(230);
        expect(c).toEqual(b);
        expect(d).toEqual(a);
        const sweep=samples.slice(12,29).map(rgb=>rgb[0] ?? -1);
        expect(sweep[0]).toEqual(b);
        expect(sweep.at(-1)).toBe(0);
        for(const [i,value] of sweep.slice(1).entries()) {
            const delta=(sweep[i] ?? -1)-value;
            expect(delta).toBeGreaterThanOrEqual(0);
            expect(delta).toBeLessThan(40);
        }
    });
    it('resolves a smooth single kerb edge across a packed byte carry',()=>{
        const red=samples.slice(29).map(rgb=>rgb[0] ?? -1);
        expect(red).toHaveLength(13);
        expect(red[0]).toBe(255);
        expect(red.at(-1)).toBe(0);
        for(const [i,c] of red.slice(1).entries()) {
            expect((red[i] ?? 0)-c).toBeGreaterThanOrEqual(0);
            expect((red[i] ?? 0)-c).toBeLessThan(38);
        }
    });
});

it('projects the kit rail cap above its shadow only on walled sections',async()=>{
    const {draw3d}=await import('../src/games/derapage/view3d');
    const {railSections}=await import('../src/games/derapage/track-art');
    const {required}=await import('../src/engines/derapage/access');
    const snap=new Engine(19).snapshot(),camera=required(snap.karts[0]);
    const foot=required(railSections(snap.track)[0]?.inside[0]);
    Object.assign(camera,{x:foot.x-22,y:foot.y,angle:0});
    const ground=required(projectPoint(foot,camera) ?? undefined);
    const paint=new Map<number,{x:number;y:number}[]>();
    let ink=0;
    const g=new Proxy({},{get:(_,key)=>(...args:unknown[])=>{
        if(key==='fillStyle') ink=Number(args[0]);
        if(key==='fillPoints') paint.set(ink,[...paint.get(ink) ?? [],...args[0] as {x:number;y:number}[]]);
    }});
    const draw=()=>{
        paint.clear();
        draw3d(g as never,snap,()=>{},undefined,undefined,undefined,undefined,true,undefined,360,0,0,true,true,
            {vibreur:[212,124,92],bitume:[95,75,60],herbe:[72,57,38]});
    };
    draw();
    expect(paint.get(0xd47c5c)?.some(p=>Math.hypot(p.x-ground.x,p.y-ground.y+.98*ground.scale)<1e-5)).toBe(true);
    expect(paint.has(0x23162e)).toBe(true);
    snap.track={...snap.track,walls:snap.track.walls.map(()=>false)};
    draw();
    expect(paint.has(0xd47c5c)).toBe(false);
    expect(paint.has(0x23162e)).toBe(false);
});

it('reuses distance and patch textures across race seeds and invalidates them on another circuit',async()=>{
    const {Ground3d}=await import('../src/games/derapage/ground3d');
    const {MeadowAtlas}=await import('../src/games/derapage/meadow-atlas');
    const uploads:string[]=[];
    const textures={
        get:()=>({get:()=>({cutX:0,cutY:0,cutWidth:32,cutHeight:32,source:{width:64,height:64}})}),
        exists:()=>false,
        addUint8Array:(name:string,data:Uint8Array)=>{
            uploads.push(name);
            if(name.endsWith('mark')) {
                const alpha=new Set(data.filter((_,i)=>i%4===3));
                expect(alpha.size).toBeGreaterThan(100);
            }
        },
    };
    const ground=new Ground3d({textures} as never),palette=new MeadowAtlas({} as never,'panda').palette;
    ground.ready(new Engine(0,28).track,palette);
    ground.ready(new Engine(0,73).track,palette);
    expect(uploads).toEqual(['derapage-ground-field','derapage-ground-mark']);
    ground.ready(new Engine(6,28).track,palette);
    expect(uploads).toHaveLength(4);
});

it('filters the five lava masks and tile coordinates without bleeding into the road or pads',async()=>{
    const {tours}=await import('../src/games/derapage/places');
    const t=new Engine(26,28).track,field=groundField(t,1024,true,tours[26]);
    function sample(x:number,y:number,channel:number) {
        const size=channel ? field.markSize : field.size,data=channel ? field.mark : field.data;
        const col=(x-field.x)*size/field.extent-.5,row=(y-field.y)*size/field.extent-.5;
        let result=0;
        for(let j=Math.floor(row);j<=row+1;j++) for(let i=Math.floor(col);i<=col+1;i++) {
            result+=(data[4*(j*size+i)+channel] ?? NaN)*(1-Math.abs(i-col))*(1-Math.abs(j-row));
        }
        return result;
    }
    for(const {kind,axis:[x=0,y=0,nx=0,ny=0],size:[half=0,length=0]} of hazardZones(t)) {
        for(const u of [-1.04,-.96,0,.96,1.04]) for(const v of [.1,.5,.9]) {
            const px=x+ny*v*length+nx*u*half,py=y-nx*v*length+ny*u*half;
            if(kind!=='lava') {
                expect(sample(px,py,3)).toBeGreaterThan(192);
                continue;
            }
            expect(sample(px,py,0)<32).toBe(Math.abs(u)<1);
            expect(Math.abs(sample(px,py,1)/85-1-(u+1)/2)).toBeLessThan(.007);
            expect(Math.abs(sample(px,py,2)/85-1-(1-v))).toBeLessThan(.007);
        }
    }
    for(const [i,pad] of t.boosts.entries()) for(const side of [-1,1]) {
        const x=pad.x+side*pad.radius;
        expect(sample(x,pad.y,3)).toBeCloseTo(128);
        expect(sample(x,pad.y,2)).toBeCloseTo(i*32);
        expect(sample(x,pad.y,0)).toBeGreaterThan(32);
    }
});

it('course 17 uses the park sand, chalk and four acceleration pads',async()=>{
    const {tours}=await import('../src/games/derapage/places');
    const {track}=new Engine(17,28);
    expect(track.boosts.map(b=>b.index)).toEqual([11,27,53,64]);
    expect(track.trees).toHaveLength(91);
    expect(track.walls.filter(Boolean)).toHaveLength(44);
    const sheet=JSON.parse(readFileSync('public/derapage/parc/piste.json','utf8')) as import('../src/games/derapage/meadow-atlas').Atlas;
    const names:string[]=[];
    meadowMaterials(name=>{
        names.push(name);
        const f=sheet.frames[name]?.frame;
        if(!f) throw new Error(name);
        return {cutX:f.x,cutY:f.y,cutWidth:f.w,cutHeight:f.h,source:{width:1540,height:1270}};
    },tours[17]);
    expect(names).toEqual(['bitume','herbe','vibreur','ligne','acceleration','bois','craie']);
});

describe.each([3,14,17,24,29])('course %i painted ground',level=>{
    const track=new Engine(level,28).track;
    // Bilinear sampling at texel centres, as on the phone.
    function sample(bytes:Uint8Array,size:number,channel:number,x:number,y:number) {
        const i=Math.floor(x),j=Math.floor(y);
        const row=(r:number)=>((bytes[4*(r*size+i)+channel] ?? 0)*(1-x+i)+
            (bytes[4*(r*size+i+1)+channel] ?? 0)*(x-i))/255;
        return row(j)*(1-y+j)+row(j+1)*(y-j);
    }

    if(level===3) it('changes from paving to sand at the shore without replacing the asphalt',async()=>{
        const {tours}=await import('../src/games/derapage/places');
        const field=groundField(track,1024,true,tours[3]);
        const shader=tourShader(1,false,false,false,[],'beach');
        expect(shader).toContain('mix(mirrored(uGrass,w/9.),sand,mark.g)');
        expect(shader).toContain('sand=mirrored(uWood,w/6.)');
        const k=field.markSize/field.extent;
        for(const i of [3,16,28,44,68,79,86,92]) {
            const p=track.points[i];
            if(!p) throw new Error('Missing sample');
            expect(sample(field.mark,field.markSize,1,(p.x-field.x)*k-.5,(p.y-field.y)*k-.5)).toBeCloseTo(i>=79 ? 1 : 0);
        }
    });
    else if(level===17) it('keeps textured sand through the entire fork with soft ends',async()=>{
        const {tours}=await import('../src/games/derapage/places');
        const field=groundField(track,1024,true,tours[17]);
        const shader=tourShader(4,false,false,false,[],true);
        expect(shader).toContain('sand=mirrored(uWood,w/6.)');
        expect(shader).toContain('path=smoothstep(.04,.96,mark.b)');
        expect(shader).toContain('earth=sand*');
        expect(shader).toContain('color=mix(color,earth*');
        const k=field.markSize/field.extent;
        // Fixed survey from the two junctions, at about half-unit intervals.
        const coverage=(i:number,side:number)=>sample(field.mark,field.markSize,2,
            (-26.516955-53.203746*i/128+.544*side-field.x)*k-.5,
            (61.810936-34.494250*i/128-.839*side-field.y)*k-.5);
        for(let i=1;i<128;i++) {
            expect(coverage(i,0)).toBeGreaterThan(i>=16 && i<=112 ? .92 : .04);
            expect(coverage(i,-4)).toBeLessThan(.08);
            expect(coverage(i,4)).toBeLessThan(.08);
        }
        for(const i of [0,128]) expect(coverage(i,0)).toBeLessThan(.1);
    });

    it('keeps the three chalk offsets continuous on both sides at all 96 joins',async()=>{
        const {tours}=await import('../src/games/derapage/places');
        const f=groundField(track,1024,true,tours[level]);
        const town=level===3;
        expect(tourShader(town ? 1 : 4,false,false,false,[],town ? 'beach' : level===29 ? 'gorges' : level===24 ? 'canyon' : level===14 ? 'fair' : true)).toContain(town ? 'd=10.*field.g-7.;' : 'd=8.*field.g-5.5;');
        const k=f.size/f.extent;
        let worst=0;
        for(const [i,p] of track.points.entries()) {
            const a=track.points[(i+95)%96],b=track.points[(i+1)%96];
            if(!a || !b) throw new Error('Missing join');
            const length=Math.hypot(b.x-a.x,b.y-a.y);
            const dx=(b.x-a.x)/length,dy=(b.y-a.y)/length;
            for(const radius of town ? [3.43,7.05,8.25] : level===29 ? [3.43,3.65,4.85] : level===24 ? [3.43,4.25,5.45] : level===14 ? [3.43,5.53,6.73] : [3.43,5.15,6.35]) for(const sign of [-1,1]) {
                const x=p.x-sign*dy*radius,y=p.y+sign*dx*radius;
                const d=(s:number)=>(town ? 10 : 8)*sample(f.data,f.size,1,(x+s*dx-f.x)*k-.5,(y+s*dy-f.y)*k-.5)-(town ? 7 : 5.5);
                worst=Math.max(worst,Math.abs(d(-.25)-d(.25)));
                expect(d(0)).toBeCloseTo(radius-(town ? 9.85 : level===29 ? 6.46 : level===24 ? 7.05 : level===14 ? 8.33 : 7.95),0);
            }
        }
        expect(worst).toBeLessThan(.09);
    },20000);
});

it('course 14 has a boardwalk between the road and sand, with four painted boosts',()=>{
    const track=new Engine(14,28).track;
    expect(track.boosts.map(b=>b.index)).toEqual([14,33,62,81]);
    expect(track.walls.filter(Boolean)).toHaveLength(40);
    expect(track.trees).toHaveLength(23);
    const shader=tourShader(4,false,false,false,[],'fair');
    expect(shader).toContain('mirrored(uWood,w/6.)');
    expect(shader).toContain('mix(sand,mirrored(uGrass,w/9.),smoothstep(8.,10.,d))');
});

it('course 24 spans the gorge on planks with two open flanks and a continuous penumbra',async()=>{
    const {tours}=await import('../src/games/derapage/places');
    const track=new Engine(24,28).track,field=groundField(track,1024,true,tours[24]);
    expect(track.trees).toHaveLength(47);
    expect(track.boosts.map(p=>p.index)).toEqual([15,41,55,62,73,90]);
    expect(track.walls.slice(54,63)).toEqual([true,true,true,true,true,true,true,true,false]);
    const cell=(x:number,y:number,channel:number)=>{
        const k=field.markSize/field.extent;
        const i=Math.floor((x-field.x)*k),j=Math.floor((y-field.y)*k);
        return field.mark[4*(j*field.markSize+i)+channel];
    };
    let shade=0;
    for(let i=53;i<=62;i++) {
        const a=track.points[i],b=track.points[i+1];
        if(!a || !b) throw new Error('Missing bridge');
        const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
        expect(cell(x,y,2)).toBe(i===53 || i===62 ? 0 : 255);
        if(i>=54 && i<=61) {
            for(const sign of [-1,1]) expect(cell(x,y+sign*16,1)).toBe(0);
        }
        const next=cell(x,y,3) ?? -1;
        expect(next-shade).toBeGreaterThanOrEqual(0);
        expect(next-shade).toBeLessThan(60);
        shade=next;
    }
    expect(shade).toBe(255);
    const shader=tourShader(6,false,false,false,[],'canyon');
    const tile=Number(/planks=mirrored\(uStone,w.yx\/([0-9.]+)\)/.exec(shader)?.[1]);
    // At the nearest visible corner the norm of the projection
    // Jacobian bounds the size of either plank axis at any heading.
    for(const [w,h] of [[390,844],[844,390],[430,932],[932,430]] as const) {
        const width=w*640/h;
        const height=tourCamera(width,tours[24]?.camera);
        const near=height*FOCAL/(640-HORIZON);
        const pixels=Math.hypot(FOCAL,width/2,640-HORIZON)*h*3/640/near;
        expect(tile).toBeGreaterThan(0);
        expect(tile*pixels/201).toBeLessThanOrEqual(2);
    }
    expect(shader).toContain('discard');
    expect(shader).toContain('asphalt=mix(asphalt,planks,mark.b)');
},20000);

describe('offscreen GLES composite',()=>{
    it.for([
        [11,390,'wall sharpness',0],[11,844,'wall sharpness',0],
        [12,390,'wall sharpness',0],[12,844,'wall sharpness',0],
        [13,390,'wall sharpness',0],[13,844,'wall sharpness',0],
        [5,390,'wall sharpness',0],[5,844,'wall sharpness',0],
        [11,390,'wall sharpness',1],[11,844,'wall sharpness',1],
        [12,390,'wall sharpness',1],[12,844,'wall sharpness',1],
        [13,390,'wall sharpness',1],[13,844,'wall sharpness',1],
        [5,390,'wall sharpness',1],[5,844,'wall sharpness',1],
        [11,390,'wall sharpness',2],[11,844,'wall sharpness',2],
        [12,390,'wall sharpness',2],[12,844,'wall sharpness',2],
        [13,390,'wall sharpness',2],[13,844,'wall sharpness',2],
        [5,390,'wall sharpness',2],[5,844,'wall sharpness',2],
        [11,390,'wall sharpness',3],[11,844,'wall sharpness',3],
        [12,390,'wall sharpness',3],[12,844,'wall sharpness',3],
        [13,390,'wall sharpness',3],[13,844,'wall sharpness',3],
        [5,390,'wall sharpness',3],[5,844,'wall sharpness',3],
        [10,390,'wall sharpness',0],[10,844,'wall sharpness',0],
        [10,390,'wall sharpness',1],[10,844,'wall sharpness',1],
        [10,390,'wall sharpness',2],[10,844,'wall sharpness',2],
        [10,390,'wall sharpness',3],[10,844,'wall sharpness',3],
        [9,390,'kerbs'],[9,844,'kerbs'],[9,390,'wall sharpness',0],[9,844,'wall sharpness',0],
        [9,390,'wall sharpness',1],[9,844,'wall sharpness',1],
        [9,390,'wall sharpness',2],[9,844,'wall sharpness',2],
        [9,390,'wall sharpness',3],[9,844,'wall sharpness',3],
        [7,390,'kerbs'],[7,844,'kerbs'],[7,390,'wall sharpness',0],[7,844,'wall sharpness',0],
        [7,390,'wall sharpness',1],[7,844,'wall sharpness',1],
        [7,390,'wall sharpness',2],[7,844,'wall sharpness',2],
        [7,390,'wall sharpness',3],[7,844,'wall sharpness',3],
        [4,390,'kerbs'],[4,844,'kerbs'],[4,390,'wall sharpness',0],[4,844,'wall sharpness',0],
        [4,390,'wall sharpness',1],[4,844,'wall sharpness',1],
        [4,390,'wall sharpness',2],[4,844,'wall sharpness',2],
        [4,390,'wall sharpness',3],[4,844,'wall sharpness',3],
        [1,390,'kerbs'],[1,844,'kerbs'],[1,390,'wall sharpness',0],[1,844,'wall sharpness',0],
        [1,390,'wall sharpness',1],[1,844,'wall sharpness',1],
        [1,390,'wall sharpness',2],[1,844,'wall sharpness',2],
        [1,390,'wall sharpness',3],[1,844,'wall sharpness',3],
        [8,390,'kerbs'],[8,844,'kerbs'],[8,390,'wall sharpness',0],[8,844,'wall sharpness',0],
        [8,390,'wall sharpness',1],[8,844,'wall sharpness',1],
        [8,390,'wall sharpness',2],[8,844,'wall sharpness',2],
        [8,390,'wall sharpness',3],[8,844,'wall sharpness',3],
        [27,390,'kerbs'],[27,844,'kerbs'],[27,390,'wall sharpness',0],[27,844,'wall sharpness',0],
        [27,390,'wall sharpness',1],[27,844,'wall sharpness',1],
        [27,390,'wall sharpness',2],[27,844,'wall sharpness',2],
        [27,390,'wall sharpness',3],[27,844,'wall sharpness',3],
        [21,390,'kerbs'],[21,844,'kerbs'],[21,390,'wall sharpness',0],[21,844,'wall sharpness',0],
        [21,390,'wall sharpness',1],[21,844,'wall sharpness',1],
        [21,390,'wall sharpness',2],[21,844,'wall sharpness',2],
        [21,390,'wall sharpness',3],[21,844,'wall sharpness',3],
        [24,390,'kerbs'],[24,844,'kerbs'],[29,390,'kerbs'],[29,844,'kerbs'],
        [29,390,'wall sharpness'],[29,844,'wall sharpness'],
    ] as const)('course %i at width %i checks %s',{timeout:20000},async([course,w,checkName,phase=0],ctx)=>{
        const {composite}=await import('./derapage-composite');
        const dir=mkdtempSync(join(tmpdir(),'derapage-gl-'));
        try {
            const flags=['-o',join(dir,'composite'),'-lEGL','-lGLESv2'];
            const reason=missingGles(dir,flags);
            if(reason) return ctx.skip(reason);
            execFileSync('cc',['tests/derapage-composite.c',...flags],{stdio:['ignore','pipe','pipe']});
            if(checkName==='wall sharpness') {
                const walls=composite(dir,course,w,Array.from({length:24},(_,i)=>(course===1 || course===4 || course===7 || course===8 || course===9 || course===10 || course===5 || course===13 || course===12 || course===11 || course===21 || course===27) ? i*4+phase : 10+i),true);
                expect(walls.count).toBeGreaterThan(100_000);
                if((course===1 || course===4 || course===7 || course===8 || course===9 || course===10 || course===5 || course===13 || course===12 || course===11 || course===21 || course===27)) {
                    console.log({course,w,phase,peak:walls.peak});
                    expect(walls.peak).toBeLessThanOrEqual(w===390 ? 9.67 : 25.88);
                    return;
                }
                expect(walls.peak).toBeLessThanOrEqual(2);
                expect(walls.over).toBe(0);
                expect(walls.stone).toBeGreaterThan(w===390 ? 3_000_000 : 3_800_000);
                expect(walls.detail).toBeGreaterThan(w===390 ? .14 : .065);
                return;
            }
            expect(composite(dir,course,w,Array.from({length:96},(_,i)=>i))).toEqual([]);
            if(course===24) for(const level of [3,14,17]) expect(composite(dir,level,w,[5,32,78]),String(level)).toEqual([]);
        } finally { rmSync(dir,{recursive:true}); }
    });
});

it('course 29 bounds both sand axes at the near corners',async()=>{
    const {tours}=await import('../src/games/derapage/places');
    const shader=tourShader(7,false,false,false,[],'gorges');
    expect(shader).toContain('patchTile=mark.b>mark.g ? uMeadow : uSquare');
    expect(shader).toContain('mirrored(patchTile,w/vec2(1.2,.58))');
    for(const [w,h] of [[390,844],[844,390],[430,932],[932,430]] as const) {
        const width=w*640/h;
        const height=tourCamera(width,tours[29]?.camera);
        const near=height*FOCAL/(640-HORIZON);
        const bound=Math.hypot(FOCAL,width/2,640-HORIZON)*h*3/640;
        expect(bound*Math.max(1.2/165,.58/80)/near).toBeLessThanOrEqual(2);
    }
});

it('course 27 bounds the alpine materials at the lower screen corners',async()=>{
    const {tours}=await import('../src/games/derapage/places');
    const shader=tourShader(7,false,false,false,[],'alpine');
    for(const sample of ['uAsphalt,w/2.','uGrass,w/2.','uStone,patch/1.5','uWood,w/1.5','uChalk,w/1.63',
        'patch=mat2(.81,.63,-.63,.81)*w','grain=patch*.85','.36*fract(grain.x*2.6)','grain.y','.45*fract(w.x*1.77','w.y*.91','d/1.4,0.,.9999),2.*atan']) expect(shader).toContain(sample);
    expect(shader).toContain('float along=atan(channel.y,channel.x)/PI2;');
    expect(shader).toContain('vec2 uv=vec2(.5+.32*across,along)');
    expect(shader).toContain('atlas(uWater,uv-vec2(0.,uDrift.x))');
    expect(shader).toContain('atlas(uWater,uv-vec2(0.,uDrift.y)),uDrift.z');
    const {alpineView}=await import('../src/games/derapage/tour-ground');
    const track=new Engine(27,28).track;
    const drift=(frame:number)=>alpineView(track,{x:0,y:0,angle:0},
        {focal:400,heightFocal:2800,zoom:1,frame},9.3).uDrift;
    expect([0,90,180,270,360].map(drift)).toEqual([
        [-.08,0,1],[-.04,.04,.5],[0,-.08,0],[.04,-.04,.5],[-.08,0,1],
    ]);
    expect(shader).not.toContain('uWater,mat2(');
    expect(shader).toContain('white=atlas(uChalk,w/1.63)');
    expect(shader).toContain('black=atlas(uAsphalt,w/2.)');
    expect(shader).toContain('black*black,white,smoothstep(-.5,.5,-bands.x*bands.y)');
    const texels=Math.min(285/2,287/2,225/1.5,219/1.63,201*.85*.36*2.6,201*.45*1.77,196/1.4,621*2/9.3);
    for(const [w,h] of [[390,844],[844,390],[430,932],[932,430]] as const) {
        const width=w*640/h,height=tourCamera(width,tours[27]?.camera);
        const near=height*FOCAL/(640-HORIZON);
        const bound=Math.hypot(FOCAL,width/2,640-HORIZON)*h*3/640;
        expect(bound/(near*texels)).toBeLessThanOrEqual(2);
    }
});

it.for([[390,.085,.065],[844,.115,.065]] as const)('visible water and exposed banks across the marsh lap at %i',async([w,minWater,maxBank],ctx)=>{
    const {composite}=await import('./derapage-composite');
    const dir=mkdtempSync(join(tmpdir(),'marsh-'));
    try {
        const flags=['-o',join(dir,'composite'),'-lEGL','-lGLESv2'];
        const reason=missingGles(dir,flags);
        if(reason) return ctx.skip(reason);
        execFileSync('cc',['tests/derapage-composite.c',...flags],{stdio:['ignore','pipe','pipe']});
        const report=composite(dir,7,w,Array.from({length:96},(_,i)=>i),'shore');
        console.log({w,...report});
        expect.soft(report.water).toBeGreaterThan(minWater);
        expect.soft(report.bank).toBeLessThan(maxBank);
    } finally {
        rmSync(dir,{recursive:true,force:true});
    }
});

it.for([390,844] as const)('maximum and mean bare soil across the vineyard lap at %i',async(w,ctx)=>{
    const {composite}=await import('./derapage-composite');
    const dir=mkdtempSync(join(tmpdir(),'vineyard-'));
    try {
        const flags=['-o',join(dir,'composite'),'-lEGL','-lGLESv2'];
        const reason=missingGles(dir,flags);
        if(reason) return ctx.skip(reason);
        execFileSync('cc',['tests/derapage-composite.c',...flags],{stdio:['ignore','pipe','pipe']});
        const report=composite(dir,9,w,Array.from({length:96},(_,i)=>i),'soil');
        console.log({w,...report});
        expect.soft(report.peak).toBeLessThanOrEqual(.12);
        expect.soft(report.mean).toBeLessThanOrEqual(.07);
    } finally {
        rmSync(dir,{recursive:true,force:true});
    }
});

// Interleave four sets of tangents so each covers the entire route.
it.for([390,844].flatMap(w=>[0,1,2,3].map(phase=>[w,phase] as const)))(
    'mountain at %i checks bare soil and road part %i',async([w,phase],ctx)=>{
        const {composite}=await import('./derapage-composite');
        const dir=mkdtempSync(join(tmpdir(),'mountain-'));
        try {
            const flags=['-o',join(dir,'composite'),'-lEGL','-lGLESv2'];
            const reason=missingGles(dir,flags);
            if(reason) return ctx.skip(reason);
            execFileSync('cc',['tests/derapage-composite.c',...flags],{stdio:['ignore','pipe','pipe']});
            const stations=Array.from({length:24},(_,i)=>4*i+phase);
            const report=composite(dir,10,w,stations,'soil');
            console.log({w,phase,...report});
            expect.soft(report.peak).toBeLessThanOrEqual(.12);
            expect.soft(report.mean).toBeLessThanOrEqual(.07);
            expect(composite(dir,10,w,stations)).toEqual([]);
        } finally {
            rmSync(dir,{recursive:true,force:true});
        }
    });

// Before planting, mean / peak were 18.378 / 24.648 % in portrait
// and 20.244 / 30.671 % in landscape. Round the reduced limits down.
it.for([390,844] as const)('empty mountain ground over all 96 views at %i',async(w,ctx)=>{
    const {composite}=await import('./derapage-composite');
    const dir=mkdtempSync(join(tmpdir(),'mountain-'));
    try {
        const flags=['-o',join(dir,'composite'),'-lEGL','-lGLESv2'];
        const reason=missingGles(dir,flags);
        if(reason) return ctx.skip(reason);
        execFileSync('cc',['tests/derapage-composite.c',...flags],{stdio:['ignore','pipe','pipe']});
        const report=composite(dir,10,w,Array.from({length:96},(_,i)=>i),'empty');
        console.log({w,...report});
        expect.soft(report.mean).toBeLessThanOrEqual(w===390 ? .110 : .121);
        expect(report.peak).toBeLessThanOrEqual(w===390 ? .16 : .199);
    } finally {
        rmSync(dir,{recursive:true,force:true});
    }
});

it.for([390,844].flatMap(w=>[0,1,2,3].flatMap(phase=>
    (['soil','empty','road'] as const).map(mode=>[w,phase,mode] as const))))(
    'bocage at %i part %i checks %s',async([w,phase,mode],ctx)=>{
        const {composite}=await import('./derapage-composite');
        const dir=mkdtempSync(join(tmpdir(),'bocage-'));
        try {
            const flags=['-o',join(dir,'composite'),'-lEGL','-lGLESv2'];
            const reason=missingGles(dir,flags);
            if(reason) return ctx.skip(reason);
            execFileSync('cc',['tests/derapage-composite.c',...flags],{stdio:['ignore','pipe','pipe']});
            const stations=Array.from({length:24},(_,i)=>4*i+phase);
            if(mode==='road') {
                expect(composite(dir,11,w,stations)).toEqual([]);
                return;
            }
            const report=composite(dir,11,w,stations,mode);
            console.log({w,phase,mode,...report});
            if(mode==='soil') expect(report.peak).toBeLessThanOrEqual(.05);
            else {
                expect(report.mean).toBeLessThanOrEqual(.09);
                expect(report.peak).toBeLessThanOrEqual(.17);
            }
        } finally {
            rmSync(dir,{recursive:true,force:true});
        }
    });

it.for(['bocage','regate','spis','jardin'] as const)('%s granite has no periodic luminance bands on either world axis',(surface,ctx)=>{
    const dir=mkdtempSync(join(tmpdir(),'granite-'));
    try {
        const binary=join(dir,'granite'),flags=['-o',binary,'-lEGL','-lGLESv2','-lwebp'];
        const reason=missingGles(dir,flags);
        if(reason) return ctx.skip(reason);
        execFileSync('cc',['tests/derapage-granite.c',...flags],{stdio:['ignore','pipe','pipe']});
        // Flatten perspective on a 16 × 16 patch to compare equal world distances.
        const input=tourShader(3,false,false,false,[],surface==='spis' ? 'regate' : surface,surface==='spis').replace(/vec2 screen=[\s\S]*?mark=texture2D\(uMark,uv\);/,
            'vec2 w=8.*outTexCoord;float depth=10.,aa=.03;vec4 field=vec4(0.),mark=vec4(.5,0.,.5,.5);');
        const shader=join(dir,'granite.frag');
        writeFileSync(shader,input);
        const fd=openSync(shader,'r');
        const pixels=execFileSync(binary,['public/derapage/'+surface+'/piste.webp'],{stdio:[fd,'pipe','pipe'],maxBuffer:2**21,
            env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}});
        closeSync(fd);
        expect(pixels.length).toBe(512*512*4);
        const axes=[new Float64Array(512),new Float64Array(512)];
        let total=0,squares=0;
        for(let i=0;i<512*512;i++) {
            const l=.299*(pixels[4*i] ?? 0)+.587*(pixels[4*i+1] ?? 0)+.114*(pixels[4*i+2] ?? 0);
            total+=l;
            squares+=l*l;
            axes.forEach((axis,j)=>{
                const k=j ? i>>9 : i%512;
                axis[k]=(axis[k] ?? 0)+l/512;
            });
        }
        // Peak sinusoidal amplitude, 2 to 32 repetitions, including the 2 m grid.
        const peaks=axes.map(axis=>Math.max(...Array.from({length:31},(_,k)=>{
            let a=0,b=0;
            for(const [i,l] of axis.entries()) {
                const phase=2*Math.PI*(k+2)*i/512;
                a+=l*Math.cos(phase);
                b+=l*Math.sin(phase);
            }
            return Math.hypot(a,b)/256;
        })));
        const mean=total/512**2,deviation=Math.sqrt(squares/512**2-mean**2);
        console.log({peaks,mean,deviation});
        expect(Math.max(...peaks)).toBeLessThan(1);
        expect(deviation).toBeGreaterThan(8);
        expect(mean).toBeGreaterThan(45);
        expect(mean).toBeLessThan(85);
    } finally {
        rmSync(dir,{recursive:true,force:true});
    }
});

it.for([390,844].flatMap(w=>[0,1,2,3].flatMap(phase=>
    (['empty','road','detail'] as const).map(mode=>[w,phase,mode] as const))))(
    'regate at %i part %i checks %s',async([w,phase,mode],ctx)=>{
        const {composite}=await import('./derapage-composite');
        const dir=mkdtempSync(join(tmpdir(),'regate-'));
        try {
            const flags=['-o',join(dir,'composite'),'-lEGL','-lGLESv2'];
            const reason=missingGles(dir,flags);
            if(reason) return ctx.skip(reason);
            execFileSync('cc',['tests/derapage-composite.c',...flags],{stdio:['ignore','pipe','pipe']});
            const stations=Array.from({length:24},(_,i)=>4*i+phase);
            if(mode==='road') {
                expect(composite(dir,12,w,stations)).toEqual([]);
                return;
            }
            if(mode==='detail') {
                const report=composite(dir,12,w,stations,mode);
                expect(report.count).toBeGreaterThan(100000);
                expect(report.peak).toBeLessThanOrEqual(2);
                return;
            }
            const report=composite(dir,12,w,stations,mode);
            console.log({w,phase,mode,...report});

            expect(report.mean).toBeLessThanOrEqual(.09);
            expect(report.peak).toBeLessThanOrEqual(.17);
        } finally {
            rmSync(dir,{recursive:true,force:true});
        }
    });

it.for([390,844].flatMap(w=>[0,1,2,3].flatMap(phase=>
    (['empty','road','detail'] as const).map(mode=>[w,phase,mode] as const))))(
    'spis at %i part %i checks %s',async([w,phase,mode],ctx)=>{
        const {composite}=await import('./derapage-composite');
        const dir=mkdtempSync(join(tmpdir(),'spis-'));
        try {
            const flags=['-o',join(dir,'composite'),'-lEGL','-lGLESv2'];
            const reason=missingGles(dir,flags);
            if(reason) return ctx.skip(reason);
            execFileSync('cc',['tests/derapage-composite.c',...flags],{stdio:['ignore','pipe','pipe']});
            const stations=Array.from({length:24},(_,i)=>4*i+phase);
            if(mode==='road') {
                expect(composite(dir,13,w,stations)).toEqual([]);
                return;
            }
            if(mode==='detail') {
                const report=composite(dir,13,w,stations,mode);
                expect(report.count).toBeGreaterThan(100000);
                expect(report.peak).toBeLessThanOrEqual(2);
                return;
            }
            const report=composite(dir,13,w,stations,mode);
            console.log({w,phase,mode,...report});

            expect(report.mean).toBeLessThanOrEqual(.09);
            expect(report.peak).toBeLessThanOrEqual(.17);
        } finally {
            rmSync(dir,{recursive:true,force:true});
        }
    });

it('spis near water retains the hue and luminance of the painted bay',async ctx=>{
    const dir=mkdtempSync(join(tmpdir(),'spis-water-'));
    try {
        const binary=join(dir,'water'),flags=['-o',binary,'-lEGL','-lGLESv2','-lwebp'];
        const reason=missingGles(dir,flags);
        if(reason) return ctx.skip(reason);
        execFileSync('cc',['tests/derapage-granite.c',...flags],{stdio:['ignore','pipe','pipe']});
        const {tours}=await import('../src/games/derapage/places');
        const {required}=await import('../src/engines/derapage/access');
        const sheet=JSON.parse(readFileSync('public/derapage/spis/piste.json','utf8')) as import('../src/games/derapage/meadow-atlas').Atlas;
        const cut=(name:string)=>{
            const f=required(sheet.frames[name]).frame;
            return {cutX:f.x,cutY:f.y,cutWidth:f.w,cutHeight:f.h,source:{width:2048,height:1078}};
        };
        // The WebP probe uploads rows top first, unlike Phaser.
        const rect=([x,y,w,h]:readonly number[])=>'vec4('+[x,1-required(y),w,-required(h)].join(',')+')';
        const materials=meadowMaterials(cut,required(tours[13]));
        const uniforms=Object.entries(materials).map(([name,value])=>'#define '+name+' '+rect(value)).join('\n');
        // One turn across the upper half, the band just above the landscape join
        // below it. Sample the water between 125 and 425 rows below the sky.
        const source=tourShader(3,false,false,false,[],'regate',true);
        const shader=source.slice(0,source.indexOf('void main')).replace('vec3 plaza',`
${uniforms}
#define uRotation vec4(1.,0.,0.,1.)
#define uView vec4(0.,1385.,212.,2872.)
#define uLens vec4(318.,10.,0.,0.)
#define uRiver vec4(.5,0.,.0007142857,.00202)
vec3 plaza`)+`
void main(){
    float u=.5+.5*outTexCoord.x;
    float z=2872./(125.+300.*outTexCoord.y);
    vec2 w=vec2(z-10.,700.*outTexCoord.x*z/318.);
    vec3 bay=atlas(${rect([2.5/2048,1-2.5/1078,2043/2048,-723/1078])},vec2(u,.862+.022*outTexCoord.y));
    gl_FragColor=vec4(outTexCoord.y<0. ? bay : plaza(w,vec4(0.),10.,.01),1.);
}`;
        const path=join(dir,'water.frag');
        writeFileSync(path,shader);
        const fd=openSync(path,'r');
        const pixels=execFileSync(binary,['public/derapage/spis/piste.webp'],{stdio:[fd,'pipe','pipe'],maxBuffer:2**21,
            env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}});
        closeSync(fd);
        expect(pixels.length).toBe(512*512*4);
        const mean=(start:number)=>{
            let r=0,g=0,b=0;
            for(let k=start;k<start+512*256*4;k+=4) {
                r+=required(pixels[k]);
                g+=required(pixels[k+1]);
                b+=required(pixels[k+2]);
            }
            return {hue:Math.atan2(Math.sqrt(3)*(g-b),2*r-g-b)*180/Math.PI,
                luminance:(.2126*r+.7152*g+.0722*b)/(512*256)};
        };
        const bay=mean(0),near=mean(512*256*4);
        console.log({bay,near});
        expect.soft(Math.abs(near.hue-bay.hue)).toBeLessThan(6);
        expect(Math.abs(near.luminance-bay.luminance)).toBeLessThan(12);
    } finally {
        rmSync(dir,{recursive:true,force:true});
    }
});

it.for([390,844].flatMap(w=>[0,1,2,3].flatMap(phase=>
    (['empty','road','detail'] as const).map(mode=>[w,phase,mode] as const))))(
    'jardin at %i part %i checks %s',{timeout:60000},async([w,phase,mode],ctx)=>{
        const {composite}=await import('./derapage-composite');
        const dir=mkdtempSync(join(tmpdir(),'jardin-'));
        try {
            const flags=['-o',join(dir,'composite'),'-lEGL','-lGLESv2'];
            const reason=missingGles(dir,flags);
            if(reason) return ctx.skip(reason);
            execFileSync('cc',['tests/derapage-composite.c',...flags],{stdio:['ignore','pipe','pipe']});
            const stations=Array.from({length:24},(_,i)=>4*i+phase);
            if(mode==='road') {
                expect(composite(dir,5,w,stations)).toEqual([]);
                return;
            }
            if(mode==='detail') {
                const report=composite(dir,5,w,stations,mode);
                expect(report.count).toBeGreaterThan(100000);
                expect(report.peak).toBeLessThanOrEqual(2);
                return;
            }
            const report=composite(dir,5,w,stations,mode);
            console.log({w,phase,mode,...report});

            expect(report.mean).toBeLessThanOrEqual(.09);
            expect(report.peak).toBeLessThanOrEqual(.17);
        } finally {
            rmSync(dir,{recursive:true,force:true});
        }
    });
