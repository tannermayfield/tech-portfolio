import {test, expect} from '@playwright/test';
import {openRoom, screenPoint, APP_TIMEOUT} from './helpers.js';

const tv = page => page.evaluate(() => window.__room.tv());

test.describe('TV power', () => {
  test('starts off, turns on after resting on it, turns off 2 s after leaving', async ({page}) => {
    await openRoom(page);
    expect((await tv(page)).on).toBe(false);
    expect((await tv(page)).screen.sx).toBe(0);
    const point = await screenPoint(page);
    await page.mouse.move(point.x, point.y);
    await page.waitForTimeout(300);
    expect((await tv(page)).on).toBe(false);
    await expect.poll(async () => (await tv(page)).on, {timeout: 5000}).toBe(true);
    await expect.poll(async () => (await tv(page)).screen.image, {timeout: 10_000}).toBe(1);   // the warm-up finishes
    await page.mouse.move(720, 450 + 300);                    // off the TV, clear of the edges
    await page.waitForTimeout(1000);
    expect((await tv(page)).on).toBe(true);
    await expect.poll(async () => (await tv(page)).on, {timeout: 5000}).toBe(false);
    await expect.poll(async () => (await tv(page)).screen.sx, {timeout: 10_000}).toBe(0);      // collapsed to nothing
  });

  test('clicking the TV turns it on for the flight in, even without resting on it', async ({page}) => {
    await openRoom(page);
    const point = await screenPoint(page);
    await page.mouse.click(point.x, point.y);
    await expect.poll(async () => (await tv(page)).on, {timeout: APP_TIMEOUT}).toBe(true);
  });
});
