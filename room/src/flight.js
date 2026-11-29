// Camera flights: a pose is where the camera is and what it looks at.
export const FLIGHT_MS = 1400;
export const FADE_MS = 400;

export const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
export const lerpPose = (a, b, t) => ({position: mix(a.position, b.position, t), target: mix(a.target, b.target, t)});

// Reduced motion: cut straight to the end instead of flying or fading.
export const durations = ({reducedMotion}) => (reducedMotion ? {flight: 0, fade: 0} : {flight: FLIGHT_MS, fade: FADE_MS});
