import {test, expect} from '@playwright/test';
import {mode, openRoom, screenPoint} from './helpers.js';

const day = page => page.evaluate(() => window.__room.day());
const at = (page, hour) => page.evaluate(h => window.__room.setHour(h), hour);
const TV_PARTS = ['TVBaked', 'TVHardware', 'TVScreen', 'Ctl_Knob', 'Ctl_Menu', 'Ctl_Settings', 'Ctl_Timer'];

test.describe('the furnished room', () => {
  test('only the TV can be picked: the furnishings do nothing yet', async ({page}) => {
    await openRoom(page);
    expect((await page.evaluate(() => window.__room.pickable())).sort()).toEqual([...TV_PARTS].sort());
    const tv = await screenPoint(page);
    // globe, chair, window, clock, banners, radio, cart, floor
    for (const [x, y] of [[60, 470], [390, 560], [240, 300], [720, 250], [1080, 230], [1080, 480], [1400, 560], [720, 860]]) {
      if (Math.hypot(x - tv.x, y - tv.y) < 200) continue;
      await page.mouse.move(x, y);
      await expect(page.locator('#label')).toBeHidden();
      await page.mouse.click(x, y);
    }
    await page.waitForTimeout(600);
    expect(await mode(page)).toBe('room');
    expect(await page.evaluate(() => location.hash)).toBe('');
  });

  test("the wall clock shows the room's time", async ({page}) => {
    await openRoom(page);
    await at(page, 15.5);
    await expect.poll(async () => (await day(page)).hour).toBeGreaterThan(15.4);
    const {hour, clock} = await day(page);
    expect(Math.abs(clock.hour - (hour % 12) * 30)).toBeLessThan(0.6);
    expect(Math.abs(clock.minute - (hour % 1) * 360)).toBeLessThan(6);
  });

  test('a day passes in 15 minutes', async ({page}) => {
    await openRoom(page);
    await at(page, 9);
    await expect.poll(async () => Math.abs((await day(page)).hour - 9)).toBeLessThan(0.2);     // applied on the next frame
    const t0 = Date.now(), h0 = (await day(page)).hour;
    await page.waitForTimeout(6000);
    const gained = (await day(page)).hour - h0, expected = ((Date.now() - t0) / 900000) * 24;
    expect(Math.abs(gained - expected)).toBeLessThan(0.06);
  });

  test('gulls by day, stars by night', async ({page}) => {
    await openRoom(page);
    await at(page, 13);
    await expect.poll(async () => (await day(page)).outside.gulls).toBe(true);
    expect((await day(page)).outside.stars).toBe(0);
    await at(page, 1);
    await expect.poll(async () => (await day(page)).outside.stars).toBeGreaterThan(0.9);
    expect((await day(page)).outside.gulls).toBe(false);
  });

  test('the shaders compile and nothing is logged as an error, day or night', async ({page}) => {
    const errors = [];
    page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    await openRoom(page);
    for (const h of [6.2, 13, 18.8, 23]) { await at(page, h); await page.waitForTimeout(700); }
    expect(errors).toEqual([]);
  });

  test('reduced motion keeps the time of day but stills the birds, planes and waves', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    await openRoom(page);
    await at(page, 13);
    await expect.poll(async () => (await day(page)).hour).toBeGreaterThan(12.9);
    expect((await day(page)).outside).toMatchObject({gulls: false, plane: false});
  });
});
