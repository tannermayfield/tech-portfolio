// Outside the window: a long beach, square to the house, with breakers rolling in from the open sea.
// Drawn live, so it can be any time of day. World axes: the window looks down -x, the TV wall is at -z.
import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, PlaneGeometry, Points, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import {planeAt, skyAt} from './daycycle.js';
import {createFlyers} from './flyers.js';
import {BREAKERS, SURF_LOOP, surfPhase} from './surf.js';

export const SEA_LEVEL = -1.9;                             // the house stands a little above the beach
export const SHORE = 34;                                   // metres from the house out to the waterline: a wide beach
const FAR = 900;
const WAVE = 17;                                           // metres from one crest to the next
const CRASH_AT = 22;                                       // metres out a crest is when its breaker is heard: where the lip lands at the peaks
const LAPS = 100;                                          // the wave count starts over every 100 loops, before floats lose precision
// how big each breaker is drawn, from how loud it is in the recording (the quietest is a little over half the loudest)
const SIZES = BREAKERS.map(([, loud]) => .62 + .55 * Math.min(1, Math.max(0, (loud - .6) / .4)));

const SKY = /* glsl */`
  uniform vec3 uSun, uMoon; uniform float uDay, uWarm, uStars, uTime;
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; p = mat2(.8, -.6, .6, .8) * p; } return s; }
  vec3 skyBase(vec3 d) {
    float h = max(d.y, 0.), up = pow(h, .42);
    vec3 night = mix(vec3(.018, .032, .070), vec3(.004, .009, .026), up);
    vec3 day = mix(vec3(.60, .80, .90), vec3(.085, .30, .66), up);
    vec3 c = mix(night, day, uDay);
    float toSun = max(dot(normalize(vec3(d.x, 0., d.z) + 1e-5), normalize(vec3(uSun.x, 0., uSun.z) + 1e-5)), 0.);
    vec3 glow = mix(vec3(.62, .30, .42), vec3(1., .46, .13), pow(toSun, 3.));       // pink away from the sun, orange toward it
    c = mix(c, glow * (.52 + .62 * pow(toSun, 2.)), uWarm * exp(-h * 5.2) * (.40 + .60 * toSun));
    return c;
  }
  vec3 skyFull(vec3 d) {
    vec3 c = skyBase(d);
    float s = max(dot(d, uSun), 0.);
    vec3 sunCol = mix(vec3(1., .96, .88), vec3(1., .50, .16), uWarm);
    c += sunCol * (smoothstep(.99965, .99985, s) * 2.2 + pow(s, 420.) * .55 + pow(s, 22.) * .16) * smoothstep(-.06, .02, uSun.y);
    float m = max(dot(d, uMoon), 0.);
    vec3 side = normalize(cross(uMoon, vec3(0, 1, 0))); vec2 mp = vec2(dot(d, side), dot(d, cross(side, uMoon))) * 62.;
    float face = .62 + .38 * noise(mp * 2.2 + 3.);
    c += vec3(.90, .93, 1.) * (smoothstep(.99982, .99988, m) * face * .74 + pow(m, 900.) * .12 + pow(m, 40.) * .02) * (1. - uDay);
    if (uStars > .01 && d.y > 0.) {                                                // fixed stars, each twinkling on its own
      vec2 g = vec2(atan(d.x, -d.z) * 92., d.y * 100.), id = floor(g), f = fract(g) - .5;
      float r = hash(id), tw = .62 + .38 * sin(uTime * (1. + 3. * hash(id + 9.)) + r * 60.);
      vec2 off = (vec2(hash(id + 3.), hash(id + 5.)) - .5) * .7;
      c += vec3(.92, .95, 1.) * step(.80, r) * smoothstep(.13, .0, length(f - off)) * tw * uStars * smoothstep(0., .05, d.y) * (.35 + .65 * hash(id + 1.));
    }
    if (d.y > .004) {
      vec2 p = d.xz / (d.y + .13); float n = fbm(p * .85 + vec2(uTime * .010, uTime * .004));
      float cloud = smoothstep(.50, .80, n) * smoothstep(.004, .06, d.y);
      vec3 lit = mix(vec3(.035, .045, .075), vec3(.97, .98, 1.), uDay); lit = mix(lit, vec3(1., .56, .42), uWarm * .85);
      c = mix(c, lit, cloud * mix(.55, .80, uDay));
    }
    return c;
  }`;

const passThrough = /* glsl */`varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

// The sea keeps time with the sound (surf.js): uSurf counts the waves, and is k + 1/2 - CRASH_AT/WAVE just as the
// k-th breaker of the recording is heard, when crest k is CRASH_AT metres out. along() bends the crests
// a little so they reach the beach obliquely, but only so far that the whole beach breaks within one breaker's roar.
const CLOCK = /* glsl */`
  uniform float uSurf, uSize[${BREAKERS.length}];
  const float WAVE = ${WAVE.toFixed(1)};
  float along(float q) { return (noise(vec2(q * .030, 3.7)) - .5) * .42 + (noise(vec2(q * .15, 9.1)) - .5) * .10; }
  float loudness(float cell) { return uSize[int(mod(cell, ${BREAKERS.length}.))]; }`;

// Breakers: crests march toward the beach and steepen over the shallows. Each crest breaks first at its peaks
// and the break peels sideways along it; once broken it pitches forward, throws spray, and slumps into a lower
// bore of white water that rolls on to the sand. s is metres out from the waterline, q metres along it; the same
// maths places the water's surface, its foam and the spray. Each crest is as big as its breaker sounds.
const SURF = /* glsl */`
  float phase(float s, float q) { return s / WAVE + uSurf + along(q); }
  float size(float s, float q, float cell) {
    float grow = mix(.20, 1.55, smoothstep(58., 21., s)) * smoothstep(.6, 8., s) * smoothstep(70., 58., s);
    return grow * mix(1., .62, smoothstep(15., 7., s)) * loudness(cell) * (.48 + .80 * noise(vec2(q * .062, cell * 7.3)));
  }
  // how far out this crest starts to break at q: furthest at its peaks (one every 58 m or so), nearest between them;
  // the break peels from one to the other in about the time its roar lasts
  float breakAt(float q, float cell) {
    float d = abs(fract((q + 97. * hash(vec2(cell, 2.))) / 58.) - .5) * 2.;
    return 26. - 8. * d * d + 3. * (noise(vec2(q * .06, cell * 3.1)) - .5);
  }
  float breaking(float s, float q, float cell) { float k = breakAt(q, cell); return smoothstep(k + 1.5, k - 3., s); }
  float spent(float s, float q, float cell) { return smoothstep(0., 9., breakAt(q, cell) - s); }      // 0 as it breaks, 1 well after
  // x: shoreward shift, y: height, z: 0..1 up the face, w: where in the wave (crest at .5)
  vec4 wave(float s, float q) {
    float ph = phase(s, q), cell = floor(ph), f = ph - cell, b = breaking(s, q, cell), a = size(s, q, cell), k = spent(s, q, cell);
    float front = mix(.30, mix(.42, .36, k), b), g = f < .5 ? smoothstep(front, .5, f) : 1. - smoothstep(.5, .96, f);
    return vec4(a * (.35 + 1.1 * b * (1. - .65 * k)) * g * g * g, a * g * (1. - .5 * k), g, f);
  }`;

const SEA = /* glsl */`
  float ripple(vec2 p) { float t = uTime;
    return sin(p.x * .31 + p.y * .12 + t * 1.1) * .34 + sin(p.y * .42 - p.x * .10 + t * 1.35) * .28 + (noise(p * .75 + t * vec2(.5, .35)) - .5) * .8 + (noise(p * 2.3 - t * vec2(.6, .8)) - .5) * .32; }
  // metres past the waterline: one long beach, straight in front of the window's wall
  float shoreAt(vec2 p) { return -p.x - ${SHORE.toFixed(1)} + (noise(p * .13) - .5) * 2.2; }
  // each wave's white water runs up the sand as it reaches the waterline, as far as the wave was big, and drains away
  float swashAt(vec2 p) {
    float w = uSurf + along(p.y) - .62 + (noise(p * .09) - .5) * .12, u = fract(w), big = loudness(floor(w));
    return -1.3 + 3.1 * big * smoothstep(0., .22, u) * (1. - smoothstep(.22, 1., u)) + .25 * sin(uTime * .77 + p.y * .2);
  }
  vec3 lightNow() { vec3 l = mix(vec3(.055, .075, .13), vec3(1.), uDay); return mix(l, vec3(1., .66, .46), uWarm * .7); }
  vec3 waterColour(vec2 p, float sea, vec3 V, float dist, vec3 tilt, vec3 light) {
    float calm = 1. / (1. + dist * .022), e = .35, h0 = ripple(p), hx = ripple(p + vec2(e, 0.)), hz = ripple(p + vec2(0., e));
    vec3 N = normalize(vec3((h0 - hx) * calm * .55, 1., (h0 - hz) * calm * .55) + vec3(tilt.x, 0., tilt.z));
    float fres = .03 + .97 * pow(1. - max(dot(N, V), 0.), 5.);
    vec3 R = reflect(-V, N); R.y = abs(R.y);
    vec3 deep = mix(vec3(.010, .13, .22), vec3(.006, .085, .17), smoothstep(30., 260., sea)), shallow = vec3(.16, .50, .50);
    vec3 water = mix(shallow, deep, smoothstep(0., 34., sea)) * light;
    water = mix(water, skyBase(normalize(R)), clamp(fres, 0., .92));
    vec3 sunCol = mix(vec3(1., .95, .85), vec3(1., .52, .20), uWarm);
    water += sunCol * pow(max(dot(R, uSun), 0.), 130.) * 1.5 * smoothstep(-.03, .04, uSun.y);                          // the sun's road on the sea
    return water + vec3(.55, .63, .80) * pow(max(dot(R, uMoon), 0.), 90.) * .55 * (1. - uDay);
  }
  float lace(vec2 p, float sea) { return smoothstep(1.5, .1, sea) * smoothstep(.22, .58, noise(p * 2.4 - uTime * .4) + .20); }
  vec3 haze(vec3 col, vec3 V, float dist) { return mix(col, skyBase(normalize(vec3(-V.x, .012, -V.z))), smoothstep(140., 860., dist)); }`;

function createSurf(uniforms) {
  const NX = 150, NZ = 130, X0 = 2 - SHORE, X1 = -72 - SHORE, Z0 = 16, Z1 = -124, pos = [], index = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) pos.push(X0 + (X1 - X0) * (i / NX) ** 1.15, 0, Z0 + (Z1 - Z0) * (j / NZ));
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; index.push(a, a + 1, b + 1, a, b + 1, b); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(index);
  const water = new Mesh(g, new ShaderMaterial({
    uniforms, side: DoubleSide,
    vertexShader: /* glsl */`varying vec3 vWorld, vTilt; varying vec4 vWave; varying float vS; ${SKY} ${CLOCK} ${SURF} ${SEA}
      void main() {
        vec2 p = position.xz; float s = shoreAt(p), e = .45; vec4 w = wave(s, p.y);
        float edge = smoothstep(16., 6., p.y) * smoothstep(-124., -108., p.y);                  // flat where the patch ends
        vTilt = vec3(wave(s + e, p.y).y - w.y, 0., w.y - wave(s, p.y + e).y) / e * edge * vec3(1.15, 0., 1.);
        vWave = vec4(w.x * edge, w.y * edge, w.z * edge, w.w); vS = s;
        vec4 world = modelMatrix * vec4(p.x + w.x * edge, w.y * edge + .03, p.y, 1.); vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`varying vec3 vWorld, vTilt; varying vec4 vWave; varying float vS; ${SKY} ${CLOCK} ${SURF} ${SEA}
      void main() {
        vec3 toEye = cameraPosition - vWorld; float dist = length(toEye); vec3 V = toEye / dist; vec2 p = vWorld.xz;
        float sea = vS + swashAt(p); if (sea < .3) discard;
        vec3 light = lightNow(); float ph = phase(vS, p.y), cell = floor(ph), f = ph - cell, g = vWave.z, b = breaking(vS, p.y, cell), k = spent(vS, p.y, cell), tall = smoothstep(.25, 1.1, vWave.y);
        vec3 col = waterColour(p, sea, V, dist, vTilt * .55, light);
        // light through the thin upper part of a rising face
        float face = smoothstep(.5, .40, f) * smoothstep(.15, .8, g) * tall * (1. - b);
        col = mix(col, vec3(.20, .62, .57) * light, face * .55);
        float fine = noise(p * vec2(2.2, 1.5) + uTime * vec2(.9, .2)), coarse = noise(p * .55 + uTime * vec2(.25, .05)), streak = noise(vec2(p.x * .9 + uTime * 1.6, p.y * .22));
        float froth = noise(p * 5.5 + uTime * vec2(1.6, .3)) * .5 + noise(p * 12. - uTime * vec2(.7, 1.1)) * .3 + fine * .2;
        float lip = smoothstep(.58, .92, g) * b * (1. - .5 * k) * tall * smoothstep(.34, .62, froth * .6 + fine * .3 + .24 * g);                    // the lip throws
        float tumble = step(f, .53) * smoothstep(.02, .4, g) * smoothstep(.04, .30, k + .22 * (coarse - .5)) * smoothstep(.22, .55, froth * .62 + coarse * .22 + .34 * g);   // the bore: white water rolling in front
        float wake = smoothstep(.5, .55, f) * (1. - smoothstep(.62, .98, f * (1. - .25 * k) + .1)) * b * smoothstep(.36, .70, fine * .55 + streak * .55 + .15 * k) * smoothstep(1., 5., vS);    // torn foam left behind
        float foam = clamp(max(max(lip, tumble), max(wake * .75, lace(p, sea))), 0., 1.);
        vec3 white = vec3(.96, .975, .98) * light * (.70 + .34 * froth - .16 * smoothstep(.5, .3, f) * (1. - g));
        col = mix(col, white, foam * .95);
        gl_FragColor = vec4(haze(col, V, dist), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  water.frustumCulled = false;

  const N = 4200, seeds = new Float32Array(N * 4);
  for (let i = 0; i < N * 4; i++) { const v = Math.sin((i + 1) * 78.233) * 43758.5453; seeds[i] = v - Math.floor(v); }
  const sg = new BufferGeometry(); sg.setAttribute('position', new Float32BufferAttribute(new Float32Array(N * 3), 3)); sg.setAttribute('aSeed', new Float32BufferAttribute(seeds, 4));
  const spray = new Points(sg, new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`attribute vec4 aSeed; uniform float uPx; varying float vA; ${SKY} ${CLOCK} ${SURF}
      void main() {
        float q = mix(6., -116., aSeed.x), life = fract(uTime * (.42 + .25 * aSeed.y) + aSeed.z), K = uSurf + along(q);
        float j = floor(aSeed.w * 3.), c = ceil(K - .5) + j, s = WAVE * (c + .5 - K), b = breaking(s, q, c), a = size(s, q, c);
        vA = b * (1. - .75 * spent(s, q, c)) * smoothstep(5., 10., s) * smoothstep(.35, 1., a) * (1. - life) * smoothstep(0., .08, life) * .70;     // where the lip lands
        float up = (.7 + 1.9 * fract(aSeed.w * 17.)) * a;
        vec3 p = vec3(-${SHORE.toFixed(1)} - s + a * 1.2 + life * (.2 + 1.3 * aSeed.y), a * .90 + up * life - 2.6 * life * life, q + (aSeed.z - .5) * 1.2);
        vec4 world = modelMatrix * vec4(p, 1.), mv = viewMatrix * world;
        gl_Position = vA < .02 ? vec4(2., 2., 2., 1.) : projectionMatrix * mv;
        gl_PointSize = uPx * (.045 + .15 * life * life) / -mv.z;
      }`,
    fragmentShader: /* glsl */`uniform float uDay, uWarm; varying float vA;
      void main() { float d = length(gl_PointCoord - .5); if (d > .5) discard; vec3 l = mix(vec3(.055, .075, .13), vec3(1.), uDay); l = mix(l, vec3(1., .66, .46), uWarm * .7);
        gl_FragColor = vec4(vec3(.97) * l, vA * smoothstep(.5, .1, d)); \n#include <colorspace_fragment>\n }`,
  }));
  spray.frustumCulled = false;
  return {water, spray};
}

export function createBeach() {
  const group = new Group(); group.name = 'Beach';
  const u = {uSun: {value: new Vector3(0, 1, 0)}, uMoon: {value: new Vector3(0, -1, 0)}, uDay: {value: 1}, uWarm: {value: 0}, uStars: {value: 0}, uTime: {value: 0}, uPx: {value: 1000}, uSurf: {value: 0}, uSize: {value: SIZES}};

  const sky = new Mesh(new SphereGeometry(FAR * 1.65, 48, 24), new ShaderMaterial({
    uniforms: u, side: DoubleSide, depthWrite: false, vertexShader: passThrough,
    fragmentShader: `varying vec3 vWorld; ${SKY} void main() { gl_FragColor = vec4(skyFull(normalize(vWorld - cameraPosition)), 1.); \n#include <colorspace_fragment>\n }`,
  }));

  const ground = new Mesh(new PlaneGeometry(FAR * 2, FAR * 2).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms: u, vertexShader: passThrough,
    fragmentShader: /* glsl */`varying vec3 vWorld; ${SKY} ${CLOCK}
      ${SEA}
      void main() {
        vec3 toEye = cameraPosition - vWorld; float dist = length(toEye); vec3 V = toEye / dist; vec2 p = vWorld.xz;
        float shore = shoreAt(p), sea = shore + swashAt(p); vec3 light = lightNow();
        // sand, darker where the last wave wet it
        float grain = .90 + .10 * noise(p * 9.) + .08 * (noise(p * 1.3) - .5);
        vec3 sand = vec3(.80, .68, .48) * grain;
        sand *= mix(1., .60, smoothstep(-4.2, -.1, shore + 1.6));
        vec3 col = sand * light;
        if (sea > -.2) {
          vec3 water = waterColour(p, sea, V, dist, vec3(0.), light);
          float caps = smoothstep(.80, .90, noise(p * .16 + uTime * .22)) * smoothstep(.35, .7, noise(p * .9)) * smoothstep(60., 90., sea);      // a few whitecaps far out
          water = mix(water, vec3(.95, .97, .98) * light, clamp(max(lace(p, sea), caps * .35), 0., .92));
          col = mix(col, water, smoothstep(-.2, .25, sea));
        }
        gl_FragColor = vec4(haze(col, V, dist), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  ground.position.y = SEA_LEVEL;

  let shownPlane = null, lastSurf = 0, laps = 0;
  const surf = createSurf(u), flyers = createFlyers(u, {shore: SHORE}), surfGroup = new Group();
  surfGroup.position.y = SEA_LEVEL; surfGroup.add(surf.water, surf.spray);
  group.add(sky, ground, surfGroup, flyers.group);
  sky.renderOrder = 10; ground.renderOrder = 9; surf.water.renderOrder = 9; surf.spray.renderOrder = 12;          // after the room, so only the windows' pixels cost anything

  return {
    group,
    // surf: seconds into the sound's loop (sound.seaTime()), so the breakers crash as they are heard
    update(hour, elapsedMs, {calm = false, pixels = 1000, surf: loopTime = elapsedMs / 1000} = {}) {
      const s = skyAt(hour), t = elapsedMs / 1000;
      const at = ((loopTime % SURF_LOOP) + SURF_LOOP) % SURF_LOOP;
      if (at < lastSurf - SURF_LOOP / 2) laps++; else if (at > lastSurf + SURF_LOOP / 2) laps--;       // the loop came round
      lastSurf = at;
      u.uSurf.value = (calm ? 0 : surfPhase(at + (laps % LAPS) * SURF_LOOP)) + .5 - CRASH_AT / WAVE;
      u.uSun.value.fromArray(s.sun); u.uMoon.value.fromArray(s.moon);
      u.uDay.value = s.day; u.uWarm.value = s.warm; u.uStars.value = s.stars; u.uTime.value = calm ? 0 : t % 7200; u.uPx.value = pixels;
      surf.spray.visible = !calm;
      flyers.gulls.visible = !calm && s.day > .25;                                        // gulls roost at night
      flyers.update(calm ? null : shownPlane ?? planeAt(elapsedMs), s.day, t);
      return s;
    },
    showPlane(along) { shownPlane = along === null ? null : {along, n: 0}; },                // for tests and screenshots
    state: () => ({gulls: flyers.gulls.visible, plane: flyers.plane.visible, stars: u.uStars.value, sun: u.uSun.value.toArray()}),
    dispose() { group.traverse(n => { n.geometry?.dispose(); n.material?.dispose?.(); }); },
  };
}
