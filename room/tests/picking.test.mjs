import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tapAction, labelFor} from '../src/picking.js';

test('nothing under the pointer clears the label', () => {
  for (const pointerType of ['mouse', 'pen', 'touch'])
    assert.equal(tapAction({pointerType, id: null, lastTapId: 'sessiontv', interactive: false}), 'clear');
});

test('mouse and pen open interactive objects at once', () => {
  assert.equal(tapAction({pointerType: 'mouse', id: 'sessiontv', lastTapId: null, interactive: true}), 'open');
  assert.equal(tapAction({pointerType: 'pen', id: 'sessiontv', lastTapId: null, interactive: true}), 'open');
});

test('mouse on a non-interactive object does nothing (hover already names it)', () => {
  assert.equal(tapAction({pointerType: 'mouse', id: 'bravos', lastTapId: null, interactive: false}), 'none');
});

test('touch: first tap names, second tap on the same object opens', () => {
  assert.equal(tapAction({pointerType: 'touch', id: 'sessiontv', lastTapId: null, interactive: true}), 'name');
  assert.equal(tapAction({pointerType: 'touch', id: 'sessiontv', lastTapId: 'other', interactive: true}), 'name');
  assert.equal(tapAction({pointerType: 'touch', id: 'sessiontv', lastTapId: 'sessiontv', interactive: true}), 'open');
});

test('touch on a non-interactive object only ever names it', () => {
  assert.equal(tapAction({pointerType: 'touch', id: 'bravos', lastTapId: 'bravos', interactive: false}), 'name');
});

test('labels', () => {
  assert.equal(labelFor({id: 'sessiontv', name: 'SessionTV', interactive: true}), 'SessionTV');
  assert.equal(labelFor({id: 'bravos', name: 'BravOS', interactive: false, status: 'In development'}), 'BravOS · In development');
});
