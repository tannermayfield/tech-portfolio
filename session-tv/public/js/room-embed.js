/* SessionTV on the 3D TV in the portfolio room (/room/). Active only at ?embed=room.
   The room speaks stv/1 (room/src/stv.js): it says hello, SessionTV answers ready and
   reports its panel's state; the room's 3D knob, Menu, Settings and timer send commands
   that this file applies through the panel's own controls, so they behave exactly as the
   2D ones do. SessionTV keeps its normal layout until the room sends 'enter' (it only
   does once it shows SessionTV on the 3D glass); then room-embed.css draws just the
   tube, sized to the room's 1004.95 x 490.58 frame.
   It only reads the DOM and clicks the panel's controls, so it needs nothing from core/. */
(() => {
  if (new URLSearchParams(location.search).get('embed') !== 'room') return;
  const $ = id => document.getElementById(id);
  const KEYS = ['class', 'skill', 'project'];
  const LABELS = {class: 'CLASSES', skill: 'SKILLS', project: 'PROJECTS'};
  // which digit a set of lit segments shows (the inverse of tv-controls.js segSvg's DIG)
  const DIG = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': ''};
  const sorted = s => [...s].sort().join('');
  const DIGIT_OF = Object.fromEntries(Object.entries(DIG).map(([ch, segs]) => [sorted(segs), ch]));

  function readTimer() {
    const el = $('tv-timer'), cells = [...(el?.querySelector('svg')?.children ?? [])].filter(g => g.tagName.toLowerCase() === 'g');
    let text = '';
    const blink = [];
    cells.forEach((g, i) => {
      if (g.classList.contains('colon')) { text += ':'; return; }
      const lit = [...g.querySelectorAll('path')].map((p, k) => (p.classList.contains('seg-on') ? 'abcdefg'[k] : '')).join('');
      text += DIGIT_OF[sorted(lit)] ?? ' ';
      if (g.classList.contains('blink')) blink.push(i);
    });
    return {
      text: text || '--:--',
      caption: el?.querySelector('.cap')?.textContent ?? '',
      blink,
      live: !!el?.classList.contains('live'),
      expired: !!el?.classList.contains('expired'),
      editing: !!el?.classList.contains('editing'),
      disabled: !!el?.disabled,                         // the read-only public preview (preview.js)
    };
  }

  function readState() {
    const active = document.querySelector('#kw-main .lbl.on')?.dataset.k ?? 'class';
    const labels = {...LABELS};
    for (const lbl of document.querySelectorAll('#kw-main .d2-lbl[data-k]')) labels[lbl.dataset.k] = lbl.textContent.trim().toUpperCase() || labels[lbl.dataset.k];
    return {
      dial: {index: Math.max(0, KEYS.indexOf(active)), active, labels},
      // the room's left panel button now opens Today; 'menu' stays as an alias for older room builds
      today: $('btn-today')?.getAttribute('aria-pressed') === 'true',
      menu: $('btn-today')?.getAttribute('aria-pressed') === 'true',
      settings: $('btn-set')?.getAttribute('aria-pressed') === 'true',
      timer: readTimer(),
      aria: {knob: $('knob-main')?.getAttribute('aria-label') ?? '', timer: $('tv-timer')?.getAttribute('aria-label') ?? ''},
      // what the frame shows: only the tube, or (before 'enter') the whole TV. The room keeps
      // the frame hidden unless it is 'room', so a TV never shows inside the 3D TV.
      // 'room' needs all three: the room said enter, room-embed.css has loaded, and SessionTV
      // has booted into its TV layout (body.tv, which both stylesheets build on)
      layout: ['room-embed', 'tv'].every(c => document.body.classList.contains(c)) && cssReady ? 'room' : 'tv',
    };
  }

  // the panel's own controls (tv-controls.js); commands that arrive before it has wired
  // them wait for it
  const ready = () => typeof $('knob-main')?.onclick === 'function';
  const waiting = [];
  function apply({cmd, dir} = {}) {
    if (!ready()) { waiting.push({cmd, dir}); return; }
    if (cmd === 'knob-main') {
      if (dir < 0) $('knob-main').dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true}));
      else $('knob-main').click();
    }
    else if (cmd === 'today' || cmd === 'menu') $('btn-today').click();
    else if (cmd === 'settings') $('btn-set').click();
    else if (cmd === 'timer') $('tv-timer').click();
  }
  const flush = () => { if (ready()) while (waiting.length) apply(waiting.shift()); else if (waiting.length) setTimeout(flush, 100); };

  // Loaded now, so 'enter' switches at once (its rules only apply under body.room-embed).
  // The room layout only counts once this stylesheet has loaded: before that, the page
  // would still be laid out as the whole TV, and the room keeps the frame hidden.
  let cssReady = false;
  const sheet = document.querySelector('link[href^="room-embed.css"]') || (() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = 'room-embed.css';
    return document.head.appendChild(link);
  })();
  sheet.addEventListener('load', () => { cssReady = true; report(); });
  if (sheet.sheet) cssReady = true;
  const enter = () => { document.body.classList.add('room-embed'); report(); };

  // report the panel whenever it changes (knob, dial labels, buttons, timer)
  const listeners = new Set();
  let last = '', queued = false;
  const report = () => {
    queued = false; flush();
    const state = readState(), key = JSON.stringify(state);
    if (key === last) return;
    last = key;
    for (const fn of listeners) fn(state);
  };
  const panel = document.querySelector('.tv-panel');
  const changed = new MutationObserver(() => { if (!queued) { queued = true; setTimeout(report, 0); } });
  if (panel) changed.observe(panel, {subtree: true, childList: true, attributes: true, characterData: true});
  changed.observe(document.body, {attributes: true, attributeFilter: ['class']});   // body.tv arrives when SessionTV boots

  globalThis.SessionTVRoom = Object.freeze({
    readState, apply, enter,
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  });

  // the stv/1 link to the room, when SessionTV is in its frame
  if (window.parent === window) return;
  const post = message => parent.postMessage({stv: 1, ...message}, location.origin);
  const hello = () => { post({type: 'ready'}); post({type: 'state', state: readState()}); };
  addEventListener('message', event => {
    if (event.source !== parent || event.origin !== location.origin || event.data?.stv !== 1) return;
    const {type} = event.data;
    if (type === 'hello') hello();
    else if (type === 'enter') enter();
    else if (type === 'cmd') apply(event.data);
  });
  listeners.add(state => post({type: 'state', state}));
  // A reload or navigation inside the frame: the room hides the frame until the new page is
  // back in its room layout (the room says 'enter' again when it hears the new 'ready').
  // beforeunload comes while this page still shows only the tube, so the new page's whole
  // TV never flashes on the 3D glass. If the navigation is cancelled, this page is still
  // here a moment later and says so.
  const leaving = () => {
    post({type: 'leaving'});
    setTimeout(() => { last = ''; report(); }, 1000);
  };
  addEventListener('beforeunload', leaving);
  addEventListener('pagehide', () => post({type: 'leaving'}));
  hello();                                              // unprompted, as soon as we can answer
})();
