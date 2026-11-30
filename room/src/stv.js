// stv/1: the room talking to SessionTV in its frame, so the 3D TV's controls can drive it.
//   room -> SessionTV  {stv: 1, type: 'hello'}            "do you support playing in the room?"
//                      {stv: 1, type: 'cmd', cmd, dir?}   knob-main ±1, menu, settings, timer
//   SessionTV -> room  {stv: 1, type: 'ready'}            yes
//                      {stv: 1, type: 'state', state}     after every change (shape below)
// state = {dial: {index 0..2, active, labels: {class, skill, project}}, menu, settings,
//          timer: {text, caption, blink, live, expired, editing}, aria: {knob, timer}}
// If SessionTV doesn't answer within HANDSHAKE_MS, the room uses the full-window hand-off.
export const STV_VERSION = 1;
export const HANDSHAKE_MS = 3000;

export const command = (cmd, dir) => (dir === undefined ? {stv: STV_VERSION, type: 'cmd', cmd} : {stv: STV_VERSION, type: 'cmd', cmd, dir});

const validState = s => !!s && typeof s === 'object'
  && Number.isInteger(s.dial?.index) && s.dial.index >= 0 && s.dial.index <= 2
  && typeof s.timer?.text === 'string';

export function readMessage(event, origin) {
  if (event.origin !== origin) return null;
  const data = event.data;
  if (!data || typeof data !== 'object' || data.stv !== STV_VERSION) return null;
  if (data.type === 'ready') return {type: 'ready'};
  if (data.type === 'state' && validState(data.state)) return {type: 'state', state: data.state};
  return null;
}

export function connect(frameWindow, {
  origin = location.origin,
  onState = () => {},
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  listen = fn => addEventListener('message', fn),
  unlisten = fn => removeEventListener('message', fn),
} = {}) {
  let phase = 'waiting', settle;                         // waiting -> ready | failed | closed
  const ready = new Promise(resolve => { settle = resolve; });
  const finish = ok => { if (phase !== 'waiting') return; phase = ok ? 'ready' : 'failed'; clearTimer(timer); settle(ok); };
  const hello = () => { if (phase === 'waiting') frameWindow.postMessage({stv: STV_VERSION, type: 'hello'}, origin); };
  const onMessage = event => {
    if (event.source !== frameWindow) return;
    const message = readMessage(event, origin);
    if (!message) return;
    if (message.type === 'ready') finish(true);
    else if (message.type === 'state' && phase === 'ready') onState(message.state);
  };
  listen(onMessage);
  const timer = setTimer(() => finish(false), HANDSHAKE_MS);
  hello();
  return {
    ready,
    send: message => { if (phase === 'ready') frameWindow.postMessage(message, origin); },
    retry: hello,                                          // call on the frame's load: it may have missed the first hello
    close: () => { finish(false); phase = 'closed'; unlisten(onMessage); },
  };
}
