// The room's sound: outside the window the sea, and birds in the morning (birds.js), on unless the Waves button turns
// them off; and the radio's music, on and off. Browsers start sound only after the visitor does something on the
// page, so it all waits for the first click, tap or key press in the room.
//
// The waves are played from the top once; after that they loop between WAVES_LOOP seconds, with
// Web Audio so the loop is seamless (an <audio> element leaves a gap at the seam).
import {createBirds} from './birds.js';

const BASE = import.meta.env.BASE_URL;
export const WAVES_URL = `${BASE}assets/audio/waves.mp3`;
export const MUSIC_URL = `${BASE}assets/audio/music.mp3`;
export const WAVES_LOOP = [14, 53];
const WAVES_VOLUME = 0.45, MUSIC_VOLUME = 0.6;

export function createSound({onMusic = () => {}, onWaves = () => {}} = {}) {
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  const ctx = Ctx ? new Ctx() : null;
  let waves = null, started = false, musicOn = false, wavesOn = true;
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
    const gain = ctx.createGain();
    gain.gain.value = WAVES_VOLUME;
    gain.connect(outside);
    waves = ctx.createBufferSource();
    waves.buffer = data; waves.loop = true;
    [waves.loopStart, waves.loopEnd] = WAVES_LOOP;
    waves.connect(gain);
    waves.start();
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
    setBirds: level => birds?.setLevel(level), birds: () => birds?.level() ?? 0,
  };
}
