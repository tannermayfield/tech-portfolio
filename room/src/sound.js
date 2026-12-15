// The room's sound: outside the window the sea, and birds in the morning (birds.js), on unless the Waves button turns
// them off; and the radio's music, on and off. Browsers start sound only after the visitor does something on the
// page, so it all waits for the first click, tap or key press in the room.
//
// The waves loop between WAVES_LOOP seconds of waves.mp3 (one loop, padded either side: scripts/make-waves.mjs),
// with Web Audio so the loop is seamless (an <audio> element leaves a gap at the seam). The breakers outside the
// window follow them: seaTime() says where in the loop the sea is, from the sound's own clock once it plays, and
// before that from the page's clock, where the sound then starts so the sea does not skip.
import {createBirds} from './birds.js';
import {SURF_LOOP} from './surf.js';

const BASE = import.meta.env.BASE_URL;
export const WAVES_URL = `${BASE}assets/audio/waves.mp3`;
export const MUSIC_URL = `${BASE}assets/audio/music.mp3`;
const PAD = 0.5;
export const WAVES_LOOP = [PAD, PAD + SURF_LOOP];
const WAVES_VOLUME = 0.2, MUSIC_VOLUME = 0.6;                       // the sea sits under the music, not over it

export function createSound({onMusic = () => {}, onWaves = () => {}} = {}) {
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  const ctx = Ctx ? new Ctx() : null;
  let waves = null, started = false, musicOn = false, wavesOn = true;
  let heard = null;                                     // {at, from}: ctx.currentTime when the waves began, and where in the loop
  const wrap = t => ((t % SURF_LOOP) + SURF_LOOP) % SURF_LOOP;
  const seaTime = () => heard
    ? wrap(heard.from + ctx.currentTime - heard.at - (ctx.outputLatency || ctx.baseLatency || 0))
    : wrap(performance.now() / 1000);
  // everything outside the window goes through one gain, which the Waves button fades in and out
  const outside = ctx?.createGain() ?? null;
  outside?.connect(ctx.destination);
  const birds = ctx ? createBirds(ctx, outside) : null;

  const buffer = ctx ? fetch(WAVES_URL).then(r => r.arrayBuffer()).then(data => ctx.decodeAudioData(data)).catch(() => null) : Promise.resolve(null);

  const music = new Audio();
  music.loop = true; music.preload = 'none'; music.volume = MUSIC_VOLUME; music.src = MUSIC_URL;

  async function startWaves() {
    if (started || !ctx) return;
    started = true;
    const data = await buffer;
    if (!data) return;
    await ctx.resume().catch(() => {});
    const gain = ctx.createGain();
    gain.gain.value = WAVES_VOLUME;
    gain.connect(outside);
    waves = ctx.createBufferSource();
    waves.buffer = data; waves.loop = true;
    [waves.loopStart, waves.loopEnd] = WAVES_LOOP;
    waves.connect(gain);
    const from = seaTime();
    waves.start(0, PAD + from);
    heard = {at: ctx.currentTime, from};
  }

  // the first thing the visitor does lets the sound start
  const unlock = () => {
    ctx?.resume(); startWaves();
    for (const type of ['pointerdown', 'keydown']) removeEventListener(type, unlock, true);
  };
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, unlock, true);

  // a hidden tab goes quiet, and picks up where it was when it comes back
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { ctx?.suspend(); music.pause(); }
    else { if (started) ctx?.resume(); if (musicOn) music.play().catch(() => {}); }
  });

  function setMusic(on) {
    musicOn = on;
    if (on) music.play().catch(() => { musicOn = false; onMusic(false); });
    else music.pause();
    onMusic(musicOn);
  }

  function setWaves(on) {
    wavesOn = on;
    outside?.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.25);
    onWaves(wavesOn);
  }

  return {
    toggleMusic: () => setMusic(!musicOn), setMusic, musicOn: () => musicOn,
    toggleWaves: () => setWaves(!wavesOn), setWaves, wavesOn: () => wavesOn,
    wavesPlaying: () => !!waves && ctx.state === 'running' && wavesOn,
    seaTime,
    setBirds: level => birds?.setLevel(level), birds: () => birds?.level() ?? 0,
  };
}
