import type { Page } from '@playwright/test';
import { expect } from './fixture';

// Poll from the runner even when the finger harness has stopped the page clock.
export async function readyArt(page: Page, mode: 'classic' | 'painted' = 'painted') {
    await expect.poll(() => page.evaluate(() => window.__FERRAILLE_TEST__?.mode()), { timeout: 13000 }).toBe(mode);
    if (mode === 'painted') expect(await page.evaluate(() => window.__FERRAILLE_TEST__?.images().some(f => f.name === 'tibia'))).toBe(true);
}

export async function finishPreview(page: Page) {
    await readyArt(page);
    await page.evaluate(() => {
        const h = window.__FERRAILLE_TEST__;
        h?.advance(h.read().vehicle ? 451 : 201);
    });
}
