// The 3D side: renderer, loading the baked room, and the camera. It knows node names from
// blender/build_room.py, nothing about menus or app overlays.
import {
  Box3, LoadingManager, MeshBasicMaterial, PerspectiveCamera, Quaternion, Scene, SRGBColorSpace,
  NoToneMapping, TextureLoader, Vector3, WebGLRenderer,
} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';

const BASE = import.meta.env.BASE_URL;
export const ROOM_FOV = 50;

// yaw/pitch of a direction, for a camera that looks down -Z with Euler order YXZ
const anglesOf = d => ({yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(d.y / d.length())});

export async function createScene(host, {onProgress = () => {}, onContextLost = () => {}} = {}) {
  const renderer = new WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;                         // the bake is already tone-mapped
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  host.append(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); onContextLost(); });

  const scene = new Scene();
  const camera = new PerspectiveCamera(ROOM_FOV, innerWidth / innerHeight, 0.05, 50);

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

  const nodes = {}, pickables = [];
  gltf.scene.traverse(node => {
    if (node.name) nodes[node.name] = node;
    if (!node.isMesh) return;
    if (node.userData.baked) {
      const map = node.material.map;
      if (map) { map.colorSpace = SRGBColorSpace; map.anisotropy = renderer.capabilities.getMaxAnisotropy(); }
      node.material = new MeshBasicMaterial({map});
    }
    if (node.userData.screen) node.material = new MeshBasicMaterial({map: poster});
    if (node.userData.object_id) pickables.push(node);
  });
  scene.add(gltf.scene);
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
  }
  function setPose(pose, fov = camera.fov) {
    camera.position.fromArray(pose.position);
    camera.lookAt(new Vector3().fromArray(pose.target));
    if (fov !== camera.fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  const boxOf = id => pickables.filter(mesh => mesh.userData.object_id === id)
    .reduce((box, mesh) => box.union(new Box3().setFromObject(mesh)), new Box3());
  const toScreen = v => {
    const p = v.clone().project(camera);
    return {x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight};
  };

  setLook(look);
  // Nothing in the room is visible behind a full-window app, so drawing pauses meanwhile.
  let frames = 0;
  const draw = () => { frames++; renderer.render(scene, camera); };
  renderer.setAnimationLoop(draw);

  return {
    camera,
    setLook,
    getLook: () => ({...look}),
    pickables: () => pickables,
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
      const screen = pickables.find(mesh => mesh.userData.object_id === id && mesh.userData.screen);
      return toScreen((screen ? new Box3().setFromObject(screen) : boxOf(id)).getCenter(new Vector3()));
    },
    // screen-space rectangle of a node's world bounding box
    projectBox: name => {
      const box = new Box3().setFromObject(nodes[name]), pts = [];
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(toScreen(new Vector3(x, y, z)));
      return {left: Math.min(...pts.map(p => p.x)), right: Math.max(...pts.map(p => p.x)), top: Math.min(...pts.map(p => p.y)), bottom: Math.max(...pts.map(p => p.y))};
    },
    setPose,
    resize,
    setPaused: paused => renderer.setAnimationLoop(paused ? null : draw),
    frames: () => frames,
    dispose: () => { renderer.setAnimationLoop(null); renderer.dispose(); },
  };
}
