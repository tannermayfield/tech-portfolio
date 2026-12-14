// Where the camera must stop so the 3D TV covers exactly the pixels SessionTV's own desktop
// skin does. SessionTV lays out a fixed 1280 x 628 px TV (1 px = 1 mm on the model) and
// scales it by s = min(w/1280, h/628) with CSS zoom (session-tv/public/js/display-scale.js).
// So one screen pixel is 0.001/s metres on the TV's front plane, and the view must be
// viewH * 0.001 / s metres tall there.
//
// SessionTV sets --tv-left/--tv-top to centre the TV, but CSS zoom scales those offsets
// again, so the TV centre really lands at (left·s + 640·s, top·s + 314·s). `offset` is how
// far that is from the viewport centre, in metres on the TV plane: +x right, +y down.
export const MOBILE_MAX_WIDTH = 860;
export const MOBILE_DISTANCE = 1.6;

export function handoffCamera({viewW, viewH, fovDeg}) {
  const desktop = viewW > MOBILE_MAX_WIDTH;
  if (!desktop) return {desktop, distance: MOBILE_DISTANCE, offset: [0, 0]};
  const s = Math.min(viewW / 1280, viewH / 628);
  const left = Math.max(0, (viewW - 1280 * s) / 2), top = Math.max(0, (viewH - 628 * s) / 2);
  const centre = [left * s + 640 * s, top * s + 314 * s];
  const metresPerPx = 0.001 / s;
  return {
    desktop,
    distance: (viewH * metresPerPx) / (2 * Math.tan((fovDeg * Math.PI) / 360)),
    offset: [(centre[0] - viewW / 2) * metresPerPx, (centre[1] - viewH / 2) * metresPerPx],
  };
}
