import {test, expect} from '@playwright/test';

// The shipped bundle (vite build, served by vite preview on 4181) — no dev-only test hook,
// decoders bundled by Vite. Everything else runs against the dev server.
test('the production build loads, opens SessionTV and returns', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(message.text()); });
  // /icon.svg belongs to the portfolio build, which `vite preview` of the room alone doesn't serve
  page.on('response', response => { if (response.status() >= 400 && new URL(response.url()).pathname !== '/icon.svg') errors.push(`${response.status()} ${response.url()}`); });
  await page.goto('http://localhost:4181/room/');
  await expect(page.locator('#loader')).toBeHidden({timeout: 30_000});
  expect(await page.evaluate(() => typeof window.__room)).toBe('undefined');
  await page.getByRole('button', {name: 'Projects'}).click();
  await page.getByRole('button', {name: 'Open SessionTV'}).focus();      // no test hook here to find the TV on screen: the keyboard's way in
  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toBeVisible({timeout: 5000});
  const iframe = page.locator('#app-frame');
  await expect(iframe).toHaveAttribute('src', '/session-tv/?embed=room');
  const embedded = new URL(await iframe.getAttribute('src'), page.url());
  const direct = new URL('/session-tv/', page.url());
  const embeddedResponse = await page.request.get(embedded.href);
  const directResponse = await page.request.get(direct.href);
  expect(embeddedResponse.ok() && directResponse.ok()).toBe(true);
  expect(await embeddedResponse.text()).toBe(await directResponse.text());
  await page.locator('#app-back').click();
  await expect(page.locator('#app')).toBeHidden();
  expect(errors).toEqual([]);
});
