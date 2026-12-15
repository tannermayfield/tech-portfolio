// The sea's rhythm, shared by the sound (sound.js) and the breakers outside the window (beach.js), so what you see
// breaking is what you hear. waves.mp3 holds one loop of the recording (scripts/make-waves.mjs); BREAKERS are the
// moments in that loop when each breaker's roar starts to rise, and how loud it is next to the loudest.
export const SURF_LOOP = 60.45;                          // seconds
export const BREAKERS = [[4.96, 1], [12.59, 0.7], [19.45, 0.86], [28.85, 0.62], [38.0, 0.84], [48.03, 0.74], [57.07, 0.78]];

const n = BREAKERS.length;
// the k-th breaker's time, for any k: the loop repeats every SURF_LOOP seconds
const at = k => BREAKERS[((k % n) + n) % n][0] + Math.floor(k / n) * SURF_LOOP;
// how fast the waves come in at the k-th breaker (breakers a second): two waves over the two gaps either side of it
const pace = k => 2 / (at(k + 1) - at(k - 1));

// Where the sea is in its swell at t seconds into the loop's playback, counted in waves: exactly k when the k-th
// breaker crashes (and k + n one loop later). Between two breakers it eases from one to the next with a cubic
// that keeps the waves' speed smooth, so the sea never jolts faster or slower; with each pace under 3 / gap the
// curve only ever rises.
export function surfPhase(t) {
  const loops = Math.floor(t / SURF_LOOP), u = t - loops * SURF_LOOP;
  let k = -1;
  while (k + 1 < n && at(k + 1) <= u) k++;
  const t0 = at(k), h = at(k + 1) - t0, x = (u - t0) / h, x2 = x * x, x3 = x2 * x;
  const w = (x3 - 2 * x2 + x) * h * pace(k) + (-2 * x3 + 3 * x2) + (x3 - x2) * h * pace(k + 1);
  return loops * n + k + w;
}
