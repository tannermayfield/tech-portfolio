// Where the camera must stop so the 3D TV covers exactly the pixels SessionTV's own desktop
// skin does. SessionTV lays out a fixed 1280 x 628 px TV (1 px = 1 mm on the model) and
// scales it by min(w/1280, h/628), centred (session-tv/public/js/display-scale.js). So one
// screen pixel is 0.001/scale metres on the TV's front plane, and the view must be
// viewH * 0.001 / scale metres tall there.
export const MOBILE_MAX_WIDTH = 860;
export const MOBILE_DISTANCE = 1.6;

export function handoffCamera({viewW, viewH, fovDeg}) {
  const desktop = viewW > MOBILE_MAX_WIDTH;
  if (!desktop) return {desktop, distance: MOBILE_DISTANCE};
  const scale = Math.min(viewW / 1280, viewH / 628);
  const visibleHeight = (viewH * 0.001) / scale;
  return {desktop, distance: visibleHeight / (2 * Math.tan((fovDeg * Math.PI) / 360))};
}
