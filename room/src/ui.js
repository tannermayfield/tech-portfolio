// Flights, the full-window app overlay, and the URL. Reacts to state changes; the only
// events it sends are 'arrived', 'open' and 'back'.
import {Vector3} from 'three';
import {handoffCamera} from './handoff.js';
import {durations, easeInOutCubic, lerpPose} from './flight.js';
import {getObject} from './objects.js';
import {ROOM_FOV} from './scene.js';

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

export function createFlow({room, dispatch, getState, onState}) {
  const app = $('app'), frame = $('app-frame');
  let flight = null, returnTo = null, savedLook = null;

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
    app.hidden = false;
    requestAnimationFrame(() => app.classList.add('shown'));
    $('app-newtab').href = object.open.url;
    $('app-back').focus({preventScroll: true});
  }
  function hideApp() {
    app.classList.remove('shown');
    app.hidden = true;
    frame.removeAttribute('src');                  // stops the app (and any sound) at once
  }

  onState((state, prev, event) => {
    const {flight: ms} = durations({reducedMotion: reducedMotion()});
    if (event.type === 'focus') {
      const object = getObject(state.focusId);
      savedLook = room.getLook(); returnTo = currentPose();
      if (object.open?.type === 'app') { frame.title = object.open.title; frame.src = object.open.url; }
      if (!event.restore) {
        history.pushState({room: object.id}, '', `#${object.id}`);
      }
      fly(() => focusPose(room.anchorOf(object.id), viewport()), event.instant ? 0 : ms, () => dispatch({type: 'arrived'}));
    }
    if (event.type === 'arrived' && state.mode === 'focused') {
      const object = getObject(state.focusId);
      if (object.open?.type === 'app') dispatch({type: 'open'});
    }
    if (event.type === 'open') {
      showApp(getObject(state.focusId));
      setTimeout(() => { if (getState().mode === 'app') room.setPaused(true); }, durations({reducedMotion: reducedMotion()}).fade + 50);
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
  // The app is same-origin and often takes keyboard focus while it is still loading. Esc
  // inside it leaves too, unless the app used Esc itself (a dialog or menu it closed). Each
  // new document in the frame is hooked as soon as it exists, not only at its load event.
  const hooked = new WeakSet();
  function hookFrameKeys() {
    let doc;
    try { doc = frame.contentDocument; } catch { return; }
    if (!doc || hooked.has(doc)) return;
    hooked.add(doc);
    doc.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      const dialogOpen = !!doc.querySelector('dialog[open]');   // Esc will close it instead
      // decide after the app's own handlers (added before or after this one) have run
      setTimeout(() => { if (!event.defaultPrevented && !dialogOpen) leave(); });
    });
  }
  let frameWatch = 0;
  frame.addEventListener('load', hookFrameKeys);
  onState(state => {
    const open = ['flying', 'focused', 'app'].includes(state.mode);
    if (open && !frameWatch) frameWatch = setInterval(hookFrameKeys, 100);
    if (!open && frameWatch) { clearInterval(frameWatch); frameWatch = 0; }
  });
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

  return {openFromUrl, leave};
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
