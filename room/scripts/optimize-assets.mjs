// blender/out/room.glb (raw Blender export, PNG bakes) -> public/assets/room.glb
// (Draco geometry, KTX2/UASTC textures). Needs KTX-Software's `toktx` on PATH; the
// optimized file is committed, so CI never runs this.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {prune} from '@gltf-transform/functions';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {delimiter, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const room = fileURLToPath(new URL('../', import.meta.url));
const input = join(room, 'blender/out/room.glb');
const temp = join(room, 'blender/out/room.ktx2.glb'), lean = join(room, 'blender/out/room.lean.glb'), walls = join(room, 'blender/out/room.walls.glb');
const output = join(room, 'public/assets/room.glb'), nightDir = join(room, 'public/assets/night'), split = join(room, 'blender/out/room.split.glb');
const cli = join(room, 'node_modules/@gltf-transform/cli/bin/cli.js');

for (const dir of ['C:\\Program Files\\KTX-Software\\bin', '/usr/local/bin', '/opt/homebrew/bin']) {
  if (existsSync(dir) && !process.env.PATH.split(delimiter).includes(dir)) process.env.PATH += delimiter + dir;
}
try { execFileSync('toktx', ['--version'], {stdio: 'ignore'}); }
catch { console.error('toktx not found. Install KTX-Software 4.x (https://github.com/KhronosGroup/KTX-Software/releases) and retry.'); process.exit(1); }
if (!existsSync(input)) { console.error(`Missing ${input}. Bake and export the room in Blender first (blender/build_room.py).`); process.exit(1); }

const run = (...args) => execFileSync(process.execPath, [cli, ...args], {stdio: 'inherit'});
mkdirSync(join(room, 'public/assets'), {recursive: true});

// baked surfaces are drawn unlit, so their normals are dead weight
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(input);
for (const mesh of doc.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) if (prim.getMaterial()?.getName().startsWith('Baked_')) prim.setAttribute('NORMAL', null);
}
await doc.transform(prune({keepAttributes: true, keepLeaves: true, keepExtras: true}));
await io.write(lean, doc);

// Graphics before download size: every bake is UASTC, which keeps soft lamplight gradients free of blocks and small
// print crisp, and stays compressed on the graphics card (a byte a texel). No RDO: it saves download but shows as
// blocks in the night walls' lamplight.
// the globe is always drawn live from its own colour map (scene.js globeMaterial, uLive 1): its bake is never seen
run('resize', lean, walls, '--pattern', 'globe_bake*', '--width', '256', '--height', '256');
run('uastc', walls, temp, '--level', '2', '--zstd', '18');

// GitHub refuses files over 100 MB, so the night bakes leave room.glb: each is written beside it as its own KTX2 file,
// and its material names the file (extras.nightMap) for scene.js to load alongside the room
const parts = await io.read(temp);
rmSync(nightDir, {recursive: true, force: true}); mkdirSync(nightDir, {recursive: true});
for (const material of parts.getRoot().listMaterials()) {
  const night = material.getEmissiveTexture();
  if (!night || night.getMimeType() !== 'image/ktx2') continue;
  const file = `night/${night.getName()}.ktx2`;
  writeFileSync(join(room, 'public/assets', file), night.getImage());
  material.setEmissiveTexture(null).setExtras({...material.getExtras(), nightMap: file});
}
writeFileSync(join(nightDir, 'index.json'), JSON.stringify([...new Set(parts.getRoot().listMaterials().map(m => m.getExtras().nightMap).filter(Boolean))]));
await parts.transform(prune({keepAttributes: true, keepLeaves: true, keepExtras: true}));
await io.write(split, parts);
run('draco', split, output);
console.log(`room.glb: ${(statSync(input).size / 1048576).toFixed(1)} MB -> ${(statSync(output).size / 1048576).toFixed(1)} MB`);

// the globe's own colour map, for lighting it live while it spins (scene.js globeMaterial): Blender writes it while building
const sharp = (await import('sharp')).default, globe = join(room, 'public/assets/globe-map.jpg');
await sharp(join(room, 'blender/out/globe_map.png')).resize(1024, 512).jpeg({quality: 80, progressive: true, mozjpeg: true}).toFile(globe);
console.log(`globe-map.jpg: ${(statSync(globe).size / 1024).toFixed(0)} KB`);
