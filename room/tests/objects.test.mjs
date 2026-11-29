import {test} from 'node:test';
import assert from 'node:assert/strict';
import {OBJECTS, menuAreas, getObject} from '../src/objects.js';

const labels = objects => menuAreas(objects).map(area => area.label);

test('slice registry has only SessionTV, interactive, opening /session-tv/', () => {
  assert.equal(OBJECTS.length, 1);
  assert.deepEqual(OBJECTS[0], {id: 'sessiontv', name: 'SessionTV', area: 'projects', interactive: true, open: {type: 'app', url: '/session-tv/', title: 'SessionTV'}});
  assert.equal(getObject('sessiontv'), OBJECTS[0]);
  assert.equal(getObject('nope'), undefined);
});

test('menu lists only areas with something to open', () => {
  assert.deepEqual(labels(OBJECTS), ['Projects']);
});

test('non-interactive objects never reach the menu', () => {
  const objects = [...OBJECTS,
    {id: 'bravos', name: 'BravOS', area: 'projects', interactive: false, status: 'In development'},
    {id: 'globe', name: 'Polybot', area: 'about', interactive: false, status: 'In development'}];
  const areas = menuAreas(objects);
  assert.deepEqual(areas.map(a => a.label), ['Projects']);
  assert.deepEqual(areas[0].objects.map(o => o.id), ['sessiontv']);
});

test('area order is fixed', () => {
  const objects = [
    {id: 'arcade', name: 'Arcade', area: 'play', interactive: true},
    {id: 'rack', name: 'Rack', area: 'data', interactive: true}];
  assert.deepEqual(labels(objects), ['Data', 'Play']);
});
