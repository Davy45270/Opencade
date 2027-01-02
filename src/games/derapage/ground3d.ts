import { groundKey, groundViews } from './verge-mask';
import { autumnBand } from './clairiere-view';
import { dryFeet, mistBand, mistPoint, mistSky } from './brumes-view';
import { museumSky } from './museum';
import { gardenBand } from './jardin-view';
import { inlet, quayMark, registerBank } from './harbour';
import { marshBanks } from './marsh-ground';
import { cliffMark } from './cliff-ground';
import { planting } from './museum-ground';
import { farmyards } from './lavender-ground';
import { lavenderSky } from './lavender';
import { alpineSky, paintStream, plantBanks } from './alpine-view';
import { riverSky } from './rain-view';
import { canyonMark } from './canyon';
import { retireTexture } from './retire-texture';
import { keepMoorings, paintCoast } from './coast';
import { alpineView, tourFragment, riverView } from './tour-ground';
import { PANORAMA_OVERLAP, URBAN_MARGIN, castShadows, layout, type Tour } from './places';
import { yieldToInput, meadowKey, type Palette } from './meadow-atlas';
import type Phaser from 'phaser';
import { circuits } from '../../engines/derapage/circuits';
import { required } from '../../engines/derapage/access';
import { nearest, offRoad, kartFootprint, type Track, type Vec } from '../../engines/derapage/track';
import { CITY_KERB } from './landscape';
import { groundOf } from './horizon-sprites';
import { groundRelief, inTunnel, RELIEF_STRENGTH, TUNNEL_ROAD } from './surface';

/**
 * Ground of the 3D view ("mode 7"): a fragment shader projects every physical pixel below the horizon onto the
 * ground plane. The road edges come from a signed distance field of the track; the materials (asphalt, grass,
 * kerb) are David's drawings repeated in world space with mipmaps, so edges and textures stay continuous and
 * smooth at the screen's own resolution, near the camera as well as far away.
 */

/** Distances are stored on 16 bits over [-RANGE, RANGE] world units. */
export const SDF_RANGE = 40;
/** Largest side of the distance field, in texels; one texel spans the track extent divided by this. */
export const SDF_SIZE = 1024;
/** Top-view kerb: from 0.2 unit inside the road edge, 1.8 units across, one drawing every 9.09 units along. */
export const KERB = { start: -.2, across: 1.8, width: 1.4, along: 384 * 9 / 76 / 5 } as const;
/**
 * World size of one repeat of each material. The asphalt is denser than in the top view (38.4 units there) so the
 * foreground keeps about one drawing pixel per physical pixel; the ground (paving, grass, sand) keeps the top view's
 * own scale, 76.8 units per tile (38.4 for David's grass drawing), so its pattern reads the same in both views.
 */
export const TILE = { road: 4.8, ground: 76.8, grass: 38.4 } as const;

export interface GroundField {
    data: Uint8Array;
    size: number;
    /** World x and y of the first texel's corner, and the world side covered by the texture. */
    x: number; y: number; extent: number;
    /** Repeat of the kerb along the arc length, adjusted so the lap closes on a whole number of repeats. */
    period: number;
    /** Mean half width, to place theme rings measured from the centre line. */
    half: number;
    /**
     * Per-segment marks of the closest segment, a quarter of the field's resolution (both vary only along the lap):
     * red 255 in a tunnel, green the forest relief (128 = flat, 0 lowest, 255 highest).
     */
    mark: Uint8Array; markSize: number;
}

/** Encodes d in [-RANGE, RANGE] on two bytes. The decoding (hi·255 + lo)/65535 is linear, so bilinear filtering stays exact. */
export function encodeDistance(d: number): [number, number] {
    const v = Math.round((Math.max(-SDF_RANGE, Math.min(SDF_RANGE, d)) + SDF_RANGE) / (2 * SDF_RANGE) * 65535);
    return [v >> 8, v & 255];
}
export function decodeDistance(hi: number, lo: number): number {
    return (hi * 256 + lo) / 65535 * 2 * SDF_RANGE - SDF_RANGE;
}

/**
 * Signed distance to the road edge (negative on the road), the union of the joined capsules the top view draws,
 * and the kerb phase along the lap as (cos, sin) so the repeat interpolates across texels without a seam.
 * In a town circuit the second phase byte carries the wall flag instead (no kerb drawing there).
 */
export function groundField(t: Track, size = SDF_SIZE, painted=false,tour?:Tour): GroundField {
    const steps=buildField(t,size,painted,tour);
    let step=steps.next();
    while(!step.done) step=steps.next();
    return step.value;
}

function smoothQuay(offset:number) {
    const t=Math.max(0,Math.min(1,offset/27));
    return t*t*(3-2*t);
}

function* buildField(t:Track,size:number,painted:boolean,tour?:Tour):Generator<void,GroundField> {
    const smoothWidth=tour?.sand || tour?.frost || tour?.canals || tour?.hazards;
    const meanHalf=t.widths.reduce((s,w)=>s+w,0)/t.widths.length/2;
    const xs = t.points.map(p => p.x), ys = t.points.map(p => p.y);
    const margin = SDF_RANGE + Math.max(...t.widths) / 2;
    const x0 = Math.min(...xs) - margin, y0 = Math.min(...ys) - margin;
    const extent = Math.max(Math.max(...xs) + margin - x0, Math.max(...ys) + margin - y0);
    const texel = extent / size;
    const period = t.length / Math.max(1, Math.round(t.length / KERB.along));
    const best = new Float32Array(size * size).fill(SDF_RANGE);
    const along = new Float32Array(size * size);
    const owner = new Int16Array(size * size).fill(-1);
    const n = t.points.length;
    // At an inside bend the closest segment changes abruptly. Parameterize
    // the offset lines between their mitres so the kerb phase stays continuous.
    const turns=tour ? t.points.map((p,i)=>{
        const a=required(t.points[(i+n-1)%n]),b=required(t.points[(i+1)%n]);
        const x=p.x-a.x,y=p.y-a.y,u=b.x-p.x,v=b.y-p.y;
        return (x*v-y*u)/(Math.hypot(x,y)*Math.hypot(u,v)+x*u+y*v);
    }) : undefined;
    for (let i = 0; i < n; i++) {
        if(i%4===0) yield;
        const a = required(t.points[i]), b = required(t.points[(i + 1) % n]);
        const half = smoothWidth ? meanHalf : required(t.widths[i]) / 2, reach = half + SDF_RANGE;
        const dx = b.x - a.x, dy = b.y - a.y, square = dx * dx + dy * dy, length = Math.sqrt(square);
        const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach - x0) / texel)), i1 = Math.min(size - 1, Math.ceil((Math.max(a.x, b.x) + reach - x0) / texel));
        const j0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - reach - y0) / texel)), j1 = Math.min(size - 1, Math.ceil((Math.max(a.y, b.y) + reach - y0) / texel));
        const start = required(t.distances[i]);
        for (let j = j0; j <= j1; j++) {
            const y = y0 + (j + .5) * texel;
            for (let k = i0; k <= i1; k++) {
                const x = x0 + (k + .5) * texel;
                const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / square));
                const rx=x-a.x-dx*u,ry=y-a.y-dy*u;
                const d = Math.sqrt(rx*rx + ry*ry) - half;
                const index = j * size + k;
                if (d >= required(best[index])) continue;
                let fraction=u;
                if(turns && d<(tour?.sand==='jardin' || tour?.sand==='regate' || tour?.sand==='bocage' || tour?.sand==='mountain' || tour?.sand==='vineyard' || tour?.sand==='marsh' || tour?.sand==='ribbon' || tour?.sand==='cliff' || tour?.sand==='museum' || tour?.sand==='lavender' ? 28 : tour?.coast || smoothWidth ? 14 : 3)) {
                    const side=(dx*ry-dy*rx)/length;
                    const first=side*required(turns[i]),last=length-side*required(turns[(i+1)%n]);
                    const projected=((x-a.x)*dx+(y-a.y)*dy)/length;
                    // On the outside of a corner both segments project
                    // onto the same vertex. Split that fan at the bisector
                    // instead of stretching a single row of cobbles over it.
                    if(last>first) {
                        if((u===0 && projected<first) || (u===1 && projected>last)) continue;
                        fraction=Math.max(0,Math.min(1,(projected-first)/(last-first)));
                    }
                }
                best[index]=d;
                owner[index]=i;
                along[index]=start+fraction*length;
            }
        }
    }
    const urban = t.circuit.theme.urban, data = new Uint8Array(size * size * 4);
    for (let index = 0; index < size * size; index++) {
        if(index%32768===0) yield;
        const centre=required(best[index]);
        const wall=required(owner[index]);
        // On variable-width courses choose the closest axis before applying road width. Blend
        // width changes between the two mitres only outside the lane marks.
        let distance=centre,paint=centre;
        if(smoothWidth && wall>=0 && centre<11) {
            const half=required(t.widths[wall])/2;
            distance+=meanHalf-half;
            const start=required(t.distances[wall]);
            const u=(required(along[index])-start)/(required(t.distances[wall+1])-start);
            const prev=required(t.widths[(wall+n-1)%n]),next=required(t.widths[(wall+1)%n]);
            const radius=half/2+(prev*(1-u)+next*u)/4;
            paint+=(meanHalf-radius)*Math.max(0,Math.min(1,(centre+2)/4));
        }
        // The park has all three stripes in a single eight-unit window.
        // Reserve the coarse distance for the outer grass transition.
        // Tours use a coarse distance and a second linear scale around
        // the two groups of painted lines. No byte carries during filtering.
        const [hi, lo] = tour ? [
            Math.round((distance+SDF_RANGE)*255/(2*SDF_RANGE)),
            Math.round(255*Math.max(0,Math.min(1,tour.sand==='beach' ? (paint+7)/10 : tour.sand ? (paint+5.5)/8 : smoothWidth ? (paint+8)/18 : tour.coast ? (distance+11)/13 : (distance+(distance < -7 ? 14 : 4))/6))),
        ] : encodeDistance(distance);
        const phase = required(along[index]) / period * 2 * Math.PI;
        data[index * 4] = hi; data[index * 4 + 1] = lo;
        data[index * 4 + 2] = Math.round((Math.cos(phase) * .5 + .5) * 255);
        data[index * 4 + 3] = urban && !painted ? (wall >= 0 && t.walls[wall] ? 255 : 0) : Math.round((Math.sin(phase) * .5 + .5) * 255);
    }
    yield;
    const markSize = Math.max(1, size >> 2), mark = new Uint8Array(markSize * markSize * 4), relief = groundRelief(t);
    const low=Math.min(...t.heights), range=Math.max(...t.heights)-low;
    const bowls=tour?.sand==='museum' ? [...layout(t,tour)].flatMap(([[,name],foot])=>
        name==='cascade' || name==='jet' ? [{...foot,radius:name==='jet' ? 6 : 8}] : []) : [];
    const headlands=tour?.sand==='cliff' ? [...layout(t,tour)].flatMap(([[,name],foot])=>
        tour.landmarks?.includes(name) ? [foot] : []) : [];
    const materials=tour && t.points.map((_,i)=>tour.places.filter(p=>p.start<=i).pop()?.surface);
    for (let j = 0; j < markSize; j++) for (let k = 0; k < markSize; k++) {
        const segment = owner[Math.min(size - 1, j * 4 + 2) * size + Math.min(size - 1, k * 4 + 2)] ?? -1, index = (j * markSize + k) * 4;
        mark[index] = segment >= 0 && inTunnel(t, segment) ? 255 : 0;
        mark[index + 1] = segment >= 0 && relief ? Math.round((required(relief[segment]) * .5 + .5) * 255) : 128;
        if(tour) {
            const surface=materials?.[segment];
            mark[index+2]=surface==='stone' ? 128 : surface==='wood' ? 255 : 0;
        }
        if(tour?.sand==='jardin' || tour?.sand==='regate' || tour?.sand==='bocage' || tour?.sand==='mountain' || tour?.sand==='marsh' || tour?.sand==='vineyard') {
            const s=required(along[(j*4+2)*size+k*4+2]);
            const phase=s*2*Math.PI*58/t.length;
            // The angle follows the planks. The radius distinguishes
            // the deck, the fenced shoulder and the open bank.
            const bridge=tour.sand==='mountain' && segment>=76 && segment<89;
            const radius=(tour.sand==='mountain' ? bridge : materials?.[segment]==='wood') ? 1 : t.walls[segment] ? .24 : .45;
            mark[index]=(tour.sand==='mountain' ? segment>=67 && segment<71 : tour.sand==='vineyard' ? segment>=12 && segment<16 : segment>=49 && segment<56) ? 0 : 128;
            mark[index+1]=bridge ? 255 : 0;
            if(tour.sand==='jardin') {
                mark[index]=128;
                mark[index+1]=(tour.autumn ? autumnBand : tour.folder==='brumes' ? mistBand : gardenBand)(t,segment,s,x0+(k*4+2)*texel,y0+(j*4+2)*texel,
                    required(best[(j*4+2)*size+k*4+2]));
            }
            if(tour.sand==='regate') {
                // The harbour lies inside the loop. Extend the quay to
                // the middle of the town, even beyond the distance field.
                const a=t.points[segment],b=t.points[(segment+1)%n];
                const x=x0+(k*4+2)*texel,y=y0+(j*4+2)*texel;
                const inland=a && b ? (b.x-a.x)*(y-a.y)>(b.y-a.y)*(x-a.x) : (x/94)**2+(y/51)**2<1;
                mark[index]=128;
                const cove=tour.folder==='spis' && inlet(segment);
                mark[index+1]=tour.folder==='tesselles' ?
                    quayMark(t,segment,s,inland,required(best[(j*4+2)*size+k*4+2])) : inland!==cove ? 255 : 0;
            }
            if(tour.sand==='bocage') {
                mark[index]=128;
                mark[index+1]=segment>=79 ? 64 : segment>=62 ? 255 : segment>=51 ? 160 : 0;
            }
            if(tour.sand==='mountain') {
                // A signed ramp across each abutment keeps the transverse
                // cut straight even where the field spans several planks.
                const end=Math.min(s-required(t.distances[76]),required(t.distances[89])-s);
                const x=x0+(k*4+2)*texel,y=y0+(j*4+2)*texel;
                const shelf=4*Math.sin(x*.31)+2*Math.cos(y*.53);
                const open=Math.min(63-y+shelf,y+8+shelf,-x-56+shelf);
                const gap=required(best[(j*4+2)*size+k*4+2]);
                const edge=gap>3 ? Math.max(end,open) : end;
                mark[index+1]=Math.round(255*Math.max(0,Math.min(1,.5+edge/6)));
            }
            mark[index+2]=tour.sand==='regate' ? (t.walls[segment] ? 0 : 255) : Math.round(127.5*(1+radius*Math.cos(phase)));
            mark[index+3]=Math.round(127.5*(1+radius*Math.sin(phase)));
            continue;
        }
        if(tour?.sand==='ribbon') {
            const s=required(along[(j*4+2)*size+k*4+2]);
            const phase=s*2*Math.PI*9/t.length;
            mark[index]=128;
            mark[index+1]=0;
            if(segment>=46 && segment<=61) {
                const a=required(t.points[segment]),b=required(t.points[segment+1]);
                if((b.x-a.x)*(y0+(j+.5)*extent/markSize-a.y)<(b.y-a.y)*(x0+(k+.5)*extent/markSize-a.x))
                    mark[index+1]=Math.round(255*Math.min(1,(segment-46)/3,(61-segment)/3));
            }
            mark[index+2]=Math.round(127.5*(1+Math.cos(phase)));
            mark[index+3]=Math.round(127.5*(1+Math.sin(phase)));
            continue;
        }
        if(tour?.sand==='cliff') {
            cliffMark(t,headlands,segment,x0+(k+.5)*extent/markSize,y0+(j+.5)*extent/markSize,
                required(along[(j*4+2)*size+k*4+2]),mark,index);
            continue;
        }
        if(tour?.sand==='museum') {
            // One continuous phase for paving and water. Ease the final
            // slabs back to the grid seam. Only the pool interval
            // has nonzero green, even where the inner bank folds over.
            const s=required(along[(j*4+2)*size+k*4+2]);
            const begin=required(t.distances[62]),end=required(t.distances[71]);
            const cycle=s<begin ? s/36 : s<=end ? begin/36+(s-begin)/41 :
                12-(t.length-s)*(12-begin/36-(end-begin)/41)/(t.length-end);
            const phase=2*Math.PI*cycle;
            mark[index]=planting(s*n/t.length,required(best[(j*4+2)*size+k*4+2]));
            mark[index+1]=Math.round(255*Math.max(0,Math.min(1,s-begin,end-s)));
            // The round bowls straddle the ends of the canals. Measure
            // them in the ground plane, independent of the nearest segment.
            for(const bowl of bowls) {
                const x=x0+(k+.5)*extent/markSize-bowl.x,y=y0+(j+.5)*extent/markSize-bowl.y;
                if(x*x+y*y>=(bowl.radius+1)**2) continue;
                mark[index]=Math.round(64*Math.max(0,1+Math.hypot(x,y)-bowl.radius));
                mark[index+1]=255;
            }
            mark[index+2]=Math.round(127.5*(1+Math.cos(phase)));
            mark[index+3]=Math.round(127.5*(1+Math.sin(phase)));
            continue;
        }
        if(tour?.sand==='lavender') {
            if(segment>=0) {
                const p=required(t.points[segment]),q=required(t.points[(segment+1)%n]);
                const x=x0+(k+.5)*extent/markSize-p.x,y=y0+(j+.5)*extent/markSize-p.y;
                const right=(q.x-p.x)*y>(q.y-p.y)*x;
                const district=tour.places.findLastIndex(place=>place.start<=segment);
                const canal=right===(district%2===0) ? required([3,2,2,4,3,2][district]) : 0;
                const sample=(j*4+2)*size+k*4+2;
                const fraction=(required(along[sample])-required(t.distances[segment]))/Math.hypot(q.x-p.x,q.y-p.y);
                const phase=(segment+fraction)*Math.PI/4;
                mark[index+1]=Math.round(255*(district+canal/10)/8);
                mark[index+2]=Math.round(127.5*(1+Math.cos(phase)));
                mark[index+3]=Math.round(127.5*(1+Math.sin(phase)));
            } else mark.fill(128,index+1,index+4);
            continue;
        }
        if(tour?.sand==='canyon') {
            if(segment>=0) {
                const p=required(t.points[segment]),q=required(t.points[(segment+1)%n]);
                const x=x0+(k+.5)*extent/markSize-p.x,y=y0+(j+.5)*extent/markSize-p.y;
                const dx=q.x-p.x,dy=q.y-p.y;
                canyonMark(segment,dx*y-dy*x,segment+(x*dx+y*dy)/(dx*dx+dy*dy),mark,index);
            }
            continue;
        }
        if(tour?.coast) continue; // Shore and rails occupy green and alpha instead.
        if(painted && segment>=0) {
            if(range>0) mark[index+1]=Math.round(255*(required(t.heights[segment])-low)/range);
            if(tour?.sand==='gorges') {
                const city=Math.min((segment-34)/4,(58-segment)/3);
                const desert=Math.min((segment-55)/3,(96-segment)/4);
                mark[index+1]=Math.round(255*Math.max(0,Math.min(1,city)));
                mark[index+2]=Math.round(255*Math.max(0,Math.min(1,desert)));
            }
            if(tour?.sand==='beach') mark[index+1]=segment>=76 ? 255 : 0;
        }
        // Bake large broken patches into the spare alpha channel once.
        // Raw GL upload keeps alpha independent of tunnel and elevation.
        if(painted) {
            const x=(k+.5)*extent/markSize+x0,y=(j+.5)*extent/markSize+y0;
            if(tour?.sand==='rain') {
                // Keep both basins independent of the nearest road joint.
                // The inlets taper under the gallery and the last shop row.
                const east=Math.min(x-15,y+29,42+28*smoothQuay(x-53)-y);
                const west=Math.min(-18-x,y+25,52+23*smoothQuay(-x-43)-y);
                mark[index+1]=Math.round(255*Math.max(0,Math.min(1,Math.max(east,west)/6)));
            }
            const patch=Math.sin(.21*x+Math.sin(.36*y))+Math.cos(.17*y+Math.sin(.47*x))+.23*Math.sin(.84*x+.71*y);
            mark[index+3]=tour && tour.sand!=='gorges' && mark[index+2]===255 ? 0 : Math.round(128+115*Math.tanh(patch*1.5));
        } else mark[index+3]=255;
    }
    if(tour?.autumn || tour?.folder==='brumes') dryFeet(t,tour,mark,markSize,x0,y0,extent/markSize);
    if(tour?.sand==='marsh') marshBanks(t,tour,mark,markSize,x0,y0,extent/markSize);
    if(tour?.sand==='lavender') farmyards(t,tour,mark,markSize,x0,y0,extent/markSize);
    if(tour?.sand==='alpine') {
        paintStream(mark,markSize,x0,y0,extent/markSize);
        plantBanks(t,tour,mark,markSize,x0,y0,extent/markSize);
    }
    if(tour?.coast) paintCoast(t,tour,mark,markSize,x0,y0,extent,owner,best,size);
    else if(tour && tour.sand!=='jardin' && tour.sand!=='regate' && tour.sand!=='bocage' && tour.sand!=='mountain' && tour.sand!=='vineyard' && tour.sand!=='marsh' && tour.sand!=='ribbon' && tour.sand!=='cliff' && tour.sand!=='museum' && tour.sand!=='alpine') {
        // Preserve the actual obstacle positions on small planted banks.
        for(const tree of t.trees) {
            const x=(tree.x-x0)*markSize/extent-.5,y=(tree.y-y0)*markSize/extent-.5;
            // Leave a visible grass rim around the collision disc at any field resolution.
            const radius=(tree.radius+3.8)*markSize/extent;
            for(let j=Math.ceil(y-radius);j<=y+radius;j++) for(let i=Math.ceil(x-radius);i<=x+radius;i++) {
                const k=(j*markSize+i)*4;
                if(mark[k+2]===255 && Math.hypot(i-x,j-y)<radius) mark[k+3]=255;
            }
        }
    }
    // All six park sections use asphalt. Store sand coverage in the free
    // surface channel, after the wooden deck pass. Feather both forks.
    const trail=tour?.sand && t.circuit.shortcut;
    if(trail) {
        const a=required(t.points[trail.from]),b=required(t.points[trail.to]);
        const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
        for(let j=0;j<markSize;j++) for(let i=0;i<markSize;i++) {
            const x=x0+(i+.5)*extent/markSize-a.x,y=y0+(j+.5)*extent/markSize-a.y;
            const along=(x*dx+y*dy)/length;
            const across=(x*dy-y*dx)/length;
            const edge=trail.width/2-Math.abs(across);
            if(edge < -2 || along<=0 || along>=length) continue;
            const rim=.22*Math.sin(1.7*x)+.16*Math.sin(2.4*y);
            const fade=Math.min(1,along/7,(length-along)/7);
            // The park does not shade by elevation. Interpolate a signed
            // coordinate for two shallow wheel tracks in the packed sand.
            const k=4*(j*markSize+i);
            mark[k+1]=Math.round(255*(.5+across/8));
            mark[k+2]=Math.round(255*fade*Math.min(1,Math.max(0,.5+(edge+rim)/1.6)));
        }
    }
    if(tour?.hazards) paintHazards(t,data,size,mark,markSize,x0,y0,extent);
    if(tour?.sand==='regate') registerBank(t,{mark,markSize,x:x0,y:y0,extent});
    return { data, size, x: x0, y: y0, extent, period, half: meanHalf, mark, markSize };
}

/** Polygon on the ground, clipped to the camera's near plane (depth ≥ near), so it never pops at the bottom edge. */
export function clipNear(points: Vec[], depth: (p: Vec) => number, near: number): Vec[] {
    const out: Vec[] = [];
    for (let i = 0; i < points.length; i++) {
        const a = required(points[i]), b = required(points[(i + 1) % points.length]);
        const da = depth(a) - near, db = depth(b) - near;
        if (da >= 0) out.push(a);
        if ((da >= 0) !== (db >= 0)) { const u = da / (da - db); out.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }); }
    }
    return out;
}

/** Theme of the ground: materials, kerb style and rings drawn around the centre line, as in the top view. */
export function groundTheme(t: Track): { kerb: 'drawn' | 'plain' | 'walls'; tint: [number, number, number, number]; kerbColor: number; ring: 'none' | 'grass' | 'cliffs' } {
    const theme = groundOf(t);
    const drawnKerb = theme !== 'urbaine' && theme !== 'quais';
    return {
        kerb: drawnKerb ? 'drawn' : t.circuit.theme.urban ? 'walls' : 'plain',
        tint: theme === 'slalom' ? [0x86 / 255, 0xc1 / 255, 0xe3 / 255, 0x44 / 255] : theme === 'bmx' ? [0x9b / 255, 0x74 / 255, 0x4d / 255, 0xbb / 255] : [0x25 / 255, 0x34 / 255, 0x47 / 255, 0x44 / 255],
        kerbColor: drawnKerb ? 0xf6e5ca : 0xcbbca6,
        ring: theme === 'quais' ? 'grass' : theme === 'falaises' ? 'cliffs' : 'none',
    };
}
export const CITY_KERB_WIDTH = CITY_KERB;

type AtlasCut = Pick<Phaser.Textures.Frame, 'cutX' | 'cutY' | 'cutWidth' | 'cutHeight'> & {
    source: { width: number; height: number };
};
// The river crosses the whole valley, beyond the reach of the road field.
export function bridgeAxis(t:Track,tour:Tour) {
    const i=tour.places.findIndex(place=>place.surface==='wood');
    if(i<0) return [0,0,0,0];
    const a=required(t.points[required(tour.places[i]).start]);
    const b=required(t.points[tour.places[i+1]?.start ?? 0]);
    return [a.x,a.y,b.x-a.x,b.y-a.y];
}

export function meadowMaterials(frame: (name: string) => AtlasCut,tour:boolean|Tour=false) {
    const rect = (name: string) => {
        const f = frame(name), w = f.source.width, h = f.source.height;
        // Phaser uploads images flipped vertically. Start at the top texel centre and walk down in -V.
        // The outer asphalt texel shares chroma with transparent atlas padding.
        const inset = name === 'bitume' ? 1.5 : .5;
        return [(f.cutX + inset) / w, 1 - (f.cutY + inset) / h, (f.cutWidth - 2*inset) / w, (2*inset - f.cutHeight) / h] as const;
    };
    const base={uAsphalt:rect('bitume'),uGrass:rect('herbe'),uStripe:rect('vibreur'),uChecks:rect('ligne'),uBoost:rect('acceleration')};
    if(!tour) return base;
    if(typeof tour!=='boolean' && (tour.sand==='jardin' || tour.sand==='regate' || tour.sand==='bocage' || tour.sand==='mountain' || tour.sand==='vineyard' || tour.sand==='marsh')) return {...base,...(tour.autumn || tour.folder==='brumes' ? {uMeadow:rect('panorama'),uChecks:rect('bordSable')} : {}),uWood:rect('lattes'),uWater:rect('eau'),
        uStone:rect('galets'),uSquare:rect(tour.folder==='spis' || tour.folder==='tesselles' ? 'panorama' : 'or'),uRails:rect('jade'),uChalk:rect('grille')};
    if(typeof tour!=='boolean' && tour.sand==='ribbon') return {...base,uWood:rect('galets'),uWater:rect('eau'),
        uStone:rect('grille'),uSquare:rect('lime'),uRails:rect('foin'),uChalk:rect('grille')};
    if(typeof tour!=='boolean' && (tour.sand==='museum' || tour.sand==='cliff')) return {...base,
        ...(tour.sand==='cliff' ? {uRails:rect('calcaire')} : {}),uWood:rect('galets'),uWater:rect('eau'),
        uStone:rect('grille'),uSquare:rect('dalles'),uChalk:rect('ligne')};
    if(typeof tour!=='boolean' && tour.sand==='lavender') return {...base,uWood:rect('galets'),uWater:rect('eau'),
        uStone:rect('grille'),uChalk:rect('ligne'),uRows:rect('rang'),uWheat:rect('ble'),uPoppies:rect('pavot'),uVines:rect('cep')};
    if(typeof tour!=='boolean' && (tour.sand==='alpine' || tour.sand==='rain')) {
        const water=rect('eau');
        return {...base,uWood:rect('galets'),uWater:water,uStone:rect('grille'),uChalk:rect('ligne')};
    }
    if(typeof tour!=='boolean' && tour.sand==='gorges') return {...base,uWood:rect('bois'),uChalk:rect('craie'),
        uStone:rect('rouge'),uSquare:rect('gravier'),uMeadow:rect('braise')};
    if(typeof tour!=='boolean' && tour.sand==='canyon') return {...base,uWood:rect('bois'),uChalk:rect('craie'),uStone:rect('tablier')};
    if(typeof tour!=='boolean' && tour.sand) return {...base,uWood:rect('bois'),uChalk:rect('craie')};
    if(typeof tour!=='boolean' && tour.hazards) return {...base,uChalk:rect('craie'),
        uLava:rect('lave'),uGap:rect('faille'),uRamp:rect('tremplin'),uDeck:rect('detour')};
    if(typeof tour!=='boolean' && tour.frost) return {...base,uMeadow:rect('traces'),uStone:rect('givre'),uChalk:rect('craie')};
    const coast=typeof tour!=='boolean' && tour.coast;
    const wood=typeof tour==='boolean' || !coast || tour.places.some(p=>p.surface==='wood');
    const uStone=rect('paves'),uWater=rect('eau'),uWood=wood ? rect('bois') : uStone;
    return coast ? {uStone,uWater,uWood,uRails:rect('rails'),uChalk:rect('craie'),...base} :
        {uMeadow:rect('panorama'),uStone,uWood,uWater,uSquare:rect('dalles'),...base};
}

// A pad stores its centre and the forward unit vector divided by its radius.
const padNames=Array.from({length:8},(_,i)=>'uPad'+String(i));
export function padUniforms(t:Track,count=padNames.length) {
    return Object.fromEntries(padNames.slice(0,count).map((name,i)=>{
        const b=t.boosts[i];
        if(!b) return [name,[0,0,0,0]];
        const next=required(t.points[(b.index+1)%t.points.length]);
        const x=next.x-b.x,y=next.y-b.y,d=Math.hypot(x,y)*b.radius;
        return [name,[b.x,b.y,x/d,y/d]];
    }));
}
// Keep at least 70 levels of luma between the two nearby materials.
// Only lift the lighter one. Distant pixels still use the original atlas means.
export function contrastLift(palette:Palette):number[] {
    const luma=([r,g,b]:Palette['herbe'])=>.2126*r+.7152*g+.0722*b;
    const delta=luma(palette.bitume)-luma(palette.herbe);
    const lift=Math.max(0,72-Math.abs(delta))/255;
    const stripe=Math.max(0,34+luma(palette.bitume)-luma(palette.vibreur))/(255-luma(palette.vibreur));
    return delta>0 ? [lift,0,stripe] : [0,lift,stripe];
}
function padFunction(shared=false) {
    const sample=shared ? 'texture2D(uDisk,uBoost.xy+(.5+local*.5)*uBoost.zw).rgb' : 'atlas(uBoost, .5 + local * .5)';
    return `${shared ? 'uniform sampler2D uDisk;\n' : ''}vec3 padColor(vec3 color, vec2 world, vec4 pad) {
    if (dot(pad.zw,pad.zw) == 0.) return color;
    vec2 delta = world - pad.xy;
    vec2 local = vec2(dot(delta,vec2(-pad.w,pad.z)), -dot(delta,pad.zw));
    if (dot(local,local) >= 1.) return color;
    // Retire the rear edge once the disk is behind the driver and outside pickup range.
    float behind = -dot(pad.xy-uCamera.xy,uCamera.zw);
    float fade = smoothstep(0.,.4,(length(pad.xy-uCamera.xy)-1.2)*length(pad.zw)-1.);
    return mix(${sample},color,fade*smoothstep(1.,3.,behind));
}
`;
}
const projection = `    float x = uView.x + outTexCoord.x * uView.y;
    float y = (1. - outTexCoord.y) * (640. - uTop) + uTop;
`;
const skyBranch = `    if (y < uView.z + .5) {
        float t = smoothstep(uLens.w, 96., y);
        gl_FragColor = vec4(mix(uSkyHigh, uSkyTop, t), 1.);
        return;
    }
`;
const plane = `    float depth = uView.w / (y - uView.z);
    float forward = depth - uLens.y, side = (x - 180.) * depth / uLens.x;
    vec2 w = uCamera.xy + vec2(uCamera.z * forward - uCamera.w * side, uCamera.w * forward + uCamera.z * side);
    // World units covered by one physical pixel, the larger of its two axes on the ground.
    float aa = max(depth / uLens.x, depth * depth / uView.w) / uLens.z;
    vec2 uv = (w - uBox.xy) * uBox.z;
`;
function groundFragment(variableSize:boolean):string {
    return `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 outTexCoord;
#ifdef GL_FRAGMENT_PRECISION_HIGH
uniform highp sampler2D uField;
#else
uniform mediump sampler2D uField;
#endif
uniform sampler2D uRoad;
uniform sampler2D uGround;
uniform sampler2D uInner;
uniform sampler2D uKerb;
uniform sampler2D uMark;  // red: tunnel, green: forest relief
uniform vec4 uCamera;   // x, y, cos, sin
uniform float uTop;
uniform vec4 uView;     // left, width, horizon, height × focal
uniform vec4 uLens;     // focal, behind, physical px per world unit, sky fade top
uniform vec4 uBox;      // field x, y, 1 / extent, kerb period
uniform vec4 uKerbStyle;// mode (0 drawn, 1 plain, 2 walls), kerb width, mean half width, ring (0 none, 1 grass, 2 cliffs)
uniform vec4 uTint;
uniform vec3 uKerbColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyHigh;
uniform vec3 uHaze;
uniform vec4 uAsphalt;
uniform vec4 uGrass;
uniform vec4 uStripe;
uniform vec4 uChecks;
uniform vec4 uFinish;
uniform float uSurface;
uniform vec3 uFoliage;
uniform vec3 uLift;
uniform vec3 uRoadMean;
uniform vec3 uStripeMean;
uniform vec4 uBoost;
${padNames.map(name=>'uniform vec4 '+name+';').join('\n')}
${variableSize ? 'uniform float uFieldSize;\n' : ''}uniform vec3 uTiles;    // road, ground, inner ring
const float RANGE = ${SDF_RANGE.toFixed(1)};
const float PI2 = 6.28318530718;
const vec3 TUNNEL = vec3(${[TUNNEL_ROAD >> 16 & 255, TUNNEL_ROAD >> 8 & 255, TUNNEL_ROAD & 255].map(v => (v / 255).toFixed(4)).join(', ')});
const float RELIEF = ${RELIEF_STRENGTH.toFixed(2)};
float cover(float edge, float d, float aa) { return clamp((edge - d) / aa + .5, 0., 1.); }
vec3 atlas(vec4 rect, vec2 local) {
    return texture2D(uRoad, rect.xy + fract(local) * rect.zw).rgb;
}
${padFunction()}// Some GPUs round filtered RG channels independently to bytes. At a carry
// that makes a visible step. Decode the four texels before interpolating.
float distanceAt(vec2 uv) {
    return dot(texture2D(uField,uv).rg,vec2(256.,1.)) / 257. * 2. * RANGE - RANGE;
}
float nearEdge(vec2 uv) {
    ${variableSize ? 'float size = uFieldSize;' : 'const float size = '+SDF_SIZE.toFixed(1)+';'}
    vec2 grid = uv*size-.5, f=fract(grid), p=(floor(grid)+.5)/size;
    vec2 stepX=vec2(1./size,0.), stepY=stepX.yx;
    return mix(mix(distanceAt(p),distanceAt(p+stepX),f.x),
               mix(distanceAt(p+stepY),distanceAt(p+stepX+stepY),f.x),f.y);
}
void main() {
${projection}${skyBranch}${plane}    float d = RANGE, wall = 0.;
    vec2 phase = vec2(1., 0.);
    if (uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1.) {
        vec4 f = texture2D(uField, uv);
        d = dot(f.rg,vec2(256.,1.)) / 257. * 2. * RANGE - RANGE;
        phase = f.ba * 2. - 1.;
        wall = f.a;
    }
    vec4 mark = vec4(0., .5, 0., 1.);
    // Marks hold up to the field's reach; fade them out before its edge so no seam shows on the ground.
    if (uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1.) mark = mix(texture2D(uMark, uv), vec4(0., .5, 0., 1.), smoothstep(RANGE * .5, RANGE * .95, d));
    if (uFinish.z != 0. || uFinish.w != 0.) {
        if (aa < .05 && abs(d-.6) < 1.4) d=nearEdge(uv);
        // A fully opaque road hides the verge. The stripe only contributes
        // inside the filtered kerb, and grass only beyond its inner pixels.
        float roadCover = cover(0., d, aa*1.5);
        float stripeCover = cover(1.4, d, aa);
        vec3 grass = vec3(0.), stripe = vec3(0.), asphalt = vec3(0.);
        if (stripeCover < 1. && roadCover < 1.) {
            grass = atlas(uGrass, w / 2.4) + uLift.y;
            grass = mix(grass, uHaze, smoothstep(.035, .45, aa));
            grass *= 1. + (mark.g * 2. - 1.) * RELIEF;
            grass *= 1. + .14 * (mark.a - 1.) * smoothstep(1.6, 4., d);

            grass += uFoliage * (.25 + .75 * smoothstep(.18, .86, mark.a)) * smoothstep(1., 4., d);

            // Beyond the paving, water along the quays and foam at the foot of the cliffs.
            float coast = d + uKerbStyle.z;
            if (uKerbStyle.w > .5) {
                float shore = uKerbStyle.w > 1.5 ? 37.4 : 26.;
                vec3 water = vec3(.12,.49,.69) * (.93 + .07 * sin(w.x * 2. + sin(w.y * 5.)));
                grass = mix(water, mix(vec3(.82,.96,1.),grass,cover(shore-.8,coast+(mark.a-1.)*3.,aa)),cover(shore,coast+(mark.a-1.)*3.,aa));
            }
            // Frost glints and dark earth flecks belong outside the racing line.
            if (uSurface > 0.) {
                float fleck=smoothstep(.88,1.,sin(w.x*4.+sin(w.y*7.))*cos(w.y*9.));
                grass=mix(grass,uSurface>1.5 ? vec3(.38,.17,.09) : vec3(.57,.84,1.),fleck*.55);
            }
        }
        if (stripeCover > 0. && roadCover < 1.) {
            float v = atan(phase.y, phase.x) / PI2;
            stripe = atlas(uStripe, vec2(clamp(d / 1.4, 0., .9999), v));
            // Eight stripes per tile. Fade subpixel stripes and grain to their painted means.
            stripe = mix(mix(stripe,vec3(1.),uLift.z), uStripeMean, smoothstep(.3, 1., aa * 8. / uBox.w));
        }
        if (roadCover > 0.) {
            asphalt = atlas(uAsphalt, w / 2.) + uLift.x;
            asphalt = mix(asphalt, uRoadMean, smoothstep(.035, .45, aa));
            asphalt = mix(asphalt, TUNNEL * (.6 + .8 * dot(asphalt,vec3(.3,.59,.11))), .85 * mark.r);
            // The narrow white line stays inside the physical road edge.
            asphalt = mix(vec3(1., .967, .92), asphalt, cover(-.20, d, aa*1.5));
        }
        vec3 color = mix(mix(grass, stripe, stripeCover), asphalt, roadCover);
        ${padNames.map(name=>'color = padColor(color,w,'+name+');').join('\n        ')}
        vec2 axis = normalize(uFinish.zw), offset = w - uFinish.xy;
        float along = dot(offset, axis), across = dot(offset, vec2(-axis.y, axis.x));
        float edge=max(abs(across)-1.,max(-along,along-length(uFinish.zw)));
        if (edge < aa*.5) {
            // Crossfade the eight painted rows into two wide rows. Filter each
            // wide edge over one pixel and lose contrast only at subpixel sizes.
            vec2 tile=vec2(along,across+1.)/2.;
            vec2 wave=1.-4.*abs(fract(tile+.25)-.5);
            vec2 bands=clamp(wave/aa,-1.,1.);
            vec3 wide=mix(vec3(.12,.07,.20),vec3(1.,.96,.86),.5-.5*bands.x*bands.y);
            vec3 checks=mix(wide,atlas(uChecks,tile),smoothstep(2.,5.,.25/aa));
            color=mix(color,checks,cover(0.,edge,aa)*min(1.,2./aa));
        }
        // Beyond the visible track a pixel can cover the entire distance field.
        // Settle on the grass colour before the kerb filter spreads across the horizon.
        gl_FragColor = vec4(mix(color, uHaze, smoothstep(180., 300., depth)), 1.);
        return;
    }
    vec3 ground = texture2D(uGround, w / uTiles.y).rgb;
    // Forest relief: the ground lightens on the heights and darkens in the hollows; the road keeps its own tint.
    ground *= 1. + (mark.g * 2. - 1.) * RELIEF;
    if (uKerbStyle.w > .5) {
        // Rings measured from the centre line: a grass band on the quays, beach and foam round the cliffs.
        float c = d + uKerbStyle.z;
        vec3 inner = texture2D(uInner, w / uTiles.z).rgb;
        if (uKerbStyle.w < 1.5) ground = mix(ground, inner, cover(26., c, aa));
        else {
            ground = mix(ground, vec3(.725, 1., 1.), cover(37.4, c, aa));
            ground = mix(ground, vec3(.965, .863, .62), cover(36.6, c, aa));
            ground = mix(ground, inner, cover(31., c, aa));
        }
    }
    vec3 road = texture2D(uRoad, w / uTiles.x).rgb;
    road = mix(road, uTint.rgb, uTint.a);
    // Tunnel: dark asphalt, its grain kept.
    road = mix(road, TUNNEL * (.6 + .8 * dot(road, vec3(.3, .59, .11))), .85 * mark.r);
    float grain = dot(road, vec3(.3, .59, .11)) / max(.05, dot(mix(vec3(.5), uTint.rgb, uTint.a), vec3(.3, .59, .11)));
    vec3 kerb;
    if (uKerbStyle.x < .5) {
        float v = atan(phase.y, phase.x) / PI2;
        kerb = texture2D(uKerb, vec2((d + .2) / 1.8, fract(v))).rgb;
        // Far away a stripe is thinner than a pixel: show its mean colour instead of a flicker.
        kerb = mix(kerb, vec3(.86, .5, .48), smoothstep(.1, .4, aa / uBox.w));
    } else kerb = uKerbColor * clamp(grain, .8, 1.2);
    vec3 color = mix(ground, kerb, cover(uKerbStyle.y, d, aa));
    if (uKerbStyle.x > 1.5) {
        // Town: rails over the kerb where the segment has walls, as in the top view.
        float rail = smoothstep(.4, .6, wall);
        color = mix(color, vec3(.745, .773, .792) * clamp(grain, .85, 1.15), rail * cover(1.8, d, aa) * (1. - cover(0., d, aa)));
        color = mix(color, vec3(.945, .961, .973), rail * cover(2.13, d, aa) * (1. - cover(1.47, d, aa)));
    }
    color = mix(color, road, cover(0., d, aa));
    // Haze towards the horizon.
    color = mix(color, uHaze, smoothstep(60., 600., depth) * .55);
    gl_FragColor = vec4(color, 1.);
}`;

}
export const GROUND_FRAGMENT=groundFragment(false);

// The first vector gives the entry centre and unit normal. The second
// stores half width, length, road half width and signed lateral offset.
// The two clip slopes describe the bisectors at the segment ends.
// Lava is active only where the nearest section owns the sample.
export function hazardZones(t:Track) {
    return (['lava','ramp','gap'] as const).flatMap(kind=>{
        const indices=kind==='ramp' ? t.circuit.jumps : t.circuit[kind] ?? [];
        return indices.map(index=>{
            const f=kartFootprint(t,index,kind);
            const length=Math.hypot(f.b.x-f.a.x,f.b.y-f.a.y);
            function slope(side:number) {
                const b=kartFootprint(t,(index+side+t.points.length)%t.points.length,'ramp');
                return (f.ny*b.nx-f.nx*b.ny)/(1+f.nx*b.nx+f.ny*b.ny);
            }
            const road=required(t.widths[index])/2;
            const p=required(t.points[index]);
            const shift=(f.a.x-p.x)*f.nx+(f.a.y-p.y)*f.ny;
            return {kind,axis:[f.a.x,f.a.y,f.nx,f.ny],size:[f.half,length,road,shift],clip:[slope(-1),slope(1),0,0]};
        });
    });
}

// The fine green channel already supplies road distance on this course.
// Red codes 0..64 are below any physical road distance. Store the lava
// edge at code 32 (64 codes per unit) inside a half-unit halo. Use the spare
// mark channels for affine tile coordinates and a broad launch/pad mask.
// Extend coordinates beyond the edges so filtering never samples a neighbour.
function paintHazards(t:Track,data:Uint8Array,size:number,mark:Uint8Array,n:number,x0:number,y0:number,extent:number) {
    for(let i=3;i<mark.length;i+=4) mark[i]=0;
    function visit(res:number,x:number,y:number,r:number,draw:(k:number,dx:number,dy:number)=>void) {
        const step=extent/res;
        const col=(x-x0)/step-.5,row=(y-y0)/step-.5;
        for(let j=Math.max(0,Math.ceil(row-r/step));j<=Math.min(res-1,row+r/step);j++) {
            for(let i=Math.max(0,Math.ceil(col-r/step));i<=Math.min(res-1,col+r/step);i++) {
                draw(4*(j*res+i),(i-col)*step,(j-row)*step);
            }
        }
    }
    const byte=(u:number)=>Math.round(255*Math.max(0,Math.min(1,u)));
    for(const {kind,axis:[x=0,y=0,nx=0,ny=0],size:[half=0,length=0,road=0,shift=0],clip:[a=0,b=0]} of hazardZones(t)) {
        const margin=1.5*extent/n;
        if(kind!=='lava') {
            visit(n,x,y,road+length+margin,k=>{mark[k+3]=255;});
            continue;
        }
        visit(size,x,y,half+length+1,(k,dx,dy)=>{
            const u=dx*nx+dy*ny,v=dx*ny-dy*nx;
            const d=Math.min(half-Math.abs(u),v,length-v,v-(u+shift)*a,length-v+(u+shift)*b);
            if(d>-.5) data[k]=Math.min(required(data[k]),Math.round(32-64*Math.min(.5,d)));
        });
        visit(n,x,y,half+length+margin,(k,dx,dy)=>{
            const u=dx*nx+dy*ny,v=dx*ny-dy*nx;
            if(Math.abs(u)>half+margin || v < -margin || v>length+margin) return;
            mark[k+1]=byte(.5+u/(6*half));
            mark[k+2]=byte(.5+(.5-v/length)/3);
        });
    }
    for(const [i,pad] of t.boosts.entries()) {
        visit(n,pad.x,pad.y,pad.radius+2*extent/n,k=>{
            mark[k+2]=i*32;
            mark[k+3]=128;
        });
    }
}

export function hazardUniforms(t:Track) {
    const uniforms:Record<string,number[]>={};
    for(const [i,z] of hazardZones(t).entries()) {
        if(z.kind==='lava') continue;
        uniforms['uAxis'+String(i)]=z.axis;
        uniforms['uSize'+String(i)]=z.size;
    }
    return uniforms;
}

export function tourShader(boosts:number,coast=false,frost=false,canals=false,zones:ReturnType<typeof hazardZones>=[],park:boolean|Tour['sand']=false,sunset:boolean|'tesselles'|'brumes'|'clairiere'=false):string {
    return tourFragment(padNames.slice(0,boosts),padFunction(true),projection+plane,SDF_RANGE,RELIEF_STRENGTH,coast,frost,canals,zones,park,sunset);
}

type Wrapper = { update(source: unknown, width: number, height: number, flipY: boolean, wrapS: number, wrapT: number, minFilter: number, magFilter: number, format: number): void; flipY: boolean; format: number; pma: boolean };
const glOf = (scene: Phaser.Scene): WebGLRenderingContext | undefined => ((scene.sys as Phaser.Scenes.Systems | undefined)?.renderer as { gl?: WebGLRenderingContext } | undefined)?.gl;
export function groundShaderAvailable(scene: Phaser.Scene): boolean {
    return Boolean(glOf(scene)) && typeof (scene.add as { shader?: unknown }).shader === 'function';
}
const rgb = (color: number): [number, number, number] => [(color >> 16 & 255) / 255, (color >> 8 & 255) / 255, (color & 255) / 255];

/** Power-of-two copy of a drawing, repeated and mipmapped on the GPU. */
function tile(scene: Phaser.Scene, key: string, source: CanvasImageSource & { width: number; height: number }, width: number, height: number, mipmaps: boolean): void {
    if (scene.textures.exists(key)) return;
    const texture = scene.textures.createCanvas(key, width, height);
    if (!texture) return;
    texture.context.imageSmoothingQuality = 'high';
    texture.context.drawImage(source, 0, 0, width, height);
    texture.refresh();
    const gl = glOf(scene), wrapper = texture.source[0]?.glTexture as Wrapper | undefined;
    if (gl && wrapper) wrapper.update(texture.canvas, width, height, wrapper.flipY, gl.REPEAT, gl.REPEAT, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, gl.LINEAR, wrapper.format);
}

export interface GroundMaterials { road: HTMLImageElement | HTMLCanvasElement; ground: HTMLCanvasElement; inner: HTMLImageElement | HTMLCanvasElement; kerb?: HTMLImageElement }

/** The ground shader and its textures, owned by the scene; one field per track, materials per theme. */
export class Ground3d {
    // Build the CPU field alongside the page requests. The synchronous
    // renderer consumes it once, after all pages and shadows are available.
    private prepared?:{track:Track;tour:Tour;field:GroundField};
    async prepare(track:Track,tour:Tour,signal:AbortSignal):Promise<void> {
        const steps=buildField(track,SDF_SIZE,true,tour);
        let start=performance.now();
        while(!signal.aborted) {
            const step=steps.next();
            if(step.done) {
                this.prepared={track,tour,field:step.value};
                return;
            }
            if(performance.now()-start>=6) {
                await yieldToInput();
                start=performance.now();
            }
        }
    }
    private shader?: Phaser.GameObjects.Shader;
    // Phaser keeps each quad's vertex buffer and VAO even after Shader.destroy().
    private readonly programs=new Map<string,Phaser.GameObjects.Shader>();
    private programKey(t:Track,tour?:Tour):string {
        if(!tour) return this.field && this.field.size<SDF_SIZE ? 'derapage-ground-compact' : 'derapage-ground';
        if(tour.hazards) {
            const {lava,jumps,gap}=t.circuit;
            return 'derapage-hazards-'+[lava?.length ?? 0,jumps.length,gap?.length ?? 0,t.boosts.length].join('-');
        }
        const prefix=tour.sand==='jardin' || tour.sand==='regate' ? 'derapage-'+tour.folder+'-' : tour.sand==='bocage' ? 'derapage-bocage-' : tour.sand==='mountain' ? 'derapage-mountain-' : tour.sand==='vineyard' ? 'derapage-vineyard-' : tour.sand==='marsh' ? 'derapage-marsh-' : tour.sand==='ribbon' ? 'derapage-ribbon-' : tour.sand==='cliff' ? 'derapage-cliff-' : tour.sand==='museum' ? 'derapage-museum-' : tour.sand==='lavender' ? 'derapage-lavender-' : tour.sand==='alpine' ? 'derapage-alpine-' : tour.sand==='rain' ? 'derapage-rain-' : tour.sand==='gorges' ? 'derapage-gorges-' : tour.sand==='canyon' ? 'derapage-canyon-' : tour.sand==='fair' ? 'derapage-fair-' : tour.sand==='beach' ? 'derapage-arches-' : tour.sand ? 'derapage-park-' : tour.canals ? 'derapage-canals-' : tour.frost ? 'derapage-frost-' : tour.coast ? 'derapage-coast-' : 'derapage-tour-';
        return prefix+String(t.boosts.length);
    }
    private track?: Track;
    private field?: GroundField;
    private theme?: string;
    private fieldPainted=false;
    private shadows?:Record<string,string>;
    private tour?:Tour;
    private readonly fieldKey = groundKey;
    private readonly markKey = 'derapage-ground-mark';
    private uniforms: Record<string, number | number[]> = {};
    private anisotropic = new WeakSet<WebGLTexture>();
    constructor(private readonly scene: Phaser.Scene) {}
    /** Bytes held on the GPU by the field and the materials, mipmaps included. */
    memory(): number {
        const field = this.field ? (this.field.size * this.field.size + this.field.markSize * this.field.markSize) * 4 : 0;
        if(this.fieldPainted || !this.theme) return field;
        return field + Math.round((512 * 512 * 2 + 1024 * 1024 + 128 * 512) * 4 * 4 / 3);
    }
    ready(t: Track, materials: GroundMaterials | undefined | Palette,tour?:Tour,shadows?:Record<string,string>,atlasBytes=0): boolean {
        if (!materials) return false;
        const scene = this.scene, painted='bitume' in materials, theme = painted ? 'meadow' : groundOf(t);
        const sameTour=this.tour===tour;
        const changed=this.theme!==theme || this.track!==t || !sameTour;
        if(changed) this.hide();
        if(!this.track || !sameTour || (tour && this.track.boosts.length!==t.boosts.length)) {
            this.uniforms={};
        }
        this.tour=tour;
        if (this.theme !== theme || (painted && changed)) {
            for (const name of ['road', 'ground', 'inner', 'kerb']) retireTexture(scene.textures,`derapage-ground-${name}`);
            if(painted) {
                const texture=scene.textures.get(meadowKey('piste'));
                // Only tours without a dedicated acceleration tile use the shared disk.
                const disk=tour && tour.folder!=='pres' && !tour.sand && !tour.hazards ? scene.textures.get(meadowKey('disque')) : texture;
                const frames=meadowMaterials(name => (name==='acceleration' ? disk : texture).get(name),tour);
                const tiles=tour?.hazards;
                const means=tour?.sand==='jardin' || tour?.sand==='regate' || tour?.sand==='bocage' || tour?.sand==='mountain' || tour?.sand==='vineyard' ? {bitume:[52,57,73],vibreur:[220,132,86]} : tour?.sand==='marsh' ? {bitume:[34,43,59],vibreur:[220,132,86]} : tour?.sand==='ribbon' ? {bitume:[52,57,73],vibreur:[220,132,86]} : tour?.sand==='cliff' ? {bitume:[59,60,74],vibreur:[220,132,86]} : tour?.sand==='museum' ? {bitume:[52,57,73],vibreur:[133,139,159]} : tour?.sand==='lavender' ? {bitume:[43,48,62],vibreur:[217,132,90]} : tour?.sand==='rain' ? {bitume:[43,48,74],vibreur:[156,140,165]} : tour?.sand==='gorges' || tour?.sand==='canyon' ? {bitume:[65,54,69],vibreur:[221,113,80]} : tour?.sand==='fair' ? {bitume:[40,49,73],vibreur:[224,103,103]} : tour?.sand==='beach' ? {bitume:[54,53,71],vibreur:[226,113,77]} : tour?.sand ? {bitume:[91,71,80],vibreur:[229,121,94]} : materials;
                Object.assign(this.uniforms,frames,padUniforms(t,tour ? t.boosts.length : undefined),{
                    ...(tiles ? {...hazardUniforms(t),uRockMean:tiles.rock.map(v=>v/255),uLavaMean:tiles.lava.map(v=>v/255)} : tour && !tour.coast ? {uBridge:bridgeAxis(t,tour)} : {}),
                    uLift:tiles || tour?.sand ? [0,0,0] : contrastLift(materials),uRoadMean:(tiles?.asphalt ?? means.bitume).map(v=>v/255),uStripeMean:(tiles?.stripe ?? means.vibreur).map(v=>v/255),
                });
            } else {
                tile(scene, 'derapage-ground-road', materials.road, 512, 512, true);
                tile(scene, 'derapage-ground-ground', materials.ground, 1024, 1024, true);
                tile(scene, 'derapage-ground-inner', materials.inner, 512, 512, true);
                if (materials.kerb) tile(scene, 'derapage-ground-kerb', materials.kerb, 128, 512, false);
                else tile(scene, 'derapage-ground-kerb', materials.ground, 128, 512, false);
            }
            this.theme = theme;
        }
        // A restart creates a new Track and rolls new tree positions.
        // Reuse the two GPU fields only if all their geometry still matches.
        const last=this.track;
        if(sameTour && changed && painted && last?.circuit===t.circuit && this.field &&
            this.shadows===shadows && (!tour || (last.trees.length===t.trees.length && t.trees.every((tree,i)=>
                last.trees[i]?.x===tree.x && last.trees[i].y===tree.y && last.trees[i].radius===tree.radius))) &&
            t.points.every((p,i)=>
                last.points[i]?.x===p.x && last.points[i].y===p.y && last.widths[i]===t.widths[i] &&
                last.heights[i]===t.heights[i] && last.distances[i]===t.distances[i]) && last.length===t.length &&
            this.fieldPainted) {
            keepMoorings(last,t);
            if(tour?.sand==='regate') registerBank(t,this.field);
            this.track=t;
            return true;
        }
        if (changed) {
            // Older kits include a separate panorama and variety atlas.
            // A 4x4 block of the field plus one mark costs 17 RGBA texels.
            const size=tour ? SDF_SIZE : Math.min(SDF_SIZE,4*Math.floor(Math.sqrt((74_000_000-atlasBytes)/68)));
            const prepared=this.prepared;
            this.prepared=undefined;
            const field=painted && prepared?.track===t && prepared.tour===tour ?
                prepared.field : groundField(t,size,painted,tour);
            if(tour && shadows) castShadows(t,tour,shadows,field);
            for(const program of this.programs.values()) program.setTextures([]);
            // Keep the source and wrapper for a new seed, including context restore.
            const gl=glOf(scene);
            const upload=(key:string,data:Uint8Array,size:number,previous?:Uint8Array)=>{
                const reuse=previous && scene.textures.exists(key);
                const pixels=reuse ? previous : data;
                if(reuse) pixels.set(data);
                const texture=reuse ? scene.textures.get(key) : scene.textures.addUint8Array(key,pixels,size,size);
                const wrapper=texture?.source[0]?.glTexture as Wrapper | undefined;
                if(gl && wrapper) {
                    wrapper.pma=false;
                    wrapper.update(pixels,size,size,false,gl.CLAMP_TO_EDGE,gl.CLAMP_TO_EDGE,gl.LINEAR,gl.LINEAR,wrapper.format);
                }
                return pixels;
            };
            field.data=upload(this.fieldKey,field.data,field.size,this.field?.data);
            field.mark=upload(this.markKey,field.mark,field.markSize,this.field?.mark);
            this.shadows=shadows;
            this.track = t; this.field = field; this.fieldPainted=painted;
            this.shader=this.programs.get(this.programKey(t,tour));
            this.shader?.setTextures([this.fieldKey]);
        }
        return true;
    }
    draw(t: Track, camera: Vec & { angle: number; shift?:number }, view: { left: number; width: number; horizon: number; heightFocal: number; focal: number; behind: number; zoom: number; skyFade: number; kartHalf?:number;frame?:number }, sky: { top: number; high: number; haze: number }): void {
        const field = required(this.field), style = groundTheme(t);
        if (!this.shader) {
            this.shader = this.scene.add.shader({
                name: this.programKey(t,this.tour),
                fragmentSource: this.tour ? tourShader(t.boosts.length,Boolean(this.tour.coast),this.tour.frost,this.tour.canals,this.tour.hazards ? hazardZones(t) : undefined,this.tour.sand,this.tour.autumn ? 'clairiere' : this.tour.folder==='brumes' ? 'brumes' : this.tour.folder==='tesselles' ? 'tesselles' : this.tour.folder==='spis') : field.size<SDF_SIZE ? groundFragment(true) : GROUND_FRAGMENT,
                setupUniforms: (set: (name: string, value: unknown) => void) => {
                    const atlas=this.theme==='meadow';
                    set('uField', 0); set('uRoad', 1); set('uMark', 5);
                    if(this.tour && !this.tour.hazards && t.boosts.length) set('uDisk',this.tour.folder==='pres' || this.tour.sand ? 1 : 2);
                    if(!this.tour) {
                        set('uGround', atlas ? 1 : 2); set('uInner', atlas ? 1 : 3); set('uKerb', atlas ? 1 : 4);
                    }
                    this.bindMaterials();
                    for (const [name, value] of Object.entries(this.uniforms)) set(name, value);
                },
            }, 0, 0, 360, 640, [this.fieldKey]);
            this.programs.set(this.programKey(t,this.tour),this.shader);
            this.shader.setOrigin(0, 0).setDepth(.5);
        }
        // The panorama already covers the sky. Leave one unit of overlap.
        const top=this.tour?.autumn || this.tour?.folder==='brumes' ? view.horizon+1 : this.tour ? view.horizon+PANORAMA_OVERLAP-1 : this.theme==='meadow' ? view.horizon-1 : 0;
        if(this.tour) {
            const bridge=this.uniforms.uBridge;
            if(this.tour.sand==='jardin' || this.tour.sand==='regate' || this.tour.sand==='bocage' || this.tour.sand==='mountain' || this.tour.sand==='vineyard' || this.tour.sand==='marsh' || this.tour.sand==='ribbon' || this.tour.sand==='museum' || this.tour.sand==='cliff') {
                const {uDrift,uPixel,uRotation}=alpineView(t,camera,view,field.period);
                Object.assign(this.uniforms,{uDrift,uPixel,uRotation});
                if(this.tour.autumn || this.tour.folder==='brumes') {
                    const {span,tall}=mistSky(view.width,view.zoom);
                    const point=mistPoint(t,nearest(t,camera).along);
                    this.uniforms.uRiver=[camera.angle/(2*Math.PI)+(this.tour.autumn ? .279 : .671),1/span,1/tall,this.tour.autumn ? 0 : Math.max(0,1-.84*Math.abs(point-77))];
                }
                if(this.tour.folder==='spis' || this.tour.folder==='tesselles') {
                    const {span,tall}=museumSky(view.width,view.zoom);
                    const slope=Math.max(1/span,Math.atan(view.width/(2*view.focal))/(Math.PI*view.width));
                    this.uniforms.uRiver=[camera.angle/(2*Math.PI)+.41,Math.min(.77,1-97/tall),slope,1/tall];
                }
            }
            else if(this.tour.sand==='lavender') {
                const {bottom}=lavenderSky(view.width,view.zoom);
                const {uDrift,uPixel,uFadeA,uRotation}=alpineView(t,camera,view,field.period);
                Object.assign(this.uniforms,{uDrift,uPixel,uFadeA,uRotation});
                this.uniforms.uRiver=[0,0,bottom-74,bottom-2];
            }
            else if(this.tour.sand==='alpine') {
                const {lip}=alpineSky(t,nearest(t,camera).along,view.width,view.zoom);
                Object.assign(this.uniforms,alpineView(t,camera,view,field.period));
                this.uniforms.uRiver=[0,lip-45,lip-2,0];
            }
            else if(this.tour.sand==='rain') {
                const {start,end}=riverSky(view.width,view.zoom);
                this.uniforms.uRiver=[view.width*view.zoom/760,camera.angle*2/Math.PI,start,end];
            } else if(Array.isArray(bridge)) this.uniforms.uRiver=riverView(bridge,camera);
        }
        const {a,b}=t.finishLine;
        const margin=t.circuit.theme.urban ? URBAN_MARGIN : this.tour?.border?.margin;
        const kerbEnd=margin!==undefined ? margin+(view.kartHalf ?? 2) : 1.4;
        // Beyond an open rail, extend the shoulder locally under the kart
        // through recovery. Distant lips must stay put during the excursion.
        const ring=(this.tour?.sand==='canyon' || this.tour?.sand==='marsh') ? offRoad(t,camera)+(view.kartHalf ?? 2)+2 :
            style.ring === 'grass' ? 1 : style.ring === 'cliffs' ? 2 : 0;
        Object.assign(this.uniforms, {
            ...(!this.tour ? {
                ...(field.size<SDF_SIZE ? {uFieldSize:field.size} : {}),
                uFoliage:view.width<=640 ? [0,0,0] : t.circuit.name===circuits[19]?.name ? [.18,.09,.025] :
                    t.circuit.name===circuits[25]?.name ? [-.078,-.012,-.32] : [0,0,0],
                uSurface:t.circuit.snow.length ? 1 : t.circuit.family==='bmx' ? 2 : 0,
                uTint: style.tint, uKerbColor: rgb(style.kerbColor), uSkyTop: rgb(sky.top), uSkyHigh: rgb(sky.high), uHaze: rgb(sky.haze),
                uTiles: [TILE.road, TILE.ground, style.ring === 'grass' ? TILE.grass : TILE.ground],
            } : {}),
            uTop:top,
            uFinish:this.theme==='meadow' ? [a.x,a.y,b.x-a.x,b.y-a.y] : [0,0,0,0],
            uCamera: [camera.x, camera.y, Math.cos(camera.angle), Math.sin(camera.angle)],
            uView: [view.left-(camera.shift ?? 0), view.width, view.horizon, view.heightFocal],
            uLens: [view.focal, view.behind, view.zoom, view.skyFade],
            uBox: [field.x, field.y, 1 / field.extent, field.period],
            uKerbStyle: [style.kerb === 'drawn' ? 0 : style.kerb === 'plain' ? 1 : 2, this.tour?.coast || this.tour?.border?.margin ? kerbEnd : style.kerb === 'drawn' ? KERB.width : CITY_KERB, field.half, ring],
        });
        if(this.tour?.autumn) groundViews.set(this.scene,this.uniforms);
        this.shader.setPosition(view.left, top).setSize(view.width, 640-top).setDisplaySize(view.width, 640-top).setVisible(true);
    }
    /**
     * The shell limits Phaser to one texture unit per batch (maxTextures: 1), so Phaser binds only the field, on unit 0.
     * The materials go on units 1 to 4 and the tunnel and relief marks on unit 5, which Phaser never uses; the active unit Phaser has cached is restored.
     */
    private bindMaterials(): void {
        const gl = glOf(this.scene);
        if (!gl) return;
        if(this.theme==='meadow') {
            // Phaser binds only unit zero. Avoid a synchronous GL state query
            // and three redundant bindings of the same road atlas.
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D,this.scene.textures.get(meadowKey('piste')).source[0]?.glTexture?.webGLTexture ?? null);
            if(this.tour && this.tour.folder!=='pres' && !this.tour.sand && !this.tour.hazards && this.track?.boosts.length) {
                gl.activeTexture(gl.TEXTURE2);
                gl.bindTexture(gl.TEXTURE_2D,this.scene.textures.get(meadowKey('disque')).source[0]?.glTexture?.webGLTexture ?? null);
            }
            gl.activeTexture(gl.TEXTURE5);
            gl.bindTexture(gl.TEXTURE_2D,this.scene.textures.get(this.markKey).source[0]?.glTexture?.webGLTexture ?? null);
            gl.activeTexture(gl.TEXTURE0);
            return;
        }
        const active = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
        const anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
        ['road', 'ground', 'inner', 'kerb', 'mark'].forEach((name, i) => {
            const wrapper = this.scene.textures.get(`derapage-ground-${name}`).source[0]?.glTexture as { webGLTexture?: WebGLTexture | null } | undefined;
            const texture = wrapper?.webGLTexture ?? null;
            gl.activeTexture(gl.TEXTURE1 + i);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            // The ground is seen at a grazing angle: anisotropic filtering keeps the far paving and grass sharp, without trails.
            if (texture && name !== 'mark' && anisotropic && !this.anisotropic.has(texture)) {
                this.anisotropic.add(texture);
                gl.texParameterf(gl.TEXTURE_2D, anisotropic.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
            }
        });
        gl.activeTexture(active);
    }
    hide(): void { this.shader?.setVisible(false); }
    release():void {
        this.prepared=undefined;
        this.hide();
        for(const shader of this.programs.values()) shader.setTextures([]);
        this.shader=undefined;
        this.track=undefined;
        this.theme=undefined;
        if(this.tour?.autumn) groundViews.delete(this.scene);
        this.tour=undefined;
        this.shadows=undefined;
        this.uniforms={};
        const field=this.field;
        this.field=undefined;
        retireTexture(this.scene.textures,this.fieldKey,field?.data.byteLength);
        retireTexture(this.scene.textures,this.markKey,field?.mark.byteLength);
        for(const name of ['road','ground','inner','kerb']) retireTexture(this.scene.textures,`derapage-ground-${name}`);
    }
    destroy(): void {
        this.release();
        for(const shader of this.programs.values()) shader.destroy();
        this.programs.clear();
    }
}
