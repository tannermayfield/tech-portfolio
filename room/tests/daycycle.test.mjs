import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DAY_MS, DAY_MODES, HELD, chooseDay, dayHour, hourAt, handAngles, localHour, skyAt, startDay, planeAt} from '../src/daycycle.js';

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

test('the sun sets over the sea, in the window as seen from where the visitor stands', () => {
  const s = skyAt(18.9).sun;                               // unit vector: x right, y up, -z out of the back window
  near(Math.hypot(...s), 1, 1e-9);
  const azimuth = Math.atan2(s[0], -s[2]) * 180 / Math.PI, elevation = Math.asin(s[1]) * 180 / Math.PI;
  assert.ok(azimuth > -64 && azimuth < -46, `azimuth ${azimuth}`);
  assert.ok(elevation > -6 && elevation < 8, `elevation ${elevation}`);
  assert.ok(skyAt(12.5).sun[1] > 0.7, 'high at noon');
  assert.ok(skyAt(0.5).sun[1] < -0.5, 'far below at midnight');
});

test('a plane crosses now and then, and is otherwise out of sight', () => {
  let seen = 0;
  for (let t = 0; t < DAY_MS; t += 1000) { const p = planeAt(t); if (p) { seen++; assert.ok(p.along >= 0 && p.along <= 1); } }
  assert.ok(seen > 60 && seen < DAY_MS / 1000 / 2, `${seen} s with a plane`);
});

test('the visitor can hold the room at a time of day, or let it cycle again from there', () => {
  assert.deepEqual(DAY_MODES, ['morning', 'afternoon', 'evening', 'cycle']);
  let day = startDay(9, 1000);
  near(dayHour(day, 1000 + DAY_MS / 24), 10);                       // cycling: an hour every 37.5 s
  day = chooseDay(day, 'evening', 1000);
  near(dayHour(day, 1000), 9);                                      // it glides there rather than jumping
  assert.ok(dayHour(day, 2200) > 9 && dayHour(day, 2200) < HELD.evening);
  near(dayHour(day, 5000), HELD.evening); near(dayHour(day, 5000 + DAY_MS), HELD.evening);      // and stays
  day = chooseDay(day, 'cycle', 6000);
  near(dayHour(day, 6000), HELD.evening); near(dayHour(day, 6000 + DAY_MS / 24), HELD.evening + 1);
  near(dayHour(chooseDay(startDay(23, 0), 'morning', 0, {instant: true}), 0), HELD.morning);
  const late = chooseDay(startDay(23, 0), 'morning', 0);            // the short way: on through midnight
  assert.ok(dayHour(late, 1200) >= 23 || dayHour(late, 1200) <= HELD.morning);
});

test('each held time looks like itself', () => {
  assert.ok(skyAt(HELD.morning).warm > 0.2 && skyAt(HELD.morning).day > 0.5);
  assert.ok(skyAt(HELD.afternoon).day > 0.95 && skyAt(HELD.afternoon).lamps === 0);
  assert.ok(skyAt(HELD.evening).lamps > 0.3 && skyAt(HELD.evening).warm > 0.7);
});

test('the wall clock reads the device', () => {
  near(localHour(new Date(2026, 5, 1, 15, 30, 0)), 15.5);
  near(localHour(new Date(2026, 5, 1, 0, 0, 36)), 0.01);
});
