import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import masks from './derapage-alpha.json';

// WebP alpha in row-major order, quantized to 0, 90 or 255 at the two
// thresholds used by the crossing and visibility tests, then zlib + base64.
// Bind both the source bytes and the expanded mask to the same digest.
export function alphaMask(path:string):Buffer {
    const records:Record<string,{mask:string;digest:string}>=masks;
    const record=records[path];
    if(!record) throw new Error('Missing alpha mask for '+path);
    const alpha=inflateSync(Buffer.from(record.mask,'base64'));
    const digest=createHash('sha256').update(readFileSync(path)).update(alpha).digest('hex');
    if(digest!==record.digest) throw new Error('Stale or corrupt alpha mask for '+path);
    return alpha;
}
