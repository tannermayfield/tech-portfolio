import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RIM, BALL_R, BACKSPIN, releasePoint, idealShot, shotFrom, swipeShot, trailShot, launch, step, play, fling, settled, collide, collideBalls,
  leanTurn} from '../src/hoop-physics.js';
import {SPOTS, WORLD_SPOTS, movingAt} from '../src/hoop-modes.js';

// every place the games shoot from: the four free spots, Around the world's seven, and points along Moving's line
const EVERY = [...SPOTS, ...WORLD_SPOTS, ...[0, 3, 5, 9].map(t => ({id: `moving@${t}s`, at: movingAt(t).at}))];
const len = v => Math.hypot(...v);

test('a good shot from every spot goes in', () => {
  for (const spot of EVERY) {
    const from = releasePoint(spot);
    assert.ok(play(from, idealShot(from)), `${spot.id}: the ideal shot missed`);
    assert.ok(play(from, shotFrom(from, {power: 1.02, aim: 0.02})), `${spot.id}: a near-ideal swipe missed`);
  }
});

test('the margin is real and the same everywhere: about a tenth either way', () => {
  for (const spot of EVERY) {
    const from = releasePoint(spot);
    let lo = null, hi = null;                       // the run of powers that drop without the board's help
    for (let i = 70; i <= 130; i++) {
      const p = i / 100, ball = fling(from, shotFrom(from, {power: p}));
      if (ball.made && !ball.parts.has('board')) { lo ??= p; hi = p; }
    }
    assert.ok(lo <= 0.97 && hi >= 1.04, `${spot.id}: a fair swipe either side of perfect should drop (${lo?.toFixed(2)}–${hi?.toFixed(2)})`);
    assert.ok(hi - lo < 0.32, `${spot.id}: the window is too forgiving (${lo.toFixed(2)}–${hi.toFixed(2)})`);
    assert.equal(play(from, shotFrom(from, {power: 0.8})), false, `${spot.id}: 20% short scored`);
    assert.equal(play(from, shotFrom(from, {power: 0.5})), false, `${spot.id}: a weak flick scored`);
    assert.equal(play(from, shotFrom(from, {aim: 0.4})), false, `${spot.id}: a swipe 23 degrees right scored`);
    assert.equal(play(from, shotFrom(from, {aim: -0.4})), false, `${spot.id}: a swipe 23 degrees left scored`);
  }
});

test('a wide swipe misses wide: half a metre at 40 degrees, from near or far', () => {
  assert.ok(Math.abs(leanTurn(0.05, 2) * 2 - 0.015) < 0.002, 'a careful swipe barely moves it');
  for (const spot of EVERY) {
    const from = releasePoint(spot);
    for (const aim of [0.7, -0.7]) {
      const ball = fling(from, shotFrom(from, {aim}));
      assert.equal(ball.made, false);
      assert.ok(ball.miss > 0.35, `${spot.id} at ${aim}: missed by only ${ball.miss.toFixed(2)} m`);
    }
    const wild = fling(from, shotFrom(from, {aim: 1.0}));
    assert.ok(wild.miss > 0.8 || wild.pass === null, `${spot.id}: a 57 degree swipe should be nowhere near (${wild.miss.toFixed(2)} m)`);
  }
});

test('bank shots: from an angle, a firmer shot off the board drops in', () => {
  for (const [id, shot] of [['bed', {power: 1.2, aim: 0.1}], ['world-2', {power: 1.25, aim: 0.2}]]) {
    const spot = [...SPOTS, ...WORLD_SPOTS].find(s => s.id === id), from = releasePoint(spot);
    const ball = fling(from, shotFrom(from, shot));
    assert.ok(ball.made && ball.parts.has('board'), `${id}: ${JSON.stringify(shot)} should bank in (made ${ball.made}, touched ${[...ball.parts]})`);
    assert.equal(play(from, shotFrom(from, {...shot, aim: shot.aim - 0.5})), false, `${id}: the same power, aimed away from the board, flies long`);
  }
});

test('backspin bites on the board: the ball comes off it lower than one without spin', () => {
  const coming = {v: [0, -3, 1], p: [0, 0, 0]};
  const spun = {...coming, w: [-BACKSPIN, 0, 0]}, flat = {...coming, w: [0, 0, 0]};   // top turning back toward the shooter
  collide(spun, [0, 1, 0], 0.64, 0.42); collide(flat, [0, 1, 0], 0.64, 0.42);
  assert.ok(Math.abs(spun.v[1] - 3 * 0.64) < 1e-9 && Math.abs(flat.v[1] - 3 * 0.64) < 1e-9, 'it comes back off the board at e times its speed');
  assert.ok(spun.v[2] < flat.v[2] - 0.3, `backspin should check it down (${spun.v[2].toFixed(2)} vs ${flat.v[2].toFixed(2)})`);
  assert.ok(Math.abs(spun.w[0]) < BACKSPIN, 'and the board takes some of the spin');
});

test('a contact trades slide for spin: a skidding ball comes away rolling', () => {
  const ball = {v: [2, 0, -1], w: [0, 0, 0], p: [0, 0, BALL_R]};
  collide(ball, [0, 0, 1], 0.6, 1);                 // grippy enough to stop the slide outright
  const contact = ball.v[0] - ball.w[1] * BALL_R;   // the bottom of the ball: v + ω × (−r ẑ), along x
  assert.ok(Math.abs(contact) < 1e-9, `the contact point should stop slipping (${contact})`);
  assert.ok(ball.v[0] < 2 && ball.v[0] > 1, 'some of the speed went into the spin');
});

test('the rim is livelier at the back, by the bracket, than at the front', () => {
  // dropped straight onto the rim, 45 degrees round from the back (clear of the bracket) and at the very front: how
  // fast it comes straight back up off that first touch
  const bounce = angle => {
    const a = (angle * Math.PI) / 180, ball = launch([RIM.x + RIM.r * Math.sin(a), RIM.y - RIM.r * Math.cos(a), RIM.z + 0.3], [0, 0, -3]);
    ball.w = [0, 0, 0];
    for (let i = 0; i < 200 && !ball.hit; i++) step(ball, 1 / 240);
    assert.equal(ball.hit?.part, 'rim');
    assert.deepEqual([...ball.parts], ['rim'], 'only the rim was touched');
    return ball.v[2];
  };
  assert.ok(bounce(45) > bounce(180) + 0.15, `the back rim should throw it up harder (${bounce(45).toFixed(2)} vs ${bounce(180).toFixed(2)})`);
});

test('two balls in the air bounce off each other and keep their momentum', () => {
  const a = {p: [0, 0, 1], v: [1, 0, 0]}, b = {p: [BALL_R * 1.9, 0, 1], v: [-1, 0, 0]};
  collideBalls(a, b);
  assert.ok(a.v[0] < 0 && b.v[0] > 0, 'they part');
  assert.ok(Math.abs(a.v[0] + b.v[0]) < 1e-9, 'momentum kept');
  assert.ok(len([b.p[0] - a.p[0], 0, 0]) >= BALL_R * 2 - 1e-9, 'no longer overlapping');
});

test('the ball fits through the rim, lands on furniture rather than through it, and comes to rest', () => {
  assert.ok(BALL_R * 2 < (RIM.r - RIM.tube) * 2);
  const dropped = launch([-2.5, -2.1, 1.4], [0, 0, 0]);       // over the bed
  for (let i = 0; i < 3000 && !settled(dropped); i++) step(dropped, 1 / 240);
  assert.ok(dropped.parts.has('bed') && dropped.p[2] > 0.5, `it should come to rest on the bed (z ${dropped.p[2].toFixed(2)})`);
  const floor = launch(releasePoint(SPOTS[0]), [0, 0, 0]);
  for (let i = 0; i < 3000 && !settled(floor); i++) step(floor, 1 / 240);
  assert.ok(settled(floor) && floor.p[2] >= BALL_R - 1e-6 && !floor.made);
});

test('swipes: up and brisk is a shot, the lean is its angle off straight up, flat or downward is not', () => {
  const screen = {width: 1440, height: 900};
  const good = swipeShot({dx: 0, dy: -300, ms: 160, ...screen});
  assert.ok(good && Math.abs(good.power - 1) < 0.15 && good.aim === 0, JSON.stringify(good));
  assert.ok(swipeShot({dx: 0, dy: -300, ms: 600, ...screen}).power < 0.6, 'a slow push falls short');
  assert.ok(Math.abs(swipeShot({dx: 300, dy: -300, ms: 160, ...screen}).aim - Math.PI / 4) < 1e-9, 'a diagonal swipe leans 45 degrees');
  assert.ok(swipeShot({dx: -60, dy: -300, ms: 160, ...screen}).aim < -0.19, 'leans left');
  assert.equal(swipeShot({dx: 300, dy: -10, ms: 160, ...screen}), null);
  assert.equal(swipeShot({dx: 0, dy: 300, ms: 160, ...screen}), null);
});

test('a swipe is read from its own events, so a laggy page still shoots', () => {
  const screen = {width: 1440, height: 900};
  const brisk = [[720, 620, 0], [720, 560, 40], [720, 480, 80], [720, 400, 120], [720, 320, 160]];
  assert.ok(Math.abs(trailShot(brisk, [720, 320, 170], screen).power - swipeShot({dx: 0, dy: -300, ms: 170, ...screen}).power) < 1e-9);
  const slow = [[720, 620, 0], [720, 420, 500], [720, 330, 700], [720, 320, 900]];
  const shot = trailShot(slow, [720, 320, 910], screen);
  assert.ok(shot && shot.power < 1, 'a slow push is a short shot, not a lost one');
  assert.equal(trailShot([[600, 500, 0], [900, 505, 100]], [900, 505, 110], screen), null);
  assert.equal(trailShot([[720, 300, 0], [720, 600, 100]], [720, 600, 110], screen), null);
});

test('a swipe counts how far as well as how fast', () => {
  const screen = {width: 1440, height: 900};
  const same = swipeShot({dx: 0, dy: -300, ms: 160, ...screen}), further = swipeShot({dx: 0, dy: -450, ms: 240, ...screen});
  assert.ok(further.power > same.power + 0.1, 'a longer swipe at the same speed throws harder');
  assert.ok(swipeShot({dx: 0, dy: -150, ms: 80, ...screen}).power < same.power - 0.1, 'a short jab at the same speed is weaker');
});

test('the ball drops through the net slowed, not stopped, and loses its spin there', () => {
  const from = releasePoint(SPOTS[0]), ball = launch(from, idealShot(from));
  assert.ok(len(ball.w) > 20, 'it leaves with backspin');
  let through = null;
  for (let i = 0; i < 4000 && !settled(ball); i++) { step(ball, 1 / 240); if (ball.made && !through) through = len(ball.v); }
  assert.ok(ball.made);
  assert.ok(through > 0.5, 'still moving as it goes through');
  assert.ok(ball.p[2] < RIM.z - 0.4, 'it falls out of the bottom of the net');
});

test('a moving shooter’s motion goes with the ball', () => {
  const from = releasePoint(SPOTS[0]), still = shotFrom(from, {}), carried = shotFrom(from, {}, [0.4, 0]);
  assert.ok(Math.abs(carried[0] - still[0] - 0.4) < 1e-9);
  assert.equal(play(from, carried), false, 'not leading the shot, the drift carries it off');
});
