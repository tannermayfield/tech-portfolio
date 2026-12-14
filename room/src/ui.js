// Flights, the full-window app overlay, and the URL. Reacts to state changes; the only
// events it sends are 'arrived', 'open' and 'back'.
import {Vector3} from 'three';
import {handoffCamera} from './handoff.js';
import {durations, easeInOutCubic, lerpPose} from './flight.js';
import {getObject} from './objects.js';
import {ROOM_FOV} from './scene.js';
import {command, connect} from './stv.js';
import {blockZoom} from './nozoom.js';
import {SPIN_PER_PX, TILT_LIMITS, TILT_PER_PX, spinFriction, tiltPose, zoomPose} from './zoom.js';

export const HANDOFF_FOV = 30;
const TV_HALF_WIDTH = 0.68;                 // cabinet half-width plus a margin, metres

const $ = id => document.getElementById(id);
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Where the camera ends: straight in front of the object's anchor. On desktop the distance
// and fov reproduce SessionTV's own desktop skin pixel for pixel; on narrow screens the
// whole TV is fitted to the width and the app simply fades in.
export function focusPose(anchor, viewport) {
  const h = handoffCamera({viewW: viewport.width, viewH: viewport.height, fovDeg: HANDOFF_FOV});
  let fov = HANDOFF_FOV, distance = h.distance;
  if (!h.desktop) {
    fov = ROOM_FOV;
    const tanHalf = Math.tan((fov * Math.PI) / 360) * (viewport.width / viewport.height);
    distance = Math.max(h.distance, TV_HALF_WIDTH / tanHalf);
  }
  // shift sideways so the TV lands where SessionTV draws it (h.offset: +x right, +y down)
  const right = new Vector3(0, 1, 0).cross(anchor.normal).normalize(), up = anchor.normal.clone().cross(right);
  const target = anchor.position.clone().addScaledVector(right, -h.offset[0]).addScaledVector(up, h.offset[1]);
  const position = target.clone().addScaledVector(anchor.normal, distance);
  return {position: position.toArray(), target: target.toArray(), fov};
}

// SessionTV's CRT box in its desktop layout px: in the room its ?embed=room page is drawn
// at this size and scaled onto the 3D glass.
export const CRT_W = 1004.95, CRT_H = 490.58;
const MOBILE_MAX = 860;

// Development only: ?stv=stub|silent|late swaps SessionTV for tests/fixtures/stv-stub.html,
// and ?stv=plain loads the real SessionTV without its room mode (to test the full-window path).
function embedUrl(object) {
  const stub = import.meta.env.DEV && new URLSearchParams(location.search).get('stv');
  if (stub === 'plain') return object.open.url;
  return stub ? `/__stv-stub/?${encodeURIComponent(stub)}` : `${object.open.url}?embed=room`;
}

export function createFlow({room, dispatch, getState, onState, controls = null, game = null, learn = null}) {
  const app = $('app'), zoomBar = $('zoom'), zoomHint = $('zoom-hint');
  let frame = $('app-frame');
  let flight = null, returnTo = null, savedLook = null;
  // in the room: the stv/1 link to the app, whether it is shown on the 3D TV, and which visit this is
  let link = null, inRoom = false, visit = 0, placing = 0;
  const mirror = {knob: $('mirror-knob'), menu: $('mirror-menu'), settings: $('mirror-settings'), timer: $('mirror-timer')};

  let editing = false, quietFocus = false;              // quietFocus: the room moved focus, not the visitor
  function applyAppState(state) {
    // the timer edit just ended inside the app: bring focus back to the room, so Esc leaves again
    if (editing && !state.timer?.editing && inRoom) { quietFocus = true; mirror.timer.focus({preventScroll: true}); quietFocus = false; }
    editing = !!state.timer?.editing;
    // only SessionTV's screen may show on the 3D glass: the frame stays hidden until the app
    // reports its tube-only layout (and again while a reloaded page gets back to it)
    app.classList.toggle('tube-ready', state.layout === 'room');
    controls?.applyState(state);
    mirror.knob.setAttribute('aria-label', state.aria?.knob || 'Channel knob');
    mirror.timer.setAttribute('aria-label', state.aria?.timer || 'Timer');
    if (state.timer?.disabled) mirror.timer.setAttribute('aria-disabled', 'true'); else mirror.timer.removeAttribute('aria-disabled');
    mirror.menu.setAttribute('aria-pressed', String(!!state.menu));
    mirror.settings.setAttribute('aria-pressed', String(!!state.settings));
  }

  // A 3D control (or its keyboard twin) was used: show the press, then tell the app.
  function send(control, dir) {
    if (!link || !inRoom) return;
    controls?.press(control);
    if (control === 'timer') frame.focus();               // the app's own timer input takes the typing
    link.send(command(control, control === 'knob-main' ? dir ?? 1 : undefined));
  }
  for (const button of Object.values(mirror)) button.addEventListener('click', () => send(button.dataset.control, 1));
  mirror.knob.addEventListener('keydown', event => {
    const dir = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[event.key];
    if (dir) { event.preventDefault(); send('knob-main', dir); }
  });

  // The twins are invisible: keyboard focus on one brightens its 3D control (no outline,
  // and nothing at all when focus got there by a click or by code).
  for (const button of Object.values(mirror)) {
    button.addEventListener('focus', () => controls?.focus(!quietFocus && button.matches(':focus-visible') ? button.dataset.control : null));
    button.addEventListener('blur', () => controls?.focus(null));
  }

  // Keep the frame exactly on the TV glass (the camera may still settle, or the window resize).
  function place() {
    const r = room.screenRect();
    frame.style.width = `${CRT_W}px`; frame.style.height = `${CRT_H}px`;
    frame.style.transform = `translate(${r.left}px, ${r.top}px) scale(${(r.right - r.left) / CRT_W}, ${(r.bottom - r.top) / CRT_H})`;
    placing = requestAnimationFrame(place);
  }

  // Back to SessionTV's start state: a fresh app opens on channel 0 with nothing pressed.
  function resetPanel() {
    controls?.reset();
    editing = false;
    applyAppState({});
    controls?.focus(null);
  }

  const viewport = () => ({width: innerWidth, height: innerHeight});
  // where the camera goes for each kind of object: the TV's hand-off pose, a close-up, or the game's shooting spot
  const poseFor = object => object.open?.type === 'app' ? focusPose(room.anchorOf(object.id), viewport())
    : object.open?.type === 'game' ? game.pose() : zoomPose(object.view, viewport());

  // The globe, in its close-up: a sideways scroll, a drag or the arrow keys turn it, and it coasts to a stop. Up and down
  // (a scroll, a drag, the up and down keys) tilt the view a little, slowly, to see the countries near the poles.
  let spin = null, spinTilt = () => 0;
  async function startSpin() {
    const stage = $('stage'), started = visit;
    await room.globe.setLive(room.globe.live());
    if (visit !== started) return;
    let velocity = 0, last = performance.now(), live = room.globe.live(), drag = null, goal = null, tilt = 0, tiltGoal = 0;
    const object = getObject(getState().focusId);
    const clampTilt = a => Math.min(TILT_LIMITS[1], Math.max(TILT_LIMITS[0], a));
    spinTilt = () => tilt;
    const turn = by => room.globe.spin(room.globe.angle() + by);
    const tick = now => {
      const dt = Math.min(now - last, 50); last = now;
      if (live < 1) { live = Math.min(1, live + dt / 350); room.globe.setLive(live); }
      else if (goal !== null && !drag) {                                    // turning a chosen country to the front
        const left = goal - room.globe.angle(), by = left * (1 - Math.exp(-dt / 260));
        if (Math.abs(left) < 1e-3) { room.globe.spin(goal); goal = null; } else turn(by);
      } else if (!drag && Math.abs(velocity) > 2e-5) { turn(velocity * dt); velocity = spinFriction(velocity, dt); }
      if (Math.abs(tiltGoal - tilt) > 1e-4 && !flight) {                       // the tilt eases after the wheel or the drag
        tilt += (tiltGoal - tilt) * (1 - Math.exp(-dt / 220));
        const pose = tiltPose(poseFor(object), tilt); room.setPose(pose, pose.fov);
      }
      spin.raf = requestAnimationFrame(tick);
    };
    const ready = () => live >= 1;
    const wheel = event => {
      const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey;
      const d = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!d) return;
      event.preventDefault();
      if (!ready()) return;
      if (!sideways) { tiltGoal = clampTilt(tiltGoal - Math.sign(d) * Math.min(Math.abs(d), 120) * TILT_PER_PX); return; }   // up the page: the north
      goal = null; turn(-d * SPIN_PER_PX); velocity = (-d * SPIN_PER_PX) / 220;          // radians a millisecond, coasting on
    };
    // a drag spins it; a click (hardly any movement) chooses the country under the pointer
    const down = event => { if (ready()) { drag = {x: event.clientX, y: event.clientY, x0: event.clientX, y0: event.clientY, t: performance.now()}; stage.setPointerCapture?.(event.pointerId); } };
    const move = event => {
      if (!drag) { learn?.hover(event.clientX, event.clientY); return; }
      if (Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0) < 5 && !drag.moved) return;
      drag.moved = true; goal = null; learn?.hover(null);
      const now = performance.now(), by = (event.clientX - drag.x) * SPIN_PER_PX;
      turn(by); velocity = by / Math.max(8, now - drag.t);
      tiltGoal = clampTilt(tiltGoal + (event.clientY - drag.y) * TILT_PER_PX);          // pulled down, the north comes into view
      drag = {...drag, x: event.clientX, y: event.clientY, t: now};
    };
    const up = event => {
      if (drag && !drag.moved) { velocity = 0; learn?.tap(event.clientX, event.clientY); }
      else if (drag && performance.now() - drag.t > 80) velocity = 0;
      drag = null;
    };
    const leave = () => learn?.hover(null);
    const key = event => {
      const dir = {ArrowLeft: -1, ArrowRight: 1}[event.key], lean = {ArrowUp: 1, ArrowDown: -1}[event.key];
      if (dir && ready()) { event.preventDefault(); goal = null; velocity = dir * 0.004; }
      if (lean && ready()) { event.preventDefault(); tiltGoal = clampTilt(tiltGoal + lean * 0.12); }
    };
    stage.addEventListener('wheel', wheel, {passive: false});
    stage.addEventListener('pointerdown', down); stage.addEventListener('pointermove', move); stage.addEventListener('pointerup', up); stage.addEventListener('pointerleave', leave);
    addEventListener('keydown', key);
    learn?.start(angle => { velocity = 0; goal = angle; });
    spin = {raf: requestAnimationFrame(tick), stop() {
      cancelAnimationFrame(spin.raf);
      stage.removeEventListener('wheel', wheel); stage.removeEventListener('pointerdown', down); stage.removeEventListener('pointermove', move); stage.removeEventListener('pointerup', up);
      stage.removeEventListener('pointerleave', leave);
      removeEventListener('keydown', key);
      learn?.stop();
      spinTilt = () => 0;
    }};
  }

  const HINTS = {spin: 'Drag or scroll to spin and tilt it · click a country to choose it'};
  function showZoom(object) {
    zoomBar.hidden = false;
    const hint = object.open.spin ? HINTS.spin : '';
    zoomHint.textContent = hint; zoomHint.hidden = !hint;
    $('zoom-back').focus({preventScroll: true, focusVisible: false});
    if (object.open.spin) startSpin();
    if (object.open.type === 'game') game.start($('stage'));
  }
  function hideZoom() {
    zoomBar.hidden = true;
    spin?.stop(); spin = null;
    game?.stop();
  }
  const currentPose = () => {
    const dir = room.camera.getWorldDirection(new Vector3());
    return {position: room.camera.position.toArray(), target: room.camera.position.clone().addScaledVector(dir, 2).toArray(), fov: room.camera.fov};
  };

  // Fly from the current pose to `to()` (re-evaluated every frame, so a resize mid-flight
  // still lands right). The fov eases in over the last 30 % so the end frame is flat.
  function fly(to, ms, done) {
    cancelAnimationFrame(flight?.raf);
    const from = currentPose(), start = performance.now();
    const step = now => {
      const t = ms ? Math.min(1, (now - start) / ms) : 1, k = easeInOutCubic(t), end = to();
      const fovT = Math.max(0, (k - 0.7) / 0.3);
      room.setPose(lerpPose(from, end, k), from.fov + (end.fov - from.fov) * fovT);
      if (t < 1) flight.raf = requestAnimationFrame(step);
      else { flight = null; done(); }
    };
    flight = {raf: 0};
    if (ms) flight.raf = requestAnimationFrame(step); else step(performance.now());
  }

  function showApp(object) {
    const {fade} = durations({reducedMotion: reducedMotion()});
    app.style.setProperty('--fade', `${fade}ms`);
    app.classList.toggle('in-room', inRoom);
    if (inRoom) place();
    app.hidden = false;
    requestAnimationFrame(() => app.classList.add('shown'));
    $('app-back').focus({preventScroll: true, focusVisible: false});   // no ring: the visitor didn't tab here
  }
  function hideApp() {
    app.classList.remove('shown', 'in-room', 'tube-ready');
    app.hidden = true;
    cancelAnimationFrame(placing);
    link?.close(); link = null; inRoom = false; visit++;
    resetPanel();
    // A fresh element, not just a cleared src: removing the old frame stops the app (and
    // any sound) and drops the history entries it added, so browser Back can't revive it.
    const fresh = frame.cloneNode(false);
    fresh.removeAttribute('src');
    fresh.removeAttribute('style');
    frame.replaceWith(fresh);
    frame = fresh;
  }

  onState((state, prev, event) => {
    const {flight: ms} = durations({reducedMotion: reducedMotion()});
    if (event.type === 'focus') {
      const object = getObject(state.focusId);
      savedLook = room.getLook(); returnTo = currentPose();
      if (object.open?.type === 'app') {
        frame.title = object.open.title;
        // Desktop: load the app's room mode and ask (stv/1) whether it can be used on the 3D TV;
        // the 3 s answer window starts now, while the camera flies. Phones: the full-window app.
        if (innerWidth > MOBILE_MAX) {
          frame.src = embedUrl(object);
          const target = frame;
          link = connect(target.contentWindow, {onState: applyAppState, onLeaving: () => app.classList.remove('tube-ready')});
          target.addEventListener('load', () => { if (frame === target) link?.loaded(); });
        } else frame.src = object.open.url;
        frame.addEventListener('load', event => blockZoom(event.target.contentWindow));
      }
      if (!event.restore) {
        history.pushState({room: object.id}, '', `#${object.id}`);
      }
      fly(() => poseFor(object), event.instant ? 0 : ms, () => dispatch({type: 'arrived'}));
    }
    if (event.type === 'arrived' && state.mode === 'focused') {
      const object = getObject(state.focusId);
      if (object.open?.type === 'zoom' || object.open?.type === 'game') showZoom(object);
      if (object.open?.type === 'app') {
        // open on the 3D TV if the app answered the handshake, else full-window as before
        const thisVisit = visit, id = state.focusId;
        const open = ok => {
          const now = getState();
          if (visit !== thisVisit || now.mode !== 'focused' || now.focusId !== id) return;
          inRoom = ok;
          if (ok) link.enter();                            // only now does the app switch to its room layout
          dispatch({type: 'open'});
        };
        if (link) link.ready.then(open); else open(false);
      }
    }
    if (event.type === 'open') {
      showApp(getObject(state.focusId));
      // nothing in the room shows behind a full-window app, so drawing pauses; in the room it can't
      if (!inRoom) setTimeout(() => { if (getState().mode === 'app' && !inRoom) room.setPaused(true); }, durations({reducedMotion: reducedMotion()}).fade + 50);
    }
    if (event.type === 'back') {
      room.setPaused(false);
      hideZoom();
      hideApp();
      const back = returnTo ?? {...room.spawnPose(), fov: ROOM_FOV};
      fly(() => back, ms, () => {
        room.setPose(back, ROOM_FOV);
        room.setLook(savedLook ?? {yaw: 0, pitch: 0});
        dispatch({type: 'arrived'});
      });
    }
  });

  // One press always leaves. history.back() is not used: the embedded app shares the tab's
  // history, so it could step the app instead of leaving. Drop the hash in place instead.
  function leave() {
    if (!['flying', 'focused', 'app'].includes(getState().mode)) return;
    history.replaceState(null, '', location.pathname + location.search);
    dispatch({type: 'back'});
  }
  $('app-back').addEventListener('click', leave);
  $('zoom-back').addEventListener('click', leave);
  addEventListener('keydown', event => { if (event.key === 'Escape') leave(); });
  // Esc inside the app belongs to the app (SessionTV closes its log, sheets and menus with
  // it), so only Esc pressed in the room itself leaves; the Back button is always there.
  addEventListener('popstate', () => {
    if (!history.state?.room && ['flying', 'focused', 'app'].includes(getState().mode)) dispatch({type: 'back'});
  });

  addEventListener('resize', () => {
    const state = getState();
    if ((state.mode === 'focused' || state.mode === 'app') && !flight) {
      const pose = tiltPose(poseFor(getObject(state.focusId)), spinTilt());
      room.setPose(pose, pose.fov);
    }
  });

  // /room/#sessiontv opens straight into the app (shared links, reloads).
  function openFromUrl() {
    const object = getObject(decodeURIComponent(location.hash.slice(1)));
    if (!object?.interactive || object.open?.type === 'toggle') return;
    history.replaceState({room: object.id}, '', `#${object.id}`);
    dispatch({type: 'focus', id: object.id, restore: true, instant: true});
  }

  // Coming back to the room puts keyboard focus on the Quick View for that part of the room.
  onState((state, prev, event) => {
    if (event.type === 'arrived' && state.mode === 'room' && prev.focusId) {
      document.querySelector(`#quick [data-view="${getObject(prev.focusId)?.area}"]`)?.focus({preventScroll: true});
    }
  });

  return {openFromUrl, leave, send, inRoom: () => inRoom && getState().mode === 'app'};
}

// Quick View: one button per part of the room, turning the view to face it. After each, for keyboard
// and screen-reader visitors, a button for each thing there that opens (styles.css shows it only
// while it has focus): choosing it does exactly what clicking the thing in the room does.
export function renderQuickView(host, views, {onView, onOpen}) {
  host.replaceChildren();
  for (const view of views) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'chip'; button.textContent = view.label; button.dataset.view = view.id;
    button.addEventListener('click', () => onView(view));
    host.append(button);
    // the radio has the Music button for the keyboard instead
    for (const object of view.objects.filter(object => object.open?.type !== 'toggle')) {
      const open = document.createElement('button');
      open.type = 'button'; open.className = 'chip open-object'; open.textContent = `Open ${object.name}`; open.dataset.objectId = object.id;
      open.addEventListener('click', () => onOpen(object));
      host.append(open);
    }
  }
}
