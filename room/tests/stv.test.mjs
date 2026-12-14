import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connect, command, readMessage, STV_VERSION, HANDSHAKE_MS, LOADED_GRACE_MS} from '../src/stv.js';

const ORIGIN = 'http://localhost:4180';
const goodState = {dial: {index: 1, active: 'skill', labels: {class: 'CLASSES', skill: 'SKILLS', project: 'PROJECTS'}}, menu: false, settings: true,
  timer: {text: '01:30', caption: 'Ends 4:30', blink: [], live: true, expired: false, editing: false}, aria: {knob: 'Channel knob: Skills', timer: '1 hours 30 minutes left'}};

function harness() {
  const frame = {posted: [], postMessage(message, target) { this.posted.push({message, target}); }};
  let handler = null, timer = null;
  const states = [];
  const link = connect(frame, {
    origin: ORIGIN,
    onState: state => states.push(state),
    setTimer: (fn, ms) => { timer = {fn, ms}; return 1; },
    clearTimer: () => { timer = null; },
    listen: fn => { handler = fn; },
    unlisten: () => { handler = null; },
  });
  const deliver = (data, {origin = ORIGIN, source = frame} = {}) => handler?.({data, origin, source});
  const timeout = () => { const t = timer; timer = null; t?.fn(); };
  return {frame, link, states, deliver, timeout, timerMs: () => timer?.ms};
}
const settled = async promise => Promise.race([promise, new Promise(r => setTimeout(() => r('pending'), 10))]);

test('the handshake constants', () => {
  assert.equal(STV_VERSION, 1);
  assert.equal(HANDSHAKE_MS, 3000);
});

test('says hello to the frame, then is ready when SessionTV answers', async () => {
  const h = harness();
  assert.deepEqual(h.frame.posted[0], {message: {stv: 1, type: 'hello'}, target: ORIGIN});
  assert.equal(h.timerMs(), 3000);
  h.deliver({stv: 1, type: 'ready'});
  assert.equal(await h.link.ready, true);
});

test('no answer in 3 s means not ready', async () => {
  const h = harness();
  h.timeout();
  assert.equal(await h.link.ready, false);
});

test('a late ready is ignored, and send stays a no-op', async () => {
  const h = harness();
  h.timeout();
  h.deliver({stv: 1, type: 'ready'});
  assert.equal(await h.link.ready, false);
  h.link.send(command('menu'));
  assert.equal(h.frame.posted.length, 1);                       // only the hello
});

test('another origin, another window or another version is ignored', async () => {
  const h = harness();
  h.deliver({stv: 1, type: 'ready'}, {origin: 'https://evil.example'});
  h.deliver({stv: 1, type: 'ready'}, {source: {}});
  h.deliver({stv: 2, type: 'ready'});
  assert.equal(await settled(h.link.ready), 'pending');
});

test('state reaches onState only when it is well formed', async () => {
  const h = harness();
  h.deliver({stv: 1, type: 'ready'});
  await h.link.ready;
  h.deliver({stv: 1, type: 'state', state: goodState});
  h.deliver({stv: 1, type: 'state', state: {...goodState, dial: {...goodState.dial, index: 5}}});
  h.deliver({stv: 1, type: 'state', state: {...goodState, timer: {text: 42}}});
  assert.deepEqual(h.states, [goodState]);
});

test('commands go to the frame, at our origin, once ready', async () => {
  const h = harness();
  h.link.send(command('knob-main', 1));                         // not ready yet: dropped
  h.deliver({stv: 1, type: 'ready'});
  await h.link.ready;
  h.link.send(command('knob-main', -1));
  assert.deepEqual(h.frame.posted.at(-1), {message: {stv: 1, type: 'cmd', cmd: 'knob-main', dir: -1}, target: ORIGIN});
  assert.equal(h.frame.posted.length, 2);
  assert.deepEqual(command('timer'), {stv: 1, type: 'cmd', cmd: 'timer'});
});

test('retry says hello again; close stops listening', async () => {
  const h = harness();
  h.link.retry();
  assert.equal(h.frame.posted.length, 2);
  h.link.close();
  h.deliver({stv: 1, type: 'ready'});
  assert.equal(await settled(h.link.ready), false);              // closing settles the handshake as failed
});

test('once the frame has loaded, no answer within 500 ms means not ready (no full 3 s wait)', async () => {
  const h = harness();
  h.link.loaded();
  assert.equal(h.frame.posted.length, 2);                       // hello again on load
  assert.equal(h.timerMs(), LOADED_GRACE_MS);
  assert.equal(LOADED_GRACE_MS, 500);
  h.timeout();
  assert.equal(await h.link.ready, false);
});

test('an answer inside the grace after load still counts', async () => {
  const h = harness();
  h.link.loaded();
  h.deliver({stv: 1, type: 'ready'});
  assert.equal(await h.link.ready, true);
});

test('enter is sent only once ready, so a late SessionTV never switches to room mode', async () => {
  const late = harness();
  late.timeout();
  late.link.enter();
  assert.equal(late.frame.posted.some(p => p.message.type === 'enter'), false);
  const h = harness();
  h.deliver({stv: 1, type: 'ready'});
  await h.link.ready;
  h.link.enter();
  assert.deepEqual(h.frame.posted.at(-1), {message: {stv: 1, type: 'enter'}, target: ORIGIN});
});

test('if SessionTV reloads after entering, its new page is told to enter again', async () => {
  const h = harness();
  h.deliver({stv: 1, type: 'ready'});
  await h.link.ready;
  h.link.enter();
  const enters = () => h.frame.posted.filter(p => p.message.type === 'enter').length;
  assert.equal(enters(), 1);
  h.deliver({stv: 1, type: 'ready'});                          // the reloaded page says hello
  assert.equal(enters(), 2);
});

test('a ready after the handshake does not enter a link that never entered', async () => {
  const h = harness();
  h.deliver({stv: 1, type: 'ready'});
  await h.link.ready;
  h.deliver({stv: 1, type: 'ready'});
  assert.equal(h.frame.posted.some(p => p.message.type === 'enter'), false);
});

test('SessionTV leaving its page is reported', async () => {
  let left = 0;
  const frame = {postMessage() {}};
  let handler = null;
  const link = connect(frame, {origin: ORIGIN, onLeaving: () => left++, setTimer: () => 1, clearTimer() {}, listen: fn => { handler = fn; }, unlisten() {}});
  handler({origin: ORIGIN, source: frame, data: {stv: 1, type: 'ready'}});
  await link.ready;
  handler({origin: ORIGIN, source: frame, data: {stv: 1, type: 'leaving'}});
  assert.equal(left, 1);
  assert.deepEqual(readMessage({origin: ORIGIN, data: {stv: 1, type: 'leaving'}}, ORIGIN), {type: 'leaving'});
});

test('readMessage', () => {
  assert.deepEqual(readMessage({origin: ORIGIN, data: {stv: 1, type: 'ready'}}, ORIGIN), {type: 'ready'});
  assert.equal(readMessage({origin: ORIGIN, data: 'ready'}, ORIGIN), null);
  assert.equal(readMessage({origin: ORIGIN, data: {stv: 1, type: 'cmd'}}, ORIGIN), null);
});
