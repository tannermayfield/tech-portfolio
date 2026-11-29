// blender/out/room.glb (raw Blender export, PNG bakes) -> public/assets/room.glb
// (Draco geometry, KTX2/ETC1S textures). Needs KTX-Software's `toktx` on PATH; the
// optimized file is committed, so CI never runs this.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, statSync} from 'node:fs';
import {delimiter, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const room = fileURLToPath(new URL('../', import.meta.url));
const input = join(room, 'blender/out/room.glb');
const temp = join(room, 'blender/out/room.ktx2.glb');
const output = join(room, 'public/assets/room.glb');
const cli = join(room, 'node_modules/@gltf-transform/cli/bin/cli.js');

for (const dir of ['C:\\Program Files\\KTX-Software\\bin', '/usr/local/bin', '/opt/homebrew/bin']) {
  if (existsSync(dir) && !process.env.PATH.split(delimiter).includes(dir)) process.env.PATH += delimiter + dir;
}
try { execFileSync('toktx', ['--version'], {stdio: 'ignore'}); }
catch { console.error('toktx not found. Install KTX-Software 4.x (https://github.com/KhronosGroup/KTX-Software/releases) and retry.'); process.exit(1); }
if (!existsSync(input)) { console.error(`Missing ${input}. Bake and export the room in Blender first (blender/build_room.py).`); process.exit(1); }

const run = (...args) => execFileSync(process.execPath, [cli, ...args], {stdio: 'inherit'});
mkdirSync(join(room, 'public/assets'), {recursive: true});
run('etc1s', input, temp, '--quality', '255');
run('draco', temp, output);
console.log(`room.glb: ${(statSync(input).size / 1048576).toFixed(1)} MB -> ${(statSync(output).size / 1048576).toFixed(1)} MB`);
