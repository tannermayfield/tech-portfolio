// Boot: check WebGL, load the scene, then hand input to the room.
import {initialState, reduce} from './state.js';
import {clampLook, dragLook, edgePan} from './look.js';
import {initialPower, powerStep, screenAt} from './power.js';
import {createControls} from './controls3d.js';
import {chooseDay, dayHour, localHour, startDay} from './daycycle.js';
import {wireTimes} from './times.js';
import {blockZoom} from './nozoom.js';
import {createScene} from './scene.js';
import {tapAction, labelFor} from './picking.js';
import {getObject, menuAreas, OBJECTS} from './objects.js';
import {Raycaster, Vector2} from 'three';
import {createFlow, renderMenu} from './ui.js';

const $ = id => document.getElementById(id);
const deg = d => (d * Math.PI) / 180;
// Left and right only: there is nothing to see by tilting up to the ceiling or down to the floor.
// The view rests a little up from the TV (VIEW_PITCH above the spawn's line of sight to it).
const VIEW_PITCH = deg(4);
export const LOOK_LIMITS = {yawMin: deg(-100), yawMax: deg(100), pitchMin: VIEW_PITCH, pitchMax: VIEW_PITCH};

let state = initialState, room = null;
const listeners = new Set();
export const getState = () => state;
export const onState = fn => listeners.add(fn);
export function dispatch(event) {
  const next = reduce(state, event);
  if (next === state) return false;
  const prev = state; state = next;
  document.body.dataset.mode = state.mode;              // the room's own buttons show only in the room (styles.css)
  for (const fn of listeners) fn(state, prev, event);
  return true;
}

function hasWebGL() {
  const canvas = document.createElement('canvas');
  return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
}

function showOnly(id) {
  for (const other of ['loader', 'load-error', 'no-webgl']) $(other).hidden = other !== id;
}

// Mouse: rest the pointer near an edge of the screen to turn that way.
// Touch: swipe to look around. Both only while standing in the room.
function wireLook(stage) {
  let last = null, moved = 0, pointer = null, frame = 0, then = 0;
  const tick = now => {
    frame = 0;
    if (!pointer || state.mode !== 'room') return;
    const look = room.getLook(), next = edgePan(look, {...pointer, w: innerWidth, h: innerHeight}, Math.min(now - then, 50), LOOK_LIMITS);
    then = now;
    if (next !== look) room.setLook(next);
    frame = requestAnimationFrame(tick);
  };
  const stop = () => { pointer = null; cancelAnimationFrame(frame); frame = 0; };
  stage.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    pointer = {x: event.clientX, y: event.clientY};
    if (!frame && state.mode === 'room') { then = performance.now(); frame = requestAnimationFrame(tick); }
  });
  stage.addEventListener('pointerleave', stop);
  addEventListener('blur', stop);
  stage.addEventListener('pointerdown', event => {
    if (state.mode !== 'room' || event.pointerType === 'mouse') return;
    last = {x: event.clientX, y: event.clientY}; moved = 0;
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', event => {
    if (!last || event.pointerType === 'mouse') return;
    const dx = event.clientX - last.x, dy = event.clientY - last.y;
    moved += Math.abs(dx) + Math.abs(dy);
    last = {x: event.clientX, y: event.clientY};
    if (moved > 6) stage.classList.add('dragging');
    room.setLook(dragLook(room.getLook(), dx, dy, LOOK_LIMITS));
  });
  const end = () => { last = null; stage.classList.remove('dragging'); };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  return {dragDistance: () => moved};
}

// A whole day passes in 15 minutes, starting at the visitor's own time, or the visitor holds it at
// morning, afternoon or evening. Wall-clock time, so it keeps going while the drawing is paused
// behind a full-window app. The clock on the wall always shows the visitor's own time.
let day = startDay(12, 0), hourNow = 12;
function wireDay() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'), opened = performance.now();
  day = startDay(localHour(), opened);
  room.onFrame(() => {
    const now = performance.now();
    hourNow = dayHour(day, now);
    tvControls.setAmbient(room.setTime(hourNow, now - opened, {calm: reduced.matches, clockHour: localHour()}));
  });
  wireTimes($('times'), {onChoose: mode => { day = chooseDay(day, mode, performance.now(), {instant: reduced.matches}); }});
}

export let lookInput = null;
let tvControls = null;                // the 3D TV's knob, buttons and displays (controls3d.js)
let hoveredId = null;                // what the cursor rests on (or what a first tap named)

// The TV is off until the cursor rests on it; it is held on while flying in and using the app.
let power = initialPower, powerChange = null, screen = null;
function wirePower() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  room.onFrame(() => {
    const now = performance.now();       // not the frame's timestamp: after a stall it predates the hover
    const next = powerStep(power, {now, hovering: state.mode === 'room' && hoveredId === 'sessiontv', hold: !['room', 'loading'].includes(state.mode)});
    if (next.on !== power.on) powerChange = {kind: next.on ? 'on' : 'off', start: now};
    power = next;
    screen = screenAt(powerChange, now, {reducedMotion: reduced.matches});
    room.setScreen(screen);
  });
}

// Hover names objects; a click (or a second tap on touch) opens them.
function wirePicking(stage) {
  const raycaster = new Raycaster(), ndc = new Vector2();
  let lastTapId = null;
  const hitAt = (x, y) => {
    ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, room.camera);
    const id = room.objectIdOf(raycaster.intersectObjects(room.pickables(), false)[0]);
    return id && getObject(id) ? getObject(id) : null;
  };
  const showLabel = object => {
    hoveredId = object?.id ?? null;
    $('label').hidden = !object;
    if (object) $('label').textContent = labelFor(object);
    stage.classList.toggle('can-open', !!object?.interactive);
  };
  stage.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || state.mode !== 'room' || stage.classList.contains('dragging')) return;
    showLabel(hitAt(event.clientX, event.clientY));
  });
  stage.addEventListener('pointerleave', () => { if (state.mode === 'room') showLabel(null); });
  stage.addEventListener('pointerup', event => {
    if (state.mode !== 'room' || lookInput.dragDistance() > 6) return;
    const object = hitAt(event.clientX, event.clientY);
    const action = tapAction({pointerType: event.pointerType, id: object?.id ?? null, lastTapId, interactive: !!object?.interactive});
    if (action === 'clear') { lastTapId = null; showLabel(null); }
    if (action === 'name') { lastTapId = object.id; showLabel(object); }
    if (action === 'open') { lastTapId = null; showLabel(null); dispatch({type: 'focus', id: object.id}); }
  });
}

// Using the app on the 3D TV: the knob and buttons work as SessionTV's own do — click for
// next, right-click or Shift-click for previous, scroll to turn (SessionTV's 350 ms lock).
function wireControls(stage, flow) {
  const raycaster = new Raycaster(), ndc = new Vector2();
  const controlAt = event => {
    ndc.set((event.clientX / innerWidth) * 2 - 1, -(event.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, room.camera);
    return room.controlOf(raycaster.intersectObjects(room.controls(), false)[0]);
  };
  let wheelLock = false;
  stage.addEventListener('pointermove', event => {
    if (flow.inRoom()) stage.classList.toggle('can-open', !!controlAt(event));
  });
  stage.addEventListener('click', event => {
    if (!flow.inRoom() || event.button !== 0) return;
    const control = controlAt(event);
    if (control) flow.send(control, event.shiftKey ? -1 : 1);
  });
  stage.addEventListener('contextmenu', event => {
    if (!flow.inRoom() || controlAt(event) !== 'knob-main') return;
    event.preventDefault();
    flow.send('knob-main', -1);
  });
  stage.addEventListener('wheel', event => {
    if (!flow.inRoom() || controlAt(event) !== 'knob-main') return;
    event.preventDefault();
    if (wheelLock) return;
    wheelLock = true; setTimeout(() => { wheelLock = false; }, 350);
    flow.send('knob-main', event.deltaY > 0 ? 1 : -1);
  }, {passive: false});
}

async function boot() {
  if (!hasWebGL()) { showOnly('no-webgl'); dispatch({type: 'failed'}); return; }
  const stage = $('stage');
  let contextLost = false;
  try {
    room = await createScene(stage, {
      onProgress: fraction => { $('load-progress').value = fraction; },
      onContextLost: () => { contextLost = true; showOnly('no-webgl'); },
    });
  } catch (error) {
    console.error(error);
    showOnly(contextLost ? 'no-webgl' : 'load-error');
    dispatch({type: 'failed'});
    return;
  }
  if (contextLost) { dispatch({type: 'failed'}); return; }   // lost while loading: keep the notice
  addEventListener('resize', () => room.resize());
  room.setLook(clampLook(room.getLook(), LOOK_LIMITS));   // start at the resting, slightly raised view
  lookInput = wireLook(stage);
  wirePicking(stage);
  wirePower();
  tvControls = createControls(room, {reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches});
  wireDay();
  room.onFrame(now => tvControls.tick(now));
  const flow = createFlow({room, dispatch, getState, onState, controls: tvControls});
  wireControls(stage, flow);
  renderMenu($('menu'), menuAreas(OBJECTS), {onChoose: object => dispatch({type: 'focus', id: object.id})});
  await room.warmUp();
  if (contextLost) { dispatch({type: 'failed'}); return; }
  showOnly(null);
  dispatch({type: 'loaded'});
  flow.openFromUrl();
}

if (import.meta.env.DEV) {
  window.__room = {
    state: () => ({...state}),
    look: () => room?.getLook(),
    screenPoint: id => room?.screenPoint(id),
    aim: (degrees, fov = 50) => { room.camera.fov = fov; room.camera.updateProjectionMatrix(); room.setLook({yaw: deg(degrees), pitch: fov < 40 ? 0 : VIEW_PITCH}); },
    plane: along => room.showPlane(along),
    projectBox: name => room?.projectBox(name),
    frames: () => room?.frames(),
    tv: () => ({on: power.on, screen}),
    day: () => ({hour: hourNow, mode: day.mode, clock: room.clock(), outside: room.outside()}),
    setHour: hour => { day = startDay(hour, performance.now()); },
    pickable: () => [...new Set(room.pickables().map(mesh => room.nodeNameOf(mesh)))],
    controls: () => tvControls?.debug(),
    nodePoint: name => room?.nodePoint(name),
    screenRect: () => room?.screenRect(),
  };
}

export const getRoom = () => room;
blockZoom(window);
boot();
