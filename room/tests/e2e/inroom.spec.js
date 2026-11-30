import {test, expect} from '@playwright/test';
import {mode, openRoom, screenPoint, APP_TIMEOUT} from './helpers.js';

const controls = page => page.evaluate(() => window.__room.controls());
const stubFrame = page => page.frames().find(f => f.url().includes('/__stv-stub/'));
const stub = page => stubFrame(page).evaluate(() => ({...window.stub}));

async function openOnTV(page, which = 'stub') {
  await openRoom(page, `?stv=${which}`);
  const tv = await screenPoint(page);
  await page.mouse.click(tv.x, tv.y);
  const clicked = Date.now();
  await expect(page.locator('#app')).toBeVisible({timeout: APP_TIMEOUT});
  await expect.poll(() => mode(page)).toBe('app');
  return clicked;
}
async function frameGap(page) {
  const box = await page.locator('#app-frame').boundingBox(), r = await page.evaluate(() => window.__room.screenRect());
  return Math.max(Math.abs(box.x - r.left), Math.abs(box.y - r.top), Math.abs(box.x + box.width - r.right), Math.abs(box.y + box.height - r.bottom));
}
async function clickNode(page, name, options) {
  const p = await page.evaluate(n => window.__room.nodePoint(n), name);
  await page.mouse.click(p.x, p.y, options);
}

test.describe('SessionTV on the 3D TV', () => {
  test('with a SessionTV that answers, the app opens on the TV, not full-window', async ({page}) => {
    await openOnTV(page);
    await expect(page.locator('#app')).toHaveClass(/in-room/);
    await expect.poll(() => frameGap(page)).toBeLessThanOrEqual(3);
    const a = await page.evaluate(() => window.__room.frames());
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.__room.frames())).toBeGreaterThan(a);
    expect(await page.evaluate(() => window.__room.tv().on)).toBe(true);
    await expect.poll(async () => (await stub(page)).entered).toBe(true);   // told to switch to room mode
  });

  test('leaving resets the 3D panel', async ({page}) => {
    await openOnTV(page);
    await clickNode(page, 'Ctl_Knob');
    await clickNode(page, 'Ctl_Settings');
    await expect.poll(async () => (await controls(page)).settingsDepth).toBe(0.002);
    await clickNode(page, 'Ctl_Timer');
    await expect.poll(async () => (await controls(page)).timerEditing).toBe(true);
    await page.locator('#app-back').click();
    await expect.poll(() => mode(page), {timeout: APP_TIMEOUT}).toBe('room');
    expect(await controls(page)).toMatchObject({knobDeg: 0, settingsDepth: 0, menuDepth: 0, timerText: '--:--', timerEditing: false});
    await expect(page.locator('#mirror-settings')).toHaveAttribute('aria-pressed', 'false');
  });

  test('after editing the timer, Esc still leaves', async ({page}) => {
    await openOnTV(page);
    await page.locator('#mirror-timer').focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await stub(page)).editing).toBe(true);
    await page.keyboard.type('43');
    await page.keyboard.press('Escape');                      // the app's own Esc: cancels the edit
    await expect.poll(async () => (await stub(page)).editing).toBe(false);
    expect(await mode(page)).toBe('app');
    await expect(page.locator('#mirror-timer')).toBeFocused();   // focus comes back to the room
    await page.keyboard.press('Escape');
    await expect.poll(() => mode(page), {timeout: APP_TIMEOUT}).toBe('room');
  });

  // No outlines on the TV: keyboard focus brightens the 3D control instead, and a click
  // (even one that leaves focus on a twin) never shows anything.
  test('keyboard focus brightens its 3D control; no outline, and never after a click', async ({page}) => {
    await openOnTV(page);
    expect(await page.locator('#mirror-ring').count()).toBe(0);
    await page.locator('#app-back').focus();
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');          // Back → new tab → the knob's twin
    await expect(page.locator('#mirror-knob')).toBeFocused();
    await expect.poll(async () => (await controls(page)).focused).toBe('knob-main');
    await page.keyboard.press('Tab');
    await expect.poll(async () => (await controls(page)).focused).toBe('menu');
    await page.mouse.click(5, 450);                                              // a click away clears it
    await expect.poll(async () => (await controls(page)).focused).toBe(null);
    await clickNode(page, 'Ctl_Timer');                                          // edit by mouse, then leave the edit
    await expect.poll(async () => (await stub(page)).editing).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await stub(page)).editing).toBe(false);
    await expect(page.locator('#mirror-timer')).toBeFocused();                   // focus is back in the room for Esc…
    expect((await controls(page)).focused).toBe(null);                          // …but nothing lights up
  });

  test('the 3D knob turns the channel', async ({page}) => {
    await openOnTV(page);
    await clickNode(page, 'Ctl_Knob');
    await expect.poll(async () => (await stub(page)).index).toBe(1);
    await expect.poll(async () => (await controls(page)).knobDeg, {timeout: 5000}).toBe(120);
    await clickNode(page, 'Ctl_Knob', {button: 'right'});
    await expect.poll(async () => (await stub(page)).index).toBe(0);
    await expect.poll(async () => (await controls(page)).knobDeg, {timeout: 5000}).toBe(360);   // the short way forward
    await page.keyboard.down('Shift');                          // mouse.click has no modifiers option
    await clickNode(page, 'Ctl_Knob');
    await page.keyboard.up('Shift');
    await expect.poll(async () => (await stub(page)).index).toBe(2);
  });

  test('scrolling on the knob turns it once per 350 ms', async ({page}) => {
    await openOnTV(page);
    // two notches in the same instant (mouse.wheel calls can land >350 ms apart in a software-rendered browser)
    await page.evaluate(() => {
      const p = window.__room.nodePoint('Ctl_Knob'), stage = document.getElementById('stage');
      for (let i = 0; i < 2; i++) stage.dispatchEvent(new WheelEvent('wheel', {deltaY: 100, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true}));
    });
    await expect.poll(async () => (await stub(page)).index).toBe(1);
    await page.waitForTimeout(500);
    expect((await stub(page)).commands.length).toBe(1);
  });

  test('Menu lights and stays in while the guide is open', async ({page}) => {
    await openOnTV(page);
    await clickNode(page, 'Ctl_Menu');
    await expect.poll(async () => (await controls(page)).menuDepth).toBe(0.002);
    await expect(page.locator('#mirror-menu')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(400);
    expect((await controls(page)).menuDepth).toBe(0.002);
    await clickNode(page, 'Ctl_Menu');
    await expect.poll(async () => (await controls(page)).menuDepth).toBe(0);
  });

  test('the timer edits on the 3D display, typing into the app', async ({page}) => {
    await openOnTV(page);
    await clickNode(page, 'Ctl_Timer');
    await expect.poll(async () => (await stub(page)).editing).toBe(true);
    await page.keyboard.type('43');
    await expect.poll(async () => (await controls(page)).timerText).toBe('--:43');
  });

  test('keyboard mirror', async ({page}) => {
    await openOnTV(page);
    await page.locator('#mirror-knob').focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await stub(page)).index).toBe(1);
    await expect(page.locator('#mirror-knob')).toHaveAttribute('aria-label', 'Channel knob: Skills');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await stub(page)).menu).toBe(true);
  });

  test('a silent SessionTV falls back to full-window within 3 s of the click', async ({page}) => {
    const clicked = await openOnTV(page, 'silent');
    expect(Date.now() - clicked).toBeLessThan(3500 + 1500);       // + slack for a software-rendered test browser
    const box = await page.locator('#app').boundingBox(), vp = page.viewportSize();
    expect(box).toEqual({x: 0, y: 0, width: vp.width, height: vp.height});
    await expect(page.locator('#app')).not.toHaveClass(/in-room/);
    const frameBox = await page.locator('#app-frame').boundingBox();
    expect(frameBox).toEqual({x: 0, y: 0, width: vp.width, height: vp.height});
    expect(await page.locator('#app-frame').getAttribute('src')).toContain('/__stv-stub/?silent');   // same frame, no reload
  });

  test('a late answer is ignored', async ({page}) => {
    await openOnTV(page, 'late');
    await page.waitForTimeout(5000);
    await expect(page.locator('#app')).not.toHaveClass(/in-room/);
    await expect(page.locator('#mirror-knob')).toBeHidden();
    expect((await stub(page)).entered).toBe(false);           // stays in its normal, full-window layout
  });

  test('resize while in-room keeps the frame on the screen', async ({page}) => {
    await openOnTV(page);
    await page.setViewportSize({width: 1600, height: 900});
    await expect.poll(() => frameGap(page)).toBeLessThanOrEqual(3);
  });

  test('leaving mid-timer-edit drops the frame', async ({page}) => {
    await openOnTV(page);
    await clickNode(page, 'Ctl_Timer');
    await expect.poll(async () => (await stub(page)).editing).toBe(true);
    await page.locator('#app-back').click();
    await expect.poll(() => mode(page), {timeout: APP_TIMEOUT}).toBe('room');
    expect(await page.locator('#app-frame').getAttribute('src')).toBeNull();
    expect(page.frames().some(f => f.url().includes('/__stv-stub/'))).toBe(false);
    await page.keyboard.type('430');
    expect(await mode(page)).toBe('room');
  });

  test('phones keep full-window even when SessionTV answers', async ({browser}) => {
    const context = await browser.newContext({viewport: {width: 390, height: 844}});
    const page = await context.newPage();
    try {
      await openOnTV(page);
      await expect(page.locator('#app')).not.toHaveClass(/in-room/);
      const box = await page.locator('#app').boundingBox();
      expect(box).toEqual({x: 0, y: 0, width: 390, height: 844});
      expect(await page.locator('#app-frame').getAttribute('src')).toMatch(/\/session-tv\/$/);
    } finally {
      await context.close();
    }
  });
});
