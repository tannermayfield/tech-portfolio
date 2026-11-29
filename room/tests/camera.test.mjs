import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clampLook, dragLook} from '../src/look.js';
import {handoffCamera} from '../src/handoff.js';
import {easeInOutCubic, lerpPose, durations, FLIGHT_MS, FADE_MS} from '../src/flight.js';

const near = (actual, expected, eps = 1e-4) => assert.ok(Math.abs(actual - expected) < eps, `${actual} ≉ ${expected}`);
const wide = {yawMin: -10, yawMax: 10, pitchMin: -10, pitchMax: 10};

test('handoff at native size', () => {
  const h = handoffCamera({viewW: 1280, viewH: 628, fovDeg: 30});
  assert.equal(h.desktop, true);
  near(h.distance, 1.1718);
});

test('handoff is scale-invariant', () => {
  near(handoffCamera({viewW: 2560, viewH: 1256, fovDeg: 30}).distance, 1.1718);
});

test('handoff at 1440x900', () => {
  near(handoffCamera({viewW: 1440, viewH: 900, fovDeg: 30}).distance, 1.4928);
});

// SessionTV positions its zoomed .room with top/left offsets that CSS zoom scales again,
// so the TV centre lands (offset × scale) away from the viewport centre.
test('handoff offset follows where SessionTV actually draws the TV', () => {
  const tall = handoffCamera({viewW: 1440, viewH: 900, fovDeg: 30});
  near(tall.offset[0], 0);
  near(tall.offset[1], 0.010750, 1e-5);                // 12.09 px below centre at scale 1.125
  const wideScreen = handoffCamera({viewW: 1920, viewH: 900, fovDeg: 30});
  near(wideScreen.offset[0], 0.012940, 1e-5);          // 18.54 px right of centre at scale 1.4331
  near(wideScreen.offset[1], 0);
  assert.deepEqual(handoffCamera({viewW: 1280, viewH: 628, fovDeg: 30}).offset, [0, 0]);
});

test('handoff on narrow screens', () => {
  assert.deepEqual(handoffCamera({viewW: 860, viewH: 900, fovDeg: 30}), {desktop: false, distance: 1.6, offset: [0, 0]});
  assert.equal(handoffCamera({viewW: 861, viewH: 900, fovDeg: 30}).desktop, true);
});

test('look clamps', () => {
  const limits = {yawMin: -1, yawMax: 1, pitchMin: -0.4, pitchMax: 0.3};
  assert.deepEqual(clampLook({yaw: 0, pitch: 2}, limits), {yaw: 0, pitch: 0.3});
  assert.deepEqual(clampLook({yaw: -5, pitch: 0}, limits), {yaw: -1, pitch: 0});
});

test('drag direction', () => {
  near(dragLook({yaw: 0, pitch: 0}, 100, 0, wide).yaw, -0.5);
  near(dragLook({yaw: 0, pitch: 0}, 0, 100, wide).pitch, 0.5);
  assert.deepEqual(dragLook({yaw: 0, pitch: 0}, 1e6, 0, {yawMin: -1, yawMax: 1, pitchMin: 0, pitchMax: 0}), {yaw: -1, pitch: 0});
});

test('easing endpoints', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.equal(easeInOutCubic(0.5), 0.5);
});

test('poses interpolate componentwise', () => {
  const a = {position: [0, 0, 0], target: [0, 0, -1]}, b = {position: [2, 4, 6], target: [1, 1, 1]};
  assert.deepEqual(lerpPose(a, b, 0.5), {position: [1, 2, 3], target: [0.5, 0.5, 0]});
});

test('reduced motion cuts', () => {
  assert.deepEqual(durations({reducedMotion: true}), {flight: 0, fade: 0});
  assert.deepEqual(durations({reducedMotion: false}), {flight: FLIGHT_MS, fade: FADE_MS});
  assert.deepEqual([FLIGHT_MS, FADE_MS], [1400, 400]);
});
