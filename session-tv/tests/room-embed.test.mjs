// SessionTV used on the 3D TV in the portfolio room (room/src/stv.js speaks stv/1 to it).
// public/js/room-embed.js reads the panel's state from the DOM and applies the room's
// commands through the panel's own controls; these tests drive the real app in jsdom.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import jsdom from 'jsdom';
import {appSources} from './manifest.mjs';
const {JSDOM, VirtualConsole} = jsdom;
const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
async function until(check) { for (let i = 0; i < 500; i++) { if (check()) return; await new Promise(r => setTimeout(r, 10)); } throw new Error('App did not reach expected state: ' + check); }

async function boot(url) {
  const errors = [], vc = new VirtualConsole(); vc.on('jsdomError', e => errors.push(e.message));
  const html = readFileSync(path.join(publicDir, 'index.html'), 'utf8').replace(/<script src="([^"]+)"><\/script>/g, (_, src) => '<script>' + (src === 'js/boot.js'
    ? '(async()=>{await SessionCloud.ready;for(const source of window.__testSources){const s=document.createElement("script");s.textContent=source;document.body.appendChild(s)}})()'
    : readFileSync(path.join(publicDir, src), 'utf8')) + '</script>');
  const dom = new JSDOM(html, {
    url, runScripts: 'dangerously', virtualConsole: vc, pretendToBeVisual: true,
    beforeParse(w) {
      w.__testSources = appSources();
      w.fetch = async () => ({ok: true, json: async () => ({aiConfigured: false})});
      w.matchMedia = q => ({matches: q.includes('reduced-motion'), media: q, addEventListener() {}, removeEventListener() {}});
      w.requestAnimationFrame = () => 1; w.cancelAnimationFrame = () => {}; w.scrollTo = () => {};
      w.HTMLDialogElement.prototype.show = function () { this.open = true; };
      w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
      const no = () => {}, gradient = {addColorStop: no};
      const ctx = new Proxy({createImageData: (width, height) => ({data: new Uint8ClampedArray(width * height * 4)}),
        createLinearGradient: () => gradient, createRadialGradient: () => gradient, measureText: () => ({width: 50})}, {get: (target, key) => target[key] ?? no});
      w.HTMLCanvasElement.prototype.getContext = () => ctx;
    },
  });
  await until(() => dom.window.eval('typeof loaded!=="undefined" && loaded.state && loaded.tasks && !!current'));
  await until(() => typeof dom.window.document.getElementById('knob-main').onclick === 'function');
  return {w: dom.window, errors, close: () => dom.window.close()};
}
const KEYS = ['class', 'skill', 'project'];

test('room mode only exists when SessionTV is opened with ?embed=room', async () => {
  const plain = await boot('http://127.0.0.1:4173/');
  try { assert.equal(plain.w.SessionTVRoom, undefined); } finally { plain.close(); }
});

test('reads the panel: channel, labels, buttons, timer and their labels', async () => {
  const {w, close} = await boot('http://127.0.0.1:4173/?embed=room');
  try {
    const s = w.SessionTVRoom.readState();
    const active = w.document.querySelector('#kw-main .lbl.on').dataset.k;
    assert.equal(s.dial.active, active);
    assert.equal(s.dial.index, KEYS.indexOf(active));
    assert.deepEqual({...s.dial.labels}, {class: 'CLASSES', skill: 'SKILLS', project: 'PROJECTS'});   // plain copy: jsdom objects live in another realm
    assert.equal(s.menu, false);
    assert.equal(s.settings, false);
    assert.equal(s.timer.text, '--:--');
    assert.equal(s.timer.caption, 'Set Timer');
    assert.equal(s.timer.editing, false);
    assert.equal(s.timer.disabled, w.document.getElementById('tv-timer').disabled);   // read-only preview disables it
    assert.deepEqual([...s.timer.blink], []);
    assert.equal(s.aria.knob, w.document.getElementById('knob-main').getAttribute('aria-label'));
    assert.equal(s.aria.timer, w.document.getElementById('tv-timer').getAttribute('aria-label'));
  } finally { close(); }
});

test("the room's commands work the panel's own controls", async () => {
  const {w, close, errors} = await boot('http://127.0.0.1:4173/?embed=room');
  try {
    w.document.getElementById('tv-home-start').click();   // past the start screen, as a visitor would be
    const R = w.SessionTVRoom;
    // the knob plays Today's list in order (first item, then back around to the last); with nothing planned it opens Today
    w.eval('closeSheets()');
    const planned = w.eval('todayPlan().order.length');
    R.apply({cmd: 'knob-main', dir: 1});
    assert.ok(w.eval(planned ? 'TV.todayPos===0' : "TV.mode==='today'"));
    w.eval('closeSheets()');
    R.apply({cmd: 'knob-main', dir: -1});
    assert.ok(w.eval(planned ? 'TV.todayPos===todayPlan().order.length-1' : "TV.mode==='today'"));
    // the room's left panel button opens Today ('menu' is the older name); Start may already show Today, so check that each press toggles
    const today0 = R.readState().today;
    R.apply({cmd: 'today'});
    assert.equal(R.readState().today, !today0);
    assert.equal(R.readState().today, w.eval('TV.mode') === 'today');
    assert.equal(R.readState().menu, R.readState().today);
    R.apply({cmd: 'menu'});
    assert.equal(R.readState().today, today0);
    const settings0 = R.readState().settings;
    R.apply({cmd: 'settings'});
    assert.equal(R.readState().settings, !settings0);
    R.apply({cmd: 'settings'});
    assert.equal(errors.length, 0, errors.join('\n'));
    R.apply({cmd: 'timer'});
    assert.equal(R.readState().timer.editing, true);
    const input = w.document.getElementById('timer-in');
    input.value = '43'; input.dispatchEvent(new w.Event('input'));
    const t = R.readState().timer;
    assert.equal(t.text, '--:43');
    assert.deepEqual([...t.blink], [0, 1]);
    assert.equal(t.caption, 'Type Finish Time');
    R.apply({cmd: 'unknown'});                         // ignored, no throw
  } finally { close(); }
});

test('enter switches to the room layout; before it, the normal TV stays', async () => {
  const {w, close} = await boot('http://127.0.0.1:4173/?embed=room');
  try {
    // the stylesheet is already there (its rules need body.room-embed), so enter switches at once
    assert.ok(w.document.querySelector('link[href^="room-embed.css"]'));
    assert.equal(w.document.body.classList.contains('room-embed'), false);
    assert.equal(w.SessionTVRoom.readState().layout, 'tv');
    const seen = [];
    w.SessionTVRoom.onChange(state => seen.push(state.layout));
    w.SessionTVRoom.enter();
    assert.equal(w.document.body.classList.contains('room-embed'), true);
    // the tube-only layout needs room-embed.css: until it has loaded, the room is told 'tv'
    assert.equal(w.SessionTVRoom.readState().layout, 'tv');
    w.document.querySelector('link[href^="room-embed.css"]').dispatchEvent(new w.Event('load'));
    assert.equal(w.SessionTVRoom.readState().layout, 'room');
    // and only while SessionTV is booted into its TV layout (body.tv), which room-embed.css builds on
    w.document.body.classList.remove('tv');
    assert.equal(w.SessionTVRoom.readState().layout, 'tv');
    w.document.body.classList.add('tv');
    assert.equal(seen.at(-1), 'room');                     // the room hears it as soon as it is true…
    assert.equal(seen.slice(0, -1).includes('room'), false);   // …and never before
    assert.equal(w.document.querySelectorAll('link[href^="room-embed.css"]').length, 1);
  } finally { close(); }
});

test('the panel posts its state whenever it changes', async () => {
  const {w, close} = await boot('http://127.0.0.1:4173/?embed=room');
  try {
    const seen = [];
    w.SessionTVRoom.onChange(state => seen.push(state));
    w.SessionTVRoom.apply({cmd: 'knob-main', dir: 1});
    await until(() => seen.length > 0);
    assert.equal(seen.at(-1).dial.index, w.SessionTVRoom.readState().dial.index);
  } finally { close(); }
});
