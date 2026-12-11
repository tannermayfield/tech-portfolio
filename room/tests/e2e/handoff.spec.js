import {test, expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mode, openRoom, screenPoint, APP_TIMEOUT} from './helpers.js';

const appBoxIsViewport = async page => {
  const box = await page.locator('#app').boundingBox(), vp = page.viewportSize();
  expect(box).toEqual({x: 0, y: 0, width: vp.width, height: vp.height});
};
async function openTV(page) {
  const tv = await screenPoint(page);
  await page.mouse.click(tv.x, tv.y);
  await expect(page.locator('#app')).toBeVisible({timeout: APP_TIMEOUT});
  await expect.poll(() => mode(page)).toBe('app');
}
async function expectBackInRoom(page) {
  await expect(page.locator('#app')).toBeHidden();
  await expect.poll(() => mode(page), {timeout: APP_TIMEOUT * 2}).toBe('room');
  expect(await page.evaluate(() => location.hash)).toBe('');
}
const appFrame = page => page.frames().find(f => f.url().includes('/session-tv/'));

test.describe('hand-off to SessionTV', () => {
  test('the room stops drawing while the app is open, and resumes after', async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    const frames = () => page.evaluate(() => window.__room.frames());
    await page.waitForTimeout(800);                       // the 400 ms fade finishes first
    const a = await frames();
    await page.waitForTimeout(1500);
    expect(await frames()).toBe(a);
    await page.locator('#app-back').click();
    await expectBackInRoom(page);
    const b = await frames();
    await page.waitForTimeout(1500);
    expect(await frames()).toBeGreaterThan(b);
  });

  test('clicking the TV opens SessionTV full-window', async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    await appBoxIsViewport(page);
    const frame = page.locator('#app-frame');
    expect(await frame.getAttribute('src')).toMatch(/\/session-tv\/$/);
    await expect(frame).toHaveAttribute('title', 'SessionTV');
    expect(await page.evaluate(() => location.hash)).toBe('#sessiontv');
    // focus moves into the overlay: the Back button, or the app once it takes focus itself
    expect(['app-back', 'app-frame']).toContain(await page.evaluate(() => document.activeElement?.id));
    await expect(page.locator('#app-newtab')).toHaveCount(0);
    await expect(page.locator('#menu')).toBeHidden();                          // the room's buttons stay in the room
    await expect(page.locator('#times')).toBeHidden();
  });

  test('Back button returns to the room', async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    await page.locator('#app-back').click();
    await expectBackInRoom(page);
  });

  test('Esc returns to the room', async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    await page.keyboard.press('Escape');
    await expectBackInRoom(page);
  });

  // SessionTV uses Esc for its own log, sheets and menus, so Esc pressed inside the app
  // belongs to the app. The Back button (and Esc outside it) still leave.
  test('Esc inside the app is left to the app', async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    await expect.poll(() => !!appFrame(page)).toBe(true);
    await appFrame(page).waitForLoadState('load');
    await appFrame(page).locator('body').click({position: {x: 5, y: 5}});
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1000);
    await expect(page.locator('#app')).toBeVisible();
    expect(await mode(page)).toBe('app');
  });

  test('Esc mid-flight returns cleanly', async ({page}) => {
    await openRoom(page, '?stv=plain');
    const tv = await screenPoint(page);
    await page.mouse.click(tv.x, tv.y);
    await expect.poll(() => mode(page)).toBe('flying');
    await page.keyboard.press('Escape');
    await expectBackInRoom(page);
    expect(await page.locator('#app-frame').getAttribute('src')).toBeNull();
    await page.waitForTimeout(2000);                          // the cancelled flight never opens the app
    await expect(page.locator('#app')).toBeHidden();
    expect(await mode(page)).toBe('room');
  });

  test('hand-off still lines up after resizing across 860 px', async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    await page.setViewportSize({width: 390, height: 844});
    await page.waitForTimeout(500);
    await page.setViewportSize({width: 1600, height: 900});
    await expect.poll(() => !!appFrame(page)).toBe(true);
    await appFrame(page).locator('.tv-body').waitFor();
    const worstGap = async () => {
      const model = await page.evaluate(() => window.__room.projectBox('TVBaked'));
      const skin = await appFrame(page).evaluate(() => { const r = document.querySelector('.tv-body').getBoundingClientRect(); return {left: r.left, right: r.right, top: r.top, bottom: r.bottom}; });
      return Math.max(...['left', 'right', 'top', 'bottom'].map(side => Math.abs(model[side] - skin[side])));
    };
    await expect.poll(worstGap, {timeout: 10_000}).toBeLessThanOrEqual(6);
  });

  test('after leaving, browser Back never reloads the app in the hidden frame', async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    await expect.poll(() => !!appFrame(page)).toBe(true);
    await appFrame(page).waitForLoadState();
    await appFrame(page).evaluate(() => { location.hash = 'log'; });
    await appFrame(page).evaluate(() => { location.hash = 'x'; });
    await page.locator('#app-back').click();
    await expectBackInRoom(page);
    for (let i = 0; i < 3; i++) {
      await page.goBack({timeout: 2000}).catch(() => {});  // a press that only steps the frame never "navigates" the page
      await page.waitForTimeout(400);
      if (!page.url().includes('/room/')) break;
      expect(page.frames().some(f => f.url().includes('/session-tv/')), `press ${i + 1}: SessionTV loaded in a hidden frame`).toBe(false);
      await expect(page.locator('#app')).toBeHidden();
    }
  });

  test('browser Back returns to the room', async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    await page.goBack();
    await expectBackInRoom(page);
  });

  test('Back button returns after navigating inside the app', async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    await expect.poll(() => !!appFrame(page)).toBe(true);
    await appFrame(page).waitForLoadState();
    await appFrame(page).evaluate(() => { location.hash = 'log'; });
    await appFrame(page).evaluate(() => { location.hash = 'x'; });
    await page.locator('#app-back').click();
    await expectBackInRoom(page);
  });

  test('double click opens the app once', async ({page}) => {
    await openRoom(page, '?stv=plain');
    const before = await page.evaluate(() => history.length);
    const tv = await screenPoint(page);
    await page.mouse.dblclick(tv.x, tv.y);
    await expect(page.locator('#app')).toBeVisible({timeout: APP_TIMEOUT});
    await expect.poll(() => mode(page)).toBe('app');
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
  });

  test('deep link opens the app', async ({page}) => {
    await page.goto('?stv=plain#sessiontv');
    await expect(page.locator('#app')).toBeVisible({timeout: 30_000});
    await page.reload();
    await expect(page.locator('#app')).toBeVisible({timeout: 30_000});
    await page.locator('#app-back').click();
    await expectBackInRoom(page);
  });

  // with an app that answers stv/1; one that doesn't is held to the 3 s handshake instead
  test('reduced motion opens within a second', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    // served here, not by the dev server: its connection sometimes stalls for a second, and
    // what is timed is the room (measured: 20-100 ms from the click, plus the page's load)
    await page.route('**/__stv-stub/**', route => route.fulfill({path: fileURLToPath(new URL('../fixtures/stv-stub.html', import.meta.url)), contentType: 'text/html'}));
    await openRoom(page, '?stv=stub');
    // the first frames upload the room's textures, which takes the software renderer over a
    // second; what is timed here is opening the app, not that
    await expect.poll(() => page.evaluate(() => window.__room.frames()), {timeout: 15_000}).toBeGreaterThan(3);
    const tv = await screenPoint(page);
    // timed inside the page: a slow paint can hold Playwright's own check for seconds
    await page.evaluate(() => {
      window.__opening = {};
      addEventListener('click', () => { window.__opening.click ??= performance.now(); }, true);
      new MutationObserver(() => { window.__opening.app ??= performance.now(); }).observe(document.getElementById('app'), {attributes: true, attributeFilter: ['hidden']});
    });
    await page.mouse.click(tv.x, tv.y);
    await expect(page.locator('#app')).toBeVisible({timeout: APP_TIMEOUT});
    const opening = await page.evaluate(() => window.__opening);
    expect(opening.app - opening.click).toBeLessThan(1000);
  });

  test('resize while open keeps the overlay full-window', async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    await page.setViewportSize({width: 390, height: 844});
    await appBoxIsViewport(page);
    await page.setViewportSize({width: 1440, height: 900});
    await appBoxIsViewport(page);
  });

  test("hand-off lines up with SessionTV's skin", async ({page}) => {
    await openRoom(page, '?stv=plain');
    await openTV(page);
    const model = await page.evaluate(() => window.__room.projectBox('TVBaked'));
    await expect.poll(() => !!appFrame(page)).toBe(true);
    await appFrame(page).locator('.tv-body').waitFor();
    // the app is still laying itself out right after it loads; measure once it settles
    const skinBox = () => appFrame(page).evaluate(() => {
      const r = document.querySelector('.tv-body').getBoundingClientRect();
      return {left: r.left, right: r.right, top: r.top, bottom: r.bottom};
    });
    const worstGap = async () => { const skin = await skinBox(); return Math.max(...['left', 'right', 'top', 'bottom'].map(side => Math.abs(model[side] - skin[side]))); };
    await expect.poll(worstGap, {timeout: 10_000, message: `model ${JSON.stringify(model)}`}).toBeLessThanOrEqual(6);
  });
});
