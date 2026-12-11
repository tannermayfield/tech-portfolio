// What flies past the window: gulls that flap and glide, and now and then an airliner.
// Both are lit by the same sun and time of day as the sky (beach.js passes its uniforms).
import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, LatheGeometry, Mesh, MeshBasicMaterial, ShaderMaterial, SphereGeometry, Vector2, Vector3,
} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const WHITE = [0.95, 0.95, 0.94], GREY = [0.60, 0.64, 0.69], BLACK = [0.09, 0.09, 0.10], BEAK = [0.93, 0.66, 0.16];

// ---- gulls -------------------------------------------------------------------------------
// One gull, nose toward -z, wings out along ±x. aSpan is a wing vertex's distance from the body.
function gullShape() {
  const pos = [], nor = [], col = [], span = [], index = [];
  const vertex = (p, n, c, s = 0) => { pos.push(...p); nor.push(...n); col.push(...c); span.push(s); return span.length - 1; };
  const rings = [[-0.60, 0.004, BEAK], [-0.49, 0.026, BEAK], [-0.47, 0.048, WHITE], [-0.40, 0.078, WHITE], [-0.31, 0.080, WHITE], [-0.20, 0.104, WHITE],
    [-0.04, 0.132, WHITE], [0.12, 0.118, WHITE], [0.28, 0.074, WHITE], [0.42, 0.030, WHITE]], n = 10;
  const rows = rings.map(([z, r, c]) => Array.from({length: n}, (_, i) => {
    const a = (i / n) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
    return vertex([x * r, y * r * 0.88 + (z < -0.28 ? 0.03 : 0), z], [x, y, 0], z > -0.18 && z < 0.3 && y > 0.45 ? GREY : c);
  }));
  rows.slice(1).forEach((row, k) => row.forEach((v, i) => { const j = (i + 1) % n; index.push(rows[k][i], v, row[j], rows[k][i], row[j], rows[k][j]); }));
  const tail = [[-0.05, 0.30], [0.05, 0.30], [0.13, 0.62], [0.05, 0.65], [-0.05, 0.65], [-0.13, 0.62]].map(([x, z]) => vertex([x, 0, z], [0, 1, 0], WHITE));
  for (let k = 1; k < 5; k++) index.push(tail[0], tail[k], tail[k + 1]);
  // wings: long and narrow, bent back at the wrist, with dark tips
  const stations = [[0.06, -0.17, 0.17], [0.26, -0.21, 0.13], [0.46, -0.26, 0.08], [0.62, -0.27, 0.05], [0.80, -0.20, 0.07], [0.98, -0.09, 0.11], [1.13, 0.03, 0.15], [1.24, 0.15, 0.18]];
  for (const side of [1, -1]) {
    const grid = stations.map(([x, lead, trail], k) => [0, 0.28, 0.65, 1].map((c, j) => {
      const camber = 0.035 * Math.sin(Math.PI * Math.min(1, c * 1.15)) * (1 - k / 9);
      return vertex([side * x, 0.03 + camber, lead + (trail - lead) * c], [0, 1, 0], k >= 6 ? BLACK : j === 3 && k < 6 ? WHITE : GREY, side * x);
    }));
    for (let k = 0; k < grid.length - 1; k++) for (let j = 0; j < 3; j++) index.push(grid[k][j], grid[k + 1][j], grid[k + 1][j + 1], grid[k][j], grid[k + 1][j + 1], grid[k][j + 1]);
  }
  return {pos, nor, col, span, index};
}

function createGulls(uniforms, count, shore) {
  const s = gullShape(), g = new InstancedBufferGeometry();
  g.instanceCount = count; g.setIndex(s.index);
  for (const [name, data, size] of [['position', s.pos, 3], ['normal', s.nor, 3], ['aColour', s.col, 3], ['aSpan', s.span, 1]]) g.setAttribute(name, new Float32BufferAttribute(data, size));
  const path = new Float32Array(count * 4), more = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const r = k => { const v = Math.sin((i + 1) * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
    const x = -shore - 50 * r(1);                                                                      // over the water, in the window's view from the middle of the room
    path.set([x, 1.2 + 6.5 * r(2), 2 + x * (0.02 + 0.55 * r(3)), 6 + 13 * r(4)], i * 4);               // centre x, height, centre z, radius
    more.set([r(5) * 6.283, (0.09 + 0.09 * r(6)) * (r(7) > 0.5 ? 1 : -1), 0.62 + 0.3 * r(8), 5.5 + 2.5 * r(9)], i * 4);   // phase, speed, size, flap
  }
  g.setAttribute('aPath', new InstancedBufferAttribute(path, 4));
  g.setAttribute('aMore', new InstancedBufferAttribute(more, 4));
  const mesh = new Mesh(g, new ShaderMaterial({
    uniforms, side: DoubleSide,
    vertexShader: /* glsl */`attribute float aSpan; attribute vec3 aColour; attribute vec4 aPath, aMore; uniform float uTime; uniform vec3 uSun; varying vec3 vColour; varying float vLight;
      void main() {
        float th = aMore.x + uTime * aMore.y, dir = sign(aMore.y);
        vec3 c = vec3(aPath.x + cos(th) * aPath.w, aPath.y + sin(uTime * .35 + aMore.x) * 1.1, aPath.z + sin(th) * aPath.w * .8);
        float glide = smoothstep(-.25, .45, sin(uTime * .33 + aMore.x * 2.));                    // beats for a while, then glides
        float beat = uTime * aMore.w + aMore.x, amp = mix(.62, .05, glide);
        float inner = .16 + amp * sin(beat), outer = mix(-.10, -.16, glide) + amp * .95 * sin(beat - 1.15);   // the hand lags the arm
        float d = abs(aSpan), side = sign(aSpan); vec3 q = position; vec3 n = normal;
        if (d > 0.) {
          float arm = min(d, .62), hand = d - arm, a2 = inner + outer;
          q.x = side * (arm * cos(inner) + hand * cos(a2)); q.y += arm * sin(inner) + hand * sin(a2);
          float a = hand > 0. ? a2 : inner; n = vec3(-side * sin(a), cos(a), 0.);
        }
        q.y -= d > 0. ? 0. : .03 * amp * sin(beat);                                              // the body answers the beat
        q *= aMore.z;
        vec3 f = normalize(vec3(-sin(th) * dir, 0., cos(th) * dir * .8)), r = normalize(cross(vec3(0., 1., 0.), f));
        float bank = .30 * dir; vec3 up = normalize(vec3(0., 1., 0.) * cos(bank) - r * sin(bank) * -1.); r = normalize(cross(up, f));
        vec3 w = c + r * q.x + up * q.y - f * q.z, N = normalize(r * n.x + up * n.y - f * n.z);
        if (dot(N, cameraPosition - w) < 0.) N = -N;
        vLight = .62 + .20 * N.y + .34 * max(dot(N, uSun), 0.); vColour = aColour;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
      }`,
    fragmentShader: /* glsl */`uniform float uDay, uWarm; varying vec3 vColour; varying float vLight;
      void main() { gl_FragColor = vec4(vColour * vLight * mix(vec3(1.), vec3(1., .76, .60), uWarm) * mix(.10, 1., uDay), 1.); \n#include <colorspace_fragment>\n }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

// ---- the airliner --------------------------------------------------------------------------
// About 34 m long, nose toward +x, built in metres.
function painted(geometry, colour) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, c = new Color(colour), n = g.attributes.position.count, data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('aColour', new Float32BufferAttribute(data, 3));
  g.deleteAttribute('uv');
  return g;
}
// a tapered, swept slab between a root and a tip: [x of leading edge, chord, thickness] at two points
function blade(root, rootAt, tip, tipAt, up) {
  const pos = [], section = ([lead, chord, thick], at) => [[lead, 0], [lead - chord * 0.3, thick / 2], [lead - chord, 0], [lead - chord * 0.3, -thick / 2]].map(([x, t]) => new Vector3(x, at[1], at[2]).addScaledVector(up, t));
  const a = section(root, rootAt), b = section(tip, tipAt), tri = (...v) => v.forEach(p => pos.push(p.x, p.y, p.z));
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tri(a[i], b[i], b[j]); tri(a[i], b[j], a[j]); }
  tri(b[0], b[1], b[2]); tri(b[0], b[2], b[3]);
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
function createAirliner(uniforms) {
  const plane = new Group(), parts = [], Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
  const profile = [[0, -17], [0.35, -16.7], [0.75, -14.5], [1.35, -10], [1.85, -5.5], [1.95, -3], [1.95, 10.5], [1.82, 12.6], [1.45, 14.6], [0.95, 16], [0.4, 16.8], [0, 17]];
  const fuselage = new LatheGeometry(profile.map(([r, x]) => new Vector2(r, x)), 28).rotateZ(-Math.PI / 2);
  const p = fuselage.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); if (x < -5) p.setY(i, p.getY(i) + ((-5 - x) / 12) * 1.15); if (x > 12) p.setY(i, p.getY(i) - ((x - 12) / 5) * 0.35); }   // the tail sweeps up, the nose droops
  fuselage.computeVertexNormals();
  parts.push(painted(fuselage, '#f3f5f7'));
  for (const s of [1, -1]) {
    parts.push(painted(blade([4.2, 6.6, 0.85], [0, -0.9, s * 1.2], [-4.4, 1.6, 0.22], [0, 0.35, s * 17], Y), '#c9ced4'));          // wings
    parts.push(painted(blade([-4.4, 1.6, 0.22], [0, 0.35, s * 17], [-5.6, 0.8, 0.1], [0, 2.1, s * 17.5], Z), '#1f6f78'));          // winglets
    parts.push(painted(blade([-12.6, 3.4, 0.4], [0, 1.2, s * 0.5], [-15.6, 1.4, 0.14], [0, 1.7, s * 6.2], Y), '#c9ced4'));          // tailplane
    parts.push(painted(new CylinderGeometry(1.0, 0.72, 3.9, 20).rotateZ(-Math.PI / 2).translate(3.0, -2.15, s * 5.6), '#e2e6ea'));  // engines
    parts.push(painted(new CylinderGeometry(0.84, 0.84, 0.1, 20).rotateZ(-Math.PI / 2).translate(4.94, -2.15, s * 5.6), '#22262b'));
    parts.push(painted(new BoxGeometry(2.4, 1.1, 0.25).translate(2.2, -1.35, s * 5.6), '#c9ced4'));
    for (let k = 0; k < 30; k++) parts.push(painted(new BoxGeometry(0.26, 0.36, 0.05).translate(10.6 - k * 0.56, 0.42, s * 1.91), '#2c3640'));                     // cabin windows
    parts.push(painted(new BoxGeometry(0.9, 0.42, 0.05).rotateY(s * 0.42).translate(14.3, 0.5, s * 1.36), '#1b2229'));              // flight deck
  }
  parts.push(painted(blade([-9.6, 5.2, 0.5], [0, 2.0, 0], [-14.8, 2.1, 0.2], [0, 8.2, 0], Z), '#1f6f78'));                          // fin
  parts.push(painted(new BoxGeometry(6.4, 1.3, 2.4).translate(0.6, -1.55, 0), '#dfe3e7'));
  const hull = new Mesh(mergeGeometries(parts), new ShaderMaterial({
    uniforms, side: DoubleSide,
    vertexShader: /* glsl */`attribute vec3 aColour; varying vec3 vColour, vN; void main() { vColour = aColour; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */`uniform vec3 uSun; uniform float uDay, uWarm; varying vec3 vColour, vN;
      void main() {
        vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
        vec3 sun = mix(vec3(1., .97, .92), vec3(1., .62, .34), uWarm);
        vec3 sky = mix(vec3(.05, .06, .09), vec3(.60, .70, .80), uDay) * (.62 + .38 * n.y);
        vec3 c = vColour * (sky + sun * max(dot(n, uSun), 0.) * .62 * smoothstep(-.05, .1, uSun.y));
        gl_FragColor = vec4(mix(c, mix(vec3(.06, .08, .12), vec3(.66, .80, .91), uDay), .30), 1.);       // a kilometre of air in between
        #include <colorspace_fragment>
      }`,
  }));
  plane.add(hull);
  const lamp = (colour, x, y, z) => { const m = new Mesh(new SphereGeometry(0.42, 10, 8), new MeshBasicMaterial({color: colour})); m.position.set(x, y, z); plane.add(m); return m; };
  const lamps = [lamp('#ff3b30', -5.2, 1.2, -17.4), lamp('#37e07b', -5.2, 1.2, 17.4), lamp('#ffffff', -17.2, 1.3, 0), lamp('#ff5a4d', -2, 2.5, 0)];
  return {plane, lamps};
}

export function createFlyers(uniforms, {shore = 34} = {}) {
  const group = new Group(), gulls = createGulls(uniforms, 4, shore), {plane, lamps} = createAirliner(uniforms);
  group.add(gulls, plane);
  return {
    group, gulls, plane,
    // where: null, or {along: 0..1, n} from daycycle.planeAt; it crosses the window's view of the sea
    update(where, day, seconds) {
      plane.visible = !!where;
      if (!where) return;
      const dir = where.n % 2 ? -1 : 1;
      // about a kilometre out, and quick: it crosses the window in a quarter of a minute
      plane.position.set(-880 - 70 * (where.n % 3), 42 + 10 * (where.n % 3) + 20 * where.along, -140 - dir * (where.along - 0.5) * 1500);
      plane.rotation.set(0, dir * (Math.PI / 2), 0.05);
      lamps.forEach((m, i) => { m.visible = day < 0.5 && (i < 2 || (seconds * (i === 2 ? 1.1 : 0.8)) % 1 < 0.16); });
    },
  };
}
