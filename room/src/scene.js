// The 3D side: renderer, loading the baked room, and the camera. It knows node names from
// blender/build_room.py, nothing about menus or app overlays.
import {
  Box3, Color, LoadingManager, PMREMGenerator, MeshBasicMaterial, PerspectiveCamera, Quaternion, Scene, SRGBColorSpace,
  NoToneMapping, ShaderMaterial, TextureLoader, Vector3, WebGLRenderer,
} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createBeach} from './beach.js';
import {handAngles} from './daycycle.js';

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
  const gltf = await new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx2)
    .loadAsync(`${BASE}assets/room.glb`, event => { if (event.total) onProgress(Math.min(0.95, event.loaded / event.total)); });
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
      const night = node.material.emissiveMap;
      if (night) { night.colorSpace = SRGBColorSpace; night.anisotropy = renderer.capabilities.getMaxAnisotropy(); }
      node.material = twoLightMaterial(map, night, light);
    }
    if (node.userData.clock) node.material = new MeshBasicMaterial({color: '#1d1a17'});
    if (node.userData.screen) node.material = screenMaterial;
    if (own(node, 'object_id')) pickables.push(node);
  });
  scene.add(gltf.scene);
  const beach = createBeach();
  scene.add(beach.group);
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

  return {
    camera,
    setLook,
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
    // The time of day: sky and sea, the two baked lightings, and the wall clock's hands (clockHour).
    // Returns the ambient tint for the few parts with a single bake (the TV's controls).
    setTime: (hour, elapsedMs, options = {}) => {
      const s = beach.update(hour, elapsedMs, {...options, pixels: renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))}), day = light.day.value, night = light.night.value;
      day.setRGB(1, 1, 1).lerp(new Color(1.0, 0.64, 0.42), s.warm * 0.8).multiplyScalar(0.05 + 0.95 * s.day);
      if (s.day < 0.5) day.lerp(new Color(0.030, 0.045, 0.085), (1 - s.day * 2) * 0.8);      // moonlit blue, not black
      night.setScalar(s.lamps * 1.15);
      const hands = handAngles(options.clockHour ?? hour);
      if (nodes.Clock_Hour) nodes.Clock_Hour.rotation.z = (-hands.hour * Math.PI) / 180;
      if (nodes.Clock_Minute) nodes.Clock_Minute.rotation.z = (-hands.minute * Math.PI) / 180;
      const ambient = new Color(day.r + night.r * 0.50, day.g + night.g * 0.40, day.b + night.b * 0.30);
      const bright = Math.max(ambient.r, ambient.g, ambient.b);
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
