import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clampLook, dragLook, edgePan, EDGE, nearestAngle} from '../src/look.js';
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

test('edge pan: still in the middle, turns toward the edge the pointer is near', () => {
  const view = {w: 1000, h: 800}, look0 = {yaw: 0, pitch: 0};
  assert.deepEqual(edgePan(look0, {x: 500, y: 400, ...view}, 16, wide), look0);
  assert.ok(edgePan(look0, {x: 999, y: 400, ...view}, 16, wide).yaw < 0);   // right edge turns right
  assert.ok(edgePan(look0, {x: 0, y: 400, ...view}, 16, wide).yaw > 0);     // left edge turns left
  assert.ok(edgePan(look0, {x: 500, y: 0, ...view}, 16, wide).pitch > 0);   // top edge looks up
  assert.ok(edgePan(look0, {x: 500, y: 799, ...view}, 16, wide).pitch < 0); // bottom edge looks down
});

test('edge pan: faster the closer to the edge, scaled by frame time, clamped', () => {
  const view = {w: 1000, h: 800}, look0 = {yaw: 0, pitch: 0};
  const at = x => -edgePan(look0, {x, y: 400, ...view}, 1000, wide).yaw;
  const inner = 1000 - EDGE.margin * 1000 + 1;                              // just inside the zone
  assert.ok(at(inner) > 0 && at(inner) < at(950) && at(950) < at(1000));
  near(at(1000), EDGE.yawSpeed);                                            // full speed at the edge, per second
  near(-edgePan(look0, {x: 1000, y: 400, ...view}, 500, wide).yaw, EDGE.yawSpeed / 2);
  assert.deepEqual(edgePan(look0, {x: 1000, y: 400, ...view}, 1e6, {yawMin: -1, yawMax: 1, pitchMin: 0, pitchMax: 0}), {yaw: -1, pitch: 0});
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

// The visitor turns all the way round: yaw is never clamped, and a Quick View turns the short way.
test('yaw is unbounded when the limits say so', () => {
  const round = {yawMin: -Infinity, yawMax: Infinity, pitchMin: 0, pitchMax: 0};
  assert.deepEqual(clampLook({yaw: 50, pitch: 1}, round), {yaw: 50, pitch: 0});
  near(dragLook({yaw: 0, pitch: 0}, -2000, 0, round).yaw, 10);
});

test('a turn to a heading takes the short way round, from any number of turns', () => {
  const deg = d => d * Math.PI / 180;
  near(nearestAngle(0, deg(350)), deg(-10));
  near(nearestAngle(deg(170), deg(-170)), deg(190));
  near(nearestAngle(deg(720 + 10), deg(-10)), deg(710));
  near(nearestAngle(deg(-400), deg(36)), deg(-324));
  near(nearestAngle(deg(30), deg(30)), deg(30));
});

test('reduced motion cuts', () => {
  assert.deepEqual(durations({reducedMotion: true}), {flight: 0, fade: 0});
  assert.deepEqual(durations({reducedMotion: false}), {flight: FLIGHT_MS, fade: FADE_MS});
  assert.deepEqual([FLIGHT_MS, FADE_MS], [1400, 400]);
});
