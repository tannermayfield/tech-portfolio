# SessionTV side of "used inside the room"

**Status (2026-11-30):**
- §1 and §2 are built, in `session-tv/public/js/room-embed.js` and
  `session-tv/public/room-embed.css`, plus one `<script>` line in `index.html`.
  - They read the panel's DOM and click its own controls, so no `core/` file changed;
    that avoids colliding with the other session's uncommitted SessionTV work.
  - Tests: `session-tv/tests/room-embed.test.mjs` (jsdom) and `room/tests/e2e/real.spec.js`.
- The public SessionTV is a read-only preview (`preview.js`), so its timer is disabled.
  The state carries `timer.disabled`, and the room marks the timer's keyboard twin
  `aria-disabled`.
- §3 (Apple Music out, MP3 radio in) still waits for the other session's work to be
  committed, because it touches the same files.

## 1. `?embed=room`

- **Keep the normal layout until the room sends `{stv: 1, type: 'enter'}`.** The room
  always loads `?embed=room`. If the handshake fails, or SessionTV answers late, the room
  shows that same page full-window, and it must still be the whole app. Switch to the
  room layout below only on `enter`, which the room sends once, and only when it shows the
  app on the 3D TV.
- In the room layout, draw only what is inside `.crt` (1004.95 × 490.58 CSS px at desktop layout scale 1),
  with SessionTV's own CRT styling: the rounded tube corners, the noise canvas and the
  glass sheen.
- Hide the cabinet, the panel (knob, dial, buttons, timer, speaker) and the page background.
  `html` and `body` must be transparent, because the room places the frame over its 3D glass.
- Leave `color-scheme` at its default. The room sets `color-scheme: normal` on the frame,
  and a mismatch makes the browser paint an opaque backdrop.
- The room sizes the frame to exactly 1004.95 × 490.58 and scales it with CSS, so lay the
  CRT box out at that size, not at the window size.
- Keep every on-screen feature: the guide and settings sheets, the work view, the log and
  the OSD.

## 2. `stv/1` (the room's side is `room/src/stv.js`)

- Accept messages only from `parent`, with `event.origin === location.origin` and
  `data.stv === 1`.
- On `{type: 'hello'}`: answer `{stv: 1, type: 'ready'}` and then a `state` message. Answer
  every hello, because the room says hello again on the frame's `load`.
- Also post `ready` (and a `state`) unprompted as soon as the listener is attached in
  embed mode.
- Attach the listener before `load`. The room gives up 500 ms after the frame's `load`
  if nothing has answered (`LOADED_GRACE_MS`), rather than waiting the full 3 s.
- On `{type: 'enter'}`: switch to the room layout (§1).
- After every `renderDial()`, `renderClock()`, timer edit and sheet open or close, post
  `{stv: 1, type: 'state', state}`, with this shape:

```js
{
  dial: {index: 0 | 1 | 2, active: 'class' | 'skill' | 'project', labels: {class: 'CLASSES', skill: 'SKILLS', project: 'PROJECTS'}},
  menu: boolean,                 // the guide is open (TV.mode === 'guide')
  settings: boolean,             // settings are open
  timer: {text: '--:--', caption: 'Set Timer', blink: [/* cell indexes */], live: boolean, expired: boolean, editing: boolean},
  aria: {knob: "<#knob-main's aria-label>", timer: "<#tv-timer's aria-label>"},
}
```

- Apply commands exactly as the panel's own handlers do:
  - `{type: 'cmd', cmd: 'knob-main', dir: 1 | -1}` → `turnMain(dir)`
  - `cmd: 'menu'` → the `#btn-menu` click handler
  - `cmd: 'settings'` → the `#btn-set` click handler
  - `cmd: 'timer'` → the `#tv-timer` click handler. That starts editing and focuses
    `#timer-in`; the room has already focused the frame, so typing reaches it.
- `blink` holds the cell indexes `drawTimerEdit()` passes to `segSvg`; `text` is the
  string it draws.

## 3. Music: Apple Music out, MP3 TV Radio in

- Remove MusicKit, its developer token, the Apple Music settings and UI, `music.css`,
  and the Apple-specific code and tests in `music.js` and `music.test.mjs`.
- Remove `#song-note` (the plate under the speaker), its CSS (`styles.css`, `tv-3d.css`,
  `tv-finish.css`) and the `song:render` hook. The Blender model no longer has its seat
  (`build_session_tv.py`). Re-render the desktop skin's `tv-cabinet.webp` so the 2D TV
  matches.
- TV Radio plays approved MP3s listed in `session-tv/public/music/playlist.json` as
  `[{title, artist, file}]`, with `file` relative to `music/`.
- When a track starts, show "♪ title — artist" briefly in `#tv-osd`.
- Tanner supplies the files and has the rights to them.

## 4. Done looks like

- `/room/` on desktop: clicking the TV flies in and SessionTV appears on the 3D glass,
  with no full-window switch. The 3D knob, Menu, Settings and timer drive it, and the room
  tests pass against the real SessionTV as well as the stub.
- `/session-tv/` on its own looks and works as today, minus Apple Music and the plate.
