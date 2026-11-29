// Copy three's Draco and Basis (KTX2) decoders next to the app so the loaders can fetch them.
import {cp, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const room = new URL('../', import.meta.url);
const libs = new URL('node_modules/three/examples/jsm/libs/', room);
for (const [from, to] of [['draco/gltf/', 'public/draco/'], ['basis/', 'public/basis/']]) {
  await mkdir(new URL(to, room), {recursive: true});
  await cp(fileURLToPath(new URL(from, libs)), fileURLToPath(new URL(to, room)), {recursive: true});
}
