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
    const crt = await app(page).evaluate(() => { const r = document.querySelector('.crt').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    const size = await app(page).evaluate(() => [innerWidth, innerHeight]);
    expect(Math.abs(crt[0])).toBeLessThan(1);
    expect(Math.abs(crt[1])).toBeLessThan(1);
    expect(Math.abs(crt[2] - size[0])).toBeLessThan(1.5);
    expect(Math.abs(crt[3] - size[1])).toBeLessThan(1.5);
    const bg = await app(page).evaluate(() => getComputedStyle(document.body).backgroundImage + '|' + getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('none|rgba(0, 0, 0, 0)');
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

  test('SessionTV on its own (or without enter) keeps its normal TV', async ({page}) => {
    await page.goto('/session-tv/?embed=room');
    await page.waitForSelector('#knob-main');
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => document.body.classList.contains('room-embed'))).toBe(false);
    await expect(page.locator('.tv-panel')).toBeVisible();
  });
});
