import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextAngle, segmentsFor, cubicBezier, KNOB_EASE, KNOB_MS, drawTimer} from '../src/panel.js';

// a 2D context that records which drawing calls were made
const recorder = () => {
  const calls = [], gradient = {addColorStop() {}};
  const ctx = new Proxy({}, {get: (_, key) => (key === 'createLinearGradient' || key === 'createRadialGradient' ? () => gradient : (...args) => calls.push(key)), set: () => true});
  return {ctx, calls};
};

test('the 3D timer draws no border while editing or when time is up', () => {
  for (const state of [{editing: true, blink: [0, 1]}, {expired: true}]) {
    const {ctx, calls} = recorder();
    drawTimer(ctx, {text: '--:--', caption: 'Type Finish Time', ...state}, 456, 198, 0);
    assert.equal(calls.includes('strokeRect'), false, JSON.stringify(state));
    assert.equal(calls.includes('stroke'), false, JSON.stringify(state));
  }
});

test('the knob turns the short way forward, like SessionTV', () => {
  assert.equal(nextAngle(0, 1), 120);
  assert.equal(nextAngle(240, 0), 360);
  assert.equal(nextAngle(360, 2), 600);
  assert.equal(nextAngle(120, 1), 120);                     // already there: no turn
});

test("timer digits light SessionTV's segments", () => {
  assert.deepEqual(segmentsFor('12:05'), ['bc', 'abged', ':', 'abcdef', 'afgcd']);
  assert.equal(segmentsFor('--:--')[0], 'g');
  assert.equal(segmentsFor(' ')[0], '');
});

test("the knob's easing is SessionTV's springy cubic-bezier over 600 ms", () => {
  assert.deepEqual(KNOB_EASE, [0.3, 1.25, 0.5, 1]);
  assert.equal(KNOB_MS, 600);
  const ease = cubicBezier(...KNOB_EASE);
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  let peak = 0;
  for (let t = 0; t <= 1; t += 0.01) peak = Math.max(peak, ease(t));
  assert.ok(peak > 1, `overshoots (peak ${peak})`);
  const linear = cubicBezier(0, 0, 1, 1);
  assert.ok(Math.abs(linear(0.37) - 0.37) < 1e-3);
});
