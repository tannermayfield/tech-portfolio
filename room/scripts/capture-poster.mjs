// Screenshot SessionTV's screen (.crt) from the public demo at its desktop layout size,
// for the room's TV to show before anyone clicks it. Needs the dev server (npm run dev).
import {chromium} from '@playwright/test';
import {fileURLToPath} from 'node:url';

const url = process.env.POSTER_URL || 'http://localhost:4180/session-tv/';
const out = fileURLToPath(new URL('../public/assets/tv-poster.jpg', import.meta.url));
const browser = await chromium.launch({channel: 'msedge'});
try {
  const page = await browser.newPage({viewport: {width: 1280, height: 628}, deviceScaleFactor: 1.5, reducedMotion: 'reduce'});
  await page.goto(url, {waitUntil: 'networkidle'});
  const crt = page.locator('.crt').first();
  await crt.waitFor({state: 'visible'});
  await page.waitForTimeout(1500);                      // let the demo finish drawing
  await crt.screenshot({path: out, type: 'jpeg', quality: 85, animations: 'disabled'});
  console.log('poster ->', out);
} finally {
  await browser.close();
}
