// The hoop game's physics, pure so tests can play it. Blender metres (x, y, z up), like the room's furniture
// (blender/furnish.py hoop): the hoop is on the front wall, y = WALL, and the ball flies toward −y.
//
// The ball is a hollow rubber ball with a spin vector, not just a point: every contact (rim, board, bracket, floor,
// walls, furniture) is an impulse at the contact point, with restitution along the normal and Coulomb friction
// across it, so spin and slide trade the way they do on a real ball. Backspin bites on the board and drops the ball
// down toward the rim (a bank shot); a ball skidding along the rim picks up roll; the front of the rim, far from its
// bracket, gives a little and bounces softer than the back. In the air it feels gravity, a little drag, and the
// Magnus lift of its spin.

export const WALL = -3.4, HOOP_X = -1.12, BOARD_Z = 1.91;               // furnish.py HOOP and ROOM_Y[0]
export const RIM = {x: HOOP_X, y: WALL + 0.19, z: BOARD_Z - 0.17, r: 0.115, tube: 0.0075};
export const BALL_R = 0.062, G = 9.81, EYE = 1.45;
const I_M = (2 / 3) * BALL_R ** 2;                                     // a hollow ball's moment of inertia, per unit mass
// a 150 g mini ball: ½ ρ Cd A / m for drag, ½ ρ A r / m for the Magnus force (lift coefficient ≈ the spin ratio)
const DRAG = 0.5 * 1.2 * 0.5 * Math.PI * BALL_R ** 2 / 0.15, MAGNUS = 0.5 * 1.2 * Math.PI * BALL_R ** 3 / 0.15;
export const BACKSPIN = 22;                                            // radians a second off the fingertips

const ROOM = {x0: -3.6, x1: 3.6, y0: WALL, y1: 2.3, z1: 2.8};
// [x0, y0, z0, x1, y1, z1], how lively (e) and how grippy (mu). The board is a stiff sheet on the wall; the bracket
// and its plate hold the rim's back to it.
export const BOARD = {box: [HOOP_X - 0.31, WALL + 0.026, BOARD_Z - 0.21, HOOP_X + 0.31, WALL + 0.044, BOARD_Z + 0.21], e: 0.64, mu: 0.42, part: 'board'};
const MOUNT = [
  {box: [HOOP_X - 0.035, WALL + 0.044, RIM.z - 0.006, HOOP_X + 0.035, WALL + 0.078, RIM.z + 0.006], e: 0.5, mu: 0.4, part: 'rim'},
  {box: [HOOP_X - 0.065, WALL + 0.044, RIM.z - 0.055, HOOP_X + 0.065, WALL + 0.056, RIM.z + 0.035], e: 0.5, mu: 0.4, part: 'rim'},
];
// the big furniture a wild shot can land on (furnish.py bed, nightstands, couch, desk), as boxes
const SOFT = {e: 0.3, mu: 0.8}, WOOD = {e: 0.55, mu: 0.5};
const FURNITURE = [
  {box: [-3.53, -2.86, 0, -1.45, -1.34, 0.58], ...SOFT, part: 'bed'},
  {box: [-3.585, -3.38, 0, -3.165, -2.92, 0.57], ...WOOD, part: 'stand'},
  {box: [-3.585, -1.28, 0, -3.165, -0.82, 0.57], ...WOOD, part: 'stand'},
  {box: [-1.05, -2.17, 0, 1.05, -1.27, 0.46], ...SOFT, part: 'sofa'},
  {box: [-0.90, -2.17, 0, 0.90, -1.99, 0.80], ...SOFT, part: 'sofa'},
  {box: [-1.05, -2.17, 0, -0.88, -1.27, 0.64], ...SOFT, part: 'sofa'},
  {box: [0.88, -2.17, 0, 1.05, -1.27, 0.64], ...SOFT, part: 'sofa'},
  {box: [1.70, -3.385, 0.70, 3.585, -2.70, 0.776], ...WOOD, part: 'desk'},
  {box: [2.90, -2.70, 0.70, 3.585, -1.36, 0.776], ...WOOD, part: 'desk'},
];
const BOXES = [BOARD, ...MOUNT, ...FURNITURE];

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// One contact: the surface's normal n points out toward the ball's centre. The contact point (−r n from the centre)
// moves at v + ω × (−r n); its normal speed bounces back e times as fast, and friction pushes against its slide, up
// to mu times the normal impulse: enough to stop the slide outright (then the ball rolls off the surface) or, on a
// glancing hit, only to slow it. Returns the normal impulse per unit mass (how hard it hit), or 0 if it was leaving.
export function collide(ball, n, e, mu) {
  const vn = dot(ball.v, n);
  if (vn >= 0) return 0;
  const rc = mul(n, -BALL_R), u = add(ball.v, cross(ball.w, rc));
  const slide = sub(u, mul(n, dot(u, n))), slip = len(slide);
  const jn = -(1 + e) * vn;
  let jt = [0, 0, 0];
  if (slip > 1e-9) jt = mul(slide, -Math.min(slip / (1 + BALL_R ** 2 / I_M), mu * jn) / slip);
  ball.v = add(ball.v, add(mul(n, jn), jt));
  ball.w = add(ball.w, mul(cross(rc, jt), 1 / I_M));
  return jn;
}

function touch(ball, part, jn) {
  if (jn <= 0) return;
  ball.parts.add(part);
  if (part === 'rim' || part === 'board') ball.touched = true;
  if (!ball.hit || jn > ball.hit.jn) ball.hit = {part, jn, n: ball.lastN};
}

// a sphere against a box: met at the box's nearest point; a centre that got inside leaves by the nearest face
function hitBox(ball, {box: [x0, y0, z0, x1, y1, z1], e, mu, part}) {
  const p = ball.p, q = [clamp(p[0], x0, x1), clamp(p[1], y0, y1), clamp(p[2], z0, z1)];
  const d = sub(p, q), l = len(d);
  if (l >= BALL_R) return;
  let n;
  if (l > 1e-9) { n = mul(d, 1 / l); ball.p = add(q, mul(n, BALL_R)); }
  else {
    const faces = [[p[0] - x0, [-1, 0, 0]], [x1 - p[0], [1, 0, 0]], [p[1] - y0, [0, -1, 0]], [y1 - p[1], [0, 1, 0]], [p[2] - z0, [0, 0, -1]], [z1 - p[2], [0, 0, 1]]];
    const [depth, face] = faces.reduce((a, b) => (b[0] < a[0] ? b : a));
    n = face; ball.p = add(p, mul(n, depth + BALL_R));
  }
  ball.lastN = n;
  touch(ball, part, collide(ball, n, e, mu));
}

function hitPlane(ball, axis, at, sign, e, mu, part) {
  if ((ball.p[axis] - at) * sign >= BALL_R) return;
  const n = [0, 0, 0]; n[axis] = sign;
  ball.p[axis] = at + sign * BALL_R; ball.lastN = n;
  touch(ball, part, collide(ball, n, e, mu));
}

// The net under the rim: 0.40 m of cord, narrowing to two thirds of the rim. It takes the pace and the spin off a
// ball through it and keeps it in, then lets it drop out of the bottom.
const NET = {depth: 0.40, narrow: 0.66};
const netRadius = z => RIM.r * (1 - (1 - NET.narrow) * Math.min(1, (RIM.z - z) / NET.depth));

// the air alone: gravity, drag against the path, and the Magnus force of the spin (ω × v)
function fly(ball, dt) {
  const v = ball.v, s = len(v), m = cross(ball.w, v);
  ball.v = [v[0] + (-DRAG * s * v[0] + MAGNUS * m[0]) * dt, v[1] + (-DRAG * s * v[1] + MAGNUS * m[1]) * dt, v[2] + (-DRAG * s * v[2] + MAGNUS * m[2] - G) * dt];
  ball.p = add(ball.p, mul(ball.v, dt));
}

// One step of flight, then every surface it meets. Marks `made` when the ball drops down through the rim from above.
export function step(ball, dt) {
  const prev = ball.p;
  fly(ball, dt);
  // the rim: a true ring, the tube round the circle, met at its nearest point. Its back is held by the bracket; the
  // front, furthest from it, flexes and returns less.
  const rx = ball.p[0] - RIM.x, ry = ball.p[1] - RIM.y, rh = Math.hypot(rx, ry);
  if (rh > 1e-6) {
    const q = [RIM.x + (rx / rh) * RIM.r, RIM.y + (ry / rh) * RIM.r, RIM.z], d = sub(ball.p, q), l = len(d);
    if (l < BALL_R + RIM.tube && l > 1e-6) {
      const n = mul(d, 1 / l), front = (ry / rh + 1) / 2;               // 0 at the back, by the board; 1 at the front
      ball.p = add(q, mul(n, BALL_R + RIM.tube)); ball.lastN = n;
      touch(ball, 'rim', collide(ball, n, 0.68 - 0.10 * front, 0.45));
    }
  }
  // in the net: the cords take the pace off and hold it to the middle
  const depth = RIM.z - ball.p[2];
  if (depth > 0 && depth < NET.depth && rh < RIM.r + BALL_R * 0.5 && (ball.made || rh < RIM.r - BALL_R * 0.25)) {
    const slow = Math.exp(-7 * dt);
    ball.v = [ball.v[0] * slow, ball.v[1] * slow, ball.v[2] * Math.exp(-3 * dt)];
    ball.w = mul(ball.w, Math.exp(-6 * dt));
    const room_ = netRadius(ball.p[2]) - BALL_R * 0.7;
    if (rh > room_ && room_ > 0) {
      ball.p[0] = RIM.x + (rx / rh) * room_; ball.p[1] = RIM.y + (ry / rh) * room_;
      const out = (ball.v[0] * rx + ball.v[1] * ry) / rh;
      if (out > 0) { ball.v[0] -= out * rx / rh; ball.v[1] -= out * ry / rh; }
    }
  }
  for (const box of BOXES) hitBox(ball, box);
  hitPlane(ball, 1, ROOM.y0, 1, 0.55, 0.4, 'wall'); hitPlane(ball, 1, ROOM.y1, -1, 0.55, 0.4, 'wall');
  hitPlane(ball, 0, ROOM.x0, 1, 0.55, 0.4, 'wall'); hitPlane(ball, 0, ROOM.x1, -1, 0.55, 0.4, 'wall');
  hitPlane(ball, 2, ROOM.z1, -1, 0.45, 0.4, 'ceiling'); hitPlane(ball, 2, 0, 1, 0.72, 0.6, 'floor');
  if (ball.p[2] < BALL_R + 0.002) {                                     // rolling on the floor: a little resistance
    const k = Math.exp(-0.8 * dt);
    ball.v = [ball.v[0] * k, ball.v[1] * k, ball.v[2]]; ball.w = mul(ball.w, k);
  }
  if (!ball.made && prev[2] > RIM.z && ball.p[2] <= RIM.z && Math.hypot(ball.p[0] - RIM.x, ball.p[1] - RIM.y) < RIM.r - BALL_R * 0.25) ball.made = true;
  ball.t += dt;
  return ball;
}

// Two balls in the air at once (the timed games): they bounce off each other like two rubber balls.
export function collideBalls(a, b) {
  const d = sub(b.p, a.p), l = len(d);
  if (l >= 2 * BALL_R || l < 1e-9) return;
  const n = mul(d, 1 / l), push = (2 * BALL_R - l) / 2;
  a.p = sub(a.p, mul(n, push)); b.p = add(b.p, mul(n, push));
  const vn = dot(sub(b.v, a.v), n);
  if (vn >= 0) return;
  const j = -(1 + 0.8) * vn / 2;
  a.v = sub(a.v, mul(n, j)); b.v = add(b.v, mul(n, j));
}

// A ball leaves the hand with backspin about the level line across its path (its top turning back toward the
// shooter), and with some sidespin if the swipe leaned: a ball pulled right spins so the air carries it further right.
export function launch(from, v, {lean = 0} = {}) {
  const h = Math.hypot(v[0], v[1]) || 1, hx = v[0] / h, hy = v[1] / h;
  return {p: [...from], v: [...v], w: [hy * BACKSPIN, -hx * BACKSPIN, -lean * 14], t: 0, made: false, touched: false, parts: new Set(), hit: null};
}
// a shot is over once it is through the rim and below it, rolling on the floor, or after a few seconds
export const settled = ball => ball.t > 4 || (ball.made && ball.p[2] < RIM.z - 0.5) || (ball.p[2] < BALL_R + 0.01 && len(ball.v) < 0.3);

// Fly a ball to the end; returns whether it went in. For tests and the simulations.
export function play(from, v, options) {
  const ball = launch(from, v, options);
  for (let i = 0; i < 4000 && !settled(ball); i++) step(ball, 1 / 240);
  return ball.made;
}
// the same, keeping the ball, to see what it touched and where it went
export function fling(from, v, options) {
  const ball = launch(from, v, options);
  let closest = Infinity, pass = null;                                 // how near the rim's middle it came, at the rim's height
  for (let i = 0; i < 4000 && !settled(ball); i++) {
    const before = ball.p;
    step(ball, 1 / 240);
    if (pass === null && before[2] > RIM.z && ball.p[2] <= RIM.z) { pass = [...ball.p]; closest = Math.hypot(ball.p[0] - RIM.x, ball.p[1] - RIM.y); }
  }
  return {...ball, pass, miss: closest};
}

// ---- aiming -------------------------------------------------------------------------------------------------
// Where the ball leaves the hand: a little in front of the eye and below it, toward the hoop.
export function releasePoint(spot) {
  const [x, y] = Array.isArray(spot) ? spot : spot.at, dx = RIM.x - x, dy = RIM.y - y, d = Math.hypot(dx, dy);
  return [x + (dx / d) * 0.35, y + (dy / d) * 0.35, EYE - 0.22];
}

// Where a free flight at this speed comes down through height h (distance along the ground), or −1 if it never
// rises that high. Drag and spin included, so the shot found from it is the one the physics flies.
function reach(speed, a, h) {
  const ball = {p: [0, 0, 0], v: [0, speed * Math.cos(a), speed * Math.sin(a)], w: [BACKSPIN, 0, 0]};
  for (let i = 0; i < 2400; i++) {
    const before = ball.p;
    fly(ball, 1 / 240);
    if (ball.v[2] < 0 && before[2] >= h && ball.p[2] < h) return before[1] + (ball.p[1] - before[1]) * (before[2] - h) / (before[2] - ball.p[2]);
    if (ball.v[2] < 0 && ball.p[2] < h) return -1;                     // it never rose that high
  }
  return -1;
}

// The velocity that drops the ball through the middle of the rim, leaving at `angle` (radians) above level.
export function idealShot(from, angle = (54 * Math.PI) / 180) {
  const dx = RIM.x - from[0], dy = RIM.y - from[1], d = Math.hypot(dx, dy), h = RIM.z + 0.01 - from[2];
  // close in, loft it: through (d, h) the path's slope is 2h/d − tan(a), so this comes down onto the rim at 40 degrees or more
  const a = Math.max(angle, Math.atan((2 * h) / d + 0.85));
  let lo = 0.5, hi = 20;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (reach(mid, a, h) < d) lo = mid; else hi = mid; }
  const v = (lo + hi) / 2;
  return [(dx / d) * v * Math.cos(a), (dy / d) * v * Math.cos(a), v * Math.sin(a)];
}

// How far a swipe's lean (radians off straight up, as the eye sees it on screen) turns the ball, at d metres. The
// sideways miss at the hoop is about d × turn, so it is the same at every distance: about 1.6 cm for every 3 degrees
// of a careful swipe (a few degrees still drops), but it grows with the cube, so a wide swipe sends the ball a long way
// off: half a metre at 40 degrees, more than a metre at 55.
export function leanTurn(lean, d) {
  return (lean * 0.3 * (1 + 3 * lean * lean)) / Math.max(d, 0.5);
}

// A swipe as the shot it makes: power 1 is the ideal speed; lean turns it left (−) or right (+). A swipe's power
// error counts for less the further the hoop (a long shot needs less extra speed to fly long), scaled so the margin
// is about the same from every spot, and a real one: about a tenth too hard or too soft and it rims out (too hard can
// still bank in off the board, as it would). carry: the shooter's own motion, which the ball keeps.
export function shotFrom(from, {power = 1, aim = 0}, carry = [0, 0]) {
  const d = Math.hypot(RIM.x - from[0], RIM.y - from[1]), turn = leanTurn(aim, d);
  const [vx, vy, vz] = idealShot(from), k = 1 + Math.max(0.18, Math.min(0.35, 0.28 / d)) * (power - 1), c = Math.cos(turn), s = Math.sin(turn);
  return [(vx * c + vy * s) * k + carry[0], (-vx * s + vy * c) * k + carry[1], vz * k];
}

// How a swipe on screen becomes power and lean. A brisk flick of about a third of the screen's height in a
// sixth of a second is a good shot. Both how fast and how far count, the way an arm's throw does: slower or
// shorter falls short, faster or longer flies long. The lean is the swipe's own angle off straight up, in pixels
// as the eye sees it.
export const FLICK = 2.1;                                               // screen heights per second for power 1
export const REACH = 0.33;                                              // screen heights for power 1
export function swipeShot({dx, dy, ms, width, height}) {
  if (dy > -0.06 * height || ms <= 0 || Math.abs(dx) > -dy * 2.5) return null;    // not upward enough to be a shot
  const up = -dy / height, speed = up / (Math.max(ms, 40) / 1000);
  const power = (speed / FLICK) ** 0.7 * (up / REACH) ** 0.3;
  return {power: clamp(power, 0.4, 1.9), aim: clamp(Math.atan2(dx, -dy), -1.2, 1.2)};
}

// A swipe's trail of [x, y, time] points and its release as a shot. The flick is the motion in the 180 ms
// before the release, timed by the events themselves, so a page busy drawing doesn't shorten it; a swipe
// whose last moment barely moves is read whole, so a slow push is a short shot rather than none.
export function trailShot(trail, [x, y, t], {width, height}) {
  const from = ([fx, fy, ft]) => swipeShot({dx: x - fx, dy: y - fy, ms: t - ft, width, height});
  return from(trail.find(([, , ft]) => t - ft < 180) ?? trail[0]) ?? from(trail[0]);
}
