# The Room, Step 1 (Vertical Slice) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployable `/room/` page: a baked 3D room with the SessionTV TV on a stand, look-around camera, menu and skip link, and a click on the TV that flies in and hands off to the full-window SessionTV app.

**Architecture:** A separate Vite + plain Three.js app in `room/`, built into `out/room/` by the portfolio's postbuild, like SessionTV. Blender (Python build script) models the room around the existing SessionTV cabinet, bakes lighting into textures and exports one GLB. Pure logic (state machine, camera math, picking rules, menu) lives in small DOM-free modules tested with `node:test`; the browser behaviour is tested with Playwright against the Vite dev server.

**Tech Stack:** Three.js (GLTFLoader, DRACOLoader, KTX2Loader), Vite, Blender 4.x Cycles bake + glTF exporter, `@gltf-transform/cli` (Draco + KTX2 via KTX-Software `toktx`), `node:test`, `@playwright/test` (Edge channel, as the portfolio already uses).

**Spec:** `docs/superpowers/specs/2026-11-29-3d-room-design.md` (step 1 of §11).

**Prerequisite:** the SessionTV Blender cabinet work (`session-tv/blender/build_session_tv.py`, `session-tv/public/tv-3d/`, `tv-3d.css`) is committed on the branch this plan runs on. The room reuses that model and its coordinate contract. Ask Tanner before the first commit; he has asked to approve commits.

## Global Constraints

- Visitors stand at one spot and drag/swipe to look; no walking (spec §6).
- Always-visible "Skip the room" link to `/` and a menu of **Projects · Data · About · Play**; the menu lists only areas with something to open (spec §6, §5 addendum). In this slice that is Projects only.
- Back button, Esc and browser Back all return from a focused object or open app (spec §6).
- Opening a full-window app keeps a visible way back into the room (spec §6).
- Touch: first tap names the object, second tap opens it (spec §6).
- Reduced motion: cuts instead of camera flights (spec §7).
- No sound plays in this slice; embedded apps stay silent until focused (spec §7).
- Performance: first view interactive ≲ 5 s on broadband, ≲ 10 MB for the first view (spec §7).
- Static hosting only: GitHub Pages, no custom headers, same origin as `/session-tv/` (spec §7).
- Coordinate contract with SessionTV: 1 layout px = 1 mm; TV-local X = (px − 640)/1000, Z = (314 − py)/1000; the TV faces −Y; the desktop SessionTV layout is 1280 × 628 scaled by `min(innerWidth/1280, innerHeight/628)` and centred when `innerWidth > 860` (`session-tv/public/js/display-scale.js`).
- `/room/` carries `<meta name="robots" content="noindex">` until step 8 links it from the portfolio.

## Decisions this plan makes (spec §10 left them to the builder)

- **TV screen before focus:** a still poster of SessionTV's screen (captured from the public demo), not a live page. The live app loads only on click, so nothing heavy or noisy runs in the background and there is no TV-inside-a-TV.
- **Hand-off:** the flight ends at the camera pose where the 3D cabinet covers the same pixels as SessionTV's own desktop skin (rendered from the same model), then the full-window SessionTV iframe fades in over 400 ms. On viewports ≤ 860 px wide SessionTV uses its mobile layout, so the flight ends at a fixed close-up and simply fades.
- **The app overlay** is a full-window same-origin `<iframe>` with a "Back to the room" button and an "Open in a new tab" link (sign-in providers can refuse to run inside frames; the new tab is the escape hatch).
- **URLs:** focusing SessionTV sets `#sessiontv`; loading `/room/#sessiontv` opens the app straight after loading.
- **CSS3DRenderer** is not needed in this slice; it arrives with the wall screen in step 3.

## Review Focus

1. **WebGL missing or context lost:** the visitor sees a short message with links to the portfolio and to `/session-tv/`, never a blank page. → Task 6 e2e `no WebGL shows the fallback links`, `context loss shows the fallback`.
2. **Assets fail or load slowly:** progress shows, a failed GLB shows an error with the skip link, and the skip link works throughout loading. → Task 6 e2e `asset failure shows an error and keeps the skip link`.
3. **Clicking during a flight / double-clicking the TV:** opens the app once; Back mid-flight returns cleanly. → Task 2 reducer tests, Task 8 e2e `double click opens the app once`.
4. **Resizing while focused or while the app is open,** including crossing the 860 px breakpoint: the hand-off pose is recomputed; the overlay stays full-window. → Task 3 `handoffCamera` tests, Task 8 e2e `resize while open keeps the overlay full-window`.
5. **History inside the app:** SessionTV changes `location.hash` inside the iframe (`session-tv/public/js/core/boot-state.js:2`), which adds entries to the shared back stack. The overlay's Back button must always return to the room in one press, and a reload of `/room/#sessiontv` must reopen the app. → Task 8 e2e `Back button returns after navigating inside the app`, `deep link opens the app`.

---

## File Structure

```
room/
  package.json            scripts: dev, build, preview, test, e2e, assets, poster
  vite.config.js          base '/room/', serves ../session-tv/public at /session-tv/
  index.html              shell: canvas host, loader, menu, label, overlay, skip link
  playwright.config.js
  src/
    objects.js            object registry + menuAreas()
    state.js              room state machine (pure reducer)
    look.js               look-around clamp + drag maths
    handoff.js            hand-off camera distance
    flight.js             easing, pose interpolation, durations
    picking.js            tapAction(), labelFor()
    scene.js              renderer, loaders, baked materials, render loop
    ui.js                 loader, menu, label, overlay, history wiring
    main.js               boot: WebGL check → scene → ui
    styles.css
  public/assets/          room.glb (optimized), tv-poster.jpg
  public/draco/ public/basis/   decoder files copied from three
  blender/build_room.py   room + TV + bake + export
  scripts/optimize-assets.mjs   gltf-transform: draco + ktx2
  scripts/copy-decoders.mjs
  scripts/capture-poster.mjs
  tests/*.test.mjs        node:test units + asset checks
  tests/e2e/room.spec.js
scripts/package-room.mjs  (portfolio) builds room and copies dist → out/room
```

---

### Task 1: Room package, dev server and object registry

**Files:**
- Create: `room/package.json`, `room/vite.config.js`, `room/index.html`, `room/src/objects.js`, `room/tests/objects.test.mjs`, `room/.gitignore` (`node_modules`, `dist`, `blender/out`)

**Interfaces:**
- Produces:
  - `OBJECTS: RoomObject[]` where `RoomObject = {id: string, name: string, area: 'projects'|'data'|'about'|'play', interactive: boolean, status?: 'In development', open?: {type: 'app', url: string, title: string}}`
  - `AREAS = [{id:'projects',label:'Projects'},{id:'data',label:'Data'},{id:'about',label:'About'},{id:'play',label:'Play'}]`
  - `menuAreas(objects: RoomObject[]): {id, label, objects: RoomObject[]}[]` (areas in `AREAS` order, each with its interactive objects, areas without any omitted)
  - `getObject(id: string): RoomObject | undefined`

- [ ] **Step 1: Write the failing tests** in `room/tests/objects.test.mjs`:
  - `slice registry has only SessionTV, interactive, opening /session-tv/`: `OBJECTS.length === 1`; `OBJECTS[0]` deep-equals `{id:'sessiontv', name:'SessionTV', area:'projects', interactive:true, open:{type:'app', url:'/session-tv/', title:'SessionTV'}}`.
  - `menu lists only areas with something to open`: `menuAreas(OBJECTS).map(a => a.label)` deep-equals `['Projects']`.
  - `non-interactive objects never reach the menu`: with `[...OBJECTS, {id:'bravos', name:'BravOS', area:'projects', interactive:false, status:'In development'}, {id:'globe', name:'Polybot', area:'about', interactive:false, status:'In development'}]`, the labels are `['Projects']` and Projects' objects are `['sessiontv']`.
  - `area order is fixed`: with interactive objects in `play` and `data`, labels are `['Data','Play']`.
- [ ] **Step 2: Run** `npm test --prefix room` → FAIL (module not found).
- [ ] **Step 3: Implement** `room/package.json` (`"type":"module"`; deps `three`; devDeps `vite`, `@gltf-transform/cli`, `@gltf-transform/core`, `@gltf-transform/extensions`; scripts `dev: vite`, `build: node scripts/copy-decoders.mjs && vite build`, `preview: vite preview --port 4180`, `test: node --test tests/*.test.mjs`, `e2e: playwright test`), `vite.config.js` with `base:'/room/'`, `server.port: 4180`, and a plugin `serveSessionTV()` that mounts `../session-tv/public` at `/session-tv/` for `configureServer` and `configurePreviewServer` (static files, `index.html` for directory requests, correct MIME for `.webp`). `index.html` contains `<meta name="robots" content="noindex">`, `<title>Tanner Mayfield · The Room</title>` and the empty shell elements named in Task 6. Then `objects.js`.
- [ ] **Step 4: Run** `npm install --prefix room && npm test --prefix room` → PASS. Run `npm run dev --prefix room`, open `http://localhost:4180/session-tv/` → the SessionTV demo loads.
- [ ] **Step 5: Commit** `feat(room): scaffold room app and object registry`.

### Task 2: Room state machine

**Files:** Create `room/src/state.js`, `room/tests/state.test.mjs`

**Interfaces:**
- Produces: `initialState = {mode:'loading', focusId:null}`; `reduce(state, event) -> state` (pure, returns the same object for events that don't apply). Modes: `loading | room | flying | focused | app | returning | error`. Events:
  - `{type:'loaded'}`: loading → room
  - `{type:'failed'}`: loading → error
  - `{type:'focus', id}`: room → flying(id)
  - `{type:'arrived'}`: flying → focused; returning → room (focusId null)
  - `{type:'open'}`: focused → app
  - `{type:'back'}`: flying | focused | app → returning (keeps focusId until arrival)

- [ ] **Step 1: Write the failing tests:**
  - `full open and return cycle`: loaded, focus sessiontv, arrived, open → `{mode:'app', focusId:'sessiontv'}`; then back, arrived → `{mode:'room', focusId:null}`.
  - `focus is ignored unless in the room`: from `flying`, `focus` with another id returns the identical object (`assert.equal(next, prev)`); same from `app`, `loading`.
  - `open is ignored unless focused` (covers double click during flight).
  - `back mid-flight returns`: flying + back → returning; + arrived → room.
  - `failure is terminal`: loading + failed → error; every event from error returns the same object.
- [ ] **Step 2: Run** `npm test --prefix room` → FAIL.
- [ ] **Step 3: Implement** `reduce` as a transition table.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(room): room state machine`.

### Task 3: Camera maths (look, hand-off, flight)

**Files:** Create `room/src/look.js`, `room/src/handoff.js`, `room/src/flight.js`, `room/tests/camera.test.mjs`

**Interfaces:**
- Produces:
  - `clampLook({yaw, pitch}, limits) -> {yaw, pitch}`; `limits = {yawMin, yawMax, pitchMin, pitchMax}` in radians.
  - `dragLook(look, dx, dy, limits, sensitivity = 0.005) -> {yaw, pitch}` (drag right turns right: yaw decreases; drag down looks up: pitch increases; result clamped).
  - `handoffCamera({viewW, viewH, fovDeg}) -> {desktop: boolean, distance: number}`: desktop is `viewW > 860`; on desktop, `scale = min(viewW/1280, viewH/628)`, `distance = (viewH * 0.001 / scale) / (2 * tan(fovDeg/2))` metres from the cabinet's front plane (`Y_CAB`, the silhouette the eye checks) along its −Y normal, centred on layout point (640, 314); on mobile, `distance = 1.6` (fixed close-up).
  - `easeInOutCubic(t: number) -> number`; `lerpPose(a, b, t) -> {position:[x,y,z], target:[x,y,z]}` (componentwise, eased by the caller).
  - `FLIGHT_MS = 1400`, `FADE_MS = 400`; `durations({reducedMotion}) -> {flight, fade}` → `{1400, 400}` or `{0, 0}`.
- [ ] **Step 1: Write the failing tests** (values to 1e-4):
  - `handoff at native size`: `{viewW:1280, viewH:628, fovDeg:30}` → desktop true, distance `1.1718`.
  - `handoff is scale-invariant`: `{2560, 1256, 30}` → `1.1718`.
  - `handoff at 1440×900`: → `1.4928` (scale 1.125, visible height 0.8 m).
  - `handoff on narrow screens`: `{860, 900, 30}` → desktop false, distance 1.6; `{861, 900, 30}` → desktop true.
  - `look clamps`: pitch beyond `pitchMax` clamps; yaw beyond `yawMin` clamps.
  - `drag direction`: `dragLook({0,0}, 100, 0, wide)` gives yaw `-0.5`; `dragLook({0,0}, 0, 100, wide)` gives pitch `0.5`.
  - `easing endpoints`: `easeInOutCubic(0)===0`, `(1)===1`, `(0.5)===0.5`.
  - `reduced motion cuts`: `durations({reducedMotion:true})` deep-equals `{flight:0, fade:0}`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(room): look, hand-off and flight maths`.

### Task 4: Blender room, bake and export

**Files:** Create `room/blender/build_room.py`, `room/tests/assets.test.mjs`, `room/scripts/inspect-glb.mjs`

**Interfaces:**
- Consumes: `session-tv/blender/build_session_tv.py` → `build()` (creates the `SessionTV` scene and collection) and its constants (`CAB`, `CRT`, `Y_CAB`).
- Produces `room/blender/out/room.glb` containing exactly these named nodes:
  - `RoomBaked`: joined static room meshes (floor, walls, ceiling, window frame, baseboards, rug, TV stand), material base colour = baked texture `room_bake` (2048²), custom property `baked = true`.
  - `TVBaked`: joined SessionTV cabinet meshes except `TubeGlass` and every `cut_*` helper, baked texture `tv_bake` (2048²), `baked = true`, `object_id = "sessiontv"`.
  - `TVScreen`: the `TubeGlass` mesh with a UV map where the CRT box (68.71, 68.71)–(1073.66, 559.29) maps to 0–1, `object_id = "sessiontv"`, `screen = true`.
  - `Anchor_sessiontv`: empty at the TV-local point (0, `Y_CAB`, 0) (layout point 640, 314 on the cabinet's front plane), rotated so its −Y is the TV's front.
  - `Spawn`: empty at the visitor's eye (height 1.6 m) looking at the TV.
- Room shell (Claude's call, adjust freely): floor 6 × 5 m, ceiling 2.8 m, a window on the wall left of the TV with an emissive daylight plane behind it, walnut-and-cream palette taken from `mat_walnut()`/`mat_cream()`, a low walnut stand 1.5 × 0.5 × 0.45 m centred on the back wall with the SessionTV cabinet standing on it (TV empty at z = 0.45 + 0.308, the cabinet bottom being layout py 622).
- Bake rules (spec §9): Cycles, `DIFFUSE` bake with direct + indirect + colour into a 32-bit float image per group, UVs from Smart UV Project (margin 0.004) into a `Bake` UV map, then saved with the scene's view transform applied (`image.save_render`, view transform Standard) as sRGB PNG. Nothing in this slice rotates.
- Export: glTF binary, only the nodes above, `export_extras = True`, no lights/cameras, `+Y up`.

- [ ] **Step 1: Write the failing tests** in `room/tests/assets.test.mjs`, reading `room/public/assets/room.glb` with `@gltf-transform/core` (`NodeIO` registered with `KHRDracoMeshCompression` and `KHRTextureBasisu` + a draco decoder):
  - `required nodes exist`: node names include `RoomBaked`, `TVBaked`, `TVScreen`, `Anchor_sessiontv`, `Spawn`.
  - `TV parts carry the object id`: `TVBaked` and `TVScreen` extras `object_id === 'sessiontv'`.
  - `screen matches SessionTV's CRT box`: `TVScreen` world bounding box width `1.00495 ± 0.002` m and height `0.49058 ± 0.002` m.
  - `anchor sits at layout (640, 314)`: `TVScreen`'s bounding-box centre minus `Anchor_sessiontv`, in TV-local X and Z, is `(−0.0688 ± 0.002, 0.000 ± 0.002)` (the CRT centre is layout (571.19, 314)).
  - `baked textures are KTX2`: every texture's mime type is `image/ktx2`.
  - `first view fits the budget`: total size of `room/public/assets/*` `≤ 10 * 1024 * 1024` bytes.
- [ ] **Step 2: Run** `npm test --prefix room` → FAIL (no GLB).
- [ ] **Step 3: Implement** `build_room.py` with entry points `build_room()`, `bake_all(out_dir, samples=256)`, `export_glb(path)`; run it in Blender (MCP `execute_blender_code` with `exec(compile(open(P).read(), P, 'exec'), g)`, or `blender -b -P room/blender/build_room.py -- --all`). Use `look` to check the room reads clean and the bake has no black seams before exporting.
- [ ] **Step 4: Continue straight into Task 5.** The tests read the optimized GLB, so they turn green and this work is committed at the end of Task 5.

### Task 5: Asset pipeline (optimize, decoders, poster)

**Files:** Create `room/scripts/optimize-assets.mjs`, `room/scripts/copy-decoders.mjs`, `room/scripts/capture-poster.mjs`; output `room/public/assets/room.glb`, `room/public/assets/tv-poster.jpg`, `room/public/draco/*`, `room/public/basis/*`

**Interfaces:**
- `npm run assets --prefix room`: `blender/out/room.glb` → `public/assets/room.glb` via `gltf-transform` `draco` then `etc1s` (quality 255) for `*_bake` textures. Requires KTX-Software `toktx` on PATH. The script exits with a clear message if it's missing. Optimized assets are committed, so CI never needs Blender or `toktx`.
- `copy-decoders.mjs`: copies `three/examples/jsm/libs/draco/gltf/*` → `public/draco/` and `three/examples/jsm/libs/basis/*` → `public/basis/` (both git-ignored; run before `dev`, `build` and `e2e`).
- `npm run poster --prefix room`: with the dev server running, opens `http://localhost:4180/session-tv/` at viewport 1280 × 628 (deviceScaleFactor 1.5) in Playwright, waits for the demo to render, screenshots the `.crt` element's box → `public/assets/tv-poster.jpg` (quality 85).

- [ ] **Step 1: Run** `npm run assets --prefix room && npm run poster --prefix room`.
- [ ] **Step 2: Run** `npm test --prefix room` → the Task 4 asset tests PASS.
- [ ] **Step 3: Commit** `feat(room): baked room model, asset pipeline and TV poster` (Blender script, scripts, optimized `room.glb`, poster).

### Task 6: Scene, loader and look-around

**Files:** Create `room/src/scene.js`, `room/src/main.js`, `room/src/styles.css`, `room/playwright.config.js`, `room/tests/e2e/room.spec.js`; modify `room/index.html`

**Interfaces:**
- Consumes: `look.js`, `state.js`, `objects.js`.
- Produces:
  - `createScene(canvasHost: HTMLElement, {onProgress(fraction), onContextLost()}) -> Promise<RoomScene>`
  - `RoomScene = {camera, setLook({yaw,pitch}), getLook(), pickables(): Object3D[], objectIdOf(hit): string|null, anchorOf(id): {position, normal}, spawnPose(), screenPoint(id): {x,y}, setPose(pose), resize(), dispose()}`
  - Baked meshes (`userData.baked`) get `MeshBasicMaterial({map})` with `map.colorSpace = SRGBColorSpace`; `TVScreen` gets `MeshBasicMaterial` with `tv-poster.jpg`. Renderer: `outputColorSpace = SRGBColorSpace`, `toneMapping = NoToneMapping`, pixel ratio `min(devicePixelRatio, 2)`, perspective camera fov 50 in the room.
  - DOM ids in `index.html`: `#stage` (canvas host), `#loader` (with `progress#load-progress`), `#load-error`, `#no-webgl`, `a#skip` (text "Skip the room", `href="/"`), `nav#menu`, `#label`, `#app` (overlay: `button#app-back` "Back to the room", `a#app-newtab` "Open in a new tab", `iframe#app-frame`).
  - Test hook: in non-production builds, `window.__room = {state(), screenPoint(id)}`.
- [ ] **Step 1: Write the failing e2e tests** in `room/tests/e2e/room.spec.js` (Playwright config: `webServer` `npm run dev`, port 4180, `channel:'msedge'`, `baseURL:'http://localhost:4180/room/'`):
  - `loads the room and keeps the skip link`: `#skip` is visible before load completes (route `**/room.glb` delayed 1 s) and after; `href` is `/`; `window.__room.state().mode` becomes `'room'`; `#loader` is hidden.
  - `drag looks around`: mouse drag of 200 px to the right changes the camera yaw (read via `__room`) and a further 5000 px drag stops at the yaw limit.
  - `no WebGL shows the fallback links`: `addInitScript` making `HTMLCanvasElement.prototype.getContext` return `null` for `webgl`/`webgl2`; `#no-webgl` is visible with links to `/` and `/session-tv/`.
  - `asset failure shows an error and keeps the skip link`: route `**/room.glb` aborted; `#load-error` visible, `#skip` visible, mode `'error'`.
  - `context loss shows the fallback`: after load, `WEBGL_lose_context.loseContext()` → `#no-webgl` visible.
- [ ] **Step 2: Run** `npm run e2e --prefix room` → FAIL.
- [ ] **Step 3: Implement** `scene.js`, `main.js` (WebGL check → `createScene` → `reduce(…{type:'loaded'|'failed'})`, start at `spawnPose()`; look limits ±70° yaw, −25°…+20° pitch around the spawn direction; pointer drag and one-finger swipe call `dragLook`), `styles.css` (clean, small type, the palette from the spec §3).
- [ ] **Step 4: Run** `npm run e2e --prefix room` → PASS. Check visually with the browser pane at 1440 × 900 and 390 × 844; screenshot both.
- [ ] **Step 5: Commit** `feat(room): baked scene, loader, fallbacks and look-around`.

### Task 7: Picking and labels

**Files:** Create `room/src/picking.js`, `room/tests/picking.test.mjs`; modify `room/src/main.js`, `room/tests/e2e/room.spec.js`

**Interfaces:**
- Produces:
  - `labelFor(obj: RoomObject) -> string`: `obj.name`, or `` `${obj.name} · In development` `` when `!obj.interactive && obj.status`.
  - `tapAction({pointerType: 'mouse'|'pen'|'touch', id: string|null, lastTapId: string|null, interactive: boolean}) -> 'open'|'name'|'clear'|'none'`: no id → `'clear'`; mouse/pen on interactive → `'open'`, on non-interactive → `'none'`; touch: id ≠ lastTapId → `'name'`, id === lastTapId and interactive → `'open'`, else `'name'`.
- [ ] **Step 1: Write the failing unit tests:** each branch of `tapAction` above; `labelFor` for SessionTV (`'SessionTV'`) and an in-development object (`'BravOS · In development'`).
- [ ] **Step 2: Write the failing e2e tests:**
  - `hovering the TV names it`: move the mouse to `__room.screenPoint('sessiontv')` → `#label` visible with text `SessionTV`, cursor `pointer`; moving to empty floor hides it.
  - `touch: first tap names, second opens`: in a `hasTouch` context, tap the TV point → `#label` shows `SessionTV` and mode stays `'room'`; tap again → mode leaves `'room'`.
- [ ] **Step 3: Run** both suites → FAIL. **Step 4: Implement** (raycast `pickables()` on pointer move/up; ignore pointer-up after a drag of > 6 px; dispatch `{type:'focus', id}` on `'open'`).
- [ ] **Step 5: Run** → PASS. **Step 6: Commit** `feat(room): hover labels and tap-to-open`.

### Task 8: Fly in, hand off to SessionTV, and back

**Files:** Create `room/src/ui.js`; modify `room/src/main.js`, `room/tests/e2e/room.spec.js`

**Interfaces:**
- Consumes: `reduce`, `handoffCamera`, `durations`, `easeInOutCubic`, `lerpPose`, `RoomScene.anchorOf/setPose/spawnPose`, `getObject`.
- Produces: `focusPose(anchor, viewport, fovDeg) -> pose`. Position = `anchor.position + anchor.normal * handoffCamera(...).distance`, target = `anchor.position`. During the last 30 % of the flight, ease the camera fov from 50 to 30 and use `fovDeg = 30` for the end pose. That flattens perspective so the end frame matches SessionTV's orthographic skin.
- Behaviour:
  - On `focus`: start loading `iframe#app-frame` (`src = open.url`, `title = open.title`), `history.pushState({room:id}, '', '#'+id)`, fly for `flight` ms.
  - On `arrived` with `open.type === 'app'`: dispatch `open`, fade `#app` in over `fade` ms. `#app-newtab` gets `href = open.url`, `target=_blank`, `rel=noopener`. Keyboard focus moves to `#app-back`.
  - Back (button, Esc, or `popstate` with no `room` state): hide `#app` at once, fly back to the spawn pose and dispatch `arrived`. The button calls `history.back()` only when the current entry is the one the room pushed, otherwise it replaces the URL with `#`. Keyboard focus returns to the menu.
  - On resize while focused or open, recompute `focusPose`.
  - On load with `location.hash === '#sessiontv'`: focus with flight 0 and open.
- [ ] **Step 1: Write the failing e2e tests:**
  - `clicking the TV opens SessionTV full-window`: click `screenPoint('sessiontv')`. Within 2500 ms: `#app` visible, its box equals the viewport, `#app-frame` `src` ends with `/session-tv/`, `title` is `SessionTV`, URL hash `#sessiontv`, `document.activeElement` is `#app-back`.
  - `Back button returns to the room`: `#app` hidden, hash empty, mode becomes `'room'`.
  - `Esc and browser Back return`: one test each.
  - `Back button returns after navigating inside the app`: inside the frame, set `location.hash = 'log'` twice. Click `#app-back` once and mode reaches `'room'` with `#app` hidden.
  - `double click opens the app once`: `dblclick` on the TV → exactly one `#sessiontv` history entry (`history.length` grows by 1), mode `'app'`.
  - `deep link opens the app`: `goto('#sessiontv')` → `#app` visible after load; reload keeps it open.
  - `reduced motion opens within a second`: `emulateMedia({reducedMotion:'reduce'})`, click → `#app` visible within 1000 ms.
  - `resize while open keeps the overlay full-window`: open at 1440 × 900, resize to 390 × 844 and back. `#app` box equals the viewport each time.
  - `hand-off lines up with SessionTV's skin` (desktop 1440 × 900): at the end of the flight, before the fade, project the `TVBaked` bounding box corners with `__room`. They are within 6 px of SessionTV's `.tv-body` rect, measured in the frame after load.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `ui.js` and the wiring. **Step 4: Run** → PASS.
- [ ] **Step 5: Verify by eye** in the browser pane at 1440 × 900: the fade from the 3D TV into the SessionTV page shows no visible jump. Screenshot the frames just before and after the fade.
- [ ] **Step 6: Commit** `feat(room): fly to the TV and hand off to SessionTV`.

### Task 9: Menu and keyboard access

**Files:** Modify `room/src/ui.js`, `room/src/styles.css`, `room/tests/e2e/room.spec.js`

**Interfaces:** Consumes `menuAreas(OBJECTS)`. Produces a `nav#menu` with one disclosure button per area (`aria-expanded`). Each one lists its objects as buttons (`data-object-id`). Choosing one dispatches `focus` exactly as a click on the object would.
- [ ] **Step 1: Write the failing e2e tests:**
  - `menu shows only Projects`: `#menu` buttons at the top level read exactly `['Projects']`.
  - `two clicks reach SessionTV from the menu`: click Projects, then SessionTV, and `#app` becomes visible.
  - `keyboard reaches everything`: from a fresh load, Tab focuses `#skip` first and the Projects button next. Enter, Tab and Enter open SessionTV, and Esc returns focus to the Projects button.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(room): area menu with keyboard access`.

### Task 10: Ship with the portfolio build

**Files:** Create `scripts/package-room.mjs`; modify `package.json` (root) `postbuild` and `.github/workflows/deploy.yml`

**Interfaces:**
- `package-room.mjs` runs `npm run build --prefix room`, copies `room/dist/` to `out/room/` and fails if `out/room/index.html` or `out/room/assets/room.glb` is missing.
- Root `postbuild`: `node scripts/package-session-tv.mjs && node scripts/package-room.mjs`.
- `deploy.yml` adds `npm ci --prefix room` and `npm test --prefix room` after the SessionTV steps.
- [ ] **Step 1: Run** `npm run build` (root), then `npm run preview` (root) and open `http://localhost:3000/room/`. The room loads, the TV opens `/session-tv/`, and `http://localhost:3000/` is unchanged.
- [ ] **Step 2: Run** `npm run typecheck`, `npx playwright test` (root, existing 5 tests), `npm test --prefix room` and `npm run e2e --prefix room`. All pass.
- [ ] **Step 3: Commit** `build: ship the room at /room/ with the portfolio`.
