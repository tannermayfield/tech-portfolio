// The SessionTV set in the room starts off. Resting the cursor on it for HOVER_ON_MS turns
// it on; once on, it turns off after the cursor has been away for AWAY_OFF_MS. While the
// visitor is opening (or using) the app, it is held on.
export const HOVER_ON_MS = 750;
export const AWAY_OFF_MS = 2000;
export const ON_MS = 900;
export const OFF_MS = 650;

export const initialPower = Object.freeze({on: false, hoverSince: null, awaySince: null});

export function powerStep(s, {now, hovering, hold = false}) {
  if (hold) return {on: true, hoverSince: null, awaySince: null};
  if (hovering) {
    const hoverSince = s.hoverSince ?? now;
    return {on: s.on || now - hoverSince >= HOVER_ON_MS, hoverSince, awaySince: null};
  }
  if (!s.on) return {on: false, hoverSince: null, awaySince: null};
  const awaySince = s.awaySince ?? now;
  return now - awaySince >= AWAY_OFF_MS ? {...initialPower} : {on: true, hoverSince: null, awaySince};
}

// What the tube shows during a power change, t in 0..1:
//   sx, sy  half-size of the lit area as a fraction of the screen (0 = nothing, 1 = all of it)
//   glow    white-hot overexposure added on top (0 = none)
//   image   how much of the picture has come through (0..1)
const clamp01 = v => Math.min(1, Math.max(0, v));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeOut = u => 1 - (1 - u) ** 3;
const easeIn = u => u ** 3;
const LINE = 0.006, DOT = 0.015;

export function crtFrame(kind, t) {
  t = clamp01(t);
  if (kind === 'on') {
    if (t < 0.1) return {sx: easeOut(span(t, 0, 0.1)), sy: LINE, glow: 1.2, image: 0};          // a dot stretches into a line
    if (t < 0.3) return {sx: 1, sy: LINE, glow: 1.2, image: 0};                                  // the line hums for a moment
    if (t < 0.6) { const u = span(t, 0.3, 0.6);                                                   // the raster opens top and bottom
      return {sx: 1, sy: LINE + (1 - LINE) * easeOut(u), glow: 1.2 - 0.6 * u, image: 0.3 * u}; }
    const u = span(t, 0.6, 1);                                                                    // the picture warms up
    return {sx: 1, sy: 1, glow: 0.6 * (1 - u) ** 2, image: 0.3 + 0.7 * easeOut(u)};
  }
  if (t < 0.4) { const u = span(t, 0, 0.4);                                                       // squeezed into a bright line
    return {sx: 1, sy: 1 - (1 - LINE) * easeIn(u), glow: 1.2 * u, image: 1 - u}; }
  if (t < 0.75) { const u = span(t, 0.4, 0.75);                                                   // the line collapses to a dot
    return {sx: 1 - (1 - DOT) * easeIn(u), sy: LINE + (2 * DOT - LINE) * u, glow: 1.2, image: 0}; }
  const u = span(t, 0.75, 1);                                                                     // the dot fades out
  return {sx: DOT * (1 - u), sy: 2 * DOT * (1 - u), glow: 1.2 * (1 - u) ** 1.5, image: 0};
}

// The frame to draw at `now` for the latest power change {kind, start}; reduced motion cuts.
export function screenAt(change, now, {reducedMotion = false} = {}) {
  if (!change) return crtFrame('off', 1);
  const duration = change.kind === 'on' ? ON_MS : OFF_MS;
  return crtFrame(change.kind, reducedMotion ? 1 : (now - change.start) / duration);
}
