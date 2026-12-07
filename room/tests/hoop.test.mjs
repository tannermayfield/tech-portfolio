import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SPOTS, RIM, BALL_R, releasePoint, idealShot, shotFrom, swipeShot, trailShot, launch, step, play, settled} from '../src/hoop.js';

test('a good shot from every spot goes in', () => {
  for (const spot of SPOTS) {
    const from = releasePoint(spot);
    assert.ok(play(from, idealShot(from)), `${spot.id}: the ideal shot missed`);
    assert.ok(play(from, shotFrom(from, {power: 1.02, aim: 0.005})), `${spot.id}: a near-ideal swipe missed`);
  }
});

test('short, long and wide shots miss', () => {
  for (const spot of SPOTS) {
    const from = releasePoint(spot);
    assert.equal(play(from, shotFrom(from, {power: 0.5})), false, `${spot.id}: a weak flick scored`);
    assert.equal(play(from, shotFrom(from, {power: 1.7})), false, `${spot.id}: a wild flick scored`);
    assert.equal(play(from, shotFrom(from, {aim: 0.3})), false, `${spot.id}: a shot well wide scored`);
  }
});

test('the ball fits through the rim, and comes to rest', () => {
  assert.ok(BALL_R * 2 < (RIM.r - RIM.tube) * 2);
  const ball = launch(releasePoint(SPOTS[0]), [0, 0, 0]);
  for (let i = 0; i < 2000 && !settled(ball); i++) step(ball, 1 / 240);
  assert.ok(settled(ball));
  assert.ok(ball.p[2] >= BALL_R - 1e-6, 'never below the floor');
  assert.equal(ball.made, false);
});

test('swipes: up and brisk is a shot, sideways or downward is not', () => {
  const screen = {width: 1440, height: 900};
  const good = swipeShot({dx: 0, dy: -300, ms: 160, ...screen});
  assert.ok(good && Math.abs(good.power - 1) < 0.15 && good.aim === 0, JSON.stringify(good));
  assert.ok(swipeShot({dx: 0, dy: -300, ms: 600, ...screen}).power < 0.6, 'a slow push falls short');
  assert.ok(swipeShot({dx: 120, dy: -300, ms: 160, ...screen}).aim > 0.05, 'a swipe to the right aims right');
  assert.equal(swipeShot({dx: 300, dy: -10, ms: 160, ...screen}), null);
  assert.equal(swipeShot({dx: 0, dy: 300, ms: 160, ...screen}), null);
});

test('a swipe is read from its own events, so a laggy page still shoots', () => {
  const screen = {width: 1440, height: 900};
  // a brisk flick: the motion in the 180 ms before the release makes the shot
  const brisk = [[720, 620, 0], [720, 560, 40], [720, 480, 80], [720, 400, 120], [720, 320, 160]];
  assert.ok(Math.abs(trailShot(brisk, [720, 320, 170], screen).power - swipeShot({dx: 0, dy: -300, ms: 170, ...screen}).power) < 1e-9);
  // a long, slow push whose last moment barely moves still shoots, measured over the whole swipe
  const slow = [[720, 620, 0], [720, 420, 500], [720, 330, 700], [720, 320, 900]];
  const shot = trailShot(slow, [720, 320, 910], screen);
  assert.ok(shot && shot.power < 1, 'a slow push is a short shot, not a lost one');
  // a sideways or downward swipe is never a shot
  assert.equal(trailShot([[600, 500, 0], [900, 505, 100]], [900, 505, 110], screen), null);
  assert.equal(trailShot([[720, 300, 0], [720, 600, 100]], [720, 600, 110], screen), null);
});
