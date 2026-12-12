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

// From the middle of the room the window (left wall) spans azimuths -57..-87 degrees: 0 is the TV wall, negative is left.
const azimuthOf = v => Math.atan2(v[0], -v[2]) * 180 / Math.PI, elevationOf = v => Math.asin(v[1]) * 180 / Math.PI;

test('the sun rises over the sea, in the window as seen from the middle of the room', () => {
  const s = skyAt(6.1).sun;                                // unit vector: x right, y up, -z toward the TV wall
  near(Math.hypot(...s), 1, 1e-9);
  assert.ok(azimuthOf(s) > -82 && azimuthOf(s) < -62, `azimuth ${azimuthOf(s)}`);
  assert.ok(elevationOf(s) > -6 && elevationOf(s) < 8, `elevation ${elevationOf(s)}`);
  assert.ok(azimuthOf(skyAt(18.9).sun) > 0, 'it sets behind the house');
  assert.ok(skyAt(12.5).sun[1] > 0.7, 'high at noon');
  assert.ok(skyAt(0.5).sun[1] < -0.5, 'far below at midnight');
});

// degrees of sky the sun or moon moves through between two moments
const arc = (a, b) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI;

test('the sun and moon come up and go down no faster than they cross the sky', () => {
  const step = 1 / 6;                                       // ten minutes of the room's day
  const speeds = (key, hours) => hours.map(h => arc(skyAt(h)[key], skyAt(h + step)[key]) / step);
  const sun = speeds('sun', [6.0, 6.1, 9, 12.5, 16, 18.8]);                 // degrees an hour: at the horizon and high up
  assert.ok(Math.max(...sun) - Math.min(...sun) < 0.5, `sun ${sun.map(v => v.toFixed(1))}`);
  const moon = speeds('moon', [18.85, 21, 0, 3, 5.1]);
  assert.ok(Math.max(...moon.slice(0, 1), ...moon.slice(-1)) <= Math.max(...moon.slice(1, -1)) + 1e-9, `moon ${moon.map(v => v.toFixed(1))}`);
});

test('the morning sun and the night moon are clear of the window\'s middle bar', () => {
  // the bar is at azimuth -71; each pane is about 14 degrees wide
  for (const [what, v] of [['sun', skyAt(HELD.morning).sun], ['moon', skyAt(HELD.night).moon]]) {
    assert.ok(Math.abs(azimuthOf(v) - -71) > 5, `${what} at ${azimuthOf(v)}`);
    assert.ok(azimuthOf(v) > -85 && azimuthOf(v) < -59, `${what} at ${azimuthOf(v)}`);
  }
});

test('a plane crosses now and then, and is otherwise out of sight', () => {
  let seen = 0;
  for (let t = 0; t < DAY_MS; t += 1000) { const p = planeAt(t); if (p) { seen++; assert.ok(p.along >= 0 && p.along <= 1); } }
  assert.ok(seen > 60 && seen < DAY_MS / 1000 / 2, `${seen} s with a plane`);
});

test('the visitor can hold the room at a time of day, or let it cycle again from there', () => {
  assert.deepEqual(DAY_MODES, ['morning', 'afternoon', 'night', 'cycle']);
  let day = startDay(9, 1000);
  near(dayHour(day, 1000 + DAY_MS / 24), 10);                       // cycling: an hour every 37.5 s
  day = chooseDay(day, 'afternoon', 1000);
  near(dayHour(day, 1000), 9);                                      // it glides there rather than jumping
  assert.ok(dayHour(day, 2200) > 9 && dayHour(day, 2200) < HELD.afternoon);
  near(dayHour(day, 5000), HELD.afternoon); near(dayHour(day, 5000 + DAY_MS), HELD.afternoon);      // and stays
  day = chooseDay(day, 'cycle', 6000);
  near(dayHour(day, 6000), HELD.afternoon); near(dayHour(day, 6000 + DAY_MS / 24), HELD.afternoon + 1);
  near(dayHour(chooseDay(startDay(21, 0), 'night', 0, {instant: true}), 0), 0);      // night is midnight
  near(dayHour(chooseDay(startDay(23, 0), 'morning', 0, {instant: true}), 0), HELD.morning);
  const late = chooseDay(startDay(23, 0), 'morning', 0);            // the short way: on through midnight
  assert.ok(dayHour(late, 1200) >= 23 || dayHour(late, 1200) <= HELD.morning);
});

test('each held time looks like itself', () => {
  const morning = skyAt(HELD.morning), night = skyAt(HELD.night);
  // morning: the sun half up out of the sea, in the window, warm light and the lamps still half on
  assert.ok(morning.elevation > 0 && morning.elevation < 2, `sun at ${morning.elevation}°`);
  assert.ok(azimuthOf(morning.sun) > -82 && azimuthOf(morning.sun) < -62, `sun azimuth ${azimuthOf(morning.sun)}`);
  assert.ok(morning.warm > 0.7 && morning.lamps > 0.3, `warm ${morning.warm}, lamps ${morning.lamps}`);
  assert.ok(skyAt(HELD.afternoon).day > 0.95 && skyAt(HELD.afternoon).lamps === 0);
  // night: midnight, stars out, the moon up in the window
  assert.equal(HELD.night, 0);
  assert.ok(night.stars > 0.95 && night.lamps > 0.95 && night.day < 0.05);
  assert.ok(elevationOf(night.moon) > 3 && azimuthOf(night.moon) > -82 && azimuthOf(night.moon) < -62, `moon ${azimuthOf(night.moon)}, ${elevationOf(night.moon)}`);
});

test('the wall clock reads the device', () => {
  near(localHour(new Date(2026, 5, 1, 15, 30, 0)), 15.5);
  near(localHour(new Date(2026, 5, 1, 0, 0, 36)), 0.01);
});

test('birds sing in the morning, loudest when it is held there, and are quiet by night', async () => {
  const {birdLevel, HELD} = await import('../src/daycycle.js');
  assert.equal(birdLevel(HELD.morning), 1);
  assert.equal(birdLevel(HELD.night), 0);
  assert.equal(birdLevel(3), 0);
  assert.ok(birdLevel(5.5) > 0 && birdLevel(5.5) < 1, 'the dawn chorus starts before the sun is up');
  assert.ok(birdLevel(8.5) > 0 && birdLevel(8.5) < birdLevel(7));
  assert.ok(birdLevel(HELD.afternoon) < 0.2, 'a bird now and then in the afternoon at most');
  for (let h = 0; h < 24; h += 0.25) assert.ok(birdLevel(h) >= 0 && birdLevel(h) <= 1);
});
