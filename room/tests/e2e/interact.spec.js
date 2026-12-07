import {test, expect} from '@playwright/test';
import {mode, openRoom, screenPoint} from './helpers.js';

// headings (degrees from the TV, positive to the left) that bring each close-up's subject into view
const SUBJECTS = [['about-me', 'About Me', 40], ['server-rack', 'Server Rack', -45], ['certifications', 'Certifications', -115],
  ['desk', 'Desk', -135], ['globe', 'Globe', -95], ['hoop', 'Basketball Hoop', 155]];

async function open(page, id, yaw) {
  await page.evaluate(y => window.__room.aim(y), yaw);
  const point = await screenPoint(page, id);
  await page.mouse.move(point.x, point.y);
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => mode(page), {timeout: 10_000}).toBe('focused');
}

test.describe('close-ups', () => {
  test('each one is named on hover, opens on a click, and Back returns to the room', async ({page}) => {
    test.setTimeout(150_000);                                            // five round trips on a software renderer
    await openRoom(page);
    for (const [id, name, yaw] of SUBJECTS.filter(([id]) => id !== 'hoop')) {
      await page.evaluate(y => window.__room.aim(y), yaw);
      const point = await screenPoint(page, id);
      await page.mouse.move(point.x, point.y);
      await expect(page.locator('#label')).toHaveText(name);
      await page.mouse.click(point.x, point.y);
      await expect.poll(() => mode(page), {timeout: 10_000}).toBe('focused');
      expect(await page.evaluate(() => location.hash)).toBe(`#${id}`);
      await expect(page.locator('#zoom-back')).toBeVisible();
      await expect(page.locator('#menu')).toBeHidden();
      // the subject is in view (the rack sits to the left so the whole projector screen shows too)
      const centre = await screenPoint(page, id), size = page.viewportSize();
      expect(centre.x).toBeGreaterThan(0); expect(centre.x).toBeLessThan(size.width);
      expect(centre.y).toBeGreaterThan(0); expect(centre.y).toBeLessThan(size.height);
      await page.locator('#zoom-back').click();
      await expect.poll(() => mode(page), {timeout: 10_000}).toBe('room');
      await expect(page.locator('#zoom')).toBeHidden();
      expect(await page.evaluate(() => location.hash)).toBe('');
    }
  });

  test('Esc leaves a close-up too, and a shared link opens one', async ({page}) => {
    await page.goto('#certifications');
    await expect.poll(() => mode(page), {timeout: 30_000}).toBe('focused');
    await expect(page.locator('#zoom-back')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect.poll(() => mode(page), {timeout: 10_000}).toBe('room');
  });

  test('the globe spins with a sideways scroll, a drag, or the arrow keys', async ({page}) => {
    await openRoom(page);
    await open(page, 'globe', -95);
    await expect(page.locator('#zoom-hint')).toHaveText(/spin the globe/);
    await expect.poll(async () => (await page.evaluate(() => window.__room.globe())).live, {timeout: 10_000}).toBe(1);
    await page.mouse.move(720, 450);
    await page.mouse.wheel(120, 0);
    await expect.poll(async () => (await page.evaluate(() => window.__room.globe())).angle).toBeLessThan(-0.3);
    const before = (await page.evaluate(() => window.__room.globe())).angle;
    await page.mouse.down(); await page.mouse.move(900, 450, {steps: 6}); await page.mouse.up();
    expect((await page.evaluate(() => window.__room.globe())).angle).toBeGreaterThan(before + 0.4);
    const after = (await page.evaluate(() => window.__room.globe())).angle;
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await page.evaluate(() => window.__room.globe())).angle).toBeLessThan(after - 0.05);
    await page.keyboard.press('Escape');
    await expect.poll(() => mode(page), {timeout: 10_000}).toBe('room');
  });
});

test.describe('the hoop', () => {
  test('a click on it starts the game; a swipe up shoots; Back stops it', async ({page}) => {
    await openRoom(page);
    await open(page, 'hoop', 155);
    await expect(page.locator('#hoop-hud')).toBeVisible();
    await expect(page.locator('#hoop-spots button')).toHaveText(['Free throw', 'Foot of the bed', 'Middle of the room', 'By the desk']);
    await expect(page.locator('#hoop-spots button[aria-pressed="true"]')).toHaveText('Free throw');
    expect(await page.evaluate(() => window.__room.game())).toMatchObject({active: true, spot: 'free-throw', made: 0, shots: 0});
    // a quick flick up the screen, above the HUD
    await page.mouse.move(720, 620); await page.mouse.down();
    await page.mouse.move(720, 500, {steps: 3}); await page.mouse.move(720, 320, {steps: 3});
    await page.mouse.up();
    await expect.poll(async () => (await page.evaluate(() => window.__room.game())).shots).toBe(1);
    await expect.poll(async () => (await page.evaluate(() => window.__room.game())).flying, {timeout: 10_000}).toBe(false);
    await expect(page.locator('#hoop-score')).toHaveText(/ \/ 1$/);
    // a fair shot goes in
    await page.evaluate(() => window.__room.shoot({power: 1, aim: 0}));
    await expect.poll(async () => (await page.evaluate(() => window.__room.game())).made, {timeout: 10_000}).toBeGreaterThan(0);
    await page.locator('#zoom-back').click();
    await expect.poll(() => mode(page), {timeout: 10_000}).toBe('room');
    await expect(page.locator('#hoop-hud')).toBeHidden();
    expect((await page.evaluate(() => window.__room.game())).active).toBe(false);
  });

  test('another spot moves the shooter there', async ({page}) => {
    await openRoom(page);
    await open(page, 'hoop', 155);
    const at = () => page.evaluate(() => window.__room.room().camera.position.toArray());
    const first = await at();
    await page.getByRole('button', {name: 'Middle of the room'}).click();
    await expect(page.locator('#hoop-spots button[aria-pressed="true"]')).toHaveText('Middle of the room');
    await expect.poll(async () => Math.hypot(...(await at()).map((v, i) => v - [0, 1.45, 0.55][i])), {timeout: 10_000}).toBeLessThan(0.01);
    expect(Math.hypot(...first.map((v, i) => v - [-1.12, 1.45, 2.15][i]))).toBeLessThan(0.01);
    expect((await page.evaluate(() => window.__room.game())).spot).toBe('middle');
  });
});
