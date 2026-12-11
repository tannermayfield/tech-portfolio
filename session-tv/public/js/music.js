/* TV Radio: the owner's approved MP3s, played on the TV while you work.
   The songs live in public/music/ and are listed, in order, in public/music/playlist.json as
   [{"title": "...", "artist": "...", "file": "song.mp3"}]. Only plain .mp3 file names in that
   folder are played. Controls are in Preferences → TV Radio; when a song starts, a toast says
   what is playing. The radio never starts by itself (browsers need a click to play sound);
   it remembers the last song and the volume. */
(() => {
 const MUSIC = 'music/';
 const SAFE_FILE = /^[^/\\?#:]+\.mp3$/i;             // a file in music/, nothing else
 let tracks = [], index = 0, volume = 1, audio = null, playing = false;
 const panels = new Set();

 const saved = recall('sb.music', {}) || {};
 if (Number.isFinite(saved.volume)) volume = Math.min(1, Math.max(0, saved.volume));
 const remember = () => store('sb.music', {volume, index});

 function clean(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(entry => entry && typeof entry === 'object' && typeof entry.file === 'string' && SAFE_FILE.test(entry.file) && !entry.file.includes('..'))
   .map(entry => ({
    title: typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : entry.file.replace(/\.mp3$/i, ''),
    artist: typeof entry.artist === 'string' ? entry.artist.trim() : '',
    file: entry.file,
   }));
 }

 const ready = (async () => {
  try {
   const response = await fetch(MUSIC + 'playlist.json', {cache: 'no-cache'});
   tracks = response.ok ? clean(await response.json()) : [];
  } catch { tracks = []; }
  if (Number.isInteger(saved.index) && saved.index >= 0 && saved.index < tracks.length) index = saved.index;
  render();
 })();

 function player() {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'none';
  audio.volume = volume;
  audio.addEventListener('ended', () => { next(); });
  audio.addEventListener('error', () => { if (playing) toast?.('That song could not play. Skipping it.'); if (tracks.length > 1) next(); else pause(); });
  return audio;
 }

 async function play(at) {
  if (!tracks.length) return;
  if (Number.isInteger(at)) index = (at + tracks.length) % tracks.length;
  const track = tracks[index], a = player();
  const src = new URL(MUSIC + encodeURIComponent(track.file), document.baseURI).href;
  const fresh = a.src !== src;
  if (fresh) a.src = src;
  playing = true; remember(); render();
  try { await a.play(); }
  catch { playing = false; render(); return; }          // the browser wants a click first
  if (fresh) toast?.('♪ ' + track.title + (track.artist ? ' — ' + track.artist : ''));
 }
 function pause() { audio?.pause(); playing = false; render(); }
 const toggle = () => (playing ? pause() : play());
 const next = () => play(index + 1);
 const prev = () => play(index - 1);
 function setVolume(value) {
  volume = Math.min(1, Math.max(0, Number(value) || 0));
  if (audio) audio.volume = volume;
  remember();
 }

 // ---------- Preferences → TV Radio ----------
 function render() {
  for (const panel of panels) {
   if (!panel.isConnected) { panels.delete(panel); continue; }
   draw(panel);
  }
 }
 function draw(panel) {
  panel.replaceChildren();
  const box = document.createElement('div'); box.className = 'music-preferences radio-controls';
  if (!tracks.length) {
   const empty = document.createElement('p'); empty.className = 'prefs-note';
   empty.textContent = 'No songs yet. Add approved MP3s to the music folder and list them in music/playlist.json.';
   box.append(empty); panel.append(box); return;
  }
  const track = tracks[index];
  const now = document.createElement('p'); now.className = 'radio-now';
  now.textContent = (playing ? 'Now playing: ' : 'Ready: ') + track.title + (track.artist ? ' — ' + track.artist : '');
  const row = document.createElement('div'); row.className = 'music-actions';
  const button = (label, data, onClick) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = label; b.dataset[data] = ''; b.onclick = onClick; return b; };
  const playButton = button(playing ? 'Pause' : 'Play', 'radioPlay', toggle);
  playButton.setAttribute('aria-pressed', String(playing));
  row.append(button('Previous', 'radioPrev', prev), playButton, button('Next', 'radioNext', next));
  const volumeLabel = document.createElement('label'); volumeLabel.className = 'radio-volume'; volumeLabel.textContent = 'Volume';
  const slider = document.createElement('input'); slider.type = 'range'; slider.min = '0'; slider.max = '100';
  slider.value = String(Math.round(volume * 100)); slider.dataset.radioVolume = '';
  slider.oninput = () => setVolume(Number(slider.value) / 100);
  volumeLabel.append(slider);
  const list = document.createElement('ol'); list.className = 'radio-tracks';
  tracks.forEach((t, i) => {
   const item = document.createElement('li'), pick = document.createElement('button');
   pick.type = 'button'; pick.dataset.radioTrack = String(i);
   pick.textContent = t.title + (t.artist ? ' — ' + t.artist : '');
   if (i === index) pick.setAttribute('aria-current', 'true');
   pick.onclick = () => play(i);
   item.append(pick); list.append(item);
  });
  box.append(now, row, volumeLabel, list); panel.append(box);
 }
 function mountSettings(container) {
  if (!container) return;
  panels.add(container);
  draw(container);
 }

 addEventListener('pagehide', () => pause());
 globalThis.SessionMusic = Object.freeze({
  ready, mountSettings, play, pause, toggle, next, prev, setVolume,
  tracks: () => tracks.map(t => ({...t})),
  state: () => ({playing, index, volume, track: tracks[index] ? {...tracks[index]} : null}),
 });
})();
