# The Room: a 3D portfolio — design

Status: draft for Tanner's approval · 2026-11-29 (updated after the builder check)

## 1. Intent

A real-time 3D room, modelled in Blender and shown in the browser, that holds Tanner's
projects as physical objects and a few personal and playful corners. It fills the
existing "Fun Portfolio" slot on tannermayfield.dev (`profile.links.funPortfolio` in
`data/profile.ts`, currently `null`; the `#fun` section in `components/FunPortfolio.tsx`
is currently `hidden`).

**Who it is for:** recruiters and hiring managers.
**What they should leave with:** "this person can build." The room itself is the proof:
it must feel clean, organized and professional, and also fun enough that any visitor
finds plenty to do.

## 2. Goals, non-goals, anti-goals

Goals
- Every project object opens the real thing (a live app, a real dashboard, real queries),
  not a picture of it, wherever the real thing exists.
- A first-time visitor can reach any project in two clicks or less, without learning controls.
- Looks like a Blender render; runs smoothly on a mid-range laptop and a recent phone.
- Built piece by piece: each piece ships on its own and the room is presentable after each.

Non-goals
- Free walking (WASD / first-person movement).
- Multiplayer or presence.
- Replacing the main portfolio. The main site stays the fast, scannable résumé view.

Anti-goals (failure even if it technically works)
- A recruiter gets stuck, lost, or waits through animations to see work.
- Placeholder or empty objects that make the work look unfinished.
- Anything unmoderated from the public appearing on a recruiter-facing page.
- Copyrighted music or official team logos hosted on the site.
- The room breaking or slowing the main portfolio.

## 3. Look

A **present-day room styled as Tanner's own space, furnished with collected vintage
pieces** (Tanner's choice). One palette ties it together: the walnut and cream of the
SessionTV cabinet already modelled in `session-tv/blender/build_session_tv.py` carry
through furniture, radio and rack trim. Modern items (desk, BravOS computer, server rack)
sit comfortably next to vintage ones (TV, radio, arcade cabinet, projector).

## 4. Contents

| Area | Object | What happens on click |
|---|---|---|
| Project | Vintage TV | Camera flies in; SessionTV becomes the full-window app, as it is today |
| Project | Modern computer on the desk | **At launch: not clickable** (BravOS isn't deployable yet). Later: camera flies to the monitor; BravOS on the screen |
| Project | Globe | **At launch: not clickable** (Polybot needs more work). Later: camera flies in; click a country → transition load animation → Polybot demo screen |
| Data | Server rack + tape projector + wall screen | See §5 |
| About | Projector on its own | Videos and slideshows of Tanner's life, on the same wall screen |
| About | Wall banners: Atlanta Braves, Utah Jazz, BYU Cougars | Decoration; team colors and name lettering, no official logos |
| About | Vintage radio | Plays Tanner's favorite songs / background music |
| About | Piano, drums, guitar | Each plays a recording of Tanner playing that instrument |
| Fun | Retro arcade cabinet | A playable, original arcade game |
| Fun | Pin board | Visitors leave sticky-note messages (moderated, see §7) |

## 5. The data rack (centerpiece)

A server rack whose drawers are labeled with project names.

- **Top section: data pipeline projects** (Airline Intelligence first; room for more).
- **Bottom section: application databases** of the app projects (SessionTV, BravOS,
  Polybot, …). App projects therefore appear twice in the room: product side (their object)
  and data side (their drawer). This is intentional.
- Click a drawer → it slides out → its tape cartridge moves into a VHS-style tape projector →
  the projector starts → the drawer's content is projected onto a blank white screen on the wall.
- **Short and skippable:** about 2–3 s from click to readable content; a second click skips
  to the end state.
- **The projected content is a real web page** (crisp ERD, copyable SQL, clickable charts),
  with the beam, dust and flicker drawn as 3D effects over it. Every drawer's page has the
  same sections, in this order:
  1. ERD
  2. Dashboards, each beside the query that produces it
  3. Pipeline diagram (sources → transforms → storage → output) and other data notes
- **A drawer exists only when its content is real.** No empty or placeholder drawers.
- **At launch no drawer content exists yet** (ERDs and the airline pipeline are Tanner's
  next work after the room). The rack, tape projector and wall screen are built and in the
  room, but the rack has no labeled or clickable drawers until the first content is ready.
  Adding a drawer later is adding its content page plus one config entry; no re-modelling.

### Objects that are in the room but not yet interactive (Claude's call)

BravOS's computer, the Polybot globe and the data rack sit in the room as finished-looking
objects. They are not clickable and get no "coming soon" badge. On hover they show the
project name and a small "In development" note, so a visitor knows what they are without
the room looking unfinished. The menu lists only areas that have something to open.

## 6. Navigation

- The visitor stands at one spot and drags (or swipes) to look around. No walking.
- Clicking an object flies the camera to it. Back button / Esc / swipe-back returns.
- Always-visible small menu: **Projects · Data · About · Play**, jumping straight to each area.
- Always-visible **"Skip the room"** link to the main portfolio.
- Hover (desktop) shows the object's name; on touch, the first tap names and the second opens.
- Opening a full-window app (SessionTV, BravOS, Polybot) keeps a visible way back into the room.

## 7. Constraints

- **Hosting:** the portfolio is a Next.js static export (`output: "export"`) deployed to
  GitHub Pages at tannermayfield.dev (`public/CNAME`). Static files only; no custom
  response headers. The room ships the same way SessionTV does: built separately and
  copied into `out/` by a postbuild step (see `scripts/package-session-tv.mjs`).
- **Same origin:** SessionTV is served at `/session-tv/` on the same domain, so it can be
  embedded in the room without cross-origin limits.
- **Pin board:** notes are stored in Supabase (already used by SessionTV) and **held for
  Tanner's approval** before anyone sees them. Rate-limited; plain text only; length-capped.
- **Music:** no commercial tracks hosted on the site. The radio uses Apple Music or
  Spotify embeds for favorite songs, and royalty-free tracks for looping background music.
  Tanner's own instrument recordings are hosted directly.
- **Team banners:** team colors and period-style lettering, not the official logos.
- **Sound:** nothing plays until the visitor's first click (browser autoplay rules), and a
  visible mute control is always present. Embedded apps stay silent until focused.
- **Arcade game:** an original game, not a recreation of an existing one.
- **Performance budget (builder may tune):** graphics quality comes before download size
  (owner's call, 2026-12-14): a longer first load is fine, especially for sharper night
  lighting, but once loaded the room must not slow a visitor's computer, so memory on the
  graphics card is capped (assets test) and every bake stays GPU-compressed. Later areas
  load in the background or on demand.
- **Accessibility:** the menu and skip link are keyboard reachable; reduced-motion users
  get cuts instead of camera flights; every interactive object has a text label.

## 8. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Plain Three.js + Blender-baked lighting, as its own static app at `/room/` | Best look and phone performance; fully Tanner's own code; isolated from the main site. Moving furniture means a re-bake in Blender; a bit more hand-written setup. | **Chosen by Tanner** |
| B | React Three Fiber inside the Next.js portfolio | One codebase and React patterns, but adds a large 3D framework to the fast static site, more friction with this Next.js version, and a room bug could affect the main site. | Not chosen |
| C | Live (unbaked) lighting | Instant iteration, but flatter look and slow soft shadows on phones. | Not chosen as the base; used selectively (below) |
| — | No-code tools (e.g. Spline) | Fast, but shows nothing about Tanner's ability to build. | Ruled out |

This is the approach used by the three reference sites Tanner pointed to
(henryheffernan.com, jesse-zhou.com, joanramosrefusta.com): Three.js, low-poly GLB models,
lighting baked into a few large textures, and real web pages placed on in-room screens.

## 9. How it is built (decided)

- **Blender** holds the source of truth for the room and every object, as a Python build
  script plus a `.blend`, like `session-tv/blender/build_session_tv.py`.
- **Lighting is baked** into a small number of textures. Rules for anything that moves:
  - Static things: in the room bake.
  - Things that rotate in place (spinning chair, globe, knob): baked on their own under
    even, direction-free light, left out of the floor bake, and given a soft round contact
    shadow that looks the same from every angle.
  - Things that light up or change (projector beam, arcade screen, lamps): a few live lights
    or emissive materials over the bake.
- **Exported compressed**: GLB with Draco geometry, KTX2 textures.
- **Three.js in the browser** loads the room, handles picking and camera flights, and places
  real web pages on in-room screens with Three.js's CSS3DRenderer (an HTML element
  positioned in 3D to match the WebGL camera; the WebGL screen mesh lets it show through).
- **SessionTV hand-off:** the 3D TV reuses the existing SessionTV cabinet model. The
  SessionTV desktop skin (`session-tv/public/tv-3d/`, `tv-3d.css`) was rendered from that
  same model with orthographic cameras matched to the app's fixed 1280×628 desktop
  layout, so the zoom can end on a camera view that lines up with the 2D app and cross-fade
  into it with no visible jump.

### Calls made during the builder check (Claude's, Tanner may override)

- **3D assets:** the project objects (TV, computer, globe, rack, tape projector, wall
  screen) and the room shell are modelled in our own Blender build scripts. Incidental
  props (furniture, instruments, plants, books) may come from CC0 libraries such as Poly
  Haven, restyled to the palette and credited on an in-room credits card.
- **Pin board backend:** a separate Supabase project, not SessionTV's live one, so public
  inserts can never put the SessionTV app or its data at risk. Inserts go through row-level
  security that only allows inserting a pending note; rate limiting is enforced in the
  database, not the browser.
- **Data drawer pages at runtime:** static pages. Each query is shown as text next to its
  result, which is captured once from the real database and drawn with a small JS chart
  library. Where a small sample can be shipped, a "run it yourself" box runs the query in
  the browser with SQL.js (already used by SessionTV). No live connection to a hosted
  database, and no Tableau dependency.

## 10. Left to the builder

- Room layout and where each object sits (keep the four menu areas visually grouped).
- Build tooling for `/room/` (e.g. Vite) and the postbuild copy step.
- Camera paths, easing and timings within the limits above.
- How the TV screen looks before the visitor focuses it (static poster vs. live, muted,
  non-interactive view), and whether SessionTV needs a "screen only" embed mode so the
  in-room screen doesn't show a TV inside a TV.
- Loading screen design, texture resolutions per device, mobile fallbacks.
- Pin-board moderation tooling (the Supabase dashboard is acceptable to start).
- Exact rack, projector and tape-cartridge designs.

## 11. Build order (piece by piece)

Each step ends with something presentable and deployable.

1. **Vertical slice:** room shell, baked lighting pipeline, loader, camera + menu + skip
   link, and the SessionTV TV with its full-window hand-off.
2. Desk + modern computer (BravOS), not interactive yet.
3. Projector and wall screen with the life slideshow / videos (the projector's first job).
4. Server rack and the drawer → tape → projector mechanism, built and tested with a
   development-only sample drawer; ships with no public drawers.
5. Globe (Polybot), not interactive yet.
6. Radio, banners, piano / drums / guitar.
7. Arcade cabinet and game; pin board.
8. Polish: sound design, mobile pass, performance pass; set `profile.links.funPortfolio`
   and un-hide the `#fun` section on the main site.

## 12. Revision: SessionTV is used inside the room (2026-11-29)

Replaces the full-window hand-off from §4 and §9 for desktop. Tanner's words: after
flying in, "it should not switch to the browser view of sessiontv. Using sessiontv from
inside this 3D room should make you use it from that zoomed in view", and the Blender
knobs and buttons must have "all the functionality of sessiontv" and "look just as good".

### What the visitor gets

- The room never goes away. Clicking the TV turns it on (§ TV power below) and the camera
  flies in to a straight-on view with the whole set in frame. The screen is live SessionTV;
  the knobs, Menu and Settings buttons, timer and channel-name window are parts of the 3D
  set that work exactly as SessionTV's own controls do.
- Controls behave as in SessionTV today:
  - Channel knob and sub-channel knob: click for next, right-click or Shift-click for
    previous, scroll to turn. They rotate to the new position, with the dial disc
    (CLASSES / SKILLS / PROJECTS) turning behind its glass.
  - Menu and Settings: press in when clicked and stay lit while their sheet is open.
  - Timer: shows SessionTV's 7-segment countdown. Clicking it starts editing, which
    SessionTV shows on screen.
  - Channel name: shows the current sub-channel.
- Keyboard and screen readers: an invisible row of real buttons mirrors the 3D controls
  (same names as SessionTV's aria-labels, arrow keys turn knobs), so nothing is mouse-only.
- "← Back to the room" and "Open in a new tab" stay. Leaving flies back. The TV stays on,
  then the usual 2 s rule turns it off.
- Phones (≤ 860 px wide): unchanged full-window hand-off, because at that width the 3D
  knobs would be about 20 px across. *(Claude's call.)*

### TV power (built)

Off until the cursor rests on it for 0.75 s; off again 2 s after the cursor leaves, if it
was turned on by hovering. CRT animations: on = dot → line → raster opens → picture warms
up; off = raster squeezes to a bright line → dot → fades. Held on while flying in and in use.

### How it is built

- **Screen:** an iframe of `/session-tv/?embed=room`, placed on the TV's screen plane with
  CSS3DRenderer and drawn over the canvas, shown once the camera arrives (the WebGL poster
  carries the screen during the flight, and matches SessionTV's start screen). In this mode
  SessionTV draws only what is inside its CRT box (about 1005 × 491 layout px), with its own
  CRT styling, and no cabinet, panel or page background.
- **Controls in 3D:** the SessionTV model exports the main knob, dial disc, sub knob, the
  two buttons, the timer window and the channel-name window as separate nodes. Per §9
  ("things that rotate in place"), they are baked on their own and left out of the
  cabinet bake. The dial labels, the 7-segment digits and the channel name are drawn into
  canvas textures from the state SessionTV reports, using SessionTV's own segment shapes
  and type.
- **Control channel** (versioned `stv/1`, `postMessage` between same-origin windows, with
  origin checked):
  - Room → SessionTV: `hello`, then commands: `knob-main ±1`, `knob-sub ±1`, `menu`,
    `settings` and `timer`.
  - SessionTV → room: `ready`, then the state after every change: channel, sub-channel
    index and count, Menu/Settings open or closed, and the timer text, caption and
    whether it is being edited.
- **Graceful until SessionTV supports it:** in-room mode starts only if SessionTV
  answers `hello` with `stv/1` within 3 s. Otherwise the room uses today's full-window
  hand-off. The room side can therefore ship before the SessionTV side.
- **End pose:** no longer tied to SessionTV's desktop skin, so the CSS-zoom offset
  workaround goes. The set fills about 90% of the view height. *(Claude's call.)*

### Music

- Everything Apple Music goes: MusicKit, its token, settings, UI, CSS and tests.
- The now-playing plate under the speaker goes, from both the model and SessionTV.
- TV Radio stays, playing approved MP3s listed in `session-tv/public/music/playlist.json`
  as `{title, artist, file}` entries.
- Now-playing shows briefly in the on-screen display (`#tv-osd`) when a track starts.
- Tanner supplies the files and has the rights to use them.

### Sequencing (Tanner's choice)

1. **Room side now:**
   - Split the controls out of the model, remove the plate, and re-bake.
   - Build the 3D controls, canvas displays, mirror buttons, the `stv/1` client and
     the fallback.
   - Test against a small stand-in page that speaks `stv/1`.
2. **SessionTV side after the other session's SessionTV work is committed:**
   - Add `?embed=room`, `stv/1`, and timer editing on screen.
   - Remove Apple Music and the plate, and add the MP3 radio.
   - These changes sit on top of the other session's work, with no conflicts.

### Refinements found while planning (supersede the lines above where they differ)

- **No sub-channel knob or channel-name window.** SessionTV's desktop layout hides them
  (`#kw-sub, #sub-name {display: none}`), so the 3D set has exactly what the desktop skin
  shows: the channel knob with its dial window, Menu, Settings and the timer, plus the
  printed "Menu" and "Settings" captions. The protocol has no `knob-sub` command.
- **Timer editing shows on the 3D timer display**, as it does on SessionTV's own panel: the
  dashes flash and the typed digits appear, from the `blink` and `editing` fields in the
  state. The typing goes to SessionTV's own timer input inside the frame.
- **No CSS3DRenderer.** The end pose is straight-on, so a plain CSS translate and scale
  places the frame exactly on the screen. It is the same `#app-frame`, placed over the
  screen or stretched full-window, so falling back never reloads SessionTV.
- **The end pose is unchanged** (replacing the "90% of the view height" call), so the
  full-window fallback still lines up with SessionTV's skin.
- **The handshake starts at the click.** The frame loads hidden during the flight, and
  the 3 s window counts from the click.

## 13. Content Tanner provides

Next after the room (Tanner's plan): ERDs for the app projects, then the Airline
Intelligence pipeline. Those turn on the rack's drawers. BravOS and Polybot become
clickable once each has a deployable demo.


ERDs, dashboards and their queries, and pipeline details per drawer; BravOS and Polybot
demos; life photos and videos; instrument recordings; favorite-song list; background music
choice; arcade game idea (optional).
