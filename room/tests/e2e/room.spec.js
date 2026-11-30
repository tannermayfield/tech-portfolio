import {test, expect} from '@playwright/test';
import {mode, look, openRoom, drag, screenPoint} from './helpers.js';

test.describe('picking', () => {
  test('hovering the TV names it', async ({page}) => {
    await openRoom(page);
    const tv = await screenPoint(page);
    await page.mouse.move(tv.x, tv.y);
    await expect(page.locator('#label')).toBeVisible();
    await expect(page.locator('#label')).toHaveText('SessionTV');
    await expect(page.locator('#stage')).toHaveClass(/can-open/);
    await page.mouse.move(720, 880);                         // the floor
    await expect(page.locator('#label')).toBeHidden();
    await expect(page.locator('#stage')).not.toHaveClass(/can-open/);
  });

  test('touch: first tap names, second opens', async ({browser}) => {
    const context = await browser.newContext({hasTouch: true, isMobile: true, viewport: {width: 390, height: 844}});
    const page = await context.newPage();
    try {
      await openRoom(page);
      const tv = await screenPoint(page);
      await page.touchscreen.tap(tv.x, tv.y);
      await expect(page.locator('#label')).toHaveText('SessionTV');
      expect(await mode(page)).toBe('room');
      await page.touchscreen.tap(tv.x, tv.y);
      await expect.poll(() => mode(page)).not.toBe('room');
    } finally {
      await context.close();
    }
  });
});

test.describe('scene and loading', () => {
  test('loads the room and keeps the skip link', async ({page}) => {
    await page.route('**/assets/room.glb', async route => { await new Promise(r => setTimeout(r, 1000)); await route.continue(); });
    await page.goto('');
    const skip = page.locator('#skip');
    await expect(skip).toBeVisible();
    await expect(skip).toHaveAttribute('href', '/');
    await expect.poll(() => mode(page), {timeout: 30_000}).toBe('room');
    await expect(skip).toBeVisible();
    await expect(page.locator('#loader')).toBeHidden();
  });

  test('drag looks around', async ({page}) => {
    await openRoom(page);
    const centre = {x: 720, y: 450};
    const before = await look(page);
    await drag(page, centre, 200);
    const after = await look(page);
    expect(after.yaw).toBeLessThan(before.yaw);
    await drag(page, {x: 200, y: 450}, 1000);
    for (let i = 0; i < 6; i++) await drag(page, {x: 100, y: 450}, 1200);
    expect((await look(page)).yaw).toBeCloseTo(-70 * Math.PI / 180, 4);
  });

  test('no WebGL shows the fallback links', async ({page}) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : original.call(this, kind, ...rest); };
    });
    await page.goto('');
    const fallback = page.locator('#no-webgl');
    await expect(fallback).toBeVisible();
    await expect(fallback.locator('a[href="/"]')).toBeVisible();
    await expect(fallback.locator('a[href="/session-tv/"]')).toBeVisible();
    await expect(page.locator('#skip')).toBeVisible();
  });

  test('asset failure shows an error and keeps the skip link', async ({page}) => {
    await page.route('**/assets/room.glb', route => route.abort());
    await page.goto('');
    await expect(page.locator('#load-error')).toBeVisible();
    await expect(page.locator('#skip')).toBeVisible();
    await expect.poll(() => mode(page)).toBe('error');
  });

  test('context loss while loading still shows the fallback', async ({page}) => {
    await page.route('**/assets/room.glb', async route => { await new Promise(r => setTimeout(r, 2500)); await route.continue(); });
    await page.goto('');
    await page.waitForSelector('#stage canvas', {state: 'attached'});
    await page.evaluate(() => {
      const canvas = document.querySelector('#stage canvas');
      (canvas.getContext('webgl2') || canvas.getContext('webgl')).getExtension('WEBGL_lose_context').loseContext();
    });
    await page.waitForTimeout(4000);                        // the GLB arrives after the loss
    await expect(page.locator('#no-webgl')).toBeVisible();
    await expect(page.locator('#skip')).toBeVisible();
  });

  test('context loss shows the fallback', async ({page}) => {
    await openRoom(page);
    await page.evaluate(() => {
      const canvas = document.querySelector('#stage canvas');
      (canvas.getContext('webgl2') || canvas.getContext('webgl')).getExtension('WEBGL_lose_context').loseContext();
    });
    await expect(page.locator('#no-webgl')).toBeVisible();
  });
});
