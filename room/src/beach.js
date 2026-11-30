// Outside the windows: a beach on a point, with open sea out of both windows. Drawn live, so
// it can be any time of day. World axes: the back window looks down -z, the left one down -x.
import {
  BoxGeometry, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import {planeAt, skyAt} from './daycycle.js';

export const SEA_LEVEL = -1.9;                             // the house stands a little above the beach
const FAR = 900;

const SKY = /* glsl */`
  uniform vec3 uSun, uMoon; uniform float uDay, uWarm, uStars, uTime;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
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

function gullGeometry(count) {
  // body + two wings; aWing is how far a vertex is out along its wing (signed)
  const pos = [0, 0, -.5, .10, .02, 0, 0, 0, .55,  0, 0, -.5, 0, 0, .55, -.10, .02, 0], wing = [0, 0, 0, 0, 0, 0];
  for (const s of [1, -1]) {
    pos.push(0, .02, -.16, s * .62, .02, -.06, 0, .02, .20,   0, .02, .20, s * .62, .02, -.06, s * .60, .02, .16,
      s * .62, .02, -.06, s * 1.35, .02, .24, s * .60, .02, .16);
    wing.push(0, s * .62, 0, 0, s * .62, s * .60, s * .62, s * 1.35, s * .60);
  }
  const g = new InstancedBufferGeometry(); g.instanceCount = count;
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aWing', new Float32BufferAttribute(wing, 1));
  const path = new Float32Array(count * 4), more = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const r = k => { const v = Math.sin((i + 1) * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
    path.set([-20 - 52 * r(1), 2 + 7 * r(2), -34 - 46 * r(3), 7 + 15 * r(4)], i * 4);    // centre x, height, centre z, radius
    more.set([r(5) * 6.283, (.10 + .10 * r(6)) * (r(7) > .5 ? 1 : -1), .55 + .5 * r(8), 4 + 4 * r(9)], i * 4);   // phase, speed, size, flap
  }
  g.setAttribute('aPath', new InstancedBufferAttribute(path, 4));
  g.setAttribute('aMore', new InstancedBufferAttribute(more, 4));
  return g;
}

export function createBeach() {
  const group = new Group(); group.name = 'Beach';
  const u = {uSun: {value: new Vector3(0, 1, 0)}, uMoon: {value: new Vector3(0, -1, 0)}, uDay: {value: 1}, uWarm: {value: 0}, uStars: {value: 0}, uTime: {value: 0}};

  const sky = new Mesh(new SphereGeometry(FAR * 1.3, 48, 24), new ShaderMaterial({
    uniforms: u, side: DoubleSide, depthWrite: false, vertexShader: passThrough,
    fragmentShader: `varying vec3 vWorld; ${SKY} void main() { gl_FragColor = vec4(skyFull(normalize(vWorld - cameraPosition)), 1.); \n#include <colorspace_fragment>\n }`,
  }));

  const ground = new Mesh(new PlaneGeometry(FAR * 2, FAR * 2).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms: u, vertexShader: passThrough,
    fragmentShader: /* glsl */`varying vec3 vWorld; ${SKY}
      float waveH(vec2 p) { float t = uTime;
        return sin(p.x * .31 + p.y * .12 + t * 1.1) * .34 + sin(p.y * .42 - p.x * .10 + t * 1.35) * .28 + (noise(p * .75 + t * vec2(.5, .35)) - .5) * .8 + (noise(p * 2.3 - t * vec2(.6, .8)) - .5) * .32; }
      void main() {
        vec3 toEye = cameraPosition - vWorld; float dist = length(toEye); vec3 V = toEye / dist; vec2 p = vWorld.xz;
        // metres past the waterline: the shore bends round the point, so the sea lies out of both windows
        float a = -p.y - 35., b = -p.x - 34., k = 14., hh = clamp(.5 + .5 * (a - b) / k, 0., 1.);
        float shore = mix(b, a, hh) + k * hh * (1. - hh) + (noise(p * .13) - .5) * 3.4;
        float swash = 1.5 * sin(uTime * .42 + noise(p * .09) * 5.) + .5 * sin(uTime * .77 + p.x * .2);   // each wave runs up the sand and drains
        float sea = shore + swash;
        vec3 light = mix(vec3(.055, .075, .13), vec3(1.), uDay); light = mix(light, vec3(1., .66, .46), uWarm * .7);
        // sand, darker where the last wave wet it
        float grain = .90 + .10 * noise(p * 9.) + .08 * (noise(p * 1.3) - .5);
        vec3 sand = vec3(.80, .68, .48) * grain;
        sand *= mix(1., .60, smoothstep(-4.2, -.1, shore + 1.6)) ;
        vec3 col = sand * light;
        if (sea > -.2) {
          float calm = 1. / (1. + dist * .022), e = .35;
          float h0 = waveH(p), hx = waveH(p + vec2(e, 0.)), hz = waveH(p + vec2(0., e));
          vec3 N = normalize(vec3((h0 - hx) * calm * .55, 1., (h0 - hz) * calm * .55));
          float fres = .03 + .97 * pow(1. - max(dot(N, V), 0.), 5.);
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          vec3 deep = mix(vec3(.010, .13, .22), vec3(.006, .085, .17), smoothstep(30., 260., sea)), shallow = vec3(.16, .50, .50);
          vec3 water = mix(shallow, deep, smoothstep(0., 34., sea)) * light;
          water = mix(water, skyBase(normalize(R)), clamp(fres, 0., .92));
          vec3 sunCol = mix(vec3(1., .95, .85), vec3(1., .52, .20), uWarm);
          water += sunCol * pow(max(dot(R, uSun), 0.), 130.) * 1.5 * smoothstep(-.03, .04, uSun.y);   // the sun's road on the sea
          water += vec3(.55, .63, .80) * pow(max(dot(R, uMoon), 0.), 90.) * .55 * (1. - uDay);
          // breakers: crests rolling in, plus the lace at the waterline
          float roll = fract(sea * .085 + uTime * .062 + noise(p * .06) * .55), crest = smoothstep(.80, .93, roll) * smoothstep(1., .955, roll);
          float foam = crest * smoothstep(34., 8., sea) * smoothstep(1., 5., sea) * smoothstep(.30, .62, noise(p * 1.1 + uTime * .3));
          foam = max(foam, smoothstep(1.5, .1, sea) * smoothstep(.22, .58, noise(p * 2.4 - uTime * .4) + .20));
          water = mix(water, vec3(.95, .97, .98) * light, clamp(foam, 0., .92));
          col = mix(col, water, smoothstep(-.2, .25, sea));
        }
        vec3 far = skyBase(normalize(vec3(-V.x, .012, -V.z)));
        col = mix(col, far, smoothstep(140., 860., dist));                                   // haze into the horizon
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  ground.position.y = SEA_LEVEL;

  const gulls = new Mesh(gullGeometry(11), new ShaderMaterial({
    uniforms: u, side: DoubleSide,
    vertexShader: /* glsl */`attribute float aWing; attribute vec4 aPath, aMore; uniform float uTime; varying float vShade;
      void main() {
        float th = aMore.x + uTime * aMore.y, dir = sign(aMore.y);
        vec3 c = vec3(aPath.x + cos(th) * aPath.w, aPath.y + sin(uTime * .35 + aMore.x) * 1.1, aPath.z + sin(th) * aPath.w);
        float glide = smoothstep(-.2, .6, sin(uTime * .31 + aMore.x * 2.));                  // flap, then glide
        vec3 q = position * aMore.z; float lift = abs(aWing) * aMore.z;
        q.y += lift * (mix(.75, .12, glide) * sin(uTime * aMore.w + aMore.x) + .18) * (1. + .35 * step(1., abs(aWing)));
        vec3 f = normalize(vec3(-sin(th) * dir, 0., cos(th) * dir)), r = normalize(cross(vec3(0., 1., 0.), f));
        vec3 w = c + r * q.x + vec3(0., 1., 0.) * (q.y - q.x * .22 * dir) - f * q.z;
        vShade = .78 + .22 * step(abs(aWing), .9);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
      }`,
    fragmentShader: /* glsl */`uniform float uDay, uWarm; varying float vShade;
      void main() { vec3 c = mix(vec3(.96), vec3(1., .74, .58), uWarm) * vShade * mix(.10, 1., uDay); gl_FragColor = vec4(c, 1.); \n#include <colorspace_fragment>\n }`,
  }));
  gulls.frustumCulled = false;

  // a light aircraft with running lights
  const plane = new Group(), hull = new MeshBasicMaterial({color: '#ffffff'});
  const part = (w, h, d, x, y, z) => { const m = new Mesh(new BoxGeometry(w, h, d), hull); m.position.set(x, y, z); plane.add(m); };
  part(6.4, .9, .9, 0, 0, 0); part(1.2, .14, 8.6, .5, .42, 0); part(.8, .12, 2.8, -2.9, .2, 0); part(.9, 1.3, .12, -2.9, .75, 0);
  const lamp = (colour, x, y, z) => { const m = new Mesh(new SphereGeometry(.30, 8, 6), new MeshBasicMaterial({color: colour})); m.position.set(x, y, z); plane.add(m); return m; };
  const lights = [lamp('#ff3b30', .5, .5, -4.3), lamp('#37e07b', .5, .5, 4.3), lamp('#ffffff', -3.4, .3, 0)];
  const trailGeometry = new BufferGeometry();
  trailGeometry.setAttribute('position', new Float32BufferAttribute([-4, 0, -.15, -4, 0, .15, -74, .5, 0], 3));
  const trail = new Mesh(trailGeometry, new MeshBasicMaterial({color: '#ffffff', transparent: true, opacity: .22, side: DoubleSide, depthWrite: false}));
  plane.add(trail);

  group.add(sky, ground, gulls, plane);
  sky.renderOrder = 10; ground.renderOrder = 9; gulls.renderOrder = 11;          // after the room, so only the windows' pixels cost anything
  const dim = new Color('#59606b'), lit = new Color('#f7f8fa'), gold = new Color('#ffb98a');

  return {
    group,
    update(hour, elapsedMs, {calm = false} = {}) {
      const s = skyAt(hour), t = elapsedMs / 1000;
      u.uSun.value.fromArray(s.sun); u.uMoon.value.fromArray(s.moon);
      u.uDay.value = s.day; u.uWarm.value = s.warm; u.uStars.value = s.stars; u.uTime.value = calm ? 0 : t % 7200;
      gulls.visible = !calm && s.day > .25;                                        // gulls roost at night
      const p = calm ? null : planeAt(elapsedMs);
      plane.visible = !!p;
      if (p) {
        const dir = p.n % 2 ? -1 : 1, x = dir * (p.along - .5) * 520 - 130;
        plane.position.set(x, 27 + 7 * (p.n % 3) + 4 * p.along, -300);
        plane.rotation.y = dir > 0 ? 0 : Math.PI;
        hull.color.copy(dim).lerp(lit, s.day).lerp(gold, s.warm * .6);
        trail.visible = s.day > .3;
        for (const [i, m] of lights.entries()) m.visible = s.day < .5 && (i < 2 || (t * 1.1) % 1 < .18);
      }
      return s;
    },
    state: () => ({gulls: gulls.visible, plane: plane.visible, stars: u.uStars.value, sun: u.uSun.value.toArray()}),
    dispose() { group.traverse(n => { n.geometry?.dispose(); n.material?.dispose?.(); }); },
  };
}
