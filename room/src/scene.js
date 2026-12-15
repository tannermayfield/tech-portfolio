// The 3D side: renderer, loading the baked room, and the camera. It knows node names from
// blender/build_room.py, nothing about menus or app overlays.
import {
  Box3, BoxGeometry, CanvasTexture, Color, LoadingManager, Raycaster, Vector2, Mesh, PMREMGenerator, MeshBasicMaterial, PerspectiveCamera, Quaternion, Scene, SRGBColorSpace,
  NoToneMapping, RepeatWrapping, ShaderMaterial, TextureLoader, Vector3, WebGLRenderer,
} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createBeach} from './beach.js';
import {createGlass} from './glass.js';
import {createLabels} from './labels.js';
import {handAngles} from './daycycle.js';
import {toThree} from './zoom.js';

const BASE = import.meta.env.BASE_URL;
export const ROOM_FOV = 50;

// yaw/pitch of a direction, for a camera that looks down -Z with Euler order YXZ
const anglesOf = d => ({yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(d.y / d.length())});

// The CRT face. The lit area is a box of half-size (sx, sy) around the centre; the picture is
// squashed into it, as a collapsing raster squashes it, with a soft white-hot glow on top.
// Fully on ({1, 1, 0, 1}) it draws the poster exactly, so the hand-off still matches.
function crtMaterial(map) {
  return new ShaderMaterial({
    uniforms: {map: {value: map}, sx: {value: 0}, sy: {value: 0}, glow: {value: 0}, image: {value: 0}},
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map; uniform float sx, sy, glow, image;
      varying vec2 vUv;
      void main() {
        vec2 d = abs(vUv - 0.5) * 2.0;
        float fx = 1.0 - smoothstep(sx, sx + 0.004 + 0.03 * glow * (1.0 - sx), d.x);
        float fy = 1.0 - smoothstep(sy, sy + 0.004 + 0.02 * glow * (1.0 - sy), d.y);
        float lit = fx * fy;
        vec2 squashed = clamp(0.5 + (vUv - 0.5) / max(vec2(sx, sy), vec2(1e-4)), 0.0, 1.0);
        vec3 picture = texture2D(map, squashed).rgb * image;
        vec3 hot = vec3(0.82, 0.9, 1.0) * glow;
        vec3 glass = vec3(0.003, 0.004, 0.004) + 0.012 * smoothstep(0.2, 1.0, vUv.y) * (1.0 - d.x);
        gl_FragColor = vec4(mix(glass, picture + hot, lit), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

// A surface baked twice, by daylight and by lamplight, blended live as the day passes.
function twoLightMaterial(day, night, light) {
  const material = new MeshBasicMaterial({map: day});
  if (!night) return material;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {nightMap: {value: night}, uDayLight: light.day, uNightLight: light.night});
    shader.fragmentShader = 'uniform sampler2D nightMap; uniform vec3 uDayLight, uNightLight;\n' + shader.fragmentShader.replace('#include <map_fragment>',
      'diffuseColor.rgb *= texture2D(map, vMapUv).rgb * uDayLight + texture2D(nightMap, vMapUv).rgb * uNightLight;');
  };
  material.customProgramCacheKey = () => 'two-light';
  return material;
}

// The globe, lit live so it can turn: its own colour map under the room's two lights (the window by day, the
// pendant at night), blended in over its bake (uLive) before it starts to spin. Blender places the ball with its
// axis tipped 12 degrees sideways as seen from the middle of the room (furnish.py globe).
const GLOBE_TILT = (12 * Math.PI) / 180;
function globeMaterial(baked, map, light) {
  return new ShaderMaterial({
    uniforms: {baked: {value: baked}, map: {value: map}, base: {value: map}, uLive: {value: 0}, uDayLight: light.day, uNightLight: light.night,
      uWindow: {value: new Vector3(-1, 0.32, 0.1).normalize()}, uLamp: {value: new Vector3(-3.07, 1.28, -0.9).normalize()}},
    vertexShader: /* glsl */`varying vec2 vUv; varying vec3 vN;
      void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */`uniform sampler2D baked, map; uniform float uLive; uniform vec3 uDayLight, uNightLight, uWindow, uLamp; varying vec2 vUv; varying vec3 vN;
      void main() {
        vec3 n = normalize(vN), albedo = texture2D(map, vUv).rgb;
        vec3 day = uDayLight * (.50 + .26 * n.y + .55 * max(dot(n, uWindow), 0.)), lamp = uNightLight * (.30 + .55 * max(dot(n, uLamp), 0.)) * vec3(1., .86, .66);
        vec3 live = albedo * (day + lamp);
        gl_FragColor = vec4(mix(texture2D(baked, vUv).rgb, live, uLive), 1.);
        #include <colorspace_fragment>
      }`,
  });
}

export async function createScene(host, {onProgress = () => {}, onContextLost = () => {}} = {}) {
  const renderer = new WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;                         // the bake is already tone-mapped
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  host.append(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); onContextLost(); });

  const scene = new Scene();
  const camera = new PerspectiveCamera(ROOM_FOV, innerWidth / innerHeight, 0.05, 2000);   // the sea's horizon is far outside

  const manager = new LoadingManager();
  // three (r180+) locates its Draco and Basis decoders itself; Vite bundles them.
  const draco = new DRACOLoader(manager);
  const ktx2 = new KTX2Loader(manager).detectSupport(renderer);
  // The night bakes ship beside room.glb (each baked material names its file, extras.nightMap): one file over 100 MB
  // would not fit on GitHub. night/index.json lists them, so they download alongside room.glb rather than after it,
  // and the room shows only once it has both lightings.
  const nightFiles = await (await fetch(`${BASE}assets/night/index.json`)).json();
  let glbShare = 0, nightsDone = 0;
  const progress = () => onProgress(Math.min(0.95, 0.6 * glbShare + 0.35 * nightsDone / Math.max(1, nightFiles.length)));
  const nightLoads = Promise.all(nightFiles.map(async file => {
    const texture = await ktx2.loadAsync(`${BASE}assets/${file}`);
    texture.wrapS = texture.wrapT = RepeatWrapping;                // as the glTF's own samplers
    nightsDone++; progress();
    return [file, texture];
  }));
  const [gltf, nightList] = await Promise.all([
    new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx2)
      .loadAsync(`${BASE}assets/room.glb`, event => { if (event.total) { glbShare = event.loaded / event.total; progress(); } }),
    nightLoads,
  ]);
  const nightMaps = new Map(nightList);
  const poster = await new TextureLoader(manager).loadAsync(`${BASE}assets/tv-poster.jpg`);
  draco.dispose();
  poster.colorSpace = SRGBColorSpace;
  poster.flipY = false;                                          // glTF UV convention
  poster.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const screenMaterial = crtMaterial(poster);
  const nodes = {}, pickables = [], controlMeshes = [];
  const light = {day: {value: new Color(1, 1, 1)}, night: {value: new Color(0, 0, 0)}};
  // The TV's knob, buttons, trim and antennas are seen close up: real materials, lit by a
  // soft studio environment rather than baked. A part with several materials is a group.
  const pmrem = new PMREMGenerator(renderer), studio = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  pmrem.dispose();
  const hardware = [];
  const own = (node, key) => { for (let n = node; n; n = n.parent) if (n.userData?.[key] !== undefined) return n.userData[key]; return undefined; };
  gltf.scene.traverse(node => {
    if (node.name) nodes[node.name] = node;
    if (!node.isMesh) return;
    const control = own(node, 'control'), display = own(node, 'display');
    if (control) controlMeshes.push(node);
    if (own(node, 'hardware') || (control && !display)) {
      node.material = node.material.clone();
      node.material.envMap = studio;
      node.userData.tint = node.material.color.clone();
      hardware.push(node);
    }
    if (node.userData.baked) {
      const map = node.material.map;
      if (map) { map.colorSpace = SRGBColorSpace; map.anisotropy = renderer.capabilities.getMaxAnisotropy(); }
      const night = nightMaps.get(node.material.userData.nightMap) ?? null;
      if (night) { night.colorSpace = SRGBColorSpace; night.anisotropy = renderer.capabilities.getMaxAnisotropy(); }
      node.material = twoLightMaterial(map, night, light);
    }
    if (node.userData.clock) node.material = new MeshBasicMaterial({color: '#1d1a17'});
    if (node.userData.screen) node.material = screenMaterial;
    if (own(node, 'object_id')) pickables.push(node);
  });
  scene.add(gltf.scene);
  // The globe turns about its own axis through its centre; its pose at load is where the spin starts.
  const globe = nodes.GlobeBaked?.isMesh ? nodes.GlobeBaked : null;
  let globeSpin = null;
  if (globe) {
    globe.geometry.computeVertexNormals();                       // the export drops a bake's normals
    globe.geometry.computeBoundingSphere();
    const view = toThree([3.07, -0.25, 0]).normalize();           // from the middle of the room to the globe, level
    globeSpin = {
      centre: globe.localToWorld(globe.geometry.boundingSphere.center.clone()),
      axis: new Vector3(0, 1, 0).applyAxisAngle(view, GLOBE_TILT),
      position: globe.position.clone(), quaternion: globe.quaternion.clone(), angle: 0, material: null,
    };
  }
  const ray = new Raycaster();
  const beach = createBeach();
  scene.add(beach.group);
  const glass = createGlass();
  scene.add(glass.mesh);
  const labels = createLabels({anisotropy: renderer.capabilities.getMaxAnisotropy()});
  for (const mesh of labels.meshes) scene.add(mesh);
  scene.updateMatrixWorld(true);
  onProgress(1);

  const worldPos = name => nodes[name].getWorldPosition(new Vector3());
  const spawn = {position: worldPos('Spawn').toArray(), target: worldPos('SpawnTarget').toArray()};
  const base = anglesOf(worldPos('SpawnTarget').sub(worldPos('Spawn')));
  let look = {yaw: 0, pitch: 0};

  function setLook(next) {
    look = {...next};
    camera.position.fromArray(spawn.position);
    camera.rotation.set(base.pitch + look.pitch, base.yaw + look.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();          // clicks between now and the next draw must use this view
  }
  function setPose(pose, fov = camera.fov) {
    camera.position.fromArray(pose.position);
    camera.lookAt(new Vector3().fromArray(pose.target));
    camera.updateMatrixWorld();
    if (fov !== camera.fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  const boxOf = id => pickables.filter(mesh => own(mesh, 'object_id') === id)
    .reduce((box, mesh) => box.union(new Box3().setFromObject(mesh)), new Box3());
  const toScreen = v => {
    const p = v.clone().project(camera);
    return {x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight};
  };

  setLook(look);
  // Nothing in the room is visible behind a full-window app, so drawing pauses meanwhile.
  let frames = 0;
  const beforeDraw = new Set();
  const draw = now => { frames++; for (const fn of beforeDraw) fn(now); renderer.render(scene, camera); };
  renderer.setAnimationLoop(draw);

  // Invisible boxes that make furniture pickable (objects.js box, in Blender metres).
  function addHotspots(objects) {
    for (const object of objects) {
      if (!object.box) continue;
      const [a, b] = object.box.map(toThree), min = a.clone().min(b), max = a.clone().max(b);
      const mesh = new Mesh(new BoxGeometry(...max.clone().sub(min).toArray()), new MeshBasicMaterial({visible: false}));
      mesh.position.copy(min).add(max).multiplyScalar(0.5);
      mesh.name = `Hotspot_${object.id}`; mesh.userData.object_id = object.id;
      scene.add(mesh); mesh.updateMatrixWorld(); pickables.push(mesh); nodes[mesh.name] = mesh;
    }
  }

  return {
    camera,
    setLook,
    addHotspots,
    add: object => scene.add(object),
    // The globe: fade its live lighting in (1) or out (0), and turn it about its axis (radians, absolute).
    globe: {
      async setLive(live) {
        if (!globeSpin) return;
        if (!globeSpin.material) {
          const map = await new TextureLoader().loadAsync(`${BASE}assets/globe-map.jpg`);
          map.colorSpace = SRGBColorSpace; map.flipY = false; map.anisotropy = renderer.capabilities.getMaxAnisotropy();
          const material = node => node.material;
          globeSpin.material = globeMaterial(material(globe).map, map, light);
          globe.material = globeSpin.material;
        }
        globeSpin.material.uniforms.uLive.value = live;
      },
      live: () => globeSpin?.material?.uniforms.uLive.value ?? 0,
      spin(angle) {
        if (!globeSpin) return;
        const turn = new Quaternion().setFromAxisAngle(globeSpin.axis, angle);
        globe.quaternion.copy(turn).multiply(globeSpin.quaternion);
        globe.position.copy(globeSpin.position).sub(globeSpin.centre).applyQuaternion(turn).add(globeSpin.centre);
        globe.updateMatrixWorld();
        globeSpin.angle = angle;
      },
      angle: () => globeSpin?.angle ?? 0,
      // the colour map as an image, to draw the countries over (learn.js)
      async mapImage() { await this.setLive(this.live()); return globeSpin.material.uniforms.base.value.image; },
      // draw the globe from this canvas instead of its own map (null: its own map again)
      setMap(canvas) {
        const u = globeSpin?.material?.uniforms;
        if (!u) return;
        if (!canvas) { u.map.value = u.base.value; return; }
        if (u.map.value?.image !== canvas) {
          const texture = new CanvasTexture(canvas);
          texture.colorSpace = SRGBColorSpace; texture.flipY = false; texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
          u.map.value = texture;
        }
        u.map.value.needsUpdate = true;
      },
      // the texture coordinates of the globe under a point on the screen, or null off it
      uvAt(x, y) {
        if (!globeSpin) return null;
        ray.setFromCamera(new Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
        const hit = ray.intersectObject(globe, false)[0];
        return hit?.uv ? [hit.uv.x, hit.uv.y] : null;
      },
      // the spin angle that turns this longitude and latitude to face the camera (as near the current angle as can be)
      angleToFace(lon, lat) {
        if (!globeSpin) return 0;
        const uv = globe.geometry.attributes.uv, pos = globe.geometry.attributes.position, u = (lon + 180) / 360, v = (90 - lat) / 180;
        let best = 0, far = Infinity;
        for (let i = 0; i < uv.count; i++) {
          const d = (uv.getX(i) - u) ** 2 + (uv.getY(i) - v) ** 2;
          if (d < far) { far = d; best = i; }
        }
        const flat = vector => vector.sub(globeSpin.axis.clone().multiplyScalar(vector.dot(globeSpin.axis)));
        const there = flat(globe.localToWorld(new Vector3().fromBufferAttribute(pos, best)).sub(globeSpin.centre));
        const eye = flat(camera.position.clone().sub(globeSpin.centre));
        return globeSpin.angle + Math.atan2(globeSpin.axis.dot(there.clone().cross(eye)), there.dot(eye));
      },
    },
    getLook: () => ({...look}),
    pickables: () => pickables,
    controls: () => controlMeshes,
    controlOf: hit => own(hit?.object, 'control') ?? null,
    nodeNameOf: mesh => { for (let n = mesh; n; n = n.parent) if (n.userData?.object_id) return n.name; return mesh.name; },
    node: name => nodes[name] ?? null,
    // screen position of a node's world-space centre
    nodePoint: name => toScreen(new Box3().setFromObject(nodes[name]).getCenter(new Vector3())),
    objectIdOf: hit => {
      for (let node = hit?.object; node; node = node.parent) if (node.userData?.object_id) return node.userData.object_id;
      return null;
    },
    anchorOf: id => {
      const anchor = nodes[`Anchor_${id}`];
      return {
        position: anchor.getWorldPosition(new Vector3()),
        normal: new Vector3(0, 0, 1).applyQuaternion(anchor.getWorldQuaternion(new Quaternion())),
      };
    },
    spawnPose: () => ({position: [...spawn.position], target: [...spawn.target]}),
    // the screen centre of the object's visible face: what a person would click
    screenPoint: id => {
      const screen = pickables.find(mesh => own(mesh, 'object_id') === id && mesh.userData.screen);
      return toScreen((screen ? new Box3().setFromObject(screen) : boxOf(id)).getCenter(new Vector3()));
    },
    // screen-space rectangle of the TV glass's flat edge (the bulge leans 12 mm toward the
    // camera, so the whole bounding box would project a little too big)
    screenRect: () => {
      const box = new Box3().setFromObject(nodes.TVScreen);
      const a = toScreen(new Vector3(box.min.x, box.max.y, box.min.z)), b = toScreen(new Vector3(box.max.x, box.min.y, box.min.z));
      return {left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y)};
    },
    // screen-space rectangle of a node's world bounding box
    projectBox: name => {
      const box = new Box3().setFromObject(nodes[name]), pts = [];
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(toScreen(new Vector3(x, y, z)));
      return {left: Math.min(...pts.map(p => p.x)), right: Math.max(...pts.map(p => p.x)), top: Math.min(...pts.map(p => p.y)), bottom: Math.max(...pts.map(p => p.y))};
    },
    setPose,
    resize,
    // Resolves once the graphics card has every texture (in view or not) and has drawn a frame.
    // Uploading can hold a slow one for seconds; that belongs behind the loader, not after it.
    warmUp: async () => {
      renderer.setAnimationLoop(null);         // frames queued meanwhile would only be a backlog
      const textures = new Set();
      scene.traverse(node => {
        for (const material of [node.material ?? []].flat()) {
          for (const value of [...Object.values(material), ...Object.values(material.uniforms ?? {}).map(u => u?.value)]) if (value?.isTexture) textures.add(value);
        }
      });
      for (const texture of textures) if (!texture.isRenderTargetTexture && texture.image) renderer.initTexture(texture);
      draw(performance.now());
      const gl = renderer.getContext(), fence = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) { renderer.setAnimationLoop(draw); return; }
      gl.flush();
      while (!gl.isContextLost() && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise(resolve => setTimeout(resolve, 30));
      gl.deleteSync(fence);
      renderer.setAnimationLoop(draw);
    },
    onFrame: fn => beforeDraw.add(fn),
    light,                                    // {day, night}: the two lightings' tints as uniforms, for things lit live (hoop.js's ball)
    // The time of day: sky and sea, the two baked lightings, and the wall clock's hands (clockHour).
    // Returns the ambient tint for the few parts with a single bake (the TV's controls).
    setTime: (hour, elapsedMs, options = {}) => {
      const s = beach.update(hour, elapsedMs, {...options, pixels: renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))}), day = light.day.value, night = light.night.value;
      // Morning is low golden sun: warm, a little softer and dimmer than midday. Night is moonlight, cool and blue,
      // with the lamps a warm incandescent amber against it, so the two read as different times, not just brightness.
      day.setRGB(1, 1, 1).lerp(new Color(1.0, 0.66, 0.40), s.warm * 0.85).multiplyScalar((0.05 + 0.95 * s.day) * (1 - 0.12 * s.warm));
      if (s.day < 0.5) day.lerp(new Color(0.028, 0.046, 0.098), (1 - s.day * 2) * 0.85);     // moonlit blue, not black
      night.setRGB(1.22, 1.10, 0.92).multiplyScalar(s.lamps);
      const hands = handAngles(options.clockHour ?? hour);
      if (nodes.Clock_Hour) nodes.Clock_Hour.rotation.z = (-hands.hour * Math.PI) / 180;
      if (nodes.Clock_Minute) nodes.Clock_Minute.rotation.z = (-hands.minute * Math.PI) / 180;
      const ambient = new Color(day.r + night.r * 0.50, day.g + night.g * 0.40, day.b + night.b * 0.30);
      const bright = Math.max(ambient.r, ambient.g, ambient.b);
      glass.setLight(day); labels.setLight(ambient);
      for (const mesh of hardware) {                       // reflections dim with the room; colour follows its warmth
        mesh.material.envMapIntensity = 0.12 + 0.68 * bright;
        mesh.material.color.copy(mesh.userData.tint).multiply(new Color(ambient.r / bright, ambient.g / bright, ambient.b / bright));
      }
      return ambient;
    },
    outside: () => beach.state(),
    showPlane: along => beach.showPlane(along),
    clock: () => ({hour: -(nodes.Clock_Hour?.rotation.z ?? 0) * 180 / Math.PI, minute: -(nodes.Clock_Minute?.rotation.z ?? 0) * 180 / Math.PI}),
    // the CRT's state: {sx, sy, glow, image} from power.js crtFrame
    setScreen: frame => { for (const k of ['sx', 'sy', 'glow', 'image']) screenMaterial.uniforms[k].value = frame[k]; },
    setPaused: paused => renderer.setAnimationLoop(paused ? null : draw),
    frames: () => frames,
    dispose: () => { renderer.setAnimationLoop(null); beach.dispose(); renderer.dispose(); },
  };
}
