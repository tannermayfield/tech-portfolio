import { execSync } from 'node:child_process';
import { cp, mkdir, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// The room (room/) is its own Vite + Three.js app. Build it and ship its dist/ at /room/,
// next to the portfolio and /session-tv/, like package-session-tv.mjs does for SessionTV.
const root = new URL('../', import.meta.url);
const dist = new URL('room/dist/', root);
const output = new URL('out/room/', root);

execSync('npm run build --prefix room', { cwd: fileURLToPath(root), stdio: 'inherit' });
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(fileURLToPath(dist), fileURLToPath(output), { recursive: true });
for (const file of ['index.html', 'assets/room.glb']) {
  await stat(new URL(file, output)).catch(() => { throw new Error(`Room build is missing ${file}`); });
}
console.log('Packaged the room at out/room/.');
