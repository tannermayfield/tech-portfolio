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

// How loud the birds outside are, 0..1: the dawn chorus rises from about 4:45, is full from 5:45 to 7:15 (the held
// morning is in the middle of it) and fades out by 9:45; through the day a bird now and then (0.1), none at night.
export const birdLevel = hour => Math.max(smooth(4.75, 5.75, hour) * (1 - smooth(7.25, 9.75, hour)), 0.1 * smooth(9, 10, hour) * (1 - smooth(17.5, 19, hour)));

// degrees clockwise from 12
export const handAngles = hour => ({hour: (hour % 12) * 30, minute: (hour % 1) * 360});

// The sun goes round a tilted circle at an even pace, like the real one, so it comes up out of the sea no faster
// than it crosses the sky: up at 6:06, highest (64°) at 12:30, down behind the house at 18:54. LATITUDE and
// DECLINATION are chosen for those numbers; AZIMUTH turns the sky so the morning sun (HELD.morning) sits in the
// window's right-hand half (azimuth -71° from the middle of the room).
const NOON = 12.5, LATITUDE = rad(34.6), DECLINATION = rad(8.6), AZIMUTH = -144;
// The moon stays low over the water and moves slowly all night: an even ellipse of sky round its midnight high
// point in the window's left-hand half. It rises at about 18:50 and sets at about 5:10.
const MOON_AT = -79, MOON_SWING = 20, MOON_HIGH = 7, MOON_LOW = -2;

const direction = (elevation, azimuth) => {
  const el = rad(elevation), az = rad(azimuth);
  return [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
};
const fromHour = (hour, at) => ((((hour - at) % 24) + 36) % 24) - 12;                      // -12..12 hours

export function skyAt(hour) {
  const H = rad(fromHour(hour, NOON) * 15);                                                // the sun's hour angle, + after noon
  const east = -Math.cos(DECLINATION) * Math.sin(H);
  const north = Math.sin(DECLINATION) * Math.cos(LATITUDE) - Math.cos(DECLINATION) * Math.cos(H) * Math.sin(LATITUDE);
  const up = Math.sin(DECLINATION) * Math.sin(LATITUDE) + Math.cos(DECLINATION) * Math.cos(H) * Math.cos(LATITUDE);
  const elevation = (Math.asin(up) * 180) / Math.PI, sun = direction(elevation, (Math.atan2(east, north) * 180) / Math.PI + AZIMUTH);
  const m = rad(fromHour(hour, 0) * 15);                                                   // the moon: 0 at midnight
  const moon = direction(MOON_LOW + (MOON_HIGH - MOON_LOW) * Math.cos(m), MOON_AT + MOON_SWING * Math.sin(m));
  return {
    elevation, sun, moon,
    day: smooth(-9, 22, elevation),
    warm: smooth(-9, 1, elevation) * (1 - smooth(5, 24, elevation)),
    lamps: 1 - smooth(-5, 9, elevation),
    stars: 1 - smooth(-16, -5, elevation),
  };
}

// One small plane at a time: it takes 46 s to cross, then the sky is empty for a while.
const PLANE_EVERY = 118000, PLANE_CROSSES = 24000;
export function planeAt(elapsedMs) {
  const n = Math.floor(elapsedMs / PLANE_EVERY), t = elapsedMs - n * PLANE_EVERY;
  return t < PLANE_CROSSES ? {along: t / PLANE_CROSSES, n} : null;
}
