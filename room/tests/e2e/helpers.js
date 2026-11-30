import {expect} from '@playwright/test';

// The flight is 1400 ms + a 400 ms fade (pinned in tests/camera.test.mjs). A SessionTV that
// doesn't answer stv/1 (today's) opens full-window 3 s after the click (HANDSHAKE_MS).
// Headless browsers render WebGL in software at 1-6 fps, so allow slow frames on top.
export const APP_TIMEOUT = 8000;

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
