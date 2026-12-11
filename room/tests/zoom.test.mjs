import {test} from 'node:test';
import assert from 'node:assert/strict';
import {OBJECTS} from '../src/objects.js';
import {ZOOM_FOV, toThree, zoomPose} from '../src/zoom.js';

const zooms = OBJECTS.filter(object => object.open?.type === 'zoom');
const SCREENS = {desktop: {width: 1440, height: 900}, laptop: {width: 1280, height: 800}, phone: {width: 390, height: 844}};
// the room in three.js axes (blender/build_room.py ROOM_X, ROOM_Y, ROOM_H): x, height, and z = -y
const inside = ([x, y, z]) => x > -3.6 && x < 3.6 && y > 0.3 && y < 2.8 && z > -2.3 && z < 3.4;

test('close-ups for the About Me board, the rack, the awards, the desk and the globe', () => {
  assert.deepEqual(zooms.map(object => object.id).sort(), ['about-me', 'certifications', 'desk', 'globe', 'server-rack']);
  assert.equal(OBJECTS.find(object => object.id === 'hoop').open.type, 'game');
  assert.ok(OBJECTS.find(object => object.id === 'globe').open.spin, 'the globe spins');
});

test('each close-up fits its subject on any screen, from inside the room', () => {
  for (const object of zooms) {
    for (const [name, screen] of Object.entries(SCREENS)) {
      const pose = zoomPose(object.view, screen), aspect = screen.width / screen.height;
      assert.ok(inside(pose.position), `${object.id} on ${name}: camera outside the room at ${pose.position.map(v => v.toFixed(2))}`);
      assert.deepEqual(pose.target, toThree(object.view.at).toArray());
      const d = Math.hypot(...pose.position.map((v, i) => v - pose.target[i])), t = Math.tan((pose.fov * Math.PI) / 360);
      assert.ok(t * d >= object.view.h / 2 - 1e-9, `${object.id} on ${name}: too tall`);
      assert.ok(t * d * aspect >= object.view.w / 2 - 1e-9, `${object.id} on ${name}: too wide`);
      if (name !== 'phone') assert.equal(pose.fov, ZOOM_FOV, `${object.id}: a wide screen keeps the lens`);
    }
  }
});

test("the camera looks along the view's direction", () => {
  for (const object of zooms) {
    const pose = zoomPose(object.view, SCREENS.desktop), from = toThree(object.view.from).normalize();
    const d = pose.position.map((v, i) => v - pose.target[i]), l = Math.hypot(...d);
    assert.ok(d.every((v, i) => Math.abs(v / l - from.getComponent(i)) < 1e-9), object.id);
  }
});
