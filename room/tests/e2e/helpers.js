import {expect} from '@playwright/test';

export const mode = page => page.evaluate(() => window.__room?.state().mode);
export const look = page => page.evaluate(() => window.__room.look());

export async function openRoom(page, path = '') {
  await page.goto(path);
  await expect.poll(() => mode(page), {timeout: 30_000}).toBe('room');
}

export async function screenPoint(page, id = 'sessiontv') {
  return page.evaluate(objectId => window.__room.screenPoint(objectId), id);
}

export async function drag(page, from, dx, dy = 0) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, {steps: 8});
  await page.mouse.up();
}
