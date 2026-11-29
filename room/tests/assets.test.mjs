import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, statSync} from 'node:fs';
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

test('baked textures are KTX2', () => {
  assert.ok(room.textures.length >= 2, 'expected the room and TV bakes');
  for (const texture of room.textures) assert.equal(texture.mime, 'image/ktx2', texture.name);
});

test('first view fits the budget', () => {
  const total = readdirSync(assets).reduce((sum, name) => sum + statSync(new URL(name, assets)).size, 0);
  assert.ok(total <= 10 * 1024 * 1024, `assets are ${(total / 1048576).toFixed(1)} MB`);
});
