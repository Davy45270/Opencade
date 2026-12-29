import type { Page } from '@playwright/test';

/** Tests of the overhead camera start with its saved preference. Never overwrite progress on reload. */
export async function preferTop(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const key = 'arcade-lab:derapage:v1';
        if (localStorage.getItem(key) === null)
            localStorage.setItem(key, JSON.stringify({ unlocked: 1, best: 0, view: 'top' }));
    });
}
