// stv/1: the room talking to SessionTV in its frame, so the 3D TV's controls can drive it.
//   room -> SessionTV  {stv: 1, type: 'hello'}            "do you support playing in the room?"
//                      {stv: 1, type: 'cmd', cmd, dir?}   knob-main ±1, menu, settings, timer
//                      {stv: 1, type: 'enter'}            now switch to room mode (only after ready,
//                                                         and only when the room shows it on the TV;
//                                                         until then SessionTV keeps its normal layout,
//                                                         so a full-window fallback stays usable)
//   SessionTV -> room  {stv: 1, type: 'ready'}            yes (also allowed unprompted, on boot)
//                      {stv: 1, type: 'leaving'}          its page is unloading (a reload or navigation)
//                      {stv: 1, type: 'state', state}     after every change (shape below)
// state = {dial: {index 0..2, active, labels: {class, skill, project}}, menu, settings,
//          timer: {text, caption, blink, live, expired, editing, disabled}, aria: {knob, timer},
//          layout: 'room' (only the tube) | 'tv' (the whole TV)}
// If SessionTV doesn't answer within HANDSHAKE_MS, the room uses the full-window hand-off.
export const STV_VERSION = 1;
export const HANDSHAKE_MS = 3000;
// Once the frame has loaded, its listeners exist: if it hasn't answered the hello sent on
// load within this grace, it never will, so don't wait out the full HANDSHAKE_MS.
export const LOADED_GRACE_MS = 500;

export const command = (cmd, dir) => (dir === undefined ? {stv: STV_VERSION, type: 'cmd', cmd} : {stv: STV_VERSION, type: 'cmd', cmd, dir});

const validState = s => !!s && typeof s === 'object'
  && Number.isInteger(s.dial?.index) && s.dial.index >= 0 && s.dial.index <= 2
  && typeof s.timer?.text === 'string';

export function readMessage(event, origin) {
  if (event.origin !== origin) return null;
  const data = event.data;
  if (!data || typeof data !== 'object' || data.stv !== STV_VERSION) return null;
  if (data.type === 'ready') return {type: 'ready'};
  if (data.type === 'leaving') return {type: 'leaving'};
  if (data.type === 'state' && validState(data.state)) return {type: 'state', state: data.state};
  return null;
}

export function connect(frameWindow, {
  origin = location.origin,
  onState = () => {},
  onLeaving = () => {},
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  listen = fn => addEventListener('message', fn),
  unlisten = fn => removeEventListener('message', fn),
  now = () => performance.now(),
} = {}) {
  let phase = 'waiting', settle, timer, entered = false; // waiting -> ready | failed | closed
  const deadline = now() + HANDSHAKE_MS;
  const ready = new Promise(resolve => { settle = resolve; });
  const finish = ok => { if (phase !== 'waiting') return; phase = ok ? 'ready' : 'failed'; clearTimer(timer); settle(ok); };
  const sendEnter = () => frameWindow.postMessage({stv: STV_VERSION, type: 'enter'}, origin);
  const hello = () => { if (phase === 'waiting') frameWindow.postMessage({stv: STV_VERSION, type: 'hello'}, origin); };
  const onMessage = event => {
    if (event.source !== frameWindow) return;
    const message = readMessage(event, origin);
    if (!message) return;
    // a ready after the handshake is SessionTV's page reloading in the frame: if it was in
    // its room layout, tell the new page too, or the full TV would show inside the 3D TV
    if (message.type === 'ready') { if (phase === 'ready' && entered) sendEnter(); finish(true); }
    else if (message.type === 'state' && phase === 'ready') onState(message.state);
    else if (message.type === 'leaving' && phase === 'ready') onLeaving();
  };
  listen(onMessage);
  timer = setTimer(() => finish(false), HANDSHAKE_MS);
  hello();
  return {
    ready,
    send: message => { if (phase === 'ready') frameWindow.postMessage(message, origin); },
    retry: hello,
    // call on the frame's load: say hello again (the first may have reached the blank page),
    // and give up after LOADED_GRACE_MS instead of the rest of HANDSHAKE_MS
    loaded: () => {
      hello();
      if (phase !== 'waiting') return;
      clearTimer(timer);
      timer = setTimer(() => finish(false), Math.max(0, Math.min(LOADED_GRACE_MS, deadline - now())));
    },
    enter: () => { if (phase === 'ready') { entered = true; sendEnter(); } },
    close: () => { finish(false); phase = 'closed'; unlisten(onMessage); },
  };
}
