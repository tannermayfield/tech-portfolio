import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState, reduce} from '../src/state.js';

const run = (events, state = initialState) => events.reduce(reduce, state);

test('full open and return cycle', () => {
  const open = run([{type: 'loaded'}, {type: 'focus', id: 'sessiontv'}, {type: 'arrived'}, {type: 'open'}]);
  assert.deepEqual(open, {mode: 'app', focusId: 'sessiontv'});
  assert.deepEqual(run([{type: 'back'}, {type: 'arrived'}], open), {mode: 'room', focusId: null});
});

test('focus is ignored unless in the room', () => {
  const flying = run([{type: 'loaded'}, {type: 'focus', id: 'sessiontv'}]);
  assert.equal(flying.mode, 'flying');
  assert.equal(reduce(flying, {type: 'focus', id: 'other'}), flying);
  const app = run([{type: 'arrived'}, {type: 'open'}], flying);
  assert.equal(reduce(app, {type: 'focus', id: 'other'}), app);
  assert.equal(reduce(initialState, {type: 'focus', id: 'sessiontv'}), initialState);
});

test('open is ignored unless focused', () => {
  const flying = run([{type: 'loaded'}, {type: 'focus', id: 'sessiontv'}]);
  assert.equal(reduce(flying, {type: 'open'}), flying);
  const room = run([{type: 'loaded'}]);
  assert.equal(reduce(room, {type: 'open'}), room);
});

test('back mid-flight returns', () => {
  const returning = run([{type: 'loaded'}, {type: 'focus', id: 'sessiontv'}, {type: 'back'}]);
  assert.deepEqual(returning, {mode: 'returning', focusId: 'sessiontv'});
  assert.deepEqual(reduce(returning, {type: 'arrived'}), {mode: 'room', focusId: null});
});

test('failure is terminal', () => {
  const error = reduce(initialState, {type: 'failed'});
  assert.deepEqual(error, {mode: 'error', focusId: null});
  for (const event of [{type: 'loaded'}, {type: 'focus', id: 'sessiontv'}, {type: 'arrived'}, {type: 'open'}, {type: 'back'}, {type: 'failed'}])
    assert.equal(reduce(error, event), error);
});
