// Draws blender/art/art_atlas.png: everything in the room that is printed on paper (framed
// certificates, photographs, sheet music). blender/furnish.py maps each cell onto its print.
//   node scripts/make-art.mjs
// To hang a real scan instead of a drawn certificate, or to add a photo, put a .png/.jpg with the
// cell's name in blender/art/ (e.g. blender/art/psm-1.jpg), run this, and re-bake art_bake.
import {chromium} from '@playwright/test';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const art = fileURLToPath(new URL('../blender/art/', import.meta.url));
const NAME = 'Tanner Mayfield';
const CW = 682, CH = 520, PW = 366, PH = 488, TOP = 1560;
const BYU = {org: 'BYU Continuing Education', hue: '#17345f', hue2: '#a78646'};
const MTC = {org: 'Missionary Training Center', hue: '#2b4a44', hue2: '#a98a4c'};
const SCRUM = {org: 'Scrum.org', hue: '#0f5c73', hue2: '#9a7b3f'};
const CERTS = [
  {id: 'crla-1', award: 'CRLA I', ...BYU}, {id: 'crla-2', award: 'CRLA II', ...BYU},
  {id: 'psm-1', award: 'Professional Scrum Master<sup>™</sup> I', ...SCRUM},
  {id: 'mtc-resource', award: 'Resource Proficiency', ...MTC}, {id: 'mtc-learner', award: 'Learner-Focused Development', ...MTC},
  {id: 'mtc-professionalism-1', award: 'Professionalism I', ...MTC}, {id: 'mtc-professionalism-2', award: 'Professionalism II', ...MTC},
];
const file = id => ['png', 'jpg', 'jpeg'].map(e => join(art, `${id}.${e}`)).find(existsSync);
const dataUrl = path => `data:image/${path.endsWith('png') ? 'png' : path.endsWith('webp') ? 'webp' : 'jpeg'};base64,${readFileSync(path).toString('base64')}`;
const cell = (x, y, w, h, html) => `<div class="cell" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${html}</div>`;
const picture = path => `<img src="${dataUrl(path)}">`;

// an embossed gold rosette with a star: decoration, not anyone's official seal
function rosette(hue) {
  const at = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  const points = list => list.map(p => p.map(v => v.toFixed(2)).join(',')).join(' ');
  const teeth = points(Array.from({length: 96}, (_, i) => at(i % 2 ? 43 : 48, i * Math.PI / 48)));
  const star = points(Array.from({length: 10}, (_, i) => at(i % 2 ? 8.5 : 21, i * Math.PI / 5 - Math.PI / 2)));
  let laurel = '';
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
    const a = Math.PI / 2 - s * (0.25 + i * 0.27), [x, y] = at(30, a);
    laurel += `<ellipse cx="${x}" cy="${y}" rx="5.4" ry="2" transform="rotate(${a * 180 / Math.PI + 90 + s * 24} ${x} ${y})"/>`;
  }
  return `<svg class="seal" viewBox="-60 -54 120 140"><g fill="${hue}"><path d="M-26 28 L-36 84 L-20 72 L-8 84 L-4 34Z"/><path d="M26 28 L36 84 L20 72 L8 84 L4 34Z"/></g>
    <defs><radialGradient id="g" cx="35%" cy="30%" r="85%"><stop offset="0" stop-color="#fbeab2"/><stop offset=".45" stop-color="#d9b257"/><stop offset="1" stop-color="#8f6a22"/></radialGradient></defs>
    <polygon points="${teeth}" fill="url(#g)" stroke="#8a6724" stroke-width=".6"/><circle r="39" fill="none" stroke="#7d5c1c"/><circle r="36.5" fill="none" stroke="#fff3c8" stroke-width=".8"/>
    <g fill="#8a6724" opacity=".85">${laurel}</g><polygon points="${star}" fill="#fff0bd" stroke="#7d5c1c"/></svg>`;
}

function certificate(c) {
  const scan = file(c.id);
  if (scan) return picture(scan);
  const waves = Array.from({length: 26}, (_, i) => `<path d="M-20 ${i * 22} q 60 ${i % 2 ? 26 : -26} 120 0 t 120 0 t 120 0 t 120 0 t 120 0 t 120 0"/>`).join('');
  const corner = (sx, sy, x, y) => `<g transform="translate(${x} ${y}) scale(${sx} ${sy})"><path d="M0 66 C0 20 20 0 66 0 M8 58 C10 28 28 10 58 8 M14 14 c14 -2 22 6 20 18 c-10 4 -20 -4 -20 -18Z"/></g>`;
  return `<div class="cert"><svg class="paper" viewBox="0 0 ${CW} ${CH}"><g fill="none" stroke="${c.hue}" stroke-width=".7" opacity=".10">${waves}</g>
    <g fill="none" stroke="${c.hue}"><rect x="20" y="20" width="${CW - 40}" height="${CH - 40}" stroke-width="7"/><rect x="31" y="31" width="${CW - 62}" height="${CH - 62}" stroke="${c.hue2}" stroke-width="2.5"/><rect x="38" y="38" width="${CW - 76}" height="${CH - 76}"/></g>
    <g fill="none" stroke="${c.hue2}" stroke-width="2.6">${corner(1, 1, 46, 46)}${corner(-1, 1, CW - 46, 46)}${corner(1, -1, 46, CH - 46)}${corner(-1, -1, CW - 46, CH - 46)}</g></svg>
    <div class="txt" style="--hue:${c.hue};--hue2:${c.hue2}"><p class="org">${c.org}</p><p class="kind">Certificate of Achievement</p><p class="to">presented to</p><p class="name">${NAME}</p><i></i><p class="to">for earning</p><p class="award" style="font-size:${c.award.length > 30 ? 38 : c.award.length > 24 ? 37 : 50}px">${c.award}</p>${rosette(c.hue)}</div></div>`;
}

// ---- "Piano Man" on the piano's music desk: its title page in 3/4 on a grand staff. The song is under
// copyright, so the notes are a plain waltz in C drawn for the prop, not a transcription. ----
const SONG = {title: 'Piano Man', by: 'Words and Music by Billy Joel', tempo: 'Moderately, in 3', time: ['3', '4']};
const STEP = {C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6};
const bar = (right, left) => [right, left].map(v => v.split(' ').map(n => { const [p, d] = n.split(':'); return [p, +d]; }));   // pitch:sixteenths, r = rest
const LC = 'C3:4 G3:4 E3:4', LG = 'G2:4 D3:4 B2:4', LF = 'F2:4 C3:4 A2:4', LA = 'A2:4 E3:4 C3:4', LD = 'D3:4 A3:4 F3:4';
const W1 = bar('E5:4 G5:4 E5:4', LC), W2 = bar('D5:2 C5:2 D5:4 E5:4', LG), W3 = bar('C5:8 G4:4', LC), W4 = bar('A4:4 C5:4 E5:4', LA);
const W5 = bar('G5:6 F5:2 E5:4', LF), W6 = bar('D5:12', LG), W7 = bar('F5:4 A5:4 F5:4', LD), W8 = bar('E5:2 D5:2 C5:4 B4:4', LG), W9 = bar('C5:12', LC);
const PAGES = [[[W1, W2, W3], [W4, W5, W6], [W7, W8, W9], [W1, W4, W2], [W5, W8, W9]], [[W4, W5, W6], [W1, W2, W3], [W7, W8, W6], [W4, W5, W2], [W7, W8, W9]]];
const INK = '#191713', MUSIC = 'font-family="Segoe UI Symbol"';

function engrave(systems, title) {
  const gap = 10, W = PW * 2, H = PH * 2;                   // gap: between staff lines
  let o = '';
  const line = (x1, y1, x2, y2, w = 1.1) => { o += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${INK}" stroke-width="${w}"/>`; };
  const text = (x, y, s, size, extra = '') => { o += `<text x="${x}" y="${y}" font-size="${size}" ${extra}>${s}</text>`; };
  if (title) {
    text(W / 2, 54, SONG.title, 40, 'text-anchor="middle" font-family="Georgia" font-style="italic"');
    text(W - 44, 84, SONG.by, 17, 'text-anchor="end" font-family="Georgia"');
    text(56, 104, SONG.tempo, 17, 'font-family="Georgia" font-style="italic"');
  }
  const top0 = title ? 128 : 64, spacing = (H - top0 - 40) / systems.length;
  const length = b => b[0].reduce((s, n) => s + n[1], 0);
  systems.forEach((bars, si) => {
    const first = si === 0 && title, left = 56, right = W - 36, treble = top0 + si * spacing, bass = treble + gap * 4 + 50, foot = bass + gap * 4;
    const startX = left + (first ? 92 : 62), unit = (right - startX) / bars.reduce((s, b) => s + length(b) + 1.2, 0);
    for (const y0 of [treble, bass]) for (let i = 0; i < 5; i++) line(left, y0 + i * gap, right, y0 + i * gap);
    line(left, treble, left, foot, 2);
    const q = (foot - treble) / 4;
    o += `<path d="M${left - 5} ${treble} q -12 ${q} -4 ${2 * q} q -8 ${q} 4 ${2 * q}" fill="none" stroke="${INK}" stroke-width="3.4"/>`;
    text(left + 5, treble + gap * 4 + 9, '\u{1D11E}', 62, MUSIC);
    text(left + 6, bass + gap * 3.3, '\u{1D122}', 46, MUSIC);
    if (first) for (const y0 of [treble, bass]) for (const [k, n] of [[2, SONG.time[0]], [4, SONG.time[1]]]) text(left + 56, y0 + gap * k - 1, n, 25, 'font-family="Georgia" font-weight="bold"');
    let x0 = startX;
    for (const b of bars) {
      b.forEach((voice, staff) => {
        const y0 = staff ? bass : treble, base = staff ? 2 * 7 + STEP.G : 4 * 7 + STEP.E;      // the bottom line: G2 or E4
        let x = x0 + unit * 0.7, run = [];
        const flush = () => {
          if (!run.length) return;
          const up = run.reduce((s, n) => s + n.pos, 0) / run.length < 4, dx = up ? 5.6 : -5.6, dir = up ? 1 : -1;
          const tips = run.map(n => n.y - dir * 31), tip = up ? Math.min(...tips) : Math.max(...tips);
          for (const n of run) line(n.x + dx, n.y, n.x + dx, tip, 1.5);
          // sixteenths (d 1) beam or flag twice, eighths (d 2, 3) once, quarters and longer not at all
          const hooks = run[0].d === 1 ? 2 : run[0].d <= 3 ? 1 : 0;
          if (run.length > 1) {
            for (let k = 0; k < hooks; k++) o += `<rect x="${run[0].x + dx - 0.7}" y="${tip + dir * k * 8 - (up ? 0 : 5)}" width="${run.at(-1).x - run[0].x + 1.4}" height="5"/>`;
          } else for (let k = 0; k < hooks; k++) o += `<path d="M${run[0].x + dx} ${tip + dir * k * 8} q 2 ${dir * 8} 9 ${dir * 12} q 1 ${dir * 5} -2 ${dir * 10}" fill="none" stroke="${INK}" stroke-width="2.2"/>`;
          run = [];
        };
        for (const [p, d] of voice) {
          if (p === 'r') { flush(); text(x - 5, y0 + gap * 2.9, d === 1 ? '\u{1D13F}' : d <= 3 ? '\u{1D13E}' : '\u{1D13D}', 34, MUSIC); x += unit * d; continue; }
          const pos = (+p.at(-1)) * 7 + STEP[p[0]] - base, y = y0 + gap * 4 - pos * gap / 2;
          for (let l = -2; l >= pos; l -= 2) line(x - 10, y0 + gap * 4 - l * gap / 2, x + 10, y0 + gap * 4 - l * gap / 2);
          for (let l = 10; l <= pos; l += 2) line(x - 10, y0 + gap * 4 - l * gap / 2, x + 10, y0 + gap * 4 - l * gap / 2);
          const open = d >= 8;                                            // half notes and longer are hollow
          o += `<ellipse cx="${x}" cy="${y}" rx="${open ? 5.8 : 6.4}" ry="${open ? 3.9 : 4.6}" transform="rotate(-20 ${x} ${y})"${open ? ` fill="none" stroke="${INK}" stroke-width="2"` : ''}/>`;
          if (p[1] === '#') text(x - 20, y + 6, '♯', 21, MUSIC);
          if ([3, 6, 12].includes(d)) o += `<circle cx="${x + 12}" cy="${y - 3}" r="2"/>`;
          // eighths beam with their neighbours of the same length; everything else stands alone
          if (run.length && (d > 2 || run[0].d !== d)) flush();
          run.push({x, y, pos, d});
          if (d > 2 || run.length === 2) flush();
          x += unit * d;
        }
        flush();
      });
      x0 += unit * (length(b) + 1.2);
      line(x0 - unit * 0.3, treble, x0 - unit * 0.3, foot, 1.3);
    }
  });
  return `<svg viewBox="0 0 ${W} ${H}" style="background:#f8f3e6"><g fill="${INK}">${o}</g></svg>`;
}

// placeholder for a frame with no photograph yet: a low sun over the sea
const glints = Array.from({length: 16}, (_, i) => `<ellipse cx="${(i * 97) % 366}" cy="${288 + i * 6}" rx="${26 + i * 2}" ry="1.6"/>`).join('');
const beach = `<svg viewBox="0 0 366 488"><defs><linearGradient id="s" x2="0" y2="1"><stop offset="0" stop-color="#3f6f93"/><stop offset=".55" stop-color="#e9b98c"/><stop offset="1" stop-color="#f6d9a8"/></linearGradient></defs><rect width="366" height="488" fill="url(#s)"/>
  <circle cx="232" cy="262" r="34" fill="#fff0c9"/><rect y="280" width="366" height="110" fill="#2f7f8c"/><g fill="#8cc7c4" opacity=".8">${glints}</g>
  <path d="M0 384 q 90 -22 190 4 t 176 -6 V488 H0Z" fill="#f4efe2"/><path d="M0 396 q 90 -22 190 4 t 176 -6 V488 H0Z" fill="#dcc08d"/><path d="M0 440 q 120 -26 366 8 V488 H0Z" fill="#c9a871"/></svg>`;

let html = CERTS.map((c, i) => cell((i % 3) * CW, Math.floor(i / 3) * CH, CW, CH, certificate(c))).join('');
['photo-desk-left', 'photo-radio', 'photo-desk-right'].forEach((id, i) => { html += cell(i * PW, TOP, PW, PH, file(id) ? picture(file(id)) : beach); });
PAGES.forEach((p, i) => { html += cell((3 + i) * PW, TOP, PW, PH, engrave(p, i === 0)); });

// ---- pennants over the bed: photos of real felt pennants, warped so each one's triangle (top and bottom of
// the hoist, then the tip) fills a 660x260 cell; furnish.py maps the cell's triangle onto a felt pennant. ----
export const PENNANTS = [
  {id: 'byu', file: 'byu.png', at: [682, 1040], corners: [[16, 31], [16, 271], [604, 140]]},
  {id: 'braves', file: 'braves.webp', at: [1342, 1040], corners: [[34, 45], [34, 799], [1922, 421]]},
  {id: 'jazz', file: 'jazz.webp', at: [682, 1300], corners: [[20, 32], [20, 715], [1726, 373]]},
];
export const PEN_W = 660, PEN_H = 260;
function warped({file: name, corners}) {
  // the affine map taking the photo's three corners, pulled 3% toward the middle so no background shows,
  // onto the cell's (0,0), (0,H) and (W,H/2)
  const mid = [0, 1].map(k => corners.reduce((s, p) => s + p[k], 0) / 3);
  const [p0, p1, p2] = corners.map(p => p.map((v, k) => v + (mid[k] - v) * 0.03));
  const u = [p1[0] - p0[0], p1[1] - p0[1]], v = [p2[0] - p0[0], p2[1] - p0[1]], det = u[0] * v[1] - u[1] * v[0];
  const inv = [v[1] / det, -v[0] / det, -u[1] / det, u[0] / det];                // rows of [u v]^-1
  const D = [[0, PEN_W], [PEN_H, PEN_H / 2]];                                       // columns: where u and v go
  const a = D[0][0] * inv[0] + D[0][1] * inv[2], c = D[0][0] * inv[1] + D[0][1] * inv[3];
  const b = D[1][0] * inv[0] + D[1][1] * inv[2], d = D[1][0] * inv[1] + D[1][1] * inv[3];
  const e = -(a * p0[0] + c * p0[1]), f = -(b * p0[0] + d * p0[1]);
  return `<div class="pen"><img src="${dataUrl(join(art, 'pennants', name))}" style="transform:matrix(${[a, b, c, d, e, f].map(n => n.toFixed(6))})"></div>`;
}
for (const p of PENNANTS) html += cell(...p.at, PEN_W, PEN_H, warped(p));

const browser = await chromium.launch({channel: 'msedge'});
const page = await browser.newPage({viewport: {width: 2048, height: 2048}});
await page.setContent(`<!doctype html><meta charset="utf-8"><style>
  body{margin:0;background:#f4eedd;width:2048px;height:2048px;position:relative} .cell{position:absolute;overflow:hidden} .cell>*{width:100%;height:100%;display:block} img{object-fit:cover} .pen{position:relative;background:#6d6d6d} .pen img{position:absolute;left:0;top:0;width:auto!important;height:auto!important;transform-origin:0 0;object-fit:none}
  .cert{position:relative;background:radial-gradient(#fffdf5,#f4ead0)} .paper{position:absolute;inset:0} .txt{position:absolute;inset:52px 60px 44px;text-align:center;font-family:Georgia,serif;color:#2a2622}
  p{margin:0} .org{font:700 32px/1.1 "Palatino Linotype",Georgia;letter-spacing:.05em;color:var(--hue)} .kind{font:400 19px/1.5 Georgia;letter-spacing:.22em;text-transform:uppercase;color:#5b4c33;margin-top:8px}
  .to{font:italic 18px/1 Georgia;margin-top:12px;color:#5d5648} .name{font:400 66px/1.06 "Edwardian Script ITC","Monotype Corsiva","Segoe Script",cursive;margin-top:4px} .txt i{display:block;width:62%;margin:3px auto 0;border-top:1.5px solid var(--hue2)}
  .award{font-family:"Palatino Linotype",Georgia;font-weight:700;line-height:1.1;margin-top:9px;color:var(--hue)} sup{font-size:.4em;vertical-align:super} .seal{position:absolute!important;left:50%;bottom:-8px;width:122px!important;height:142px!important;transform:translateX(-50%)}</style>${html}`);
await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
await page.screenshot({path: join(art, 'art_atlas.png')});
await browser.close();
console.log('art_atlas.png');
