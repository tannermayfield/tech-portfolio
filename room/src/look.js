// Look-around from a fixed spot: yaw (left/right) and pitch (up/down) in radians,
// relative to the spawn direction.
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const clampLook = ({yaw, pitch}, limits) => ({
  yaw: clamp(yaw, limits.yawMin, limits.yawMax),
  pitch: clamp(pitch, limits.pitchMin, limits.pitchMax),
});

// "Grab the room": dragging right turns the view right (yaw decreases, as a camera
// rotating about +Y), dragging down tips the view up.
export const dragLook = (look, dx, dy, limits, sensitivity = 0.005) =>
  clampLook({yaw: look.yaw - dx * sensitivity, pitch: look.pitch + dy * sensitivity}, limits);
