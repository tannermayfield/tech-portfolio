import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MODES, WORLD_SPOTS, WORLD_ROUTE, WORLD_MISSES, WORLD_RULE, createRun, canShoot, shotTaken, shotResult, tick, timeLeft, elapsed,
  spotOf, score, movingAt} from '../src/hoop-modes.js';
import {RIM} from '../src/hoop-physics.js';

test('four games: free shots, and three with a leaderboard', () => {
  assert.deepEqual(MODES.map(m => m.id), ['free', 'timed', 'moving', 'world']);
  assert.deepEqual(MODES.map(m => m.board ?? null), [null, 'most', 'most', 'fastest']);
});

test('Timed: the clock starts on the first shot, runs 60 seconds, and balls in the air at the buzzer still count', () => {
  let run = createRun('timed');
  assert.equal(run.phase, 'ready');
  assert.equal(timeLeft(run, 5000), 60000, 'no clock before the first shot');
  run = shotTaken(run, 1000);
  assert.equal(run.phase, 'playing');
  assert.equal(timeLeft(run, 31000), 30000);
  run = shotResult(run, true, 1800);
  run = shotTaken(run, 60500);
  run = tick(run, 61000, true);
  assert.equal(run.phase, 'buzzer', 'time is up, but a ball is in the air');
  assert.equal(canShoot(run), false, 'no more shots after the buzzer');
  assert.equal(shotTaken(run, 61100).shots, run.shots);
  run = shotResult(run, true, 61400);
  run = tick(run, 61500, false);
  assert.equal(run.phase, 'over');
  assert.equal(score(run), 2, 'the buzzer-beater counted');
  assert.equal(shotResult(run, true, 62000).made, 2, 'nothing counts once it is over');
});

test('Around the world: out along seven spots and back, each basket moves you on', () => {
  assert.equal(WORLD_SPOTS.length, 7);
  assert.deepEqual(WORLD_ROUTE, [0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0]);
  let run = shotTaken(createRun('world'), 0);
  for (let i = 0; i < WORLD_ROUTE.length; i++) {
    assert.deepEqual(spotOf(run, 0, 0).at, WORLD_SPOTS[WORLD_ROUTE[i]].at);
    run = shotResult(run, true, (i + 1) * 2000);
  }
  assert.equal(run.phase, 'over');
  assert.equal(score(run), 26000, 'the score is the time from the first shot to the last basket');
});

test('Around the world: three misses in a row at a spot send you back to the start; a basket clears the count', () => {
  assert.equal(WORLD_MISSES, 3);
  assert.equal(WORLD_RULE, 'spot');
  let run = shotTaken(createRun('world'), 0);
  for (let i = 0; i < 4; i++) run = shotResult(run, true, 0);                 // out to spot 5
  run = shotResult(run, false, 0); run = shotResult(run, false, 0);
  assert.equal(run.misses, 2);
  run = shotResult(run, true, 0);
  assert.equal(run.misses, 0, 'a basket clears the misses');
  assert.equal(run.stop, 5);
  run = shotResult(run, false, 0); run = shotResult(run, false, 0); run = shotResult(run, false, 0);
  assert.equal(run.stop, 0, 'three in a row: back to the start');
  assert.equal(run.restarts, 1);
  assert.equal(run.phase, 'playing', 'the clock keeps running');
  assert.equal(elapsed(run, 5000), 5000);
});

test('Around the world: every spot is in the room, about the same way from the rim, in order round it', () => {
  let last = Infinity;
  for (const {at: [x, y]} of WORLD_SPOTS) {
    assert.ok(x > -3.6 && x < 3.6 && y > -3.4 && y < 2.3);
    assert.ok(Math.abs(Math.hypot(x - RIM.x, y - RIM.y) - 1.85) < 1e-9);
    const angle = Math.atan2(y - RIM.y, x - RIM.x);
    assert.ok(angle < last, 'from one end to the other'); last = angle;
  }
});

test('Moving: you slide back and forth in front of the hoop, a little faster all the time', () => {
  const xs = [];
  for (let t = 0; t <= 60; t += 0.05) xs.push(movingAt(t).at[0]);
  assert.ok(Math.min(...xs) > -2.41 && Math.max(...xs) < 0.91, 'stays on its line, between the bed and the door');
  assert.ok(Math.min(...xs) < -2.3 && Math.max(...xs) > 0.8, 'and uses all of it');
  const crossings = from => { let n = 0; for (let t = from; t < from + 14; t += 0.01) if (Math.sign(movingAt(t).at[0] + 0.75) !== Math.sign(movingAt(t + 0.01).at[0] + 0.75)) n++; return n; };
  assert.ok(crossings(46) > crossings(0), 'more passes in the last 14 seconds than the first');
  const t = 20, h = 1e-4, numeric = (movingAt(t + h).at[0] - movingAt(t - h).at[0]) / (2 * h);
  assert.ok(Math.abs(numeric - movingAt(t).velocity[0]) < 1e-3, 'its velocity is its true motion (the ball carries it)');
  let run = shotTaken(createRun('moving'), 1000);
  assert.deepEqual(spotOf(run, 0, 21000).at, movingAt(20).at);
});

test('Free shots never end and keep no score for a board', () => {
  let run = createRun('free');
  assert.equal(run.phase, 'playing');
  for (let i = 0; i < 50; i++) { run = shotTaken(run, i * 1e5); run = shotResult(run, i % 2 === 0, i * 1e5); run = tick(run, i * 1e5); }
  assert.equal(run.phase, 'playing');
  assert.equal(run.made, 25);
  assert.equal(timeLeft(run, 0), null);
});
