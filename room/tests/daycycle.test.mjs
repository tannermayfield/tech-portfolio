import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DAY_MS, hourAt, handAngles, skyAt, planeAt} from '../src/daycycle.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);

test('a whole day takes 15 minutes, from any start, and wraps at midnight', () => {
  assert.equal(DAY_MS, 15 * 60 * 1000);
  near(hourAt(0, 9.5), 9.5);
  near(hourAt(DAY_MS, 9.5), 9.5);
  near(hourAt(DAY_MS / 2, 9.5), 21.5);
  near(hourAt(DAY_MS * 0.75, 12), 6);                      // past midnight
  near(hourAt(37500, 23.5), 0.5);                          // 37.5 s is one hour
});

test("the clock's hands show the hour of the day", () => {
  assert.deepEqual(handAngles(0), {hour: 0, minute: 0});
  assert.deepEqual(handAngles(3), {hour: 90, minute: 0});
  near(handAngles(15.5).hour, 105); near(handAngles(15.5).minute, 180);      // half past three
  near(handAngles(23.75).hour, 352.5); near(handAngles(23.75).minute, 270);
});

test('daylight by day, lamps by night, and neither switches abruptly', () => {
  assert.ok(skyAt(12.5).day > 0.95 && skyAt(12.5).lamps < 0.02);
  for (const h of [0, 2, 23]) assert.ok(skyAt(h).day < 0.08 && skyAt(h).lamps > 0.95, `hour ${h}`);
  for (let h = 0; h < 24; h += 1 / 60) {
    const a = skyAt(h), b = skyAt((h + 1 / 60) % 24);
    for (const k of ['day', 'lamps', 'stars', 'warm']) {
      assert.ok(a[k] >= 0 && a[k] <= 1, `${k} at ${h}: ${a[k]}`);
      assert.ok(Math.abs(a[k] - b[k]) < 0.05, `${k} jumps at ${h}`);
    }
  }
});

test('stars only at night, warm light only around sunrise and sunset', () => {
  assert.equal(skyAt(13).stars, 0);
  assert.ok(skyAt(1).stars > 0.9);
  assert.ok(skyAt(18.7).warm > 0.5, `sunset ${skyAt(18.7).warm}`);
  assert.ok(skyAt(6.3).warm > 0.5, `sunrise ${skyAt(6.3).warm}`);
  assert.ok(skyAt(12.5).warm < 0.05 && skyAt(0).warm < 0.05);
});

test('the sun sets over the sea, straight out of the back window', () => {
  const s = skyAt(18.9).sun;                               // unit vector: x right, y up, -z out of the back window
  near(Math.hypot(...s), 1, 1e-9);
  const azimuth = Math.atan2(s[0], -s[2]) * 180 / Math.PI, elevation = Math.asin(s[1]) * 180 / Math.PI;
  assert.ok(azimuth > -34 && azimuth < -14, `azimuth ${azimuth}`);
  assert.ok(elevation > -6 && elevation < 8, `elevation ${elevation}`);
  assert.ok(skyAt(12.5).sun[1] > 0.7, 'high at noon');
  assert.ok(skyAt(0.5).sun[1] < -0.5, 'far below at midnight');
});

test('a plane crosses now and then, and is otherwise out of sight', () => {
  let seen = 0;
  for (let t = 0; t < DAY_MS; t += 1000) { const p = planeAt(t); if (p) { seen++; assert.ok(p.along >= 0 && p.along <= 1); } }
  assert.ok(seen > 60 && seen < DAY_MS / 1000 / 2, `${seen} s with a plane`);
});
