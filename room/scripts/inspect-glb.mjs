// Read an optimized room GLB (Draco + KTX2) and report what the browser will get:
// node names, extras, world bounding boxes and texture types. Used by tests/assets.test.mjs
// and handy on the command line: `node scripts/inspect-glb.mjs public/assets/room.glb`.
import {NodeIO, getBounds} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

// a KTX2 texture's size and its Basis encoding, read from the file's header and data format descriptor
const MODELS = {163: 'ETC1S', 166: 'UASTC'};
function ktx2(texture) {
  const image = texture.getImage();
  return texture.getMimeType() === 'image/ktx2' && image ? header(image) : {};
}
function header(image) {
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength), dfd = view.getUint32(48, true);
  return {width: view.getUint32(20, true), height: view.getUint32(24, true), levels: Math.max(1, view.getUint32(40, true)), encoding: MODELS[view.getUint8(dfd + 12)] ?? 'other'};
}

export async function readRoom(path) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder': await draco3d.createDecoderModule()});
  const doc = await io.read(path);
  const root = doc.getRoot();
  const nodes = Object.fromEntries(root.listNodes().map(node => [node.getName(), node]));
  return {
    doc,
    names: Object.keys(nodes),
    extras: name => nodes[name]?.getExtras() ?? {},
    bounds: name => getBounds(nodes[name]),
    position: name => nodes[name].getWorldTranslation(),
    worldMatrix: name => nodes[name].getWorldMatrix(),
    // world-space vertex positions of a mesh node, as [x, y, z] triples
    vertices: name => {
      const node = nodes[name], m = node.getWorldMatrix(), out = [];
      for (const prim of node.getMesh()?.listPrimitives() ?? []) {
        const pos = prim.getAttribute('POSITION'), v = [0, 0, 0];
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, v);
          out.push([0, 1, 2].map(r => m[r] * v[0] + m[r + 4] * v[1] + m[r + 8] * v[2] + m[r + 12]));
        }
      }
      return out;
    },
    // the textures inside the file, then the night bakes its materials name beside it (extras.nightMap)
    textures: [
      ...root.listTextures().map(texture => ({name: texture.getName(), mime: texture.getMimeType(), size: texture.getImage()?.byteLength ?? 0, ...ktx2(texture)})),
      ...root.listMaterials().map(m => m.getExtras().nightMap).filter(Boolean).map(file => {
        const image = readFileSync(join(dirname(path), file));
        return {name: file.replace(/^.*\//, '').replace(/\.ktx2$/, ''), mime: 'image/ktx2', size: image.byteLength, external: file, ...header(image)};
      }),
    ],
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const room = await readRoom(process.argv[2] || 'public/assets/room.glb');
  for (const name of room.names) console.log(name, JSON.stringify(room.extras(name)), JSON.stringify(room.bounds(name)));
  console.table(room.textures);
}
