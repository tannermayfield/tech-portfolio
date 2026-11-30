import {test, expect} from '@playwright/test';
import {mode, openRoom, screenPoint, APP_TIMEOUT} from './helpers.js';

// The real SessionTV (session-tv/public/js/room-embed.js) on the 3D TV.
const controls = page => page.evaluate(() => window.__room.controls());
const app = page => page.frames().find(f => f.url().includes('/session-tv/'));
const activeChannel = page => app(page).evaluate(() => document.querySelector('#kw-main .lbl.on')?.dataset.k);
async function clickNode(page, name, options) {
  const p = await page.evaluate(n => window.__room.nodePoint(n), name);
  await page.mouse.click(p.x, p.y, options);
}
async function openOnTV(page) {
  await openRoom(page);
  const tv = await screenPoint(page);
  await page.mouse.click(tv.x, tv.y);
  await expect(page.locator('#app')).toHaveClass(/in-room/, {timeout: APP_TIMEOUT});
  await expect.poll(() => mode(page)).toBe('app');
  await expect.poll(() => app(page)?.evaluate(() => typeof document.getElementById('knob-main').onclick)).toBe('function');
}

test.describe('the real SessionTV on the 3D TV', () => {
  test('opens on the TV, drawing only its tube, exactly in the frame', async ({page}) => {
    await openOnTV(page);
    await expect.poll(() => app(page).evaluate(() => document.body.classList.contains('room-embed'))).toBe(true);
    // measured the moment the room shows the frame: it must already be laid out tube-only
    await expect(page.locator('#app')).toHaveClass(/tube-ready/);
    const path = [];                                       // the tube's left edge, sampled from the moment it shows
    for (let i = 0; i < 20; i++) {
      path.push(await app(page).evaluate(() => +document.querySelector('.crt').getBoundingClientRect().left.toFixed(2)));
      await page.waitForTimeout(50);
    }
    expect(path.every(x => Math.abs(x) < 1), `tube left edge over 1 s: ${path.join(', ')}`).toBe(true);
    const crt = await app(page).evaluate(() => { const r = document.querySelector('.crt').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    const size = await app(page).evaluate(() => [innerWidth, innerHeight]);
    expect(Math.abs(crt[0])).toBeLessThan(1);
    expect(Math.abs(crt[1])).toBeLessThan(1);
    expect(Math.abs(crt[2] - size[0])).toBeLessThan(1.5);
    expect(Math.abs(crt[3] - size[1])).toBeLessThan(1.5);
    const bg = await app(page).evaluate(() => getComputedStyle(document.body).backgroundImage + '|' + getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('none|rgba(0, 0, 0, 0)');
  });

  // A modal's backdrop (the browser's top layer) covers the whole frame and ignores the
  // tube's rounded clip, so the frame itself is clipped to the tube's corners.
  test("everything in the app, even a modal's backdrop, stays inside the tube's rounded corners", async ({page}) => {
    await openOnTV(page);
    const tubeRadius = await app(page).evaluate(() => getComputedStyle(document.querySelector('.crt')).borderRadius);
    expect(tubeRadius).toBe('7% / 10%');
    expect(await page.locator('#app-frame').evaluate(el => getComputedStyle(el).clipPath)).toBe('inset(0px round 7% / 10%)');
  });

  test('the 3D knob changes the channel, and the dial follows', async ({page}) => {
    await openOnTV(page);
    const order = ['class', 'skill', 'project'];
    const before = await activeChannel(page);
    await clickNode(page, 'Ctl_Knob');
    await expect.poll(() => activeChannel(page)).toBe(order[(order.indexOf(before) + 1) % 3]);
    await expect.poll(async () => (await controls(page)).knobDeg, {timeout: 5000}).toBe((order.indexOf(before) + 1) * 120);   // i×120, then one step on
    await clickNode(page, 'Ctl_Knob', {button: 'right'});
    await expect.poll(() => activeChannel(page)).toBe(before);
  });

  test('Menu and Settings open their sheets, and the lamps follow', async ({page}) => {
    await openOnTV(page);
    const guideOpen = () => app(page).evaluate(() => document.getElementById('tv-guide').classList.contains('open'));
    const settingsOpen = () => app(page).evaluate(() => document.getElementById('tv-settings').classList.contains('open'));
    const g0 = await guideOpen();
    await clickNode(page, 'Ctl_Menu');
    await expect.poll(guideOpen).toBe(!g0);
    await expect.poll(async () => (await controls(page)).menuDepth).toBe(g0 ? 0 : 0.002);
    await clickNode(page, 'Ctl_Settings');
    await expect.poll(settingsOpen).toBe(true);
    await expect.poll(async () => (await controls(page)).settingsDepth).toBe(0.002);
    await expect(page.locator('#mirror-settings')).toHaveAttribute('aria-pressed', 'true');
  });

  // The public SessionTV is a read-only preview (preview.js): its timer is disabled, in 2D and
  // so on the 3D TV. Editing it is covered against the stub (inroom.spec) and in jsdom.
  test('the 3D timer follows SessionTV’s read-only preview', async ({page}) => {
    await openOnTV(page);
    await page.frameLocator('#app-frame').locator('#tv-home-start').click();   // START on the screen, like a visitor
    expect(await app(page).evaluate(() => document.getElementById('tv-timer').disabled)).toBe(true);
    await expect(page.locator('#mirror-timer')).toHaveAttribute('aria-disabled', 'true');
    await clickNode(page, 'Ctl_Timer');
    await page.waitForTimeout(800);
    expect((await controls(page)).timerEditing).toBe(false);
    expect((await controls(page)).timerText).toBe('--:--');
  });

  // Sampled through a reload inside the frame (sign-in, "return to demo", a workspace
  // switch): the frame is never visible while SessionTV shows its whole TV.
  test('never a TV inside the TV, even when SessionTV reloads in the frame', async ({page}) => {
    await openOnTV(page);
    const sample = () => page.evaluate(() => {
      const frame = document.getElementById('app-frame');
      let layout = 'unknown';
      try { layout = frame.contentDocument?.body?.classList.contains('room-embed') ? 'room' : 'tv'; } catch {}
      return {visible: getComputedStyle(frame).visibility === 'visible', layout, cls: document.getElementById('app').className, t: Math.round(performance.now())};
    });
    await expect.poll(async () => (await sample()).visible).toBe(true);
    const bad = [];
    await app(page).evaluate(() => setTimeout(() => location.reload(), 50));
    for (let i = 0; i < 75; i++) {                              // ~3 s at 40 ms
      const s = await sample().catch(() => null);
      if (s?.visible && s.layout !== 'room') bad.push(s);
      await page.waitForTimeout(40);
    }
    expect(bad, 'frame visible while SessionTV showed its whole TV').toEqual([]);
    await expect.poll(async () => (await sample()).visible, {timeout: 10_000}).toBe(true);      // back, tube only
    expect((await sample()).layout).toBe('room');
  });

  test('SessionTV on its own (or without enter) keeps its normal TV', async ({page}) => {
    await page.goto('/session-tv/?embed=room');
    await page.waitForSelector('#knob-main');
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => document.body.classList.contains('room-embed'))).toBe(false);
    await expect(page.locator('.tv-panel')).toBeVisible();
  });
});
