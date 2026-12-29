import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';

// Pass the dist directory built from origin/main with the same dependencies.
function worker(dir) {
    const source = readFileSync(join(dir, 'sw.js'), 'utf8');
    const list = /\.precacheAndRoute\((\[.*?\]),/.exec(source)?.[1];
    assert.ok(list?.includes('url:"index.html"'), 'Missing precache manifest');
    assert.doesNotMatch(list, /url:"(?:\.\/)?ferraille\//);
    const library = /define\(\["\.\/(workbox-[\da-f]+)"/.exec(source)?.[1];
    assert.ok(library);
    return { source: source.replace(list, '[]'), library: readFileSync(join(dir, library + '.js'), 'utf8') };
}

assert.ok(argv[2], 'Usage: node scripts/check-ferraille-precache.js <origin/main dist>');
assert.deepEqual(worker('dist'), worker(argv[2]));
