// The 3D TV's live controls: the knob and dial disc turn, Menu and Settings press in and
// light their lamps, and the timer, dial and caption faces are canvases redrawn from the
// state SessionTV reports (stv.js). Exported nodes: blender/build_room.py add_controls().
import {CanvasTexture, Color, MeshBasicMaterial, Quaternion, SRGBColorSpace, Vector3} from 'three';
import {KNOB_EASE, KNOB_MS, nextAngle, cubicBezier, drawTimer, drawDial, drawDialGlass, drawLabels} from './panel.js';

export const PRESS_DEPTH = 0.002;          // metres a button travels in
export const PRESS_FLASH_MS = 120;         // a click shows even when the sheet doesn't stay open
export const FOCUS_BRIGHT = 1.18;          // keyboard focus, as SessionTV's :focus-visible brightness

const DEFAULT_STATE = Object.freeze({
  dial: {index: 0, active: 'class', labels: {class: 'CLASSES', skill: 'SKILLS', project: 'PROJECTS'}},
  menu: false, settings: false,
  timer: {text: '--:--', caption: 'Set Timer', blink: [], live: false, expired: false, editing: false},
  aria: {knob: 'Channel knob', timer: 'Timer not set. Click to set your finish time'},
});

const ease = cubicBezier(...KNOB_EASE);
const Z = new Vector3(0, 0, 1);

function face(node, w, h, {transparent = false} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;                   // glTF UV convention, as for the screen poster
  texture.anisotropy = 8;
  node.material = new MeshBasicMaterial({map: texture, transparent, depthWrite: !transparent});
  return {ctx: canvas.getContext('2d'), texture, w, h};
}

export function createControls(room, {reducedMotion = false} = {}) {
  const knob = room.node('Ctl_Knob'), dial = room.node('Ctl_Dial');
  const buttons = {menu: room.node('Ctl_Menu'), settings: room.node('Ctl_Settings')};
  const rest = {
    knob: knob.quaternion.clone(), dial: dial.quaternion.clone(),
    menu: buttons.menu.position.clone(), settings: buttons.settings.position.clone(),
  };
  const faces = {
    timer: face(room.node('Ctl_Timer'), 912, 396),
    dial: face(dial, 1024, 1024),
    glass: face(room.node('Ctl_DialGlass'), 512, 512, {transparent: true}),
    labels: face(room.node('Disp_Labels'), 912, 160, {transparent: true}),
  };
  let state = DEFAULT_STATE;
  let turn = {from: 0, to: 0, start: 0}, shown = 0;
  const flashUntil = {menu: 0, settings: 0}, depth = {menu: 0, settings: 0};
  let focused = null;                                   // keyboard focus (a twin): brighter, never an outline
  const timerNode = room.node('Ctl_Timer');
  const ambient = new Color(1, 1, 1);                   // the room's light on these parts, by time of day
  const dark = [room.node('Ctl_Dial'), room.node('Disp_Labels')];
  const shade = (node, value) => node.material.color?.copy(ambient).multiplyScalar(value);      // a drawn face
  const polish = (node, value) => node.traverse(part => { if (part.isMesh) part.material.envMapIntensity *= value; });   // live hardware: scene.js sets its light each frame
  let drawn = {timer: '', dial: '', labels: ''};

  const redraw = (now, force = false) => {
    const t = state.timer, blinking = t.editing || t.live || t.expired;
    const timerKey = JSON.stringify(t) + (blinking ? Math.floor(now / 100) : '');
    if (force || timerKey !== drawn.timer) { drawTimer(faces.timer.ctx, t, faces.timer.w, faces.timer.h, now); faces.timer.texture.needsUpdate = true; drawn.timer = timerKey; }
    const dialKey = JSON.stringify(state.dial.labels);
    if (force || dialKey !== drawn.dial) { drawDial(faces.dial.ctx, state.dial, 1024); faces.dial.texture.needsUpdate = true; drawn.dial = dialKey; }
    const lit = {menu: state.menu, settings: state.settings}, labelsKey = JSON.stringify(lit);
    if (force || labelsKey !== drawn.labels) { drawLabels(faces.labels.ctx, lit, faces.labels.w, faces.labels.h); faces.labels.texture.needsUpdate = true; drawn.labels = labelsKey; }
  };
  drawDialGlass(faces.glass.ctx, 512); faces.glass.texture.needsUpdate = true;
  redraw(0, true);
  // canvas text needs SessionTV's fonts; draw again once they arrive
  document.fonts?.load('700 10px "DM Mono"').then(() => redraw(performance.now(), true), () => {});

  const spin = (node, base, deg) => node.quaternion.copy(base).multiply(new Quaternion().setFromAxisAngle(Z, (-deg * Math.PI) / 180));   // CSS rotate(+deg) is clockwise as seen

  return {
    applyState(next, now = performance.now()) {
      const prevIndex = state.dial.index;
      state = {...DEFAULT_STATE, ...next, dial: {...DEFAULT_STATE.dial, ...next.dial}, timer: {...DEFAULT_STATE.timer, ...next.timer}};
      if (state.dial.index !== prevIndex) turn = {from: shown, to: nextAngle(turn.to, state.dial.index), start: now};
    },
    setAmbient(color) { ambient.copy(color); },
    focus(control) { focused = control || null; },
    press(control, now = performance.now()) { if (control in flashUntil) flashUntil[control] = now + PRESS_FLASH_MS; },
    // back to SessionTV's start state, at once (a fresh app opens on channel 0, nothing pressed)
    reset() {
      state = DEFAULT_STATE;
      turn = {from: 0, to: 0, start: 0}; shown = 0;
      flashUntil.menu = flashUntil.settings = 0;
      redraw(performance.now(), true);
    },
    tick(now) {
      const t = reducedMotion ? 1 : Math.min(1, (now - turn.start) / KNOB_MS);
      shown = turn.from + (turn.to - turn.from) * ease(t);
      spin(knob, rest.knob, shown);
      spin(dial, rest.dial, shown);
      for (const key of ['menu', 'settings']) {
        const down = state[key] || now < flashUntil[key];
        depth[key] = down ? PRESS_DEPTH : 0;
        const node = buttons[key];
        node.position.copy(rest[key]).addScaledVector(Z.clone().applyQuaternion(node.quaternion), -depth[key]);
        polish(node, down ? 0.8 : focused === key ? FOCUS_BRIGHT : 1);   // SessionTV: brightness(.8) pressed, (1.18) focused
      }
      polish(knob, focused === 'knob-main' ? FOCUS_BRIGHT : 1);
      timerNode.material.color.setScalar(focused === 'timer' ? FOCUS_BRIGHT : 1);      // lit digits: the same day and night
      for (const node of dark) shade(node, 1);
      redraw(now);
    },
    state: () => state,
    debug: () => ({knobDeg: Math.round(shown * 1000) / 1000, dialDeg: Math.round(shown * 1000) / 1000, menuDepth: depth.menu, settingsDepth: depth.settings, timerText: state.timer.text, timerEditing: !!state.timer.editing, focused}),
  };
}
