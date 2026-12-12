// How hard is Around the world under each way of counting the three misses? Run: node scripts/world-difficulty.mjs
//
// A player is modelled by how much their swipes wander: power and lean drawn from normal spreads round a perfect
// swipe. Their chance at each of the seven spots is measured with the real physics, then many games are played out
// under both rules, counting the shots it takes to get round and back (13 baskets).
//   run   any three misses on the whole trip send you back to the start
//   spot  three misses in a row at one spot do
// Last run (the physics of December 2026): counted over the whole trip, a fair player needed a median of 75 shots
// (~4 min) and a casual one 768 (~40 min), 40% of them never finishing in 2000 shots; three in a row at a spot, 19 and
// 56. Too hard the first way, so the game counts them the second (hoop-modes.js WORLD_RULE).
import {releasePoint, shotFrom, play} from '../src/hoop-physics.js';
import {WORLD_SPOTS, WORLD_ROUTE} from '../src/hoop-modes.js';

let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const normal = () => Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());

export function chances({power, lean}, tries = 400) {
  return WORLD_SPOTS.map(spot => {
    const from = releasePoint(spot);
    let made = 0;
    for (let i = 0; i < tries; i++) if (play(from, shotFrom(from, {power: 1 + normal() * power, aim: normal() * lean}))) made++;
    return made / tries;
  });
}

export function playOut(p, rule, cap = 2000) {
  let stop = 0, misses = 0, shots = 0, restarts = 0;
  while (stop < WORLD_ROUTE.length && shots < cap) {
    shots++;
    if (random() < p[WORLD_ROUTE[stop]]) { stop++; if (rule === 'spot') misses = 0; }
    else if (++misses >= 3) { stop = 0; misses = 0; restarts++; }
  }
  return {shots, restarts, done: stop >= WORLD_ROUTE.length};
}

if (process.argv[1]?.endsWith('world-difficulty.mjs')) {                // run directly, not imported
  const players = {careful: {power: 0.05, lean: 0.04}, fair: {power: 0.08, lean: 0.06}, casual: {power: 0.12, lean: 0.09}};
  for (const [name, skill] of Object.entries(players)) {
    const p = chances(skill);
    const line = [`${name.padEnd(8)} chance per spot ${p.map(c => c.toFixed(2)).join(' ')}`];
    for (const rule of ['run', 'spot']) {
      const games = Array.from({length: 2000}, () => playOut(p, rule));
      const done = games.filter(g => g.done), shots = done.map(g => g.shots).sort((a, b) => a - b);
      const median = shots[Math.floor(shots.length / 2)] ?? Infinity;
      line.push(`  ${rule}: finished ${(100 * done.length / games.length).toFixed(0)}% within 2000 shots, median ${median} shots (~${Math.round(median * 3.2 / 60)} min), first try ${(100 * games.filter(g => g.done && g.restarts === 0).length / games.length).toFixed(0)}%`);
    }
    console.log(line.join('\n'));
  }
}
