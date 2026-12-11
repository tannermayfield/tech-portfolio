# In-room SessionTV (room side) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After flying in, SessionTV is used on the 3D TV itself. The live screen sits on the glass, and the 3D knob, Menu and Settings buttons, dial and timer work and move. If SessionTV doesn't answer the `stv/1` handshake, the room falls back to today's full-window hand-off.

**Architecture:**
- The TV's controls leave the cabinet bake and become separate, pivoted glTF nodes with small bakes of their own.
- The dial and timer faces are canvas textures drawn from state that SessionTV posts.
- `#app-frame` loads `/session-tv/?embed=room` when the flight starts.
- When SessionTV answers `hello` within 3 s of the click, the frame is placed over the 3D screen with a plain CSS translate and scale. The end pose is straight-on, so this is exact. The room keeps drawing.
- Otherwise the same frame goes full-window, exactly as today.

**Tech Stack:** Three.js r187, Vite, Blender 5.3 (MCP), node:test, Playwright (Edge, SwiftShader).

**Spec:** `docs/superpowers/specs/2026-11-29-3d-room-design.md` §12 (with the planning refinements recorded there).

## Global Constraints

- Room work only. No file under `session-tv/public/` changes in this plan; the SessionTV side waits for the other session's commit (§12 Sequencing).
- The protocol is versioned `stv/1`, sent with `postMessage` between same-origin windows; both ends check `event.origin === location.origin`.
- Handshake: in-room mode only if SessionTV answers `hello` with `{stv: 1, type: 'ready'}` within 3000 ms of the click. Otherwise, full-window.
- Phones (≤ 860 px wide) always use the full-window hand-off.
- The control behaviour copies SessionTV desktop exactly:
  - Knob: click = next, right-click or Shift-click = previous, wheel = turn, with a 350 ms wheel lock.
  - Dial disc and knob: rotate `index × 120°` the short way forward, easing `cubic-bezier(.3,1.25,.5,1)` over 600 ms, with no easing under reduced motion.
- The TV power rules (power.js) are unchanged. The TV is held on in every mode except `room`.
- The end pose is unchanged (`handoffCamera`), so the full-window fallback still lines up with the skin.
- Performance budget: the whole room download stays at or under 10 MB (assets test).

## Review Focus

1. SessionTV never answers (today's SessionTV): the full-window opens no later than 3 s after the click, with no frame reload. Pinned in Task 5.
2. SessionTV answers after the 3 s timeout: the answer is ignored, and the full-window stays. Pinned in Task 3.
3. Messages from another origin, or with the wrong version: ignored. Pinned in Task 3.
4. A resize while in-room: the frame stays exactly on the 3D screen. Pinned in Task 5.
5. Leaving mid-timer-edit (Back or Esc): the room returns, and no keystrokes go into the hidden frame afterwards. The frame is replaced on close, as today. Pinned in Task 5.

---

### Task 1: Split the controls out of the TV model, drop the plate, re-bake

**Files:**
- Modify: `room/blender/build_room.py` (add_tv, bake_all, export), `session-tv/blender/build_session_tv.py` (plate removal, already edited)
- Test: `room/tests/assets.test.mjs`
- Output: `room/public/assets/room.glb`

**Interfaces:**
- Produces these glTF nodes, each with `extras.control` and its origin at the control's pivot on the TV axis. The TV faces +Z in glTF, so rotation is about local Z.
  - `Ctl_Knob`: the joined Knob_* parts. Extras: `{control: 'knob-main', object_id: 'sessiontv'}`.
  - `Ctl_Menu`: the joined Button_0 Body and Cap. Extras: `{control: 'menu', object_id: 'sessiontv'}`.
  - `Ctl_Settings`: the same for Button_1. Extras: `{control: 'settings', object_id: 'sessiontv'}`.
  - `Ctl_Timer`: a flat plane 0.5 mm in front of TimerGlass, covering `TIMER`, UV 0..1. Extras: `{control: 'timer', display: 'timer', object_id: 'sessiontv'}`.
  - `Ctl_Dial`: a disc plane behind a new arc-shaped glass window. Extras: `{display: 'dial'}`.
    - The window's shape and size come from SessionTV's `.dial2-clip` path (152 px viewBox, scaled to the measured `.dial2` box), centred on the dial's measured centre.
    - Measure that centre and size from the running SessionTV (`getBoundingClientRect` at rotate 0, desktop 1280×628), the same way the existing constants were measured.
    - Its pivot is the dial centre.
  - `Disp_Labels`: a plane under the buttons for the printed "Menu" and "Settings" captions. Extras: `{display: 'labels'}`.
- `TVBaked` no longer contains the knob or button parts. They are baked in place (wells keep their contact shadows) into their own textures: `Ctl_Knob` at 512², `Ctl_Menu` and `Ctl_Settings` at 128² each.
- The SongSeat and its cut are gone.

- [ ] **Step 1: Write the failing assets test** `controls are separate pivoted nodes`:
  - each `Ctl_*` node exists with the extras listed above;
  - `Ctl_Knob`'s translation, mapped back to layout px with x = 640 + 1000·(X − tvX) and y = 314 − 1000·(Y − tvY), equals `KNOB_C` (1168.06, 181.46) within 0.5 px;
  - `Ctl_Menu` and `Ctl_Settings` land on `BTN_CS` within 0.5 px;
  - `TVBaked` has no vertices within `KNOB_R − 2` px of `KNOB_C` in front of `Y_FACE`;
  - the total size is ≤ 10 MB.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL, because there is no `Ctl_Knob` node.
- [ ] **Step 3:** Implement it in `build_room.py`:
  - `add_controls()` reads the parts from the TV collection, joins them per control, sets the origin to the pivot, and adds the timer, dial and labels planes plus the dial glass window (glass material from `stv["mat_glass"]`, baked into TVBaked).
  - `bake_all` bakes each control separately.
  - `export_glb` includes the `Ctl_*` and `Disp_*` nodes.
- [ ] **Step 4:** Rebuild, bake (about 10 min, it outlives the MCP call, so wait for `DONE.txt`), export, then run `npm run assets` and `npm test`. Expected: PASS. Check the visitor's-eye render in Blender: no plate, the dial window is visible, and the knob and buttons sit in their wells.
- [ ] **Step 5:** Commit `feat(room): TV controls as separate pivoted parts; no radio plate`. Include `build_session_tv.py`'s plate removal.

### Task 2: Panel maths and drawing (pure)

**Files:**
- Create: `room/src/panel.js`
- Test: `room/tests/panel.test.mjs`

**Interfaces:**
- Produces:
  - `KNOB_EASE = [.3, 1.25, .5, 1]` and `KNOB_MS = 600`.
  - `nextAngle(prevDeg: number, index: 0|1|2) -> number`: the same short-forward rule as SessionTV (`prev + (((want − prev) % 360) + 360) % 360`, where `want = index × 120`).
  - `cubicBezier(x1, y1, x2, y2) -> (t) => number`.
  - `segmentsFor(text: string) -> string[]`, one string of lit segments per character. It uses SessionTV's `DIG` table and keeps `:` as `':'`.
  - `drawTimer(ctx, {text, caption, blink, live, expired, editing}, w, h)` draws SessionTV's `SEGS` paths with on/off colours, the blink cells and the caption.
  - `drawDial(ctx, {labels, active}, size)` draws the face gradient, ticks and arc labels from SessionTV's dial SVG.
  - `drawLabels(ctx, w, h)` draws "Menu" and "Settings".
  - `SEGS` and `DIG` are copied verbatim from `session-tv/public/js/core/tv-controls.js:186-187`, with a comment naming the source.

- [ ] **Step 1:** Write the failing tests:
  - `nextAngle(0, 1) === 120`
  - `nextAngle(240, 0) === 360`
  - `nextAngle(360, 2) === 600`
  - `segmentsFor('12:05')` deep-equals `['bc', 'abged', ':', 'abcdef', 'afgcd']`
  - `segmentsFor('--:--')[0] === 'g'`
  - `cubicBezier(...KNOB_EASE)(0) === 0` and `(1) === 1`, and its maximum over [0,1] is > 1 (the spring overshoot)
- [ ] **Step 2:** Run `npm test`. Expected: FAIL, because the module is missing.
- [ ] **Step 3:** Implement `panel.js`. The drawing functions take a 2D context, so the browser tests cover them.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(room): panel maths and drawing for the 3D TV controls`.

### Task 3: The `stv/1` client (pure, with a fake window)

**Files:**
- Create: `room/src/stv.js`
- Test: `room/tests/stv.test.mjs`

**Interfaces:**
- Produces:
  - `STV_VERSION = 1` and `HANDSHAKE_MS = 3000`.
  - `command(control: 'knob-main'|'menu'|'settings'|'timer', dir?: 1|-1) -> {stv: 1, type: 'cmd', cmd, dir?}`
  - `readMessage(event, origin) -> {type: 'ready'} | {type: 'state', state} | null`. It returns null for a wrong origin, a wrong version or an unknown type. A state message is only accepted with a `dial.index` in 0..2 and a string `timer.text`.
  - `connect(frameWindow, {origin, onState, now = () => performance.now(), setTimer = setTimeout, clearTimer = clearTimeout, listen = fn => addEventListener('message', fn), unlisten}) -> {ready: Promise<boolean>, send(cmd), close()}`.
    - It posts `{stv: 1, type: 'hello'}` when made, and again on each frame `load` the caller signals (`retry()`).
    - `ready` resolves true on the first valid `ready`, or false at `HANDSHAKE_MS`.
    - `send` is a no-op unless ready.
    - After `close`, or once the handshake has failed, later messages are ignored.
- State shape (the contract the SessionTV side must post):
  `{dial: {index, active: 'class'|'skill'|'project', labels: {class, skill, project}}, menu: bool, settings: bool, timer: {text, caption, blink: number[], live, expired, editing}, aria: {knob, timer}}`.

- [ ] **Step 1:** Write the failing tests:
  - `ready` resolves true when a valid `ready` arrives at 1000 ms;
  - it resolves false at 3000 ms with no answer;
  - a `ready` at 3001 ms is ignored, and `send` stays a no-op;
  - a wrong origin or `stv: 2` is ignored;
  - `onState` receives a valid state, and does not receive one with `dial.index: 5`;
  - `send(command('knob-main', -1))` posts `{stv: 1, type: 'cmd', cmd: 'knob-main', dir: -1}` with `targetOrigin` set to the origin.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `stv.js`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(room): stv/1 client with a 3 s handshake`.

### Task 4: 3D controls in the scene

**Files:**
- Modify: `room/src/scene.js`
- Create: `room/src/controls3d.js`

**Interfaces:**
- Consumes: Task 1's nodes, and Task 2's `nextAngle`, `cubicBezier`, `drawTimer`, `drawDial` and `drawLabels`.
- Produces:
  - `createScene` gains `controls()` (the `Ctl_*` meshes, for raycasting) and `controlOf(hit) -> control | null`.
  - `createControls(room, {reducedMotion}) -> {applyState(state), press(control), tick(now)}`:
    - knob and dial angles animate per `KNOB_EASE`/`KNOB_MS`;
    - Menu/Settings move in 2 mm while `state.menu` or `state.settings` is true, or for 120 ms after a press, and darken to 80% brightness while pressed (SessionTV's `brightness(.8)`);
    - the timer, dial and labels canvases redraw only when their input changes.
- Before any state arrives, the controls show the defaults: dial index 0 and timer `--:--` "Set Timer".

- [ ] **Step 1:** Write the failing Playwright test in `tests/e2e/controls.spec.js`: `controls render at their defaults`. Through a dev hook `__room.controls()`, which returns `{knobDeg, dialDeg, menuDepth, timerText}`, expect `{0, 0, 0, '--:--'}` after load.
- [ ] **Step 2:** Run `npx playwright test tests/e2e/controls.spec.js`. Expected: FAIL.
- [ ] **Step 3:** Implement `controls3d.js` and wire it from `main.js` through `room.onFrame`.
- [ ] **Step 4:** Rerun. Expected: PASS.
- [ ] **Step 5:** Commit `feat(room): live 3D knob, dial, buttons and timer on the TV`.

### Task 5: In-room flow, fallback, input mapping and keyboard mirror

**Files:**
- Modify: `room/src/ui.js`, `room/src/main.js`, `room/index.html`, `room/src/styles.css`, `room/vite.config.js`
- Create: `room/tests/fixtures/stv-stub.html`, a dev-only page that speaks `stv/1`: it keeps a dial index, menu/settings flags and timer state, applies commands, and posts state. A `?silent` variant never answers, and `?late` answers at 3500 ms.
- Test: `room/tests/e2e/inroom.spec.js`, plus updates to `handoff.spec.js`

**Interfaces:**
- Consumes: Task 3's `connect` and `command`, and Task 4's `createControls`, `controls()` and `controlOf`.
- Produces:
  - **Opening the app:**
    - In dev only, `?stv=stub|silent|late` points `#app-frame` at `/__stv-stub/?mode`. The Vite middleware serves the stub in dev and preview, never in the build output.
    - On focus, `#app-frame` gets `src = '/session-tv/?embed=room'` (or the stub) and is hidden. `connect` starts at the click.
  - **On arrival, when ready is true** (desktop only):
    - `#app` gets class `in-room`. Its background is transparent.
    - `#app-frame` is 1004.95 × 490.58 CSS px, `transform-origin: 0 0`, translated and scaled onto `room.projectBox('TVScreen')`. This is recomputed on resize and while the camera moves.
    - Rendering is not paused, and the Back and new-tab chips stay.
  - **On arrival, when ready is false** (or on phones): today's full-window path, unchanged.
  - **Input while in-room:**
    - A pointer on `controls()` maps: left click → `knob-main +1` (Shift: −1), right-click → `knob-main −1` (no context menu), wheel → ±1 with a 350 ms lock, Menu/Settings/Timer click → that command.
    - For the timer, the frame is focused first (`frame.contentWindow.focus()`) so SessionTV's timer input gets the typing.
    - Hovering a control shows a pointer cursor.
  - **Keyboard mirror:** visually hidden buttons in `#app`: `#mirror-knob` (arrows ±1, Enter/Space +1, labelled from `state.aria.knob`), `#mirror-menu`, `#mirror-settings`, and `#mirror-timer` (labelled from `state.aria.timer`).

- [ ] **Step 1:** Write the failing tests:
  - `with a SessionTV that answers, the app opens on the TV, not full-window`: with `?stv=stub`, after clicking the TV, `#app` has class `in-room`. The `#app-frame` box is within 3 px of `projectBox('TVScreen')` on every side, and `__room.frames()` keeps increasing.
  - `the 3D knob turns the channel`: click `Ctl_Knob`'s screen point. The stub's state index becomes 1, and `__room.controls().knobDeg` polls to 120. A right-click returns it to 0 (back to 360, the short way forward).
  - `Menu lights and stays in while the guide is open`: click Menu, and `menuDepth` polls to 0.002. Click it again, and it returns to 0.
  - `keyboard mirror`: Tab to `#mirror-knob`, press ArrowRight, and the stub index becomes 1.
  - `a silent SessionTV falls back to full-window within 3 s of the click`: with `?stv=silent`, the `#app` box equals the viewport by 3.5 s after the click, `in-room` is absent, and the frame `src` is unchanged (no reload).
  - `a late answer is ignored`: with `?stv=late`, the view goes full-window and stays full-window at 5 s.
  - `resize while in-room keeps the frame on the screen`: resize to 1600×900, and the gap is ≤ 3 px.
  - `leaving mid-timer-edit drops the frame`: click Timer, then press Back. The room returns, `#app-frame` has no `src`, and typing "430" changes nothing.
  - `phones keep full-window even when SessionTV answers`: at 390×844 with `?stv=stub`, `#app` equals the viewport.
  - Existing `handoff.spec.js` tests keep running against the default (real `/session-tv/`, which never answers), so they now exercise the fallback. Raise their `APP_TIMEOUT` waits to cover the 3 s handshake.
- [ ] **Step 2:** Run `npx playwright test tests/e2e/inroom.spec.js`. Expected: FAIL.
- [ ] **Step 3:** Implement the changes in `ui.js` (flow modes, frame placement, fallback), `main.js` (pointer mapping on `controls()` while `state.mode === 'app'` and in-room), `index.html` and `styles.css` (mirror buttons, `.in-room`), `vite.config.js` (stub route), and the stub page.
- [ ] **Step 4:** Run `npm test` and `npx playwright test`. Expected: everything passes.
- [ ] **Step 5:** Commit `feat(room): use SessionTV on the 3D TV when it speaks stv/1, else full-window`.

### Task 6: Spec and hand-over notes for the SessionTV side

**Files:**
- Modify: `docs/superpowers/specs/2026-11-29-3d-room-design.md` §12
- Create: `docs/superpowers/plans/2026-11-29-sessiontv-embed-room.md` (a short list, not a plan yet: `?embed=room` hides everything outside `.crt`; post `ready` on `hello`; post the Task 3 state shape after every `renderDial`/`renderClock`/sheet change; apply `cmd`; remove Apple Music and `#song-note`; MP3 TV Radio from `music/playlist.json`)

- [ ] **Step 1:** Write both. The state shape is copied from Task 3's Interfaces block.
- [ ] **Step 2:** Commit `docs(room): stv/1 contract for the SessionTV side`.
