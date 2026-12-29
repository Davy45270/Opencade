import type {} from '../src/games/derapage/scene';
export interface Measures {
    canvas: { width: number; height: number; cssWidth: number; cssHeight: number };
    renderer: string | undefined;
    edges:number;
    rows: number;
    /** Largest gap between a road edge and the straight line fitted to its neighbouring rows, in CSS px. */
    edgeStep: number;
    /** Robust standard deviation of the luminance (0–255) inside the middle half of the road, between the horizon and the kart. */
    roadDeviation: number;
    /** Share of the 8 × 8 CSS px blocks of the lower half that are not a flat colour. */
    lowerFilled: number;
}

interface Pixels {
    data:Uint8ClampedArray;
    width:number;
    height:number;
    canvas:Measures['canvas'];
    renderer?:string;
}

/** Self-contained for page.evaluate and the offline pixel probes. */
export async function measureGround(source:string|Pixels):Promise<Measures> {
    async function screenshot(png:string):Promise<Pixels> {
        const element = document.querySelector<HTMLCanvasElement>('#game canvas');
        if (!element) throw new Error('canvas');
        const css = element.getBoundingClientRect(), view = window.__DERAPAGE_TEST__?.view() as { renderer?: string } | undefined;
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const work = document.createElement('canvas'); work.width = image.width; work.height = image.height;
        const ctx = work.getContext('2d', { willReadFrequently: true }); if (!ctx) throw new Error('2d');
        ctx.drawImage(image, 0, 0);
        const { data, width, height } = ctx.getImageData(0, 0, work.width, work.height);
        return {data,width,height,canvas:{width:element.width,height:element.height,cssWidth:css.width,cssHeight:css.height},renderer:view?.renderer};
    }
    const {data,width,height,canvas,renderer}=typeof source==='string' ? await screenshot(source) : source;
    const px = width / canvas.cssWidth, unit = height / 640;
    const lum = (x: number, y: number): number => { const i = (y * width + x) * 4; return .299 * (data[i] ?? 0) + .587 * (data[i + 1] ?? 0) + .114 * (data[i + 2] ?? 0); };
    // Violet asphalt up to the white inner line of the red and cream kerb.
    // Black and neutral grey fail even if the whole screen is flat.
    const road = (x: number, y: number): boolean => {
        const i = (y * width + x) * 4, r = data[i] ?? 0, g = data[i + 1] ?? 0, b = data[i + 2] ?? 0;
        return b > r + 20 && b > g + 25 && b >= 60 && r < 145;
    };
    const window9 = Math.round(3 * px);
    const roadAt = (x: number, y: number): boolean => {
        let n = 0; for (let k = -window9; k <= window9; k++) if (road(Math.min(width - 1, Math.max(0, x + k)), y)) n++;
        return n > window9;
    };
    // Rows between the horizon (212) and the top of the player's kart (about 410 in game units).
    const first = Math.round(250 * unit), last = Math.round(395 * unit), centre = Math.round(width / 2);
    const left: number[] = [], right: number[] = [], ys: number[] = [];
    for (let y = first; y <= last; y++) {
        if (!roadAt(centre, y)) continue;
        let l = centre; while (l > 0 && roadAt(l - 1, y)) l--;
        let r = centre; while (r < width - 1 && roadAt(r + 1, y)) r++;
        ys.push(y); left.push(l); right.push(r);
    }
    // Count actual visible borders separately from rows where the road fills the screen.
    const kerb=(x:number,row:number,side:number)=>{
        const y=ys[row] ?? 0;
        for(let k=1;k<=window9;k++) {
            const col=x+side*k;
            if(col<0 || col>=width) break;
            const i=(y*width+col)*4;
            const r=data[i] ?? 0,g=data[i+1] ?? 0,b=data[i+2] ?? 0;
            if(r>185 && (Math.min(g,b)>160 || r>Math.max(g,b)+65)) return true;
        }
        return false;
    };
    const edges = Math.min(left.filter((x,i)=>kerb(x,i,-1)).length,right.filter((x,i)=>kerb(x,i,1)).length);
    let edgeStep = 0;
    const half = Math.round(5 * px);
    for (const edge of [left, right]) for (let i = half; i < ys.length - half; i++) {
        const y0 = ys[i] ?? 0;
        const sample: [number, number][] = [];
        for (let k = i - half; k <= i + half; k++) if (Math.abs((ys[k] ?? 0) - y0) <= half) sample.push([ys[k] ?? 0, edge[k] ?? 0]);
        if (sample.length < half) continue;
        const n = sample.length, my = sample.reduce((s, p) => s + p[0], 0) / n, mx = sample.reduce((s, p) => s + p[1], 0) / n;
        const slope = sample.reduce((s, p) => s + (p[0] - my) * (p[1] - mx), 0) / Math.max(1e-9, sample.reduce((s, p) => s + (p[0] - my) ** 2, 0));
        const edgeX = edge[i] ?? 0, x = edgeX <= 0 || edgeX >= width - 1 ? undefined : edgeX;
        // Distance to the fitted line, measured across it: a smooth edge of any slope stays on it, a staircase does not.
        if (x !== undefined) edgeStep = Math.max(edgeStep, Math.abs(x - (mx + slope * (y0 - my))) / Math.hypot(1, slope) / px);
    }
    const values: number[] = [];
    ys.forEach((y, i) => {
        const l = left[i] ?? 0, r = right[i] ?? 0, quarter = (r - l) / 4;
        for (let x = Math.round(l + quarter); x <= r - quarter; x += 2) values.push(lum(x, y));
    });
    // Robust spread (1.4826 × median absolute deviation): a kart or a sign crossing the road does not count as grain.
    const median = (list: number[]): number => { const sorted = list.slice().sort((x, y) => x - y); return sorted[Math.floor(sorted.length / 2)] ?? 0; };
    const middle = median(values), roadDeviation = 1.4826 * median(values.map(v => Math.abs(v - middle)));
    const block = Math.round(8 * px);
    let blocks = 0, filled = 0;
    for (let y = Math.round(height / 2); y + block <= height; y += block) for (let x = 0; x + block <= width; x += block) {
        let s = 0, s2 = 0, n = 0;
        for (let j = 0; j < block; j++) for (let k = 0; k < block; k++) { const v = lum(x + k, y + j); s += v; s2 += v * v; n++; }
        blocks++; if (Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)) >= 2) filled++;
    }
    return { canvas, renderer, edges,
        rows: ys.length, edgeStep, roadDeviation, lowerFilled: filled / Math.max(1, blocks) };
}
