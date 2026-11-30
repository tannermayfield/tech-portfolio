// Flights, the full-window app overlay, and the URL. Reacts to state changes; the only
// events it sends are 'arrived', 'open' and 'back'.
import {Vector3} from 'three';
import {handoffCamera} from './handoff.js';
import {durations, easeInOutCubic, lerpPose} from './flight.js';
import {getObject} from './objects.js';
import {ROOM_FOV} from './scene.js';
import {command, connect} from './stv.js';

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

export function createFlow({room, dispatch, getState, onState, controls = null}) {
  const app = $('app');
  let frame = $('app-frame');
  let flight = null, returnTo = null, savedLook = null;
  // in the room: the stv/1 link to the app, whether it is shown on the 3D TV, and which visit this is
  let link = null, inRoom = false, visit = 0, placing = 0;
  const mirror = {knob: $('mirror-knob'), menu: $('mirror-menu'), settings: $('mirror-settings'), timer: $('mirror-timer')};

  let editing = false;
  function applyAppState(state) {
    // the timer edit just ended inside the app: bring focus back to the room, so Esc leaves again
    if (editing && !state.timer?.editing && inRoom) mirror.timer.focus({preventScroll: true});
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

  // The twins are invisible, so a focused one rings its 3D control instead (visible focus).
  const ring = $('mirror-ring');
  const NODE_OF = {'knob-main': 'Ctl_Knob', menu: 'Ctl_Menu', settings: 'Ctl_Settings', timer: 'Ctl_Timer'};
  let ringed = null;
  function placeRing() {
    if (!ringed) return;
    const b = room.projectBox(NODE_OF[ringed]), pad = 4;
    Object.assign(ring.style, {left: `${b.left - pad}px`, top: `${b.top - pad}px`, width: `${b.right - b.left + 2 * pad}px`, height: `${b.bottom - b.top + 2 * pad}px`});
  }
  for (const button of Object.values(mirror)) {
    button.addEventListener('focus', () => { ringed = button.dataset.control; ring.dataset.control = ringed; placeRing(); ring.hidden = false; });
    button.addEventListener('blur', () => { ringed = null; ring.hidden = true; });
  }

  // Keep the frame exactly on the TV glass (the camera may still settle, or the window resize).
  function place() {
    const r = room.screenRect();
    frame.style.width = `${CRT_W}px`; frame.style.height = `${CRT_H}px`;
    frame.style.transform = `translate(${r.left}px, ${r.top}px) scale(${(r.right - r.left) / CRT_W}, ${(r.bottom - r.top) / CRT_H})`;
    placeRing();
    placing = requestAnimationFrame(place);
  }

  // Back to SessionTV's start state: a fresh app opens on channel 0 with nothing pressed.
  function resetPanel() {
    controls?.reset();
    editing = false;
    applyAppState({});
    ring.hidden = true; ringed = null;
  }

  const viewport = () => ({width: innerWidth, height: innerHeight});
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
    $('app-newtab').href = object.open.url;
    $('app-back').focus({preventScroll: true});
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
      }
      if (!event.restore) {
        history.pushState({room: object.id}, '', `#${object.id}`);
      }
      fly(() => focusPose(room.anchorOf(object.id), viewport()), event.instant ? 0 : ms, () => dispatch({type: 'arrived'}));
    }
    if (event.type === 'arrived' && state.mode === 'focused') {
      const object = getObject(state.focusId);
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
  addEventListener('keydown', event => { if (event.key === 'Escape') leave(); });
  // Esc inside the app belongs to the app (SessionTV closes its log, sheets and menus with
  // it), so only Esc pressed in the room itself leaves; the Back button is always there.
  addEventListener('popstate', () => {
    if (!history.state?.room && ['flying', 'focused', 'app'].includes(getState().mode)) dispatch({type: 'back'});
  });

  addEventListener('resize', () => {
    const state = getState();
    if ((state.mode === 'focused' || state.mode === 'app') && !flight) {
      const pose = focusPose(room.anchorOf(state.focusId), viewport());
      room.setPose(pose, pose.fov);
    }
  });

  // /room/#sessiontv opens straight into the app (shared links, reloads).
  function openFromUrl() {
    const object = getObject(decodeURIComponent(location.hash.slice(1)));
    if (!object?.interactive) return;
    history.replaceState({room: object.id}, '', `#${object.id}`);
    dispatch({type: 'focus', id: object.id, restore: true, instant: true});
  }

  // Coming back to the room puts keyboard focus on the menu entry for that area.
  onState((state, prev, event) => {
    if (event.type === 'arrived' && state.mode === 'room' && prev.focusId) {
      document.querySelector(`#menu [data-area="${getObject(prev.focusId)?.area}"] .area-toggle`)?.focus({preventScroll: true});
    }
  });

  return {openFromUrl, leave, send, inRoom: () => inRoom && getState().mode === 'app'};
}

// The area menu: one disclosure per area that has something to open, listing its objects.
// Choosing one does exactly what clicking the object in the room does.
export function renderMenu(nav, areas, {onChoose}) {
  nav.replaceChildren();
  for (const area of areas) {
    const wrap = document.createElement('div');
    wrap.className = 'area'; wrap.dataset.area = area.id;
    const toggle = document.createElement('button');
    toggle.type = 'button'; toggle.className = 'area-toggle chip'; toggle.textContent = area.label;
    toggle.setAttribute('aria-expanded', 'false');
    const list = document.createElement('ul');
    list.id = `menu-${area.id}`; list.hidden = true;
    toggle.setAttribute('aria-controls', list.id);
    for (const object of area.objects) {
      const item = document.createElement('li'), button = document.createElement('button');
      button.type = 'button'; button.textContent = object.name; button.dataset.objectId = object.id;
      button.addEventListener('click', () => { setOpen(false); onChoose(object); });
      item.append(button); list.append(item);
    }
    const setOpen = open => { toggle.setAttribute('aria-expanded', String(open)); list.hidden = !open; };
    toggle.addEventListener('click', () => setOpen(list.hidden));
    wrap.addEventListener('focusout', event => { if (!wrap.contains(event.relatedTarget)) setOpen(false); });
    wrap.append(toggle, list);
    nav.append(wrap);
  }
}
