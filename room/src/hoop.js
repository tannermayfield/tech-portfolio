// The hoop by the door (blender/furnish.py hoop): a shooting game. Pick a spot in the room, then swipe up to
// shoot a mini basketball. The physics works in Blender metres (x, y, z up) like the room's furniture, and is
// pure so tests can play it; createHoopGame draws it and takes the swipes.
import {Color, Mesh, ShaderMaterial, SphereGeometry, Vector3} from 'three';
import {toThree} from './zoom.js';

const WALL = -3.4, HOOP_X = -1.12, BOARD_Z = 1.91;                    // furnish.py HOOP and ROOM_Y[0]
export const RIM = {x: HOOP_X, y: WALL + 0.19, z: BOARD_Z - 0.17, r: 0.115, tube: 0.0075};
const BOARD = {y: WALL + 0.044, x0: HOOP_X - 0.31, x1: HOOP_X + 0.31, z0: BOARD_Z - 0.21, z1: BOARD_Z + 0.21};
const ROOM = {x0: -3.6, x1: 3.6, y0: WALL, y1: 2.3, z1: 2.8};
export const BALL_R = 0.062, G = 9.81, EYE = 1.45;

// Where the visitor can shoot from: clear floor, each with a different look at the hoop.
export const SPOTS = [
  {id: 'free-throw', label: 'Free throw', at: [-1.12, -1.8]},
  {id: 'bed', label: 'Foot of the bed', at: [-2.05, -0.95]},
  {id: 'middle', label: 'Middle of the room', at: [0, -0.55]},
  {id: 'desk', label: 'By the desk', at: [1.3, -1.85]},
];

// The ball leaves the hand a little in front of the eye and below it, toward the hoop.
export function releasePoint(spot) {
  const [x, y] = spot.at, dx = RIM.x - x, dy = RIM.y - y, d = Math.hypot(dx, dy);
  return [x + (dx / d) * 0.35, y + (dy / d) * 0.35, EYE - 0.22];
}

// The velocity that drops the ball through the middle of the rim, leaving at `angle` (radians) above level.
export function idealShot(from, angle = (54 * Math.PI) / 180) {
  const dx = RIM.x - from[0], dy = RIM.y - from[1], d = Math.hypot(dx, dy), h = RIM.z + 0.01 - from[2];
  // close in, loft it: through (d, h) the path's slope is 2h/d - tan(a), so this comes down onto the rim at 40 degrees or more
  const a = Math.max(angle, Math.atan((2 * h) / d + 0.85));
  const v = Math.sqrt((G * d * d) / (2 * Math.cos(a) ** 2 * (d * Math.tan(a) - h)));
  return [(dx / d) * v * Math.cos(a), (dy / d) * v * Math.cos(a), v * Math.sin(a)];
}

// A swipe as the shot it makes. power 1 is the ideal speed; aim turns it left (−) or right (+). The further the
// hoop, the less a swipe's error counts, so a fair swipe has about the same chance from every spot; but the margin
// is a real one: about a tenth too hard or too soft, or a little to one side, and it rims out (close in, a ball
// hit too hard can still bank in off the board, as it would).
// A shooter aims past the front of the rim, toward its back: a shot dead on the middle's speed clips the front rim
// at the least shortfall, so power 1 is this much more, which puts a fair swipe in the middle of what drops.
const DEEP = 0.08;
export function shotFrom(from, {power = 1, aim = 0}) {
  const d = Math.hypot(RIM.x - from[0], RIM.y - from[1]), turn = aim * Math.min(1, 0.7 / d);
  const [vx, vy, vz] = idealShot(from), k = 1 + Math.min(0.3, 0.21 / d) * (power - 1 + DEEP), c = Math.cos(turn), s = Math.sin(turn);
  return [(vx * c + vy * s) * k, (-vx * s + vy * c) * k, vz * k];
}

// How a swipe on screen becomes power and aim. A brisk flick of about a third of the screen's height in a
// sixth of a second is a good shot. Both how fast and how far count, the way an arm's throw does: slower or
// shorter falls short, faster or longer flies long; and the more it leans to a side, the more the ball goes there.
export const FLICK = 2.1;                                               // screen heights per second for power 1
export const REACH = 0.33;                                              // screen heights for power 1
export function swipeShot({dx, dy, ms, width, height}) {
  if (dy > -0.06 * height || ms <= 0) return null;                       // not upward enough to be a shot
  const up = -dy / height, speed = up / (Math.max(ms, 40) / 1000);
  const power = (speed / FLICK) ** 0.7 * (up / REACH) ** 0.3;
  return {power: Math.min(1.9, Math.max(0.4, power)), aim: Math.max(-0.5, Math.min(0.5, Math.atan2(dx / width, up) * 0.55))};
}

// A swipe's trail of [x, y, time] points and its release as a shot. The flick is the motion in the 180 ms
// before the release, timed by the events themselves, so a page busy drawing doesn't shorten it; a swipe
// whose last moment barely moves is read whole, so a slow push is a short shot rather than none.
export function trailShot(trail, [x, y, t], {width, height}) {
  const from = ([fx, fy, ft]) => swipeShot({dx: x - fx, dy: y - fy, ms: t - ft, width, height});
  return from(trail.find(([, , ft]) => t - ft < 180) ?? trail[0]) ?? from(trail[0]);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.hypot(a[0], a[1], a[2]);

// A bounce off a surface with normal n: the ball keeps e of its speed into it, and the surface's grip trades some
// of the sliding speed for spin (a ball with backspin checks up off the rim and the board, as a real one does).
function bounce(ball, n, e, grip = 0.15) {
  const vn = dot(ball.v, n);
  if (vn >= 0) return;
  const tangent = ball.v.map((c, i) => c - vn * n[i]);
  ball.v = tangent.map((c, i) => c * (1 - grip) - e * vn * n[i]);
  ball.spin *= 1 - grip * 2;
}

// The net under the rim: 0.40 m of cord, narrowing to two thirds of the rim. It slows a ball through it and keeps it in.
const NET = {depth: 0.40, narrow: 0.66};
const netRadius = z => RIM.r * (1 - (1 - NET.narrow) * Math.min(1, (RIM.z - z) / NET.depth));

// One step of flight: gravity (air hardly slows a ball over a few metres), then the rim (a true ring: the tube round the circle, met at
// its nearest point), the net, the backboard, the walls, ceiling and floor. Marks `made` when the ball drops down
// through the rim from above.
export function step(ball, dt) {
  const prev = ball.p;
  ball.v = [ball.v[0], ball.v[1], ball.v[2] - G * dt];
  ball.p = ball.p.map((c, i) => c + ball.v[i] * dt);
  const rx = ball.p[0] - RIM.x, ry = ball.p[1] - RIM.y, rh = Math.hypot(rx, ry);
  if (rh > 1e-6) {
    const q = [RIM.x + (rx / rh) * RIM.r, RIM.y + (ry / rh) * RIM.r, RIM.z], d = sub(ball.p, q), l = len(d);
    if (l < BALL_R + RIM.tube && l > 1e-6) {
      const n = d.map(c => c / l);
      ball.p = q.map((c, i) => c + n[i] * (BALL_R + RIM.tube));
      bounce(ball, n, 0.7); ball.touched = true;
    }
  }
  // in the net: the cords take the pace off and hold it to the middle, then let it drop out the bottom
  const depth = RIM.z - ball.p[2];
  if (depth > 0 && depth < NET.depth && rh < RIM.r + BALL_R * 0.5 && (ball.made || rh < RIM.r - BALL_R * 0.25)) {
    const slow = Math.exp(-7 * dt);
    ball.v = [ball.v[0] * slow, ball.v[1] * slow, ball.v[2] * Math.exp(-3 * dt)];
    const room_ = netRadius(ball.p[2]) - BALL_R * 0.7;
    if (rh > room_ && room_ > 0) {
      ball.p[0] = RIM.x + (rx / rh) * room_; ball.p[1] = RIM.y + (ry / rh) * room_;
      const out = (ball.v[0] * rx + ball.v[1] * ry) / rh;
      if (out > 0) { ball.v[0] -= out * rx / rh; ball.v[1] -= out * ry / rh; }
    }
  }
  const [x, y, z] = ball.p;
  if (y - BALL_R < BOARD.y && prev[1] - BALL_R >= BOARD.y - 0.02 && x > BOARD.x0 && x < BOARD.x1 && z > BOARD.z0 && z < BOARD.z1) {
    ball.p[1] = BOARD.y + BALL_R; bounce(ball, [0, 1, 0], 0.72, 0.08); ball.touched = true;
  }
  if (ball.p[1] - BALL_R < ROOM.y0) { ball.p[1] = ROOM.y0 + BALL_R; bounce(ball, [0, 1, 0], 0.5); }
  if (ball.p[1] + BALL_R > ROOM.y1) { ball.p[1] = ROOM.y1 - BALL_R; bounce(ball, [0, -1, 0], 0.5); }
  if (ball.p[0] - BALL_R < ROOM.x0) { ball.p[0] = ROOM.x0 + BALL_R; bounce(ball, [1, 0, 0], 0.5); }
  if (ball.p[0] + BALL_R > ROOM.x1) { ball.p[0] = ROOM.x1 - BALL_R; bounce(ball, [-1, 0, 0], 0.5); }
  if (ball.p[2] + BALL_R > ROOM.z1) { ball.p[2] = ROOM.z1 - BALL_R; bounce(ball, [0, 0, -1], 0.4); }
  if (ball.p[2] - BALL_R < 0) { ball.p[2] = BALL_R; bounce(ball, [0, 0, 1], 0.55, 0.8); }
  if (!ball.made && prev[2] > RIM.z && ball.p[2] <= RIM.z && Math.hypot(ball.p[0] - RIM.x, ball.p[1] - RIM.y) < RIM.r - BALL_R * 0.25) ball.made = true;
  ball.spin *= Math.exp(-0.3 * dt);
  ball.t += dt;
  return ball;
}

// a ball leaves the hand with backspin, as a shooter's flick of the wrist gives it (radians a second)
export const launch = (from, v) => ({p: [...from], v: [...v], t: 0, made: false, touched: false, spin: 22});
// a shot is over once it is through the rim and below it, rolling on the floor, or after a few seconds
export const settled = ball => ball.t > 3.5 || (ball.made && ball.p[2] < RIM.z - 0.5) || (ball.p[2] < BALL_R + 0.01 && len(ball.v) < 0.3);

// Fly a ball to the end; returns whether it went in. For tests and the keyboard's "shoot" (a fair shot).
export function play(from, v) {
  const ball = launch(from, v);
  for (let i = 0; i < 2000 && !settled(ball); i++) for (let k = 0; k < 4; k++) step(ball, 1 / 240);
  return ball.made;
}

// ---- drawing and input -------------------------------------------------------------------------------------
// A real basketball, drawn on the sphere itself rather than from a stretched picture: deep orange composite leather
// pebbled all over, with the eight-panel ball's black channels (two great circles at right angles, and the two curved
// seams that swing up toward the poles at the sides), lit by the room's two lightings like the globe (scene.js).
const BALL_VERT = /* glsl */`varying vec3 vP, vN;
  void main() { vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const BALL_FRAG = /* glsl */`uniform vec3 uDayLight, uNightLight, uWindow, uLamp; varying vec3 vP, vN;
  vec3 hash3(vec3 c) { c = vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6))); return fract(sin(c) * 43758.5453); }
  float pebble(vec3 q) {                                // 0 between the pebbles, 1 on top of one
    vec3 i = floor(q), f = fract(q); float d = 9.;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = vec3(x, y, z); d = min(d, length(g + hash3(i + g) * .8 + .1 - f));
    }
    return 1. - smoothstep(.25, .62, d);
  }
  void main() {
    vec3 p = normalize(vP);
    float curve = abs(abs(p.y) - (.83 + .2 * (p.x * p.x - p.z * p.z)));   // the curved seams, one round each pole
    float seam = min(min(abs(p.x), abs(p.y)), curve * .8);
    float channel = 1. - smoothstep(.021, .030, seam), groove = smoothstep(.030, .06, seam);
    float bump = pebble(p * 48.);
    vec3 leather = mix(vec3(.56, .12, .024), vec3(.88, .23, .046), bump) * (.92 + .08 * hash3(floor(p * 140.)).x);   // linear: a deep orange, like the photo
    vec3 albedo = mix(leather * (.80 + .20 * groove), vec3(.012, .009, .008), channel);
    vec3 n = normalize(vN);
    float wrap = .50 + .26 * n.y + .55 * max(dot(n, uWindow), 0.);
    vec3 light = uDayLight * wrap + uNightLight * (.30 + .55 * max(dot(n, uLamp), 0.)) * vec3(1., .86, .66);
    float sheen = pow(max(dot(n, normalize(uWindow + vec3(0., .3, .6))), 0.), 18.) * .10 * (1. - channel) * bump;
    gl_FragColor = vec4(albedo * light * (.93 + .07 * bump) + sheen * uDayLight, 1.);
    #include <colorspace_fragment>
  }`;
function ballMaterial(light) {
  return new ShaderMaterial({
    uniforms: {uDayLight: light?.day ?? {value: new Color(1, 1, 1)}, uNightLight: light?.night ?? {value: new Color(0, 0, 0)},
      uWindow: {value: new Vector3(-1, 0.32, 0.1).normalize()}, uLamp: {value: new Vector3(-3.07, 1.28, -0.9).normalize()}},
    vertexShader: BALL_VERT, fragmentShader: BALL_FRAG,
  });
}

// room: the scene (camera, setPose, onFrame, ambient light); hud: {root, spots, score, hint}
export function createHoopGame(room, hud, {reducedMotion = () => false} = {}) {
  const mesh = new Mesh(new SphereGeometry(BALL_R, 48, 32), ballMaterial(room.light));
  mesh.visible = false; mesh.name = 'HoopBall';
  room.add(mesh);
  let active = false, spot = 0, ball = null, made = 0, shots = 0, swipe = null, moving = null, result = '';

  const poseAt = index => {
    const [x, y] = SPOTS[index].at;
    return {position: toThree([x, y, EYE]).toArray(), target: toThree([RIM.x, RIM.y, RIM.z + 0.12]).toArray(), fov: 50};
  };
  const inHand = () => {                                                   // in front of the eye, low in the view
    const cam = room.camera, dir = cam.getWorldDirection(new Vector3());
    return cam.position.clone().addScaledVector(dir, 0.5).add(new Vector3(0, -0.12, 0));
  };
  const render = () => {
    hud.score.textContent = `${made} / ${shots}`;
    hud.hint.textContent = result || 'Swipe up to shoot';
    for (const b of hud.spots.querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.dataset.spot === spot));
  };

  function shoot(shot) {
    if (!active || ball || moving || !shot) return false;
    const from = releasePoint(SPOTS[spot]);
    ball = launch(from, shotFrom(from, shot)); shots++; result = ''; render();
    return true;
  }
  function moveTo(index) {
    if (index === spot && !moving) return;
    spot = index; ball = null; result = ''; render();
    const from = {position: room.camera.position.toArray(), target: room.camera.position.clone().add(room.camera.getWorldDirection(new Vector3())).toArray()};
    const to = poseAt(index), start = performance.now(), ms = reducedMotion() ? 0 : 700;
    moving = {from, to, start, ms};
  }

  room.onFrame(now => {
    if (!active) return;
    if (moving) {
      const t = moving.ms ? Math.min(1, (now - moving.start) / moving.ms) : 1, k = t * t * (3 - 2 * t);
      const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
      room.setPose({position: mix(moving.from.position, moving.to.position), target: mix(moving.from.target, moving.to.target)}, 50);
      if (t >= 1) moving = null;
    }
    if (ball) {
      // real time in the same 1/240 s steps play() is tested with, the remainder carried to the next frame so the
      // ball moves evenly at any frame rate; a slow frame catches up (up to a quarter second)
      const dt = Math.min(0.25, (now - (ball.last ?? now - 1000 / 60)) / 1000); ball.last = now;
      ball.acc = (ball.acc ?? 0) + dt;
      for (; ball.acc >= 1 / 240 && !settled(ball); ball.acc -= 1 / 240) step(ball, 1 / 240);
      const prevAt = mesh.position.clone();
      mesh.position.copy(toThree(ball.p));
      const travel = mesh.position.clone().sub(prevAt);                  // it turns about the level line across its path
      const axis = new Vector3(travel.z, 0, -travel.x);
      if (axis.lengthSq() > 1e-10) mesh.rotateOnWorldAxis(axis.normalize(), -ball.spin * dt);
      if (ball.made && !ball.counted) { ball.counted = true; made++; result = 'Swish!'; render(); }
      if (settled(ball)) { if (!ball.made) result = ball.touched ? 'So close' : 'Missed'; ball = null; render(); }
    } else mesh.position.copy(inHand());
  });

  // swipes anywhere on the room
  // timed by event.timeStamp (when the input happened), not when a busy page gets round to the handler
  const down = event => { if (active && !ball && !moving) swipe = {start: [event.clientX, event.clientY, event.timeStamp], trail: []}; };
  const move = event => { if (swipe) { swipe.trail.push([event.clientX, event.clientY, event.timeStamp]); if (swipe.trail.length > 12) swipe.trail.shift(); } };
  const up = event => {
    if (!swipe) return;
    const shot = trailShot([swipe.start, ...swipe.trail], [event.clientX, event.clientY, event.timeStamp], {width: innerWidth, height: innerHeight});
    swipe = null;
    shoot(shot);
  };

  hud.spots.replaceChildren(...SPOTS.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = s.label; b.dataset.spot = String(i);
    b.addEventListener('click', () => moveTo(i));
    return b;
  }));
  // the keyboard's way to play: a fair shot, with a bit of the luck a swipe has
  hud.shoot.addEventListener('click', () => shoot({power: 1 + (Math.random() - 0.5) * 0.3, aim: (Math.random() - 0.5) * 0.2}));

  return {
    pose: () => poseAt(spot),
    start(stage) {
      active = true; made = 0; shots = 0; ball = null; result = ''; mesh.visible = true;
      stage.addEventListener('pointerdown', down); stage.addEventListener('pointermove', move); stage.addEventListener('pointerup', up);
      this.stage = stage;
      hud.root.hidden = false; render();
    },
    stop() {
      active = false; ball = null; swipe = null; moving = null; mesh.visible = false; hud.root.hidden = true;
      this.stage?.removeEventListener('pointerdown', down); this.stage?.removeEventListener('pointermove', move); this.stage?.removeEventListener('pointerup', up);
    },
    shoot,
    moveTo,
    state: () => ({active, spot: SPOTS[spot].id, made, shots, flying: !!ball, ball: ball ? [...ball.p] : null, result}),
  };
}
