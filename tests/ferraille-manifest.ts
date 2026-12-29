import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';

const files = readdirSync('public/ferraille', { recursive: true, encoding: 'utf8' }).map(f => f.replaceAll('\\', '/')).filter(f => statSync('public/ferraille/' + f).isFile()).sort().map(f => 'ferraille/' + f);
export const hashes = Object.fromEntries(files.map(file => [file, createHash('sha256').update(readFileSync('public/' + file)).digest('hex')]));
