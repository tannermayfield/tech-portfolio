import {test} from 'node:test';
import assert from 'node:assert/strict';
import {OBJECTS, VIEWS, quickViews, getObject} from '../src/objects.js';

test('SessionTV opens /session-tv/; the other things in the room open close-ups or the game', () => {
  assert.deepEqual(OBJECTS[0], {id: 'sessiontv', name: 'SessionTV', area: 'projects', interactive: true, open: {type: 'app', url: '/session-tv/', title: 'SessionTV'}});
  assert.deepEqual(OBJECTS.map(object => object.id), ['sessiontv', 'about-me', 'server-rack', 'certifications', 'desk', 'globe', 'hoop']);
  for (const object of OBJECTS.slice(1)) {
    assert.ok(object.interactive && ['zoom', 'game'].includes(object.open.type), object.id);
    const [min, max] = object.box;
    assert.ok(min.every((v, i) => v < max[i]), `${object.id}: box corners out of order`);
  }
  assert.equal(getObject('sessiontv'), OBJECTS[0]);
  assert.equal(getObject('nope'), undefined);
});

test('Quick View: About Me, Projects, Certifications and Fun Clicks, in that order', () => {
  assert.deepEqual(VIEWS.map(view => view.label), ['About Me', 'Projects', 'Certifications', 'Fun Clicks']);
  assert.deepEqual(VIEWS.map(view => view.id), ['about', 'projects', 'certifications', 'fun']);
});

// headings in degrees from the TV, positive to the left, as seen from the middle of the room
test('each view turns toward its part of the room', () => {
  const heading = id => VIEWS.find(view => view.id === id).yaw;
  assert.equal(heading('projects'), 0);                                         // the TV
  assert.ok(heading('about') > 25 && heading('about') < 50, 'the About Me board, above the piano');
  assert.ok(heading('certifications') < -100 && heading('certifications') > -130, 'the awards, above the desk');
  assert.ok(heading('fun') > 120 && heading('fun') < 160, 'the sports wall, over the bed');
});

test('each view lists the things in it that open', () => {
  const views = quickViews(OBJECTS);
  assert.deepEqual(views.map(view => view.id), ['about', 'projects', 'certifications', 'fun']);
  assert.deepEqual(views.map(view => view.objects.map(object => object.id)), [['about-me'], ['sessiontv', 'server-rack'], ['certifications', 'desk', 'globe'], ['hoop']]);
});

test('non-interactive objects never get an open button', () => {
  const objects = [OBJECTS[0],
    {id: 'bravos', name: 'BravOS', area: 'projects', interactive: false, status: 'In development'},
    {id: 'drums', name: 'Drums', area: 'fun', interactive: true}];
  assert.deepEqual(quickViews(objects).map(view => view.objects.map(object => object.id)), [[], ['sessiontv'], [], ['drums']]);
});
