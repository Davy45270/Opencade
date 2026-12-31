import type { CharacterId } from '../../characters/model';
import { driverPage, type Atlas } from './meadow-atlas';
import { readPainting } from './offline';
import { required } from '../../engines/derapage/access';

export type Mood='dodo'|'joie'|'triste';

// Keep only the selected driver's three crops, outside the texture manager.
export async function portraits(id:CharacterId,signal:AbortSignal) {
    const [atlas,blob]=await Promise.all([
        readPainting('pilotes/portraits.json',signal,async response=>await response.json() as Atlas),
        readPainting('pilotes/portraits.webp',signal,response=>response.blob()),
    ]);
    signal.throwIfAborted();
    const sheet=await createImageBitmap(blob);
    try {
        signal.throwIfAborted();
        const crop=(mood:Mood)=>{
            const {x,y,w,h}=required(atlas.frames[driverPage(id,id)+'-'+mood]).frame;
            const face=document.createElement('canvas');
            face.width=face.height=192;
            face.getContext('2d')?.drawImage(sheet,x,y,w,h,0,0,192,192);
            return face;
        };
        return {dodo:crop('dodo'),joie:crop('joie'),triste:crop('triste')};
    } finally { sheet.close(); }
}
