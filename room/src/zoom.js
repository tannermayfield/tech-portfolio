// Close-ups of the room's 'zoom' objects (objects.js `view`). Pure maths, so it can be tested in Node.
import {Vector3} from 'three';

export const ZOOM_FOV = 40;
// furthest a close-up backs off before it widens the lens instead: every view stays inside the room
export const ZOOM_MAX_DISTANCE = 3.6;          // the server rack and its screen, straight on, need 3.5

// Blender (x, y, z up) to three.js (x, y up, z toward the viewer)
export const toThree = ([x, y, z]) => new Vector3(x, z, -y);

// The pose that fits view.w by view.h metres (across and up, as seen from `from`) on the viewport, with a little
// margin, looking straight along `from` at view.at. Narrow screens step back, then widen the lens.
export function zoomPose(view, viewport, {fov = ZOOM_FOV, margin = view.margin ?? 1.08, maxDistance = ZOOM_MAX_DISTANCE} = {}) {
  const aspect = viewport.width / viewport.height, at = toThree(view.at), from = toThree(view.from).normalize();
  const t = Math.tan((fov * Math.PI) / 360);
  let distance = margin * Math.max(view.h / 2 / t, view.w / 2 / (t * aspect));
  if (distance > maxDistance) {
    distance = maxDistance;
    const half = Math.max((margin * view.w) / 2 / (distance * aspect), (margin * view.h) / 2 / distance);
    fov = (Math.atan(half) * 360) / Math.PI;
  }
  return {position: at.clone().addScaledVector(from, distance).toArray(), target: at.toArray(), fov};
}

// The globe follows a sideways scroll or drag: this many radians per pixel, and it keeps turning a little after.
export const SPIN_PER_PX = 0.004;
export const spinFriction = (velocity, ms) => velocity * Math.exp(-ms / 260);

// The globe also tilts, slowly and not far, so countries near the poles can be seen: the camera orbits up (positive,
// the north) or down round what it looks at, staying as far away.
export const TILT_LIMITS = [-0.4, 0.35];
export const TILT_PER_PX = 0.0012;
export function tiltPose(pose, angle) {
  const a = Math.min(TILT_LIMITS[1], Math.max(TILT_LIMITS[0], angle));
  const target = new Vector3(...pose.target), offset = new Vector3(...pose.position).sub(target);
  const side = new Vector3().crossVectors(offset, new Vector3(0, 1, 0)).normalize();     // to the camera's left
  offset.applyAxisAngle(side, a);
  return {...pose, position: target.clone().add(offset).toArray()};
}
