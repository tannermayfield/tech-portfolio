import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readRoom} from '../scripts/inspect-glb.mjs';

const assets = new URL('../public/assets/', import.meta.url);
const room = await readRoom(fileURLToPath(new URL('room.glb', assets)));
const near = (actual, expected, eps, what) => assert.ok(Math.abs(actual - expected) <= eps, `${what}: ${actual} ≉ ${expected} ± ${eps}`);

// TV-local axes in the glTF (+Y up) export: X right, Y up, and the TV's front faces +Z
// (Blender's −Y). Its X/Z in Blender become X/Y here.
test('required nodes exist', () => {
  for (const name of ['RoomBaked', 'TVBaked', 'TVScreen', 'Anchor_sessiontv', 'Spawn']) assert.ok(room.names.includes(name), `missing node ${name}`);
});

test('TV parts carry the object id', () => {
  assert.equal(room.extras('TVBaked').object_id, 'sessiontv');
  assert.equal(room.extras('TVScreen').object_id, 'sessiontv');
  assert.equal(room.extras('TVScreen').screen, true);
  assert.equal(room.extras('RoomBaked').baked, true);
  assert.equal(room.extras('TVBaked').baked, true);
});

test("screen matches SessionTV's CRT box", () => {
  const {min, max} = room.bounds('TVScreen');
  near(max[0] - min[0], 1.00495, 0.002, 'screen width');
  near(max[1] - min[1], 0.49058, 0.002, 'screen height');
});

test('anchor sits at layout (640, 314)', () => {
  const {min, max} = room.bounds('TVScreen'), anchor = room.position('Anchor_sessiontv');
  near((min[0] + max[0]) / 2 - anchor[0], -0.0688, 0.002, 'screen centre x − anchor x');
  near((min[1] + max[1]) / 2 - anchor[1], 0, 0.002, 'screen centre y − anchor y');
});

// SessionTV layout px (session-tv/blender/build_session_tv.py): the anchor is layout (640, 314)
const KNOB_C = [1168.06, 181.46], KNOB_R = 62.16 / 2, BTN_CS = [[1139.57, 241.39], [1196.55, 241.39]];
const layoutOf = name => {
  const p = room.position(name), a = room.position('Anchor_sessiontv');
  return [640 + 1000 * (p[0] - a[0]), 314 - 1000 * (p[1] - a[1])];
};

test('controls are separate pivoted nodes', () => {
  const expected = {
    Ctl_Knob: {control: 'knob-main', object_id: 'sessiontv'},
    Ctl_Menu: {control: 'menu', object_id: 'sessiontv'},
    Ctl_Settings: {control: 'settings', object_id: 'sessiontv'},
    Ctl_Timer: {control: 'timer', display: 'timer', object_id: 'sessiontv'},
    Ctl_Dial: {display: 'dial'},
    Disp_Labels: {display: 'labels'},
  };
  for (const [name, extras] of Object.entries(expected)) {
    assert.ok(room.names.includes(name), `missing node ${name}`);
    const got = room.extras(name);
    for (const [k, v] of Object.entries(extras)) assert.equal(got[k], v, `${name}.${k}`);
  }
  const close = (name, [x, y]) => { const [px, py] = layoutOf(name); near(px, x, 0.5, `${name} x`); near(py, y, 0.5, `${name} y`); };
  close('Ctl_Knob', KNOB_C);
  close('Ctl_Menu', BTN_CS[0]);
  close('Ctl_Settings', BTN_CS[1]);
});

test('the knob is no longer part of the cabinet bake', () => {
  const a = room.position('Anchor_sessiontv');
  const faceZ = a[2] - 0.012;                                   // Y_FACE (−0.022) in front of the TV origin; anchor is at −0.034
  const kx = a[0] + (KNOB_C[0] - 640) / 1000, ky = a[1] + (314 - KNOB_C[1]) / 1000, r = (KNOB_R - 3) / 1000;
  const stray = room.vertices('TVBaked').filter(([x, y, z]) => z > faceZ + 0.0005 && Math.hypot(x - kx, y - ky) < r);
  assert.equal(stray.length, 0, `${stray.length} knob vertices still in TVBaked`);
});

// Graphics come first: every bake is UASTC (no blocks on soft gradients, crisp print), and the lamplight bakes are as
// large as the daylight ones. Download size is allowed to grow for that; memory on the graphics card is not.
const baked = room.textures.filter(t => /_bake(_night)?$/.test(t.name) && !t.name.startsWith('globe_'));

test('every bake is UASTC', () => {
  assert.ok(baked.length >= 16, `only ${baked.length} bakes`);
  for (const texture of baked) assert.equal(texture.encoding, 'UASTC', texture.name);
});

test('night bakes are as sharp as day bakes', () => {
  for (const day of baked.filter(t => !t.name.endsWith('_night'))) {
    const night = baked.find(t => t.name === day.name + '_night');
    assert.ok(night, `${day.name} has no night bake`);
    assert.deepEqual([night.width, night.height], [day.width, day.height], `${night.name} is smaller than ${day.name}`);
  }
});

test('textures stay within what any recent computer holds without slowing (UASTC: a byte a texel, a third more for mipmaps)', () => {
  const gpu = room.textures.reduce((sum, t) => sum + (t.width ? t.width * t.height * 4 / 3 : 0), 0);
  assert.ok(gpu <= 260 * 1024 * 1024, `textures need ${(gpu / 1048576).toFixed(0)} MB on the graphics card`);
});

// every file under public/assets, with its size: the night bakes live in a folder of their own
const files = readdirSync(assets, {recursive: true}).map(name => ({name, size: statSync(new URL(name.replaceAll('\\', '/'), assets)).size}))
  .filter(file => file.size && !statSync(new URL(file.name.replaceAll('\\', '/'), assets)).isDirectory());

test('the download stays sane', () => {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  assert.ok(total <= 120 * 1024 * 1024, `assets are ${(total / 1048576).toFixed(1)} MB`);
});

// GitHub refuses any file over 100 MB, so the room ships as its geometry with the day bakes, and each night bake beside it
test('every asset fits under GitHub\'s 100 MB file limit, with room to grow', () => {
  for (const file of files) assert.ok(file.size <= 90 * 1024 * 1024, `${file.name} is ${(file.size / 1048576).toFixed(1)} MB`);
});

test('night bakes are separate files, one for each baked material that is lit at night', () => {
  const nights = room.doc.getRoot().listMaterials().filter(m => m.getExtras().nightMap);
  assert.ok(nights.length >= 8, `only ${nights.length} materials name a night bake`);
  for (const material of nights) {
    assert.equal(material.getEmissiveTexture(), null, `${material.getName()} still carries its night bake inside room.glb`);
    assert.ok(files.some(file => file.name.replaceAll('\\', '/') === material.getExtras().nightMap), `${material.getExtras().nightMap} is missing`);
  }
});

test('the furnished room: baked groups with both lightings, and the clock hands on their pivot', () => {
  for (const name of ['RoomBaked', 'TrimBaked', 'WallsBaked', 'ArtBaked', 'DecorBakedB', 'DecorBakedL', 'DecorBakedR', 'GlobeBaked', 'TVBaked']) {
    assert.ok(room.names.includes(name), `missing node ${name}`);
    const material = room.doc.getRoot().listNodes().find(n => n.getName() === name).getMesh().listPrimitives()[0].getMaterial();
    assert.ok(material.getBaseColorTexture(), `${name} has no daylight bake`);
    assert.match(material.getExtras().nightMap ?? '', /^night\/.+\.ktx2$/, `${name} has no lamplight bake`);
  }
  assert.equal(room.extras('Clock_Hour').clock, 'hour');
  assert.equal(room.extras('Clock_Minute').clock, 'minute');
  for (const axis of [0, 1]) near(room.position('Clock_Hour')[axis], room.position('Clock_Minute')[axis], 1e-4, 'the hands share a centre');
});

test('nothing but the TV carries an object id', () => {
  const withId = room.names.filter(name => room.extras(name).object_id);
  assert.deepEqual(withId.sort(), ['Ctl_Knob', 'Ctl_Menu', 'Ctl_Settings', 'Ctl_Timer', 'TVBaked', 'TVHardware', 'TVScreen']);
});
test('the TV hardware keeps real materials, the dial is shallow, and the set has antennas', () => {
  for (const name of ['Ctl_Knob', 'Ctl_Menu', 'Ctl_Settings', 'TVHardware']) {
    const prims = room.doc.getRoot().listNodes().find(n => n.getName() === name).getMesh().listPrimitives();
    for (const p of prims) assert.ok(p.getMaterial().getBaseColorTexture() === null, name + ' should not be a bake');   // not assert.equal: a failure would print the whole model
  }
  const anchor = room.position('Anchor_sessiontv');                          // on the cabinet front; the face plate is 12 mm behind it
  const behind = anchor[2] - 0.012 - room.position('Ctl_Dial')[2];
  assert.ok(behind > 0 && behind < 0.004, `dial is ${(behind * 1000).toFixed(1)} mm behind the face`);
  assert.ok(room.bounds('TVHardware').max[1] > room.bounds('TVBaked').max[1] + 0.35, 'antennas rise above the set');
});

// the room fetches its night bakes while room.glb is still downloading, from this list, rather than after it
test('night/index.json lists every night bake the materials name', () => {
  const listed = JSON.parse(readFileSync(new URL('night/index.json', assets), 'utf8'));
  const named = [...new Set(room.doc.getRoot().listMaterials().map(m => m.getExtras().nightMap).filter(Boolean))];
  assert.deepEqual([...listed].sort(), named.sort());
});
