// There is one SessionTV: the room loads /session-tv/ itself and drives its own controls
// (session-tv/public/js/room-embed.js). The room only keeps a few facts about SessionTV's
// panel so its 3D faces look the same; these tests read them from SessionTV's source and
// fail the moment either side changes without the other.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {SEGS, DIG, LABEL_AT} from '../src/panel.js';

const stv = path => readFileSync(new URL(`../../session-tv/${path}`, import.meta.url), 'utf8');
const literal = (source, name) => {
  const match = source.match(new RegExp(`const ${name}=(\\{[^;]*?\\});`));
  assert.ok(match, `SessionTV no longer defines ${name} the same way`);
  return {...vm.runInNewContext(`(${match[1]})`)};          // a plain copy: the vm object lives in another realm
};

test("the 7-segment tables match SessionTV's timer", () => {
  const controls = stv('public/js/core/tv-controls.js');
  assert.deepEqual(SEGS, literal(controls, 'SEGS'));
  assert.deepEqual(DIG, literal(controls, 'DIG'));
});

test("the dial labels sit where SessionTV's dial puts them", () => {
  const html = stv('public/index.html');
  for (const [key, at] of Object.entries(LABEL_AT)) {
    const match = html.match(new RegExp(`class="d2-lbl" data-k="${key}"><textPath href="#d2-arc" startOffset="([\\d.]+)%"`));
    assert.ok(match, `no dial label for ${key}`);
    // the label path starts at the bottom and runs clockwise: offset p% sits at 180° + 3.6·p from the top
    assert.ok(Math.abs(((180 + 3.6 * Number(match[1])) % 360) - at) < 0.1, `${key}: ${match[1]}%`);
  }
});

test("the in-room frame is exactly SessionTV's tube (.crt) box", () => {
  const crt = stv('blender/build_session_tv.py').match(/^CRT = \(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)/m).slice(1).map(Number);
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const [, w, h] = ui.match(/CRT_W = ([\d.]+), CRT_H = ([\d.]+)/).map(Number);
  assert.ok(Math.abs(crt[2] - crt[0] - w) < 0.01, `width ${crt[2] - crt[0]} vs ${w}`);
  assert.ok(Math.abs(crt[3] - crt[1] - h) < 0.01, `height ${crt[3] - crt[1]} vs ${h}`);
  assert.match(stv('public/room-embed.css'), new RegExp(`left: -${crt[0]}px`));
});
