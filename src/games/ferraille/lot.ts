import { characters, type CharacterId } from '../../characters/model';
import { loadPainting as load } from './offline';
import { art, modules, bonuses, shots } from './frames';
import { LEVELS } from '../../engines/ferraille/engine';
import type Phaser from 'phaser';

const guardians = { fan: 'eventreur', bombs: 'scarabombe', crossfire: 'tenaille', stomp: 'pilon', sweep: 'faucheuse', reactor: 'reacteur' } as const;
const themes = {
    factory: { page: 'lot2/usine', motifs: ['u-four', 'u-collecteur', 'u-poche'] },
    jungle: { page: 'lot2/jungle2', motifs: ['j-avion', 'j-temple', 'j-moulin'] },
    desert: { page: 'lot3/desert', motifs: ['d3-fort', 'd3-zeppelin', 'd3-titan'] },
    night: { page: 'lot3/nuit', motifs: ['n3-usine', 'n3-dome', 'n3-antenne'] },
};
// Virtual cuts share the factory texture. The upper edge fades into the roof trusses.
export const glass = { step: 8, bands: Array.from({ length: 10 }, (_, i) => 'verriere-' + String(i)) };
export const dawn = { step: 4, bands: Array.from({ length: 40 }, (_, i) => 'zenith-' + String(i)) };
const counts: Record<string, number> = {
    'lot1/atlas0': 9, 'lot1/atlas1': 102, 'lot1/atlas2': 36, 'lot2/commun': 30,
    'lot2/usine': 12, 'lot2/jungle2': 9, 'lot2/eventreur': 11, 'lot2/scarabombe': 11, 'lot2/tenaille': 11,
    'lot3/desert': 9, 'lot3/nuit': 10, 'lot3/pilon': 13, 'lot3/faucheuse': 14, 'lot3/reacteur': 18,
};

export const paintings = LEVELS.map(({ theme, boss, discovery, sequence, star }, index) => {
    const guardian = boss ? guardians[boss] : undefined;
    const { page, motifs } = themes[theme];
    const pages = ['lot1/atlas0', 'lot1/atlas1', 'lot1/atlas2', 'lot2/commun', page];
    const thirdLot = page.startsWith('lot3/');
    if (guardian) pages.push((thirdLot ? 'lot3/' : 'lot2/') + guardian);
    return { index, discovery, lava: star === 'lava' || sequence.includes('lava'), theme, thirdLot, pages, guardian, motifs: motifs.map((_, i) => motifs[(index + i) % motifs.length] ?? '') };
});

export type Part = [string, number, number, number, number, number];
export interface Pose { pieces: Part[]; epaule?: [number, number]; bouche: [number, number] | null }
interface Anchors {
    images: Record<string, { pivot: [number, number] }>;
    cadences: Record<string, { ms: number | number[]; boucle: boolean }>;
}
interface Atlas { frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }> }
interface Page { key: string; image: HTMLImageElement; data: Atlas }
export interface Frame {
    page: Page; x: number; y: number; w: number; h: number; px: number; py: number;
}
export interface Lot {
    friend: string;
    pages: string[];
    level: typeof paintings[number];
    frames: Map<string, Frame>;
    poses: Map<string, Pose[]>;
    cadence: Anchors['cadences'];
}

async function read<T>(file: string, signal: AbortSignal): Promise<T> {
    return JSON.parse(new TextDecoder().decode(await load(file + '.json', signal))) as T;
}

async function page(name: string, signal: AbortSignal, urls: string[]): Promise<Page> {
    const [data, bytes] = await Promise.all([read<Atlas>(name, signal), load(name + '.webp', signal)]);
    signal.throwIfAborted();
    const image = new Image();
    const cancel = (): void => { image.removeAttribute('src'); };
    signal.addEventListener('abort', cancel, { once: true });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
    urls.push(url); // The HUD uses the same URL until the level ends.
    try {
        image.src = url;
        await image.decode();
        if (Object.keys(data.frames).length !== (name.startsWith('lot4/') ? 4 : counts[name])) throw new Error(name);
        return { key: 'ferraille-' + name, image, data };
    } catch (error) {
        cancel();
        throw error;
    } finally { signal.removeEventListener('abort', cancel); }
}

/** Install only complete sets. A late decode must never replace a newer level. */
export class LevelArt {
    private request?: AbortController;
    private urls: string[] = [];
    private installed: string[] = [];
    lot?: Lot;
    get pending(): boolean { return Boolean(this.request); }
    constructor(private textures: Pick<Phaser.Textures.TextureManager, 'addAtlas' | 'remove'>, private installing?: () => void) {}
    leave(): void {
        this.request?.abort();
        this.request = undefined;
        this.lot = undefined;
        for (const key of this.installed) this.textures.remove(key);
        this.installed.length = 0;
        for (const url of this.urls) URL.revokeObjectURL(url);
        this.urls.length = 0;
    }
    async enter(index: number, id: CharacterId = 'panda', progress?: (fraction: number) => void): Promise<void> {
        this.leave();
        const level = paintings[index];
        if (!level) return;
        const friend = characters[id].fr.toLowerCase();
        const names = [...level.pages, 'lot4/' + friend];
        const request = this.request = new AbortController();
        const signal = request.signal;
        const timeout = setTimeout(() => { request.abort(); }, 12000);
        const stopTimer = (): void => { clearTimeout(timeout); };
        signal.addEventListener('abort', stopTimer, { once: true });
        try {
            let decoded = 0;
            const [base, extra, first, second, last, third, signatures, mounts, ...pages] = await Promise.all([
                read<Anchors>('lot1/ancres', signal), read<Anchors>('lot2/ancres', signal),
                read<Record<string, Pose[]>>('lot1/montage', signal), read<Record<string, Pose[]>>('lot2/montage', signal),
                level.thirdLot ? read<Anchors>('lot3/ancres', signal) : undefined,
                level.thirdLot ? read<Record<string, Pose[]>>('lot3/montage', signal) : undefined,
                read<Anchors>('lot4/ancres', signal), read<Record<string, Pose[]>>('lot4/montage', signal),
                ...names.map(async name => {
                    const result = await page(name, signal, this.urls);
                    if (!signal.aborted) progress?.(++decoded / names.length);
                    return result;
                }),
            ]);
            const images = { ...base.images, ...extra.images, ...last?.images, ...signatures.images };
            const cadence = { ...base.cadences, ...extra.cadences, ...last?.cadences };
            if (signal.aborted) return;
            const frames = new Map<string, Frame>();
            for (const page of pages) {
                for (const [name, { frame }] of Object.entries(page.data.frames)) {
                    const pivot = images[name]?.pivot;
                    if (!pivot || frames.has(name) || ![frame.x, frame.y, frame.w, frame.h].every(Number.isInteger) ||
                        frame.x < 0 || frame.y < 0 || frame.w <= 0 || frame.h <= 0 || frame.x + frame.w > page.image.naturalWidth || frame.y + frame.h > page.image.naturalHeight) throw new Error(name);
                    frames.set(name, { page, ...frame, px: pivot[0], py: pivot[1] });
                }
            }
            const boss = level.guardian;
            const attacks: Record<string, string> = boss === 'reacteur' || boss === 'pilon' || boss === 'faucheuse' ? art[boss] : {};
            for (const group of [art.direct, modules, bonuses, shots, art[level.theme], attacks]) {
                for (const name of Object.values<string>(group)) if (!frames.has(name)) throw new Error(name);
            }
            // Cut the fade into the existing texture, without a second full-screen layer.
            const source = frames.get('u-halle') ?? frames.get('n3-zenith') ?? frames.get('d3-zenith');
            if (source) {
                const fade = level.thirdLot ? dawn : glass;
                const cut = (name: string, y: number, h: number): void => {
                    const frame = { x: source.x, y: source.y + y, w: source.w, h };
                    source.page.data.frames[name] = { frame };
                    frames.set(name, { ...source, ...frame });
                };
                const seam = fade.step * fade.bands.length;
                cut(level.thirdLot ? 'zenith-bas' : 'halle-basse', seam, source.h - seam);
                if (level.thirdLot) cut('zenith-fondu', 0, seam);
                fade.bands.forEach((name, i) => { cut(name, i * fade.step, fade.step); });
            }
            const poses = new Map(Object.entries({ ...first, ...second, ...third }));
            if (poses.size !== (level.thirdLot ? 167 : 136)) throw new Error('Lot incomplet');
            for (const [action, length] of Object.entries({ conduite: 8, vehicule: 8, poussiere: 4, renforcee: 4, super: 1 })) {
                const key = friend + '/' + action;
                const list = mounts[key];
                const timing = signatures.cadences[key];
                if (!timing || list?.length !== length) throw new Error(key);
                poses.set(key, list);
                cadence[key] = timing;
            }
            for (const [key, list] of poses) {
                if (!cadence[key] || !list.length || list.some(pose => !pose.pieces.length)) throw new Error(key);
                if (Object.values(guardians).some(name => key.startsWith(name + '/') && name !== level.guardian)
                    || (key === 'usine/poche' && level.theme !== 'factory')) continue;
                for (const pose of list) for (const [name] of pose.pieces) if (!frames.has(name)) throw new Error(name);
            }
            this.installing?.();
            for (const p of pages) {
                if (!this.textures.addAtlas(p.key, p.image, p.data)) throw new Error(p.key);
                this.installed.push(p.key);
            }
            this.lot = { friend, pages: names, level, frames, poses, cadence };
        } catch {
            if (this.request === request) this.leave();
        } finally {
            signal.removeEventListener('abort', stopTimer);
            stopTimer();
            if (this.request === request) this.request = undefined;
        }
    }
}
