// The 3D TV's control faces, drawn to match SessionTV's desktop panel exactly: the dial
// disc and its glass (SessionTV's .dial2 SVG), the 7-segment timer (#tv-timer) and the
// "Menu" / "Settings" captions with their lamps (.rbtn). Units follow SessionTV's own:
// the dial is its 152-unit SVG, the rest is layout px measured at scale 1 (see
// blender/build_room.py, DIAL_C and LABELS_BOX).

// Knob and dial turn: SessionTV's .dial2-disc transition.
export const KNOB_EASE = [0.3, 1.25, 0.5, 1];
export const KNOB_MS = 600;

// SessionTV's rule (tv-controls.js renderDial): turn the short way forward to index × 120°.
export const nextAngle = (prev, index) => prev + ((((index * 120 - prev) % 360) + 360) % 360);

// CSS cubic-bezier(x1, y1, x2, y2) as a function of time 0..1.
export function cubicBezier(x1, y1, x2, y2) {
  const curve = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return t => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0, hi = 1, s = t;
    for (let i = 0; i < 40; i++) { s = (lo + hi) / 2; if (curve(x1, x2, s) < t) lo = s; else hi = s; }
    return curve(y1, y2, s);
  };
}

// Copied verbatim from session-tv/public/js/core/tv-controls.js (segSvg's tables);
// tests/sessiontv-sync.test.mjs fails if the two ever differ.
export const SEGS = {a: 'M6 2h28l-5 6H11z', b: 'M35 4v29l-6-5V10z', c: 'M35 37v29l-6-5V43z', d: 'M6 68h28l-5-6H11z', e: 'M5 37v29l6-5V43z', f: 'M5 4v29l6-5V10z', g: 'M8 35l4-4h16l4 4-4 4H12z'};
export const DIG = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': ''};

export const segmentsFor = text => [...text].map(ch => (ch === ':' ? ':' : DIG[ch] || ''));

const paths = typeof Path2D === 'undefined' ? null : Object.fromEntries(Object.entries(SEGS).map(([k, d]) => [k, new Path2D(d)]));

// ---- timer: TIMER box 113.97 × 49.54 layout px; digits and caption measured from SessionTV
const TIMER_W = 113.97, TIMER_H = 49.54;
const DIGITS = {x: 18.33, y: 5.17, h: 28.11};             // the 72-unit-tall SVG, centred
const CAPTION_Y = 41.77, CAPTION_PX = 9 * 0.74;           // .cap: 700 9px DM Mono at panel zoom .74

export function drawTimer(ctx, {text = '--:--', caption = 'Set Timer', blink = [], live = false, expired = false, editing = false} = {}, w, h, now = 0) {
  const k = w / TIMER_W;
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createLinearGradient(0, 0, w * 0.42, h);  // linear-gradient(155deg, #111410, #050705 65%)
  bg.addColorStop(0, '#111410'); bg.addColorStop(0.65, '#050705');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  const cells = segmentsFor(text);
  const width = cells.reduce((x, c) => x + (c === ':' ? 16 : 44), 4) + 2;
  const s = (DIGITS.h * k) / 72;
  const ox = (w - width * s) / 2, oy = DIGITS.y * k;
  const blinkOff = Math.floor(now / 400) % 2 === 1;                    // tvblink .8s steps(1)
  const secondOff = Math.floor(now / 500) % 2 === 1;                   // 1 s blinks
  let x = 4;
  cells.forEach((cell, ci) => {
    ctx.save(); ctx.translate(ox + x * s, oy); ctx.scale(s, s);
    if (cell === ':') {
      const on = !(live && !editing && secondOff);
      ctx.fillStyle = on ? '#F4F4F0' : '#1B1B1B';
      ctx.fillRect(3, 22, 6, 6); ctx.fillRect(3, 44, 6, 6);
      ctx.restore(); x += 16; return;
    }
    const lit = !((editing && blink.includes(ci) && blinkOff) || (expired && secondOff));
    for (const seg of 'abcdefg') {
      const on = cell.includes(seg) && lit;
      ctx.fillStyle = on ? '#F4F4F0' : '#1B1B1B';
      ctx.shadowColor = on ? 'rgba(255,255,255,.55)' : 'transparent';
      ctx.shadowBlur = on ? 1.5 * k : 0;                  // drop-shadow 2px at zoom .74; blur ignores the transform
      if (paths) ctx.fill(paths[seg]);
    }
    ctx.restore(); x += 44;
  });
  ctx.shadowColor = 'transparent';
  ctx.font = `700 ${CAPTION_PX * k}px "DM Mono", monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${0.16 * CAPTION_PX * k}px`;
  ctx.fillStyle = expired ? '#FF6A55' : '#8C8070';
  ctx.fillText(caption.toUpperCase(), w / 2, CAPTION_Y * k);
  if (editing) { ctx.strokeStyle = '#A8381A'; ctx.lineWidth = 2 * k; ctx.strokeRect(k, k, w - 2 * k, h - 2 * k); }
  ctx.restore();
}

// ---- dial: the canvas spans the disc (r 75 of SessionTV's 152-unit SVG, centre 76,76)
const toDial = (ctx, size) => { const k = size / 150; ctx.translate(size / 2, size / 2); ctx.scale(k, k); ctx.translate(-76, -76); };
export const LABEL_AT = {class: 0, skill: 240, project: 120};   // degrees clockwise from the top, unrotated

export function drawDial(ctx, {labels = {class: 'CLASSES', skill: 'SKILLS', project: 'PROJECTS'}} = {}, size) {
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  toDial(ctx, size);
  const face = ctx.createRadialGradient(76, 76, 0, 76, 76, 75);
  face.addColorStop(0.55, '#FFF3CE'); face.addColorStop(0.85, '#F0D597'); face.addColorStop(1, '#C99A4E');
  ctx.fillStyle = face; ctx.beginPath(); ctx.arc(76, 76, 75, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(107,74,38,.7)'; ctx.lineWidth = 1;
  for (let i = 0; i < 36; i++) {
    const a = (i * 10 * Math.PI) / 180, sx = Math.sin(a), cy = -Math.cos(a);
    ctx.beginPath(); ctx.moveTo(76 + 68 * sx, 76 + 68 * cy); ctx.lineTo(76 + 72 * sx, 76 + 72 * cy); ctx.stroke();
  }
  ctx.fillStyle = '#5A2E12';
  ctx.font = '700 11.5px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [key, at] of Object.entries(LABEL_AT)) arcText(ctx, String(labels[key] ?? '').toUpperCase(), at, 56, 0.14 * 11.5);
  ctx.restore();
}

// letters upright, outward, centred on `atDeg` (clockwise from the top), baseline-middle on radius r
function arcText(ctx, text, atDeg, r, spacing) {
  const widths = [...text].map(ch => ctx.measureText(ch).width + spacing);
  const total = widths.reduce((a, b) => a + b, 0) - spacing;
  let a = (atDeg * Math.PI) / 180 - total / 2 / r;
  [...text].forEach((ch, i) => {
    const mid = a + (widths[i] - spacing) / 2 / r;
    ctx.save(); ctx.translate(76 + r * Math.sin(mid), 76 - r * Math.cos(mid)); ctx.rotate(mid);
    ctx.fillText(ch, 0, 0); ctx.restore();
    a += widths[i] / r;
  });
}

// the glass over the dial window: SessionTV's #d2-glass sheen in the window band (static)
export function drawDialGlass(ctx, size) {
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  toDial(ctx, size);
  const g = ctx.createLinearGradient(15.4, 2, 15.4 + 0.6 * 121.2, 49.6);
  g.addColorStop(0, 'rgba(255,255,255,.6)'); g.addColorStop(0.4, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(76, 76, 74, -Math.PI / 2 - 0.96, -Math.PI / 2 + 0.96);
  ctx.arc(76, 76, 46, -Math.PI / 2 + 0.96, -Math.PI / 2 - 0.96, true);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// ---- captions + lamps: the canvas spans LABELS_BOX (1111.09, 249.5)-(1225.05, 269.5)
const LABELS = {x: 1111.09, y: 249.5, w: 113.96, h: 20};
const CAPTIONS = [{text: 'MENU', x: 1139.3, lamp: [1122.6, 252.8], key: 'menu'}, {text: 'SETTINGS', x: 1196.3, lamp: [1213.3, 253.0], key: 'settings'}];

export function drawLabels(ctx, {menu = false, settings = false} = {}, w, h) {
  const k = w / LABELS.w, pressed = {menu, settings};
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  const font = 9.5 * 0.74;
  ctx.font = `700 ${font * k}px "DM Mono", monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${0.14 * font * k}px`;
  ctx.fillStyle = '#3F3428';
  for (const c of CAPTIONS) {
    ctx.fillText(c.text, (c.x - LABELS.x) * k, (264.5 - LABELS.y) * k);
    const [lx, ly] = [(c.lamp[0] - LABELS.x) * k, (c.lamp[1] - LABELS.y) * k], r = 2.2 * k;
    const on = pressed[c.key];
    const lamp = ctx.createRadialGradient(lx - r * 0.3, ly - r * 0.4, 0, lx, ly, r);
    if (on) { lamp.addColorStop(0, '#FFB4A0'); lamp.addColorStop(0.45, '#FF2A12'); lamp.addColorStop(1, '#B00E00'); }
    else { lamp.addColorStop(0, '#7a4a40'); lamp.addColorStop(1, '#3a1a14'); }
    ctx.shadowColor = on ? 'rgba(255,40,20,.75)' : 'transparent'; ctx.shadowBlur = on ? 4 * k : 0;
    ctx.fillStyle = lamp; ctx.beginPath(); ctx.arc(lx, ly, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#3F3428';
  }
  ctx.restore();
}
