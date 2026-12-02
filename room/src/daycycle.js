// The room's day: 24 hours pass in 15 minutes, starting at the visitor's own time of day.
// Everything that follows the room's time (sky, sea, lamps) reads it from here. The wall clock
// doesn't: it always shows the visitor's own time.
// Directions are three.js world axes: +x right, +y up, -x out of the window, -z the TV wall.
export const DAY_MS = 15 * 60 * 1000;

const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const rad = d => (d * Math.PI) / 180;

export const hourAt = (elapsedMs, startHour) => (((startHour + (elapsedMs / DAY_MS) * 24) % 24) + 24) % 24;

// The visitor can hold the room at one time of day, or let it cycle. Morning is the sun half up out
// of the sea; night is midnight, with the moon and stars out.
export const HELD = {morning: 6.15, afternoon: 14, night: 0};
export const DAY_MODES = [...Object.keys(HELD), 'cycle'];
const CHANGE_MS = 2400;

export const startDay = (hour, now) => ({mode: 'cycle', from: hour, since: now, ms: 0});
export const chooseDay = (day, mode, now, {instant = false} = {}) => ({mode, from: dayHour(day, now), since: now, ms: instant ? 0 : CHANGE_MS});
export function dayHour(day, now) {
  if (day.mode === 'cycle') return hourAt(now - day.since, day.from);
  const away = (((HELD[day.mode] - day.from + 12) % 24) + 24) % 24 - 12;                 // the short way round
  return hourAt(0, day.from + away * (day.ms ? smooth(0, day.ms, now - day.since) : 1));
}
export const localHour = (date = new Date()) => date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

// degrees clockwise from 12
export const handAngles = hour => ({hour: (hour % 12) * 30, minute: (hour % 1) * 360});

// The sun rises out of the sea, in the window as seen from the middle of the room (azimuth -72°), and
// sets behind the house.
const SUNRISE_AZIMUTH = -72, NOON = 12.5, HALF_DAY = 6.4, HIGHEST = 64, LOWEST = 34;

export function skyAt(hour) {
  let fromNoon = hour - NOON;                              // -12..12 hours
  if (fromNoon > 12) fromNoon -= 24; if (fromNoon < -12) fromNoon += 24;
  const c = Math.cos((fromNoon / HALF_DAY) * (Math.PI / 2) * (Math.abs(fromNoon) <= HALF_DAY ? 1 : 0)), past = Math.abs(fromNoon) - HALF_DAY;
  const elevation = past <= 0 ? HIGHEST * c : -LOWEST * Math.sin((past / (12 - HALF_DAY)) * (Math.PI / 2));
  const azimuth = SUNRISE_AZIMUTH + 90 * (1 + fromNoon / HALF_DAY);
  const el = rad(elevation), az = rad(azimuth);
  const sun = [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
  // a low moon drifting over the water across the window through the night
  const night = (((hour - 19) % 24) + 24) % 24 / 11;      // 0 at 19:00, 1 at 06:00
  const mEl = rad(night <= 1 ? 3 + 6 * Math.sin(Math.PI * night) - (night < 0.04 || night > 0.96 ? 8 * (1 - Math.min(night, 1 - night) / 0.04) : 0) : -20), mAz = rad(-80 + 18 * Math.min(night, 1));
  return {
    elevation, sun,
    moon: [Math.cos(mEl) * Math.sin(mAz), Math.sin(mEl), -Math.cos(mEl) * Math.cos(mAz)],
    day: smooth(-9, 22, elevation),
    warm: smooth(-9, 1, elevation) * (1 - smooth(5, 24, elevation)),
    lamps: 1 - smooth(-5, 9, elevation),
    stars: 1 - smooth(-16, -5, elevation),
  };
}

// One small plane at a time: it takes 46 s to cross, then the sky is empty for a while.
const PLANE_EVERY = 118000, PLANE_CROSSES = 46000;
export function planeAt(elapsedMs) {
  const n = Math.floor(elapsedMs / PLANE_EVERY), t = elapsedMs - n * PLANE_EVERY;
  return t < PLANE_CROSSES ? {along: t / PLANE_CROSSES, n} : null;
}
