import type Phaser from 'phaser';
import { required } from '../../engines/derapage/access';
import type { Track, Vec } from '../../engines/derapage/track';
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
export function groundField(t: Track, size = SDF_SIZE): GroundField {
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
    for (let i = 0; i < n; i++) {
        const a = required(t.points[i]), b = required(t.points[(i + 1) % n]);
        const half = required(t.widths[i]) / 2, reach = half + SDF_RANGE;
        const dx = b.x - a.x, dy = b.y - a.y, square = dx * dx + dy * dy, length = Math.sqrt(square);
        const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach - x0) / texel)), i1 = Math.min(size - 1, Math.ceil((Math.max(a.x, b.x) + reach - x0) / texel));
        const j0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - reach - y0) / texel)), j1 = Math.min(size - 1, Math.ceil((Math.max(a.y, b.y) + reach - y0) / texel));
        const start = required(t.distances[i]);
        for (let j = j0; j <= j1; j++) {
            const y = y0 + (j + .5) * texel;
            for (let k = i0; k <= i1; k++) {
                const x = x0 + (k + .5) * texel;
                const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / square));
                const d = Math.hypot(x - a.x - dx * u, y - a.y - dy * u) - half;
                const index = j * size + k;
                if (d < required(best[index])) { best[index] = d; along[index] = start + u * length; owner[index] = i; }
            }
        }
    }
    const urban = t.circuit.theme.urban, data = new Uint8Array(size * size * 4);
    for (let index = 0; index < size * size; index++) {
        const [hi, lo] = encodeDistance(required(best[index]));
        const phase = required(along[index]) / period * 2 * Math.PI, wall = owner[index] ?? -1;
        data[index * 4] = hi; data[index * 4 + 1] = lo;
        data[index * 4 + 2] = Math.round((Math.cos(phase) * .5 + .5) * 255);
        data[index * 4 + 3] = urban ? (wall >= 0 && t.walls[wall] ? 255 : 0) : Math.round((Math.sin(phase) * .5 + .5) * 255);
    }
    const markSize = Math.max(1, size >> 2), mark = new Uint8Array(markSize * markSize * 4), relief = groundRelief(t);
    for (let j = 0; j < markSize; j++) for (let k = 0; k < markSize; k++) {
        const segment = owner[Math.min(size - 1, j * 4 + 2) * size + Math.min(size - 1, k * 4 + 2)] ?? -1, index = (j * markSize + k) * 4;
        mark[index] = segment >= 0 && inTunnel(t, segment) ? 255 : 0;
        mark[index + 1] = segment >= 0 && relief ? Math.round((required(relief[segment]) * .5 + .5) * 255) : 128;
        mark[index + 3] = 255;
    }
    return { data, size, x: x0, y: y0, extent, period, half: t.widths.reduce((s, w) => s + w, 0) / t.widths.length / 2, mark, markSize };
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

export const GROUND_FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 outTexCoord;
uniform sampler2D uField;
uniform sampler2D uRoad;
uniform sampler2D uGround;
uniform sampler2D uInner;
uniform sampler2D uKerb;
uniform sampler2D uMark;  // red: tunnel, green: forest relief
uniform vec4 uCamera;   // x, y, cos, sin
uniform vec4 uView;     // left, width, horizon, height × focal
uniform vec4 uLens;     // focal, behind, physical px per world unit, sky fade top
uniform vec4 uBox;      // field x, y, 1 / extent, kerb period
uniform vec4 uKerbStyle;// mode (0 drawn, 1 plain, 2 walls), kerb width, mean half width, ring (0 none, 1 grass, 2 cliffs)
uniform vec4 uTint;
uniform vec3 uKerbColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyHigh;
uniform vec3 uHaze;
uniform vec3 uTiles;    // road, ground, inner ring
const float RANGE = ${SDF_RANGE.toFixed(1)};
const float PI2 = 6.28318530718;
const vec3 TUNNEL = vec3(${[TUNNEL_ROAD >> 16 & 255, TUNNEL_ROAD >> 8 & 255, TUNNEL_ROAD & 255].map(v => (v / 255).toFixed(4)).join(', ')});
const float RELIEF = ${RELIEF_STRENGTH.toFixed(2)};
float cover(float edge, float d, float aa) { return clamp((edge - d) / aa + .5, 0., 1.); }
void main() {
    float x = uView.x + outTexCoord.x * uView.y;
    float y = (1. - outTexCoord.y) * 640.;
    if (y < uView.z + .5) {
        float t = smoothstep(uLens.w, 96., y);
        gl_FragColor = vec4(mix(uSkyHigh, uSkyTop, t), 1.);
        return;
    }
    float depth = uView.w / (y - uView.z);
    float forward = depth - uLens.y, side = (x - 180.) * depth / uLens.x;
    vec2 w = uCamera.xy + vec2(uCamera.z * forward - uCamera.w * side, uCamera.w * forward + uCamera.z * side);
    // World units covered by one physical pixel, the larger of its two axes on the ground.
    float aa = max(depth / uLens.x, depth * depth / uView.w) / uLens.z;
    vec2 uv = (w - uBox.xy) * uBox.z;
    float d = RANGE, wall = 0.;
    vec2 phase = vec2(1., 0.);
    if (uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1.) {
        vec4 f = texture2D(uField, uv);
        d = (f.r * 65280. + f.g * 255.) / 65535. * 2. * RANGE - RANGE;
        phase = f.ba * 2. - 1.;
        wall = f.a;
    }
    vec4 mark = vec4(0., .5, 0., 1.);
    // Marks hold up to the field's reach; fade them out before its edge so no seam shows on the ground.
    if (uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1.) mark = mix(texture2D(uMark, uv), vec4(0., .5, 0., 1.), smoothstep(RANGE * .5, RANGE * .95, d));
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
    private shader?: Phaser.GameObjects.Shader;
    private track?: Track;
    private field?: GroundField;
    private theme?: string;
    private readonly fieldKey = 'derapage-ground-field';
    private readonly markKey = 'derapage-ground-mark';
    private uniforms: Record<string, number | number[]> = {};
    private anisotropic = new WeakSet<WebGLTexture>();
    constructor(private readonly scene: Phaser.Scene) {}
    /** Bytes held on the GPU by the field and the materials, mipmaps included. */
    memory(): number {
        const field = this.field ? (this.field.size * this.field.size + this.field.markSize * this.field.markSize) * 4 : 0;
        return field + Math.round((512 * 512 * 2 + 1024 * 1024 + 128 * 512) * 4 * 4 / 3);
    }
    ready(t: Track, materials: GroundMaterials | undefined): boolean {
        if (!materials) return false;
        const scene = this.scene, theme = groundOf(t);
        if (this.theme !== theme) {
            for (const name of ['road', 'ground', 'inner', 'kerb']) if (scene.textures.exists(`derapage-ground-${name}`)) scene.textures.remove(`derapage-ground-${name}`);
            tile(scene, 'derapage-ground-road', materials.road, 512, 512, true);
            tile(scene, 'derapage-ground-ground', materials.ground, 1024, 1024, true);
            tile(scene, 'derapage-ground-inner', materials.inner, 512, 512, true);
            if (materials.kerb) tile(scene, 'derapage-ground-kerb', materials.kerb, 128, 512, false);
            else tile(scene, 'derapage-ground-kerb', materials.ground, 128, 512, false);
            this.theme = theme;
        }
        if (this.track !== t) {
            const field = groundField(t);
            if (scene.textures.exists(this.fieldKey)) scene.textures.remove(this.fieldKey);
            const texture = scene.textures.addUint8Array(this.fieldKey, field.data, field.size, field.size);
            const gl = glOf(scene), wrapper = texture?.source[0]?.glTexture as Wrapper | undefined;
            if (gl && wrapper) {
                // Raw data: no premultiplication, rows in world order, filtered linearly.
                wrapper.pma = false;
                wrapper.update(field.data, field.size, field.size, false, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.LINEAR, gl.LINEAR, wrapper.format);
            }
            if (scene.textures.exists(this.markKey)) scene.textures.remove(this.markKey);
            const marks = scene.textures.addUint8Array(this.markKey, field.mark, field.markSize, field.markSize);
            const markWrapper = marks?.source[0]?.glTexture as Wrapper | undefined;
            if (gl && markWrapper) {
                markWrapper.pma = false;
                markWrapper.update(field.mark, field.markSize, field.markSize, false, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.LINEAR, gl.LINEAR, markWrapper.format);
            }
            this.track = t; this.field = field;
            this.shader?.setTextures([this.fieldKey]);
        }
        return true;
    }
    draw(t: Track, camera: Vec & { angle: number }, view: { left: number; width: number; horizon: number; heightFocal: number; focal: number; behind: number; zoom: number; skyFade: number }, sky: { top: number; high: number; haze: number }): void {
        const field = required(this.field), style = groundTheme(t);
        if (!this.shader) {
            const uniforms = this.uniforms;
            this.shader = this.scene.add.shader({
                name: 'derapage-ground', fragmentSource: GROUND_FRAGMENT,
                setupUniforms: (set: (name: string, value: unknown) => void) => {
                    set('uField', 0); set('uRoad', 1); set('uGround', 2); set('uInner', 3); set('uKerb', 4); set('uMark', 5);
                    this.bindMaterials();
                    for (const [name, value] of Object.entries(uniforms)) set(name, value);
                },
            }, 0, 0, 360, 640, [this.fieldKey]);
            this.shader.setOrigin(0, 0).setDepth(.5);
        }
        Object.assign(this.uniforms, {
            uCamera: [camera.x, camera.y, Math.cos(camera.angle), Math.sin(camera.angle)],
            uView: [view.left, view.width, view.horizon, view.heightFocal],
            uLens: [view.focal, view.behind, view.zoom, view.skyFade],
            uBox: [field.x, field.y, 1 / field.extent, field.period],
            uKerbStyle: [style.kerb === 'drawn' ? 0 : style.kerb === 'plain' ? 1 : 2, style.kerb === 'drawn' ? KERB.width : CITY_KERB, field.half, style.ring === 'grass' ? 1 : style.ring === 'cliffs' ? 2 : 0],
            uTint: style.tint, uKerbColor: rgb(style.kerbColor), uSkyTop: rgb(sky.top), uSkyHigh: rgb(sky.high), uHaze: rgb(sky.haze),
            uTiles: [TILE.road, TILE.ground, style.ring === 'grass' ? TILE.grass : TILE.ground],
        });
        this.shader.setPosition(view.left, 0).setSize(view.width, 640).setDisplaySize(view.width, 640).setVisible(true);
    }
    /**
     * The shell limits Phaser to one texture unit per batch (maxTextures: 1), so Phaser binds only the field, on unit 0.
     * The materials go on units 1 to 4 and the tunnel and relief marks on unit 5, which Phaser never uses; the active unit Phaser has cached is restored.
     */
    private bindMaterials(): void {
        const gl = glOf(this.scene);
        if (!gl) return;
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
    destroy(): void {
        this.shader?.destroy(); this.shader = undefined;
        this.track = undefined; this.theme = undefined; this.field = undefined;
        for (const name of ['field', 'mark', 'road', 'ground', 'inner', 'kerb']) if (this.scene.textures.exists(`derapage-ground-${name}`)) this.scene.textures.remove(`derapage-ground-${name}`);
    }
}
