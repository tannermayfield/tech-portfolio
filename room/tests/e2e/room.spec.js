import {test, expect} from '@playwright/test';
import {mode, look, openRoom, drag, screenPoint} from './helpers.js';

const VIEW_PITCH = -5 * Math.PI / 180;                   // the fixed view, a little below level (main.js LOOK_LIMITS)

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
  test('loads the room; its buttons appear once it is open', async ({page}) => {
    await page.route('**/assets/room.glb', async route => { await new Promise(r => setTimeout(r, 1000)); await route.continue(); });
    await page.goto('');
    await expect(page.locator('#loader')).toBeVisible();
    await expect(page.locator('#menu')).toBeHidden();
    await expect(page.locator('#times')).toBeHidden();
    await expect(page.locator('#skip')).toHaveCount(0);
    await expect.poll(() => mode(page), {timeout: 30_000}).toBe('room');
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#times')).toBeVisible();
    await expect(page.locator('#loader')).toBeHidden();
  });

  test('resting the mouse near an edge turns the view that way', async ({page}) => {
    await openRoom(page);
    const start = await look(page);
    expect(start.pitch).toBeCloseTo(VIEW_PITCH, 6);           // resting a little below level
    await page.mouse.move(720, 450);                          // the middle holds still
    await page.waitForTimeout(600);
    expect(await look(page)).toEqual(start);
    await page.mouse.move(1435, 450);                         // right edge turns right
    await expect.poll(async () => (await look(page)).yaw, {timeout: 10_000}).toBeLessThan(start.yaw - 0.05);
    await page.mouse.move(720, 450);
    const held = await look(page);
    await page.waitForTimeout(600);
    expect(await look(page)).toEqual(held);
    await page.mouse.move(720, 450);
    await page.evaluate(() => window.__room.aim(-355));       // nearly all the way round already (a slow software frame turns only 50 ms' worth)
    await page.mouse.move(1435, 450);                         // and on past a full turn: no stop
    await expect.poll(async () => (await look(page)).yaw, {timeout: 20_000}).toBeLessThan(start.yaw - 2 * Math.PI - 0.05);
    await page.mouse.move(720, 450);
    await page.mouse.move(720, 5);                            // top and bottom edges: no tilt, ever
    await page.waitForTimeout(1500);
    expect((await look(page)).pitch).toBeCloseTo(VIEW_PITCH, 6);
    await page.mouse.move(720, 895);
    await page.waitForTimeout(1500);
    expect((await look(page)).pitch).toBeCloseTo(VIEW_PITCH, 6);
  });

  test('mouse drag no longer turns the view', async ({page}) => {
    await openRoom(page);
    const start = await look(page);
    await drag(page, {x: 620, y: 450}, 200);
    expect(await look(page)).toEqual(start);
  });

  test('touch swipe still looks around', async ({browser}) => {
    const context = await browser.newContext({hasTouch: true, isMobile: true, viewport: {width: 390, height: 844}});
    const page = await context.newPage();
    try {
      await openRoom(page);
      const start = await look(page);
      const cdp = await context.newCDPSession(page);
      const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y: 600}]});
      await touch('touchStart', 150);
      for (let x = 170; x <= 330; x += 20) await touch('touchMove', x);
      await touch('touchEnd');
      expect((await look(page)).yaw).toBeLessThan(start.yaw);
      // a vertical swipe never tilts the view
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: 200, y: 300}]});
      for (let y = 330; y <= 600; y += 30) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: 200, y}]});
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      expect((await look(page)).pitch).toBeCloseTo(VIEW_PITCH, 6);
    } finally {
      await context.close();
    }
  });

  test('the page cannot be zoomed by wheel, keys or pinch', async ({page}) => {
    await openRoom(page);
    const prevented = await page.evaluate(() => {
      const fire = event => !document.getElementById('stage').firstElementChild.dispatchEvent(event);
      const opts = {bubbles: true, cancelable: true};
      return {
        wheel: fire(new WheelEvent('wheel', {...opts, deltaY: 100, ctrlKey: true})), plain: fire(new WheelEvent('wheel', {...opts, deltaY: 100})),
        keys: ['+', '=', '-', '0'].map(key => fire(new KeyboardEvent('keydown', {...opts, key, ctrlKey: true}))), typed: fire(new KeyboardEvent('keydown', {...opts, key: '0'})),
        pinch: fire(new Event('gesturestart', opts)),
      };
    });
    expect(prevented).toEqual({wheel: true, plain: false, keys: [true, true, true, true], typed: false, pinch: true});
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
  });

  test('asset failure shows an error with a way to the portfolio', async ({page}) => {
    await page.route('**/assets/room.glb', route => route.abort());
    await page.goto('');
    await expect(page.locator('#load-error')).toBeVisible();
    await expect(page.locator('#load-error a[href="/"]')).toBeVisible();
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
