// The hoop's games, as plain state the drawing (hoop.js) follows, so tests and simulations can play them.
//   free    Free shots: pick any of the four spots and shoot as long as you like.
//   timed   Timed: as many baskets as you can from the free-throw spot in 60 seconds. The clock starts on the first shot.
//   moving  Moving: 60 seconds again, but you slide back and forth in front of the hoop, a little faster all the time,
//           and the ball carries some of your motion, so you lead your shots.
//   world   Around the world: seven spots in an arc from one end of the hoop to the other. Make each to move on, out
//           to the far end and back; three misses in a row at a spot send you back to the first one. Fastest time wins; the clock runs
//           from the first shot to the last basket, restarts included.
import {RIM} from './hoop-physics.js';

export const SPOTS = [                                                  // Free shots: clear floor, each a different look
  {id: 'free-throw', label: 'Free throw', at: [-1.12, -1.8]},
  {id: 'bed', label: 'Foot of the bed', at: [-2.05, -0.95]},
  {id: 'middle', label: 'Middle of the room', at: [0, -0.55]},
  {id: 'desk', label: 'By the desk', at: [1.3, -1.85]},
];

export const MODES = [
  {id: 'free', label: 'Free shots'},
  {id: 'timed', label: 'Timed', seconds: 60, board: 'most'},
  {id: 'moving', label: 'Moving', seconds: 60, board: 'most'},
  {id: 'world', label: 'Around the world', board: 'fastest'},
];
export const mode = id => MODES.find(m => m.id === id);

// Around the world: 1.85 m from the rim, from the bed end of the wall (160°) round to the door end (20°)
const ARC = 1.85;
export const WORLD_SPOTS = [160, 133, 112, 90, 68, 47, 20].map((deg, i) => {
  const a = (deg * Math.PI) / 180;
  return {id: `world-${i + 1}`, label: `Spot ${i + 1}`, at: [RIM.x + ARC * Math.cos(a), RIM.y + ARC * Math.sin(a)]};
});
export const WORLD_ROUTE = [...WORLD_SPOTS.keys(), ...[...WORLD_SPOTS.keys()].reverse().slice(1)];   // out and back: 13 baskets
export const WORLD_MISSES = 3;
// How three misses are counted: 'spot', three in a row at one spot (a basket clears the count), not 'run', any three
// on the whole trip. scripts/world-difficulty.mjs plays it out: counted over the whole trip, a fair player (power within
// about 8%, lean within 3.4 degrees) needs a median of 75 shots, about 4 minutes, and a casual one 768, about 40 minutes,
// with 40% never finishing; three in a row at a spot, the fair player is round in about a minute (63% at the first
// try) and the casual one in about three.
export const WORLD_RULE = 'spot';

// Moving: you slide along a line in front of the hoop, between the bed and the door. One sweep across and back takes
// 14 seconds at first and 8 by the end; the phase is the integral of 2π / period over time.
const LINE = {y: -2.25, x0: -2.4, x1: 0.9}, PERIOD = [14, 8];
export const CARRY = 0.35;                                             // how much of your own motion the ball keeps
export function movingAt(t) {
  const secs = mode('moving').seconds, b = (PERIOD[0] - PERIOD[1]) / secs, tt = Math.max(0, Math.min(t, secs));
  const phase = ((2 * Math.PI) / b) * Math.log(PERIOD[0] / (PERIOD[0] - b * tt)) + (t > secs ? (2 * Math.PI * (t - secs)) / PERIOD[1] : 0);
  const mid = (LINE.x0 + LINE.x1) / 2, half = (LINE.x1 - LINE.x0) / 2, period = PERIOD[0] - b * tt;
  return {at: [mid + half * Math.sin(phase), LINE.y], velocity: [half * Math.cos(phase) * ((2 * Math.PI) / period), 0]};
}

// ---- a game in progress -------------------------------------------------------------------------------------
// phase: 'ready' (waiting for the first shot), 'playing', 'buzzer' (time is up; balls already in the air still
// count), 'over'. now is in milliseconds.
export function createRun(id) {
  return {mode: id, phase: id === 'free' ? 'playing' : 'ready', made: 0, shots: 0, streak: 0, best: 0,
    started: null, ended: null, stop: 0, misses: 0, restarts: 0};
}

export const canShoot = run => run.phase === 'ready' || run.phase === 'playing';

export function shotTaken(run, now) {
  if (!canShoot(run)) return run;
  return {...run, shots: run.shots + 1, phase: 'playing', started: run.started ?? now};
}

// A shot has come down. In Around the world a basket moves you on and a miss counts toward the three.
export function shotResult(run, made, now) {
  if (run.phase === 'over' || run.phase === 'ready') return run;
  const streak = made ? run.streak + 1 : 0;
  let next = {...run, made: run.made + (made ? 1 : 0), streak, best: Math.max(run.best, streak)};
  if (run.mode === 'world') {
    if (made) {
      const stop = run.stop + 1;
      next = {...next, stop: Math.min(stop, WORLD_ROUTE.length - 1), misses: WORLD_RULE === 'spot' ? 0 : run.misses};
      if (stop >= WORLD_ROUTE.length) next = {...next, phase: 'over', ended: now};
    } else if (run.misses + 1 >= WORLD_MISSES) next = {...next, stop: 0, misses: 0, restarts: run.restarts + 1};
    else next = {...next, misses: run.misses + 1};
  }
  return next;
}

// Time passing: the timed games run out of time, and end once nothing is left in the air.
export function tick(run, now, flying = false) {
  const m = mode(run.mode);
  if (!m.seconds || run.started === null || run.phase === 'over') return run;
  if (now - run.started < m.seconds * 1000) return run;
  return flying ? {...run, phase: 'buzzer'} : {...run, phase: 'over', ended: run.started + m.seconds * 1000};
}

export function timeLeft(run, now) {
  const m = mode(run.mode);
  if (!m.seconds) return null;
  if (run.started === null) return m.seconds * 1000;
  return Math.max(0, m.seconds * 1000 - (now - run.started));
}
export const elapsed = (run, now) => (run.started === null ? 0 : (run.ended ?? now) - run.started);

// the shooter's spot right now: [x, y], and how fast it is moving
export function spotOf(run, freeSpot, now) {
  if (run.mode === 'timed') return {at: SPOTS[0].at, velocity: [0, 0]};
  if (run.mode === 'moving') return movingAt(run.started === null ? 0 : (Math.min(now, run.ended ?? now) - run.started) / 1000);
  if (run.mode === 'world') return {at: WORLD_SPOTS[WORLD_ROUTE[run.stop]].at, velocity: [0, 0]};
  return {at: SPOTS[freeSpot].at, velocity: [0, 0]};
}

// what the game's leaderboard keeps: baskets, or milliseconds for Around the world
export const score = run => (run.mode === 'world' ? run.ended - run.started : run.made);
