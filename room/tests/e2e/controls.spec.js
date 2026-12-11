import {test, expect} from '@playwright/test';
import {openRoom} from './helpers.js';

const controls = page => page.evaluate(() => window.__room.controls?.());

test.describe('3D TV controls', () => {
  test('controls render at their defaults', async ({page}) => {
    await openRoom(page);
    await expect.poll(() => controls(page)).toMatchObject({knobDeg: 0, dialDeg: 0, menuDepth: 0, settingsDepth: 0, timerText: '--:--'});
  });

  test('the knob and buttons are part of the TV: hovering one names SessionTV', async ({page}) => {
    await openRoom(page);
    const knob = await page.evaluate(() => window.__room.nodePoint('Ctl_Knob'));
    await page.mouse.move(knob.x, knob.y);
    await expect(page.locator('#label')).toHaveText('SessionTV');
  });
});
