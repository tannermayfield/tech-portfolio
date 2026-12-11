// TV Radio: approved MP3s listed in public/music/playlist.json, played on the TV.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const source = readFileSync(new URL('../public/js/music.js', import.meta.url), 'utf8');
const hooks = readFileSync(new URL('../public/js/core/hooks.js', import.meta.url), 'utf8');

const SONGS = [
  {title: 'First Light', artist: 'Tanner', file: 'first-light.mp3'},
  {title: 'Late Night', artist: 'Tanner', file: 'late night (live).mp3'},
  {title: 'Third', artist: 'Someone', file: 'third.mp3'},
];

class FakeAudio {
  constructor() { this.src = ''; this.paused = true; this.volume = 1; this.handlers = {}; FakeAudio.last = this; }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
  fire(type) { for (const fn of this.handlers[type] || []) fn(); }
}

async function boot({playlist = SONGS, saved = {}, playlistStatus = 200} = {}) {
  FakeAudio.last = null;
  const dom = new JSDOM('<div id="settings"></div>', {url: 'https://example.com/session-tv/', runScripts: 'outside-only'}), w = dom.window;
  const values = {'sb.music': saved}, toasts = [], fetched = [];
  w.recall = (key, fallback) => values[key] ?? fallback; w.store = (key, value) => { values[key] = value; };
  w.toast = text => toasts.push(text);
  w.fetch = async url => { fetched.push(String(url)); return {ok: playlistStatus === 200, status: playlistStatus, json: async () => playlist}; };
  w.Audio = FakeAudio;
  w.eval(hooks);
  w.eval(source);
  await w.SessionMusic.ready;
  return {dom, w, values, toasts, fetched, radio: w.SessionMusic, audio: () => FakeAudio.last};
}

test('no Apple Music anywhere in TV Radio', () => {
  assert.doesNotMatch(source, /apple|musickit/i);
});

test('loads the approved playlist from music/playlist.json', async () => {
  const app = await boot();
  try {
    assert.deepEqual(app.fetched, ['music/playlist.json']);
    assert.deepEqual(app.radio.tracks().map(t => t.title), ['First Light', 'Late Night', 'Third']);
    assert.equal(app.radio.state().playing, false);
  } finally { app.dom.window.close(); }
});

test('play starts the current song, says what is playing, and pause stops it', async () => {
  const app = await boot();
  try {
    await app.radio.play();
    assert.equal(app.audio().src, 'https://example.com/session-tv/music/first-light.mp3');
    assert.equal(app.audio().paused, false);
    assert.deepEqual(app.toasts, ['♪ First Light — Tanner']);
    assert.equal(app.radio.state().playing, true);
    app.radio.pause();
    assert.equal(app.audio().paused, true);
    assert.equal(app.radio.state().playing, false);
  } finally { app.dom.window.close(); }
});

test('next and previous wrap around; a finished song moves on to the next', async () => {
  const app = await boot();
  try {
    await app.radio.play();
    await app.radio.next();
    assert.match(app.audio().src, /late%20night%20\(live\)\.mp3$/);    // file names are URL-encoded
    await app.radio.prev(); await app.radio.prev();
    assert.match(app.audio().src, /third\.mp3$/);
    app.audio().fire('ended');
    await Promise.resolve();
    assert.match(app.audio().src, /first-light\.mp3$/);
    assert.equal(app.audio().paused, false);
  } finally { app.dom.window.close(); }
});

test('volume and the last song are remembered', async () => {
  const app = await boot();
  try {
    await app.radio.play(2);
    app.radio.setVolume(0.4);
    assert.equal(app.audio().volume, 0.4);
    assert.deepEqual({...app.values['sb.music']}, {volume: 0.4, index: 2});
  } finally { app.dom.window.close(); }
  const again = await boot({saved: {volume: 0.4, index: 2}});
  try {
    assert.equal(again.radio.state().index, 2);
    assert.equal(again.radio.state().volume, 0.4);
    assert.equal(again.radio.state().playing, false);          // never starts by itself
  } finally { again.dom.window.close(); }
});

test('only plain .mp3 files from the music folder are played', async () => {
  const app = await boot({playlist: [
    {title: 'Escapes', file: '../secrets.mp3'},
    {title: 'Elsewhere', file: 'https://evil.example/a.mp3'},
    {title: 'Not audio', file: 'notes.txt'},
    {title: 'Folder', file: 'sub/folder.mp3'},
    {file: 'untitled-song.mp3'},
    'not an object',
  ]});
  try {
    assert.deepEqual(app.radio.tracks().map(t => [t.title, t.file]), [['untitled-song', 'untitled-song.mp3']]);
  } finally { app.dom.window.close(); }
});

test('with no songs yet, the radio says so and play does nothing', async () => {
  for (const options of [{playlist: []}, {playlistStatus: 404}, {playlist: {not: 'a list'}}]) {
    const app = await boot(options);
    try {
      assert.equal(app.radio.tracks().length, 0);
      await app.radio.play();
      assert.equal(app.audio()?.paused ?? true, true);
      app.radio.mountSettings(app.w.document.getElementById('settings'));
      assert.match(app.w.document.getElementById('settings').textContent, /No songs yet/);
    } finally { app.dom.window.close(); }
  }
});

test('the TV Radio panel plays, skips, sets the volume and lists the songs', async () => {
  const app = await boot();
  try {
    const box = app.w.document.getElementById('settings');
    app.radio.mountSettings(box);
    assert.equal(box.querySelectorAll('[data-radio-track]').length, 3);
    box.querySelector('[data-radio-play]').click();
    await Promise.resolve();
    assert.equal(app.radio.state().playing, true);
    assert.equal(box.querySelector('[data-radio-play]').getAttribute('aria-pressed'), 'true');
    box.querySelector('[data-radio-next]').click();
    await Promise.resolve();
    assert.equal(app.radio.state().index, 1);
    box.querySelectorAll('[data-radio-track]')[2].click();
    await Promise.resolve();
    assert.equal(app.radio.state().index, 2);
    assert.equal(box.querySelectorAll('[data-radio-track]')[2].getAttribute('aria-current'), 'true');
    const volume = box.querySelector('[data-radio-volume]');
    volume.value = '25'; volume.dispatchEvent(new app.w.Event('input'));
    assert.equal(app.audio().volume, 0.25);
    box.querySelector('[data-radio-play]').click();
    assert.equal(app.radio.state().playing, false);
  } finally { app.dom.window.close(); }
});

test('leaving the page stops the music', async () => {
  const app = await boot();
  try {
    await app.radio.play();
    app.w.dispatchEvent(new app.w.Event('pagehide'));
    assert.equal(app.audio().paused, true);
  } finally { app.dom.window.close(); }
});
