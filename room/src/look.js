// Look-around from a fixed spot: yaw (left/right) and pitch (up/down) in radians,
// relative to the spawn direction.
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const clampLook = ({yaw, pitch}, limits) => ({
  yaw: clamp(yaw, limits.yawMin, limits.yawMax),
  pitch: clamp(pitch, limits.pitchMin, limits.pitchMax),
});

// Edge panning: the outer band of the screen (margin, as a fraction of each side) turns
// the view toward that edge. Speed ramps from 0 at the inner edge of the band to full
// speed (radians per second) at the screen edge, eased so the start is gentle.
export const EDGE = {margin: 0.12, yawSpeed: 0.9, pitchSpeed: 0.5};

const push = (pos, size, margin) => {
  const band = size * margin;
  const into = band - Math.min(pos, size - pos);                 // how deep into the band
  if (into <= 0) return 0;
  const t = Math.min(1, into / band);
  return (pos < size / 2 ? -1 : 1) * t * t;
};

export const edgePan = (look, {x, y, w, h}, dtMs, limits, edge = EDGE) => {
  const sx = push(x, w, edge.margin), sy = push(y, h, edge.margin);
  if (!sx && !sy) return look;
  const dt = dtMs / 1000;
  return clampLook({yaw: look.yaw - sx * edge.yawSpeed * dt, pitch: look.pitch - sy * edge.pitchSpeed * dt}, limits);
};

// The heading `to` (any number of turns away) that is closest to `from`, so a turn takes the short way round.
export const nearestAngle = (from, to) => to + 2 * Math.PI * Math.round((from - to) / (2 * Math.PI));

// "Grab the room": dragging right turns the view right (yaw decreases, as a camera
// rotating about +Y), dragging down tips the view up.
export const dragLook = (look, dx, dy, limits, sensitivity = 0.005) =>
  clampLook({yaw: look.yaw - dx * sensitivity, pitch: look.pitch + dy * sensitivity}, limits);
