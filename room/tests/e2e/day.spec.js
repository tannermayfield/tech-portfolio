import {test, expect} from '@playwright/test';
import {mode, openRoom, screenPoint} from './helpers.js';

const day = page => page.evaluate(() => window.__room.day());
const at = (page, hour) => page.evaluate(h => window.__room.setHour(h), hour);
const TV_PARTS = ['TVBaked', 'TVHardware', 'TVScreen', 'Ctl_Knob', 'Ctl_Menu', 'Ctl_Settings', 'Ctl_Timer'];
const HOTSPOTS = ['about-me', 'server-rack', 'certifications', 'desk', 'globe', 'hoop', 'radio'].map(id => `Hotspot_${id}`);

test.describe('the furnished room', () => {
  test('the TV and the close-ups can be picked; the rest of the furniture does nothing', async ({page}) => {
    await openRoom(page);
    expect((await page.evaluate(() => window.__room.pickable())).sort()).toEqual([...TV_PARTS, ...HOTSPOTS].sort());
    const boxes = await page.evaluate(names => names.map(name => window.__room.projectBox(name)), ['TVBaked', 'TVHardware', ...HOTSPOTS]);
    const onTV = (x, y) => boxes.some(b => x > b.left - 20 && x < b.right + 20 && y > b.top - 20 && y < b.bottom + 20);
    // facing the TV: the piano, the clock, the book shelves, the beanbag, the floor (skipping the TV and the About Me board);
    // then turned round to the sofa and door
    const points = [[60, 470], [150, 250], [720, 140], [1250, 300], [1350, 600], [720, 860]];
    for (const [x, y] of points) {
      if (onTV(x, y)) continue;
      await page.mouse.move(x, y);
      await expect(page.locator('#label')).toBeHidden();
      await page.mouse.click(x, y);
    }
    await page.evaluate(() => window.__room.aim(190));                    // the door and the sofa; the hoop is off to the left
    for (const [x, y] of [[720, 450], [900, 500], [720, 850]]) {
      await page.mouse.move(x, y);
      await expect(page.locator('#label')).toBeHidden();
      await page.mouse.click(x, y);
    }
    await page.waitForTimeout(600);
    expect(await mode(page)).toBe('room');
    expect(await page.evaluate(() => location.hash)).toBe('');
  });

  test("the wall clock shows the visitor's own time, whatever the room's", async ({page}) => {
    await openRoom(page);
    for (const h of [3.2, 15.5]) {
      await at(page, h);
      await expect.poll(async () => Math.abs((await day(page)).hour - h)).toBeLessThan(0.3);
      const {clock, local} = {...await day(page), local: await page.evaluate(() => { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; })};
      const off = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
      expect(off(clock.hour, (local % 12) * 30)).toBeLessThan(0.6);
      expect(off(clock.minute, (local % 1) * 360)).toBeLessThan(6);
    }
  });

  test('the icons hold morning, afternoon and night, and Cycle lets the day run', async ({page}) => {
    await openRoom(page);
    const button = name => page.locator('#times').getByRole('button', {name});
    await expect(page.locator('#times button')).toHaveCount(4);
    expect(await page.locator('#times button').evaluateAll(all => all.map(b => b.getAttribute('aria-label')))).toEqual(['Morning', 'Afternoon', 'Night', 'Cycle']);
    await expect(button('Cycle')).toHaveAttribute('aria-pressed', 'true');
    const fromHour = (a, b) => Math.min(Math.abs(a - b), 24 - Math.abs(a - b));       // midnight is both 0 and 24
    for (const [name, hour] of [['Morning', 6.15], ['Night', 0], ['Afternoon', 14]]) {
      await button(name).click();
      await expect(button(name)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#times [aria-pressed="true"]')).toHaveCount(1);
      await expect.poll(async () => fromHour((await day(page)).hour, hour), {timeout: 15_000}).toBeLessThan(1e-5);
    }
    await button('Night').click();
    await expect.poll(async () => (await day(page)).outside.stars, {timeout: 15_000}).toBeGreaterThan(0.95);
    await button('Afternoon').click();
    await expect.poll(async () => (await day(page)).hour, {timeout: 15_000}).toBeCloseTo(14, 5);
    await page.waitForTimeout(1500);
    expect((await day(page)).hour).toBeCloseTo(14, 5);
    await button('Cycle').click();
    await expect.poll(async () => (await day(page)).hour, {timeout: 10_000}).toBeGreaterThan(14.01);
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
