// The hoop by the door (blender/furnish.py hoop): a basketball game. Free shots from any of four spots, or one of
// three games with a leaderboard (hoop-modes.js): Timed, Moving and Around the world. Swipe up to shoot. The physics
// (hoop-physics.js) and the games are pure so tests can play them; this draws them and takes the swipes.
import {Color, Group, Mesh, Quaternion, ShaderMaterial, SphereGeometry, Vector3} from 'three';
import {toThree} from './zoom.js';
import {RIM, BALL_R, EYE, releasePoint, shotFrom, launch, step, settled, collideBalls, trailShot} from './hoop-physics.js';
import {SPOTS, MODES, WORLD_SPOTS, WORLD_ROUTE, WORLD_MISSES, CARRY, mode as modeOf, createRun, canShoot, shotTaken, shotResult,
  tick, timeLeft, elapsed, spotOf, score} from './hoop-modes.js';
import {cleanInitials, validInitials, formatScore, qualifies} from './leaderboard.js';

// the physics and the games, for anyone who imported them from here before they had files of their own
export * from './hoop-physics.js';
export {SPOTS} from './hoop-modes.js';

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


const RELOAD = 350;                                                    // ms between shots when the clock is running
const MAX_BALLS = 4;
const clock = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const watch = ms => { const s = ms / 1000; return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`; };

// What a ball did, said in a word or two.
function verdict(ball, near) {
  if (ball.made) return ball.parts.has('board') ? 'Bank shot!' : ball.parts.has('rim') ? 'In off the rim' : 'Swish!';
  if (ball.parts.has('rim')) return 'Off the rim';
  if (ball.parts.has('board')) return 'Off the board';
  return near > 0.6 ? 'Way wide' : 'Missed';
}

// room: the scene (camera, setPose, onFrame, light); hud: the game's controls (index.html #hoop-hud, #hoop-board);
// leaderboard: leaderboard.js createLeaderboard()
export function createHoopGame(room, hud, {reducedMotion = () => false, leaderboard = null, now: clockNow = () => performance.now()} = {}) {
  const geometry = new SphereGeometry(BALL_R, 48, 32), material = ballMaterial(room.light);
  // each ball: an outer group that squashes it along the line of a hard hit, round a mesh that spins
  const makeBall = () => {
    const squash = new Group(), mesh = new Mesh(geometry, material);
    squash.add(mesh); squash.visible = false; squash.name = 'HoopBall'; room.add(squash);
    return {squash, mesh, turn: new Quaternion(), dent: null};
  };
  const pool = Array.from({length: MAX_BALLS}, makeBall);
  const spare = () => pool.find(p => !balls.some(b => b.view === p));      // the ball waiting in the hand
  let active = false, freeSpot = 0, run = createRun('free'), balls = [], lastShot = -Infinity, swipe = null, moving = null, result = '';
  let boardMode = null, saved = null;

  const poseAt = at => ({position: toThree([at[0], at[1], EYE]).toArray(), target: toThree([RIM.x, RIM.y, RIM.z + 0.12]).toArray(), fov: 50});
  const here = now => spotOf(run, freeSpot, now);
  const inHand = () => {                                                   // held low, at the foot of the view, below the hoop
    const cam = room.camera, dir = cam.getWorldDirection(new Vector3()), down = new Vector3(0, 1, 0).applyQuaternion(cam.quaternion).negate();
    return cam.position.clone().addScaledVector(dir, 0.6).addScaledVector(down, 0.215);
  };
  const ready = now => active && !moving && canShoot(run) && balls.length < MAX_BALLS &&
    (modeOf(run.mode).seconds ? now - lastShot >= RELOAD : balls.length === 0);

  function render(now = clockNow()) {
    const m = modeOf(run.mode);
    for (const b of hud.modes.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.mode === run.mode));
    hud.spotsRow.hidden = run.mode !== 'free';
    for (const b of hud.spots.querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.dataset.spot === freeSpot));
    let status = '', title = 'Made:';
    if (run.mode === 'free') hud.score.textContent = `${run.made} / ${run.shots}`;
    else if (run.mode === 'world') {
      const index = WORLD_ROUTE[run.stop], back = run.stop >= WORLD_SPOTS.length;
      title = 'Spot:';
      hud.score.textContent = `${index + 1} of ${WORLD_SPOTS.length}${back ? ', on the way back' : ''}`;
      status = `${watch(elapsed(run, now))} <span class="visually-hidden">misses ${run.misses} of ${WORLD_MISSES}</span>` +
        Array.from({length: WORLD_MISSES}, (_, i) => `<span class="miss${i < run.misses ? ' on' : ''}" aria-hidden="true"></span>`).join('');
    } else {
      hud.score.textContent = `${run.made} ${run.made === 1 ? 'basket' : 'baskets'}`;
      status = clock(timeLeft(run, now));
    }
    hud.scoreTitle.textContent = title;
    if (hud.status.innerHTML !== status) hud.status.innerHTML = status;
    const prompt = run.phase === 'ready' ? (m.seconds ? 'Swipe up: the clock starts on your first shot' : 'Swipe up to start the clock')
      : run.phase === 'buzzer' ? 'Time!' : run.phase === 'over' ? 'Game over' : 'Swipe up to shoot';
    hud.hint.textContent = result || prompt;
    hud.shoot.disabled = run.phase === 'over' || run.phase === 'buzzer';
  }

  function glideTo(at) {
    const from = {position: room.camera.position.toArray(), target: room.camera.position.clone().add(room.camera.getWorldDirection(new Vector3())).toArray()};
    moving = {from, to: poseAt(at), start: clockNow(), ms: reducedMotion() ? 0 : 700};
  }

  function shoot(shot) {
    const now = clockNow();
    if (!shot || !ready(now)) return false;
    const {at, velocity} = here(now), from = releasePoint(at);
    const carry = run.mode === 'moving' ? velocity.map(c => c * CARRY) : [0, 0];
    const ball = launch(from, shotFrom(from, shot, carry), {lean: shot.aim ?? 0});
    const view = spare();
    view.squash.position.copy(toThree(from)); view.dent = null;
    balls.push({ball, view, near: Infinity, last: now, acc: 0});
    run = shotTaken(run, now); lastShot = now; result = '';
    render(now);
    return true;
  }

  function startMode(id) {
    for (const b of balls) b.view.squash.visible = false;
    balls = []; swipe = null; result = ''; lastShot = -Infinity;
    run = createRun(id); saved = null;
    closeBoard();
    glideTo(here(clockNow()).at);
    render();
  }
  function moveTo(index) {
    if (run.mode !== 'free') startMode('free');
    if (index === freeSpot && !moving) return;
    freeSpot = index; result = ''; balls.forEach(b => (b.view.squash.visible = false)); balls = [];
    glideTo(SPOTS[index].at); render();
  }

  // ---- the leaderboard panel ----
  async function showBoard(id, {finished = false} = {}) {
    if (!modeOf(id).board) return;
    boardMode = id;
    hud.board.hidden = false; hud.boardToggle.setAttribute('aria-expanded', 'true');
    hud.boardTitle.textContent = `${modeOf(id).label}: ${modeOf(id).board === 'fastest' ? 'fastest times' : 'most baskets'}`;
    const value = finished ? score(run) : null;
    hud.result.textContent = finished ? (id === 'world' ? `Round the world and back in ${formatScore(id, value)}.` : `You made ${formatScore(id, value)}.`) : '';
    hud.again.hidden = !finished;
    hud.name.hidden = true;
    hud.list.replaceChildren(Object.assign(document.createElement('li'), {className: 'empty', textContent: 'Loading…'}));
    const {entries, shared} = leaderboard ? await leaderboard.top(id) : {entries: [], shared: false};
    if (boardMode !== id) return;
    drawList(id, entries, null);
    hud.note.textContent = shared ? '' : 'The shared board can’t be reached, so these are the scores kept on this device.';
    if (finished && !saved && qualifies(id, value, entries)) {
      hud.name.hidden = false; hud.nameError.textContent = '';
      hud.initials.value = localStorageGet('room-hoop-initials') ?? '';
      hud.initials.focus({preventScroll: true});
    }
  }
  function drawList(id, entries, mine) {
    hud.list.replaceChildren(...(entries.length ? entries.map(e => {
      const li = document.createElement('li');
      li.className = mine && e.rank === mine.rank && e.initials === mine.initials ? 'mine' : '';
      li.innerHTML = `<span class="rank">${e.rank}</span><span class="who"></span><span class="what"></span>`;
      li.querySelector('.who').textContent = e.initials; li.querySelector('.what').textContent = formatScore(id, e.value);
      return li;
    }) : [Object.assign(document.createElement('li'), {className: 'empty', textContent: 'No scores yet. Be the first!'})]));
  }
  function closeBoard() {
    boardMode = null; hud.board.hidden = true; hud.boardToggle.setAttribute('aria-expanded', 'false');
  }
  async function saveScore(event) {
    event?.preventDefault();
    const initials = cleanInitials(hud.initials.value), id = run.mode, value = score(run);
    if (!validInitials(initials)) { hud.nameError.textContent = 'Three letters, please (and not that word).'; return; }
    hud.nameError.textContent = '';
    const answer = await leaderboard.submit(id, initials, value);
    if (answer.error) { hud.nameError.textContent = answer.error; return; }
    saved = {initials, value, rank: answer.rank};
    localStorageSet('room-hoop-initials', initials);
    hud.name.hidden = true;
    const {entries, shared} = await leaderboard.top(id);
    drawList(id, entries, {rank: answer.rank, initials});
    hud.note.textContent = shared ? '' : 'Saved on this device; the shared board can’t be reached right now.';
    hud.result.textContent += answer.rank ? ` You’re number ${answer.rank}.` : '';
  }

  // ---- every frame ----
  room.onFrame(now => {
    if (!active) return;
    if (moving) {
      const t = moving.ms ? Math.min(1, (now - moving.start) / moving.ms) : 1, k = t * t * (3 - 2 * t);
      const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
      room.setPose({position: mix(moving.from.position, moving.to.position), target: mix(moving.from.target, moving.to.target)}, 50);
      if (t >= 1) moving = null;
    } else if (run.mode === 'moving') {
      const pose = poseAt(here(now).at); room.setPose(pose, 50);
    }
    for (const b of balls) {
      // real time in the same 1/240 s steps the tests play, the remainder carried to the next frame so the ball moves
      // evenly at any frame rate; a slow frame catches up (up to a quarter second)
      const dt = Math.min(0.25, (now - b.last) / 1000); b.last = now; b.acc += dt;
      for (; b.acc >= 1 / 240 && !settled(b.ball); b.acc -= 1 / 240) {
        step(b.ball, 1 / 240);
        for (const o of balls) if (o !== b && !settled(o.ball)) collideBalls(b.ball, o.ball);
      }
      const {ball, view} = b;
      b.near = Math.min(b.near, Math.abs(ball.p[2] - RIM.z) < 0.2 ? Math.hypot(ball.p[0] - RIM.x, ball.p[1] - RIM.y) : Infinity);
      view.squash.visible = true;
      view.squash.position.copy(toThree(ball.p));
      // the spin turns it, about the spin's own axis (the conversion to three's axes is a rotation, so the axis maps across)
      const w = toThree(ball.w), rate = w.length();
      if (rate > 1e-6) view.turn.premultiply(new Quaternion().setFromAxisAngle(w.divideScalar(rate), rate * dt));
      // a hard knock flattens it a moment along the line of the hit
      if (ball.hit && ball.hit.jn > 1.2 && !reducedMotion()) view.dent = {n: toThree(ball.hit.n).normalize(), amount: Math.min(0.2, ball.hit.jn * 0.03), at: now};
      ball.hit = null;
      const dent = view.dent ? view.dent.amount * Math.exp(-(now - view.dent.at) / 32) : 0;
      if (dent > 0.004) view.squash.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), view.dent.n);
      else { view.squash.quaternion.identity(); view.dent = null; }
      view.squash.scale.set(1 + dent / 2, 1 - (dent > 0.004 ? dent : 0), 1 + dent / 2);
      view.mesh.quaternion.copy(view.squash.quaternion).invert().multiply(view.turn);
      if (ball.made && !b.counted) { b.counted = true; run = shotResult(run, true, now); result = verdict(ball, b.near); }
      if (settled(ball)) {
        if (!ball.made) { const before = run.restarts; run = shotResult(run, false, now); result = run.restarts > before ? 'Three misses: back to the start' : verdict(ball, b.near); }
        b.done = true;
      }
    }
    const finished = balls.filter(b => b.done);
    if (finished.length) {
      for (const b of finished) b.view.squash.visible = false;
      balls = balls.filter(b => !b.done);
      if (run.mode === 'world' && run.phase !== 'over' && !balls.length) {
        const at = WORLD_SPOTS[WORLD_ROUTE[run.stop]].at, cam = room.camera.position;
        if (Math.hypot(cam.x - at[0], -cam.z - at[1]) > 0.01) glideTo(at);
      }
    }
    const before = run.phase;
    run = tick(run, now, balls.length > 0);
    if (run.phase === 'over' && before !== 'over') { result = ''; showBoard(run.mode, {finished: true}); }
    // the next ball waits in the hand
    const hand = spare();
    for (const p of pool) if (!balls.some(b => b.view === p)) p.squash.visible = false;
    if (hand && (ready(now) || (!balls.length && run.phase !== 'over' && !!moving))) {
      hand.squash.visible = true; hand.squash.position.copy(inHand()); hand.squash.quaternion.identity(); hand.squash.scale.set(1, 1, 1);
      hand.mesh.quaternion.copy(hand.turn);
    }
    render(now);
  });

  // swipes anywhere on the room, timed by event.timeStamp (when the input happened), not when a busy page gets round
  // to the handler
  const down = event => { if (ready(clockNow())) swipe = {start: [event.clientX, event.clientY, event.timeStamp], trail: []}; };
  const move = event => { if (swipe) { swipe.trail.push([event.clientX, event.clientY, event.timeStamp]); if (swipe.trail.length > 12) swipe.trail.shift(); } };
  const up = event => {
    if (!swipe) return;
    const shot = trailShot([swipe.start, ...swipe.trail], [event.clientX, event.clientY, event.timeStamp], {width: innerWidth, height: innerHeight});
    swipe = null;
    shoot(shot);
  };

  hud.modes.replaceChildren(...MODES.map(m => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = m.label; b.dataset.mode = m.id;
    b.addEventListener('click', () => startMode(m.id));
    return b;
  }));
  hud.spots.replaceChildren(...SPOTS.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = s.label; b.dataset.spot = String(i);
    b.addEventListener('click', () => moveTo(i));
    return b;
  }));
  // the keyboard's way to play: a fair shot, with a bit of the luck a swipe has
  hud.shoot.addEventListener('click', () => shoot({power: 1 + (Math.random() - 0.5) * 0.24, aim: (Math.random() - 0.5) * 0.14}));
  hud.boardToggle.addEventListener('click', () => {
    if (boardMode) closeBoard();
    else showBoard(modeOf(run.mode).board ? run.mode : 'timed', {finished: run.phase === 'over'});
  });
  hud.boardClose.addEventListener('click', closeBoard);
  hud.again.addEventListener('click', () => startMode(run.mode));
  hud.name.addEventListener('submit', saveScore);
  hud.initials.addEventListener('input', () => { const v = cleanInitials(hud.initials.value); if (v !== hud.initials.value) hud.initials.value = v; });
  // typing initials mustn't also steer the room
  for (const type of ['keydown', 'keyup']) hud.board.addEventListener(type, event => event.stopPropagation());

  return {
    pose: () => poseAt(here(clockNow()).at),
    start(stage) {
      active = true; balls = []; result = ''; run = createRun('free'); freeSpot = 0; saved = null;
      stage.addEventListener('pointerdown', down); stage.addEventListener('pointermove', move); stage.addEventListener('pointerup', up);
      this.stage = stage;
      hud.root.hidden = false; render();
    },
    stop() {
      active = false; swipe = null; moving = null;
      for (const p of pool) p.squash.visible = false;
      balls = []; hud.root.hidden = true; closeBoard();
      this.stage?.removeEventListener('pointerdown', down); this.stage?.removeEventListener('pointermove', move); this.stage?.removeEventListener('pointerup', up);
    },
    shoot,
    moveTo,
    play: startMode,
    // tests only: move the game's clock on, as though that much time had passed since the first shot
    skip(ms) { if (run.started !== null) run = {...run, started: run.started - ms}; },
    state() {
      const now = clockNow();
      return {active, mode: run.mode, phase: run.phase, spot: run.mode === 'free' ? SPOTS[freeSpot].id : run.mode === 'world' ? WORLD_SPOTS[WORLD_ROUTE[run.stop]].id : run.mode,
        at: here(now).at, made: run.made, shots: run.shots, stop: run.stop, misses: run.misses, restarts: run.restarts,
        timeLeft: timeLeft(run, now), elapsed: elapsed(run, now), flying: balls.length > 0, balls: balls.length, ball: balls[0] ? [...balls[0].ball.p] : null,
        result, ready: ready(now), moving: !!moving, board: boardMode, saved};
    },
  };
}

function localStorageGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
function localStorageSet(key, value) { try { localStorage.setItem(key, value); } catch { /* not kept */ } }
