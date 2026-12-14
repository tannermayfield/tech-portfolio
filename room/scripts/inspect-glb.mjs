// Read an optimized room GLB (Draco + KTX2) and report what the browser will get:
// node names, extras, world bounding boxes and texture types. Used by tests/assets.test.mjs
// and handy on the command line: `node scripts/inspect-glb.mjs public/assets/room.glb`.
import {NodeIO, getBounds} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import {fileURLToPath} from 'node:url';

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
    textures: root.listTextures().map(texture => ({name: texture.getName(), mime: texture.getMimeType(), size: texture.getImage()?.byteLength ?? 0})),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const room = await readRoom(process.argv[2] || 'public/assets/room.glb');
  for (const name of room.names) console.log(name, JSON.stringify(room.extras(name)), JSON.stringify(room.bounds(name)));
  console.table(room.textures);
}
