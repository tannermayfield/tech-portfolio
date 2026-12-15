import {test, expect} from '@playwright/test';
import {mode, openRoom, screenPoint} from './helpers.js';

// headings (degrees from the TV, positive to the left) that bring each close-up's subject into view
const SUBJECTS = [['about-me', 'About Me', 50], ['server-rack', 'Server Rack', -45], ['certifications', 'Certifications', -115],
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
      // the subject is in view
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
    await expect(page.locator('#zoom-hint')).toHaveText(/spin and tilt it/);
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

test.describe('the globe', () => {
  test('is lit from the start; a language, or a country, typed or clicked, is ready to learn', async ({page}) => {
    await openRoom(page);
    expect((await page.evaluate(() => window.__room.globe())).live).toBe(1);          // its brighter face, before any click
    await open(page, 'globe', -95);
    await expect(page.locator('#learn')).toBeVisible();
    await expect(page.locator('#learn-start')).toBeHidden();
    await expect.poll(async () => (await page.evaluate(() => window.__room.globe())).loaded, {timeout: 15_000}).toBe(true);
    // typed: the list shows languages, then countries
    await page.locator('#learn-input').fill('jap');
    await expect(page.locator('#learn-list .learn-option').first()).toContainText('Japanese');
    await page.keyboard.press('Enter');
    await expect(page.locator('#learn-start')).toHaveText('Start learning Japanese');
    expect(await page.evaluate(() => window.__room.globe())).toMatchObject({language: 'Japanese', country: 'Japan'});
    // it turns Japan to the front and stops there
    await expect.poll(() => page.evaluate(() => Math.abs(window.__room.globe().angle - window.__room.room().globe.angleToFace(138, 37))), {timeout: 15_000}).toBeLessThan(0.05);
    await page.waitForTimeout(1500);
    // clicked: the country now in the middle of the globe
    const point = await page.evaluate(() => window.__room.blenderPoint([3.07, -0.8, 0.92]));
    await page.mouse.click(point.x, point.y);
    await expect.poll(async () => (await page.evaluate(() => window.__room.globe())).language).not.toBeNull();
    // the box names just the kind of language, not the country with it
    const picked = await page.evaluate(() => window.__room.globe());
    expect(picked.box).toBe(picked.variant);
    expect(picked.box).not.toContain('—');
    expect(picked.lit).toBe(true);
    // the open list, before anything is typed, switches between every language and every country
    await page.locator('#learn-toggle').click();
    await expect(page.locator('.learn-switch button')).toHaveText(['Languages', 'Countries']);
    await expect(page.locator('.learn-switch button[aria-pressed="true"]')).toHaveText('Languages');
    await page.locator('.learn-switch button', {hasText: 'Countries'}).click();
    await expect(page.locator('.learn-switch button[aria-pressed="true"]')).toHaveText('Countries');
    await expect(page.locator('#learn-list .learn-option').first()).toContainText('Afghanistan');
    await page.locator('#learn-toggle').click();
    // the arrow keys belong to the list while typing, not to the globe
    const angle = (await page.evaluate(() => window.__room.globe())).angle;
    await page.locator('#learn-input').fill('spa');
    await page.keyboard.press('ArrowDown');
    expect((await page.evaluate(() => window.__room.globe())).angle).toBe(angle);
    // back in the room, no country stays lit
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await expect.poll(() => mode(page), {timeout: 10_000}).toBe('room');
    expect((await page.evaluate(() => window.__room.globe())).lit).toBe(false);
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
    expect(Math.hypot(...first.map((v, i) => v - [-1.12, 1.45, 1.8][i]))).toBeLessThan(0.01);
    expect((await page.evaluate(() => window.__room.game())).spot).toBe('middle');
  });

  // the shared leaderboard's two database functions, answered here so the tests never touch the real one
  async function stubBoard(page, entries = []) {
    const sent = [];
    await page.route('**/rest/v1/rpc/**', async route => {
      const body = route.request().postDataJSON();
      if (route.request().url().endsWith('/submit_hoop_score')) {
        sent.push(body);
        entries = [...entries, {rank: 0, initials: body.p_initials, value: body.p_value}].sort((a, b) => b.value - a.value).map((e, i) => ({...e, rank: i + 1}));
        return route.fulfill({json: entries.find(e => e.initials === body.p_initials).rank});
      }
      return route.fulfill({json: entries});
    });
    return sent;
  }
  const game = page => page.evaluate(() => window.__room.game());

  test('Timed: the clock starts on the first shot; at the buzzer a good score goes on the leaderboard under three initials', async ({page}) => {
    const sent = await stubBoard(page, [{rank: 1, initials: 'ACE', value: 30}]);
    await openRoom(page);
    await open(page, 'hoop', 155);
    await expect(page.locator('#hoop-modes button')).toHaveText(['Free shots', 'Timed', 'Moving', 'Around the world']);
    await page.getByRole('button', {name: 'Timed'}).click();
    await expect(page.locator('#hoop-modes button[aria-pressed="true"]')).toHaveText('Timed');
    await expect(page.locator('#hoop-spots-row')).toBeHidden();
    await expect(page.locator('#hoop-status')).toHaveText('1:00');
    await expect(page.locator('#hoop-hint')).toContainText('clock starts on your first shot');
    expect(await game(page)).toMatchObject({mode: 'timed', phase: 'ready', spot: 'timed'});
    await expect.poll(async () => (await game(page)).ready, {timeout: 10_000}).toBe(true);
    await page.evaluate(() => window.__room.shoot({power: 1, aim: 0}));
    await expect.poll(async () => (await game(page)).made, {timeout: 10_000}).toBe(1);
    expect((await game(page)).phase).toBe('playing');
    await expect(page.locator('#hoop-status')).not.toHaveText('1:00');
    await page.evaluate(() => window.__room.skipGame(60_000));                 // the rest of the minute, at once
    await expect.poll(async () => (await game(page)).phase, {timeout: 10_000}).toBe('over');
    await expect(page.locator('#hoop-board')).toBeVisible();
    await expect(page.locator('#hoop-board-title')).toHaveText('Timed: most baskets');
    await expect(page.locator('#hoop-result')).toHaveText('You made 1 basket.');
    await expect(page.locator('#hoop-name')).toBeVisible();
    await page.locator('#hoop-initials').fill('t.j9m');
    await expect(page.locator('#hoop-initials')).toHaveValue('TJM');
    await page.getByRole('button', {name: 'Save'}).click();
    await expect(page.locator('#hoop-board-list li.mine')).toContainText('TJM');
    await expect(page.locator('#hoop-board-list li')).toHaveText(['1ACE30 baskets', '2TJM1 basket']);
    expect(sent).toEqual([{p_mode: 'timed', p_initials: 'TJM', p_value: 1}]);
    await expect(page.locator('#hoop-name')).toBeHidden();
    await page.getByRole('button', {name: 'Play again'}).click();
    expect(await game(page)).toMatchObject({mode: 'timed', phase: 'ready', made: 0});
    await expect(page.locator('#hoop-board')).toBeHidden();
  });

  test('Around the world: a basket moves you to the next spot; three misses in a row send you back to the first', async ({page}) => {
    test.setTimeout(90_000);                    // five full shots on top of loading the full-quality room (about 47 s here)
    await stubBoard(page);
    await openRoom(page);
    await open(page, 'hoop', 155);
    await page.getByRole('button', {name: 'Around the world'}).click();
    const settle = () => expect.poll(async () => { const g = await game(page); return g.ready && !g.flying && !g.moving; }, {timeout: 10_000}).toBe(true);
    await settle();
    expect(await game(page)).toMatchObject({mode: 'world', spot: 'world-1', stop: 0});
    await expect(page.locator('#hoop-score')).toHaveText('1 of 7');
    await page.evaluate(() => window.__room.shoot({power: 1, aim: 0}));
    await expect.poll(async () => (await game(page)).stop, {timeout: 10_000}).toBe(1);
    await settle();
    const {at} = await game(page);
    const camera = await page.evaluate(() => window.__room.room().camera.position.toArray());
    expect(Math.hypot(camera[0] - at[0], -camera[2] - at[1])).toBeLessThan(0.01);      // the shooter is at spot 2
    await expect(page.locator('#hoop-score')).toHaveText('2 of 7');
    for (let miss = 1; miss <= 3; miss++) {
      await page.evaluate(() => window.__room.shoot({power: 0.5, aim: 0}));
      await expect.poll(async () => (await game(page)).flying, {timeout: 10_000}).toBe(false);
      if (miss < 3) await expect(page.locator('#hoop-status .miss.on')).toHaveCount(miss);
    }
    expect(await game(page)).toMatchObject({stop: 0, misses: 0, restarts: 1, phase: 'playing'});
    await expect(page.locator('#hoop-hint')).toHaveText('Three misses: back to the start');
  });

  test('Moving: the shooter slides along once the clock starts, and a wide swipe goes well wide', async ({page}) => {
    await stubBoard(page);
    await openRoom(page);
    await open(page, 'hoop', 155);
    await page.getByRole('button', {name: 'Moving'}).click();
    await expect.poll(async () => (await game(page)).ready, {timeout: 10_000}).toBe(true);
    // a swipe leaning 45 degrees
    await page.mouse.move(720, 620); await page.mouse.down();
    await page.mouse.move(810, 530, {steps: 3}); await page.mouse.move(900, 440, {steps: 3});
    await page.mouse.up();
    await expect.poll(async () => (await game(page)).shots).toBe(1);
    const x = () => page.evaluate(() => window.__room.room().camera.position.x);
    const before = await x();
    await expect.poll(async () => Math.abs((await x()) - before), {timeout: 10_000}).toBeGreaterThan(0.2);
    await expect.poll(async () => (await game(page)).made === 0 && !(await game(page)).flying, {timeout: 10_000}).toBe(true);
    expect(['Way wide', 'Missed', 'Off the board']).toContain((await game(page)).result);
  });

  test('the leaderboard opens from its button for each game, and says when it is only this device\u2019s', async ({page}) => {
    await page.route('**/rest/v1/rpc/**', route => route.fulfill({status: 404, json: {message: 'Could not find the function'}}));
    await openRoom(page);
    await open(page, 'hoop', 155);
    await page.getByRole('button', {name: 'Around the world'}).click();
    await page.getByRole('button', {name: 'Leaderboard'}).click();
    await expect(page.locator('#hoop-board-title')).toHaveText('Around the world: fastest times');
    await expect(page.locator('#hoop-board-list li')).toHaveText(['No scores yet. Be the first!']);
    await expect(page.locator('#hoop-board-note')).toContainText('kept on this device');
    await expect(page.locator('#hoop-again')).toBeHidden();
    await page.getByRole('button', {name: 'Close'}).click();
    await expect(page.locator('#hoop-board')).toBeHidden();
    await expect(page.getByRole('button', {name: 'Leaderboard'})).toHaveAttribute('aria-expanded', 'false');
  });
});
