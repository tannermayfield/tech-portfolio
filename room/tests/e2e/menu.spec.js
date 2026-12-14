import {test, expect} from '@playwright/test';
import {look, mode, openRoom, screenPoint, APP_TIMEOUT} from './helpers.js';

const deg = d => d * Math.PI / 180;
// the heading's distance from a target, whichever way round the visitor has turned
const off = (yaw, target) => Math.abs(Math.atan2(Math.sin(yaw - deg(target)), Math.cos(yaw - deg(target))));
// what each view turns toward, as points in Blender's coordinates (blender/furnish.py)
const SUBJECTS = {
  'About Me': [[-3.08, 2.26, 2.466], [-2.62, 2.26, 2.466]],                     // the ends of the ABOUT ME card
  Projects: [[-0.177, 2.27, 2.237], [0.177, 2.27, 2.237]],                       // the clock's upper rim, above the TV
  Certifications: [[3.59, -1.517, 2.316], [3.59, -3.023, 2.316]],                // the top row of awards
  'Fun Clicks': [[-2.52, -3.39, 2.40], [-1.45, -3.39, 2.42]],                    // the Braves pennant's hoist, the Jazz pennant's tip
};

test.describe('quick view', () => {
  test('the toolbar: Quick View and its four buttons, Time of Day under it', async ({page}) => {
    await openRoom(page);
    await expect(page.locator('#menu .bar-title')).toHaveText(['Quick View:', 'Time of Day:']);
    await expect(page.locator('#quick > button:not(.open-object)')).toHaveText(['About Me', 'Projects', 'Certifications', 'Fun Clicks']);
    const [quick, times] = [await page.locator('#quick').boundingBox(), await page.locator('#times').boundingBox()];
    expect(times.y).toBeGreaterThan(quick.y + quick.height - 1);                 // the second row is below the first
    expect(quick.x).toBeLessThan(400);                                           // at the top left
    expect(quick.y).toBeLessThan(80);
    await expect(page.locator('#quick .open-object')).toHaveText(['Open About Me', 'Open SessionTV', 'Open Server Rack', 'Open Certifications', 'Open Desk', 'Open Globe', 'Open Basketball Hoop']);
    for (const open of await page.locator('#quick .open-object').all()) expect((await open.boundingBox()).width).toBeLessThan(2);   // out of sight until it has focus
  });

  test('each button turns the view to its part of the room, the short way round, and stops there', async ({page}) => {
    await openRoom(page);
    for (const [name, heading] of [['Certifications', -115], ['Fun Clicks', 150], ['About Me', 50], ['Projects', 0]]) {
      const before = (await look(page)).yaw;
      await page.getByRole('button', {name, exact: true}).click();
      await expect.poll(async () => off((await look(page)).yaw, heading), {timeout: 10_000}).toBeLessThan(0.001);
      expect(Math.abs((await look(page)).yaw - before)).toBeLessThanOrEqual(Math.PI + 1e-6);     // never the long way
      expect((await look(page)).pitch).toBeCloseTo(deg(-5), 6);
    }
    await page.waitForTimeout(500);
    expect(off((await look(page)).yaw, 0)).toBeLessThan(0.001);
  });

  test('the toolbar never covers what a view turns toward, on small screens or large', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});                          // turns are instant
    await openRoom(page);
    for (const [width, height] of [[1024, 768], [1280, 720], [1440, 900]]) {
      await page.setViewportSize({width, height});
      await expect.poll(() => page.evaluate(() => window.__room.blenderPoint([0, 0, 0]).aspect)).toBeCloseTo(width / height, 3);
      const bar = await page.locator('#menu').boundingBox();
      for (const [name, points] of Object.entries(SUBJECTS)) {
        await page.getByRole('button', {name, exact: true}).click();
        for (const point of points) {
          const p = await page.evaluate(q => window.__room.blenderPoint(q), point);
          const where = `${name} at ${width}x${height}: [${point}] lands at ${Math.round(p.x)},${Math.round(p.y)}; the toolbar ends at ${Math.round(bar.x + bar.width)},${Math.round(bar.y + bar.height)}`;
          expect(p.front && p.x > 0 && p.x < width && p.y > 0 && p.y < height, `${where} (on screen)`).toBe(true);
          expect(p.x > bar.x + bar.width + 6 || p.y > bar.y + bar.height + 6, `${where} (clear of the toolbar)`).toBe(true);
        }
      }
    }
  });

  test('Projects faces the TV, and a click on it opens SessionTV', async ({page}) => {
    await openRoom(page);
    await page.getByRole('button', {name: 'Fun Clicks'}).click();
    await expect.poll(async () => off((await look(page)).yaw, 150), {timeout: 10_000}).toBeLessThan(0.001);
    await page.getByRole('button', {name: 'Projects'}).click();
    await expect.poll(async () => off((await look(page)).yaw, 0), {timeout: 10_000}).toBeLessThan(0.001);
    const tv = await screenPoint(page);
    await page.mouse.click(tv.x, tv.y);
    await expect(page.locator('#app')).toBeVisible({timeout: APP_TIMEOUT});
    await expect.poll(() => mode(page)).toBe('app');
  });

  test('keyboard reaches everything', async ({page}) => {
    await openRoom(page);
    const focused = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.textContent.trim());
    for (const name of ['About Me', 'Open About Me', 'Projects', 'Open SessionTV']) {
      await page.keyboard.press('Tab');
      expect(await focused()).toBe(name);
    }
    expect((await page.locator('#quick .open-object[data-object-id="sessiontv"]').boundingBox()).width).toBeGreaterThan(40);   // shown while focused
    await page.keyboard.press('Enter');
    await expect(page.locator('#app')).toBeVisible({timeout: APP_TIMEOUT});
    await page.locator('#app-back').focus();
    await page.keyboard.press('Escape');
    await expect.poll(() => mode(page)).toBe('room');
    expect(await focused()).toBe('Projects');
  });
});
