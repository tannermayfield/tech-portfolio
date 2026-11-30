import {test} from 'node:test';
import assert from 'node:assert/strict';
import {powerStep, crtFrame, initialPower, HOVER_ON_MS, AWAY_OFF_MS, ON_MS, OFF_MS} from '../src/power.js';

// run powerStep over a list of [ms-from-start, hovering, hold?] samples, return the last state
const run = (samples, s = initialPower) => samples.reduce((acc, [now, hovering, hold = false]) => powerStep(acc, {now, hovering, hold}), s);

test('the timings are the ones asked for', () => {
  assert.deepEqual([HOVER_ON_MS, AWAY_OFF_MS], [750, 2000]);
  assert.equal(initialPower.on, false);
});

test('hovering turns the TV on only after 0.75 s of continuous hover', () => {
  assert.equal(run([[0, true], [749, true]]).on, false);
  assert.equal(run([[0, true], [750, true]]).on, true);
  assert.equal(run([[0, true], [500, false], [600, true], [1300, true]]).on, false);   // the break restarts the count
  assert.equal(run([[0, true], [500, false], [600, true], [1350, true]]).on, true);
});

test('once on, it turns off after 2 s with the cursor away, and hovering again cancels that', () => {
  const on = run([[0, true], [750, true]]);
  assert.equal(run([[1000, false], [2999, false]], on).on, true);
  assert.equal(run([[1000, false], [3000, false]], on).on, false);
  assert.equal(run([[1000, false], [2500, true], [2600, false], [4500, false]], on).on, true);   // away again from 2600
  assert.equal(run([[1000, false], [2500, true], [2600, false], [4600, false]], on).on, false);
});

test('hold keeps it on (opening the TV), and the away timer starts when hold ends', () => {
  const held = run([[0, false, true]]);
  assert.equal(held.on, true);
  assert.equal(run([[5000, false, true], [5100, false], [7099, false]]).on, true);
  assert.equal(run([[5000, false, true], [5100, false], [7100, false]]).on, false);
});

test('CRT curves: on ends at the full picture, off ends dark, both start where the other ends', () => {
  const full = {sx: 1, sy: 1, glow: 0, image: 1};
  assert.deepEqual(crtFrame('on', 1), full);
  assert.deepEqual(crtFrame('off', 0), full);
  assert.equal(crtFrame('on', 0).sx, 0);
  assert.equal(crtFrame('off', 1).glow, 0);
  assert.equal(crtFrame('off', 1).sx, 0);
  assert.ok(ON_MS >= 600 && ON_MS <= 1200 && OFF_MS >= 400 && OFF_MS <= 900);
});

test('turning on opens a thin bright line before the picture; turning off squeezes to a line, then a dot', () => {
  const line = crtFrame('on', 0.2);
  assert.ok(line.sy < 0.05 && line.sx > 0.5 && line.glow > 0.5);
  const squeezed = crtFrame('off', 0.5);
  assert.ok(squeezed.sy < 0.05 && squeezed.sx > 0.5 && squeezed.glow > 0.5);
  const dot = crtFrame('off', 0.85);
  assert.ok(dot.sx < 0.1 && dot.sy < 0.05 && dot.glow > 0);
  for (let t = 0; t <= 1; t += 0.05) for (const kind of ['on', 'off']) {
    const f = crtFrame(kind, t);
    for (const k of ['sx', 'sy', 'image']) assert.ok(f[k] >= 0 && f[k] <= 1, `${kind} ${t} ${k}=${f[k]}`);
    assert.ok(f.glow >= 0 && f.glow <= 1.5);
  }
});
