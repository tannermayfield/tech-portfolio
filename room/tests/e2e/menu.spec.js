import {test, expect} from '@playwright/test';
import {mode, openRoom, APP_TIMEOUT} from './helpers.js';

test.describe('menu', () => {
  test('menu shows only Projects', async ({page}) => {
    await openRoom(page);
    await expect(page.locator('#menu .area-toggle')).toHaveText(['Projects']);
    await expect(page.locator('#menu .area-toggle')).toHaveAttribute('aria-expanded', 'false');
  });

  test('two clicks reach SessionTV from the menu', async ({page}) => {
    await openRoom(page);
    await page.getByRole('button', {name: 'Projects'}).click();
    await expect(page.locator('#menu .area-toggle')).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('button', {name: 'SessionTV'}).click();
    await expect(page.locator('#app')).toBeVisible({timeout: APP_TIMEOUT});
    await expect.poll(() => mode(page)).toBe('app');
  });

  test('keyboard reaches everything', async ({page}) => {
    await openRoom(page);
    const focused = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.textContent.trim());
    await page.keyboard.press('Tab');
    expect(await focused()).toBe('skip');
    await page.keyboard.press('Tab');
    expect(await focused()).toBe('Projects');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    expect(await focused()).toBe('SessionTV');
    await page.keyboard.press('Enter');
    await expect(page.locator('#app')).toBeVisible({timeout: APP_TIMEOUT});
    await page.locator('#app-back').focus();
    await page.keyboard.press('Escape');
    await expect.poll(() => mode(page)).toBe('room');
    expect(await focused()).toBe('Projects');
  });
});
