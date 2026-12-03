import type { Page } from '@playwright/test';
import { expect, openGameMenu, test } from './fixture';

async function levels(page: Page): Promise<void> {
    await expect.poll(() => page.evaluate(() => Boolean(window.__EMPILO_TEST__))).toBe(true);
    await page.locator('#resume').click();
    await openGameMenu(page, '#levels');
    await page.locator('#levels').click();
}

async function winWithDrop(page: Page): Promise<void> {
    await page.evaluate(() => {
        window.__EMPILO_TEST__?.scenario('finish');
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    await page.keyboard.press('Space');
    await page.evaluate(() => { window.__EMPILO_TEST__?.advance(0); });
    await expect(page.locator('#result-title')).toContainText('réussi');
}

test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Paris' });

test('Empilo conserve les étoiles, le cran et le défi du jour', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-03T11:00:00Z'));
    await page.goto('/?test=1#/empilo');
    await expect.poll(() => page.evaluate(() => Boolean(window.__EMPILO_TEST__))).toBe(true);
    await page.locator('#resume').click();
    await winWithDrop(page);

    await page.reload();
    await levels(page);
    const first = page.locator('#level-list button').first();
    await expect(first).toContainText(/★★★ · [\d\s]+ points/);
    await expect(first).toHaveAccessibleName(/3 étoiles sur 3, record [\d\s]+ points/);
    await expect(page.locator('#replay-panel')).toContainText('★ 3 / 90');
    await expect(page.getByRole('button', { name: /Marathon.*après le niveau 10/ })).toBeDisabled();

    await page.getByRole('radio', { name: 'Expert' }).check();
    await page.reload();
    await levels(page);
    await expect(page.getByRole('radio', { name: 'Expert' })).toBeChecked();
    const daily = page.getByRole('button', { name: /Défi du jour/ });
    await expect(daily).toContainText(/série\u00a0: 0/);
    await daily.click();
    await winWithDrop(page);
    await expect(page.locator('#result-title')).toHaveText('Défi du jour réussi');

    await page.reload();
    await levels(page);
    await expect(daily).toHaveText(/Défi du jour · record [\d\s]+ points · série\u00a0: 1/);
    await expect(first).toContainText('★★★');

    for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
        await page.setViewportSize(viewport);
        for (const control of [first, daily, page.getByRole('radio', { name: 'Expert' })]) {
            const box = await control.boundingBox();
            expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
            expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
    }
});
