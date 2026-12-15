import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BREAKERS, SURF_LOOP, surfPhase} from '../src/surf.js';

const near = (actual, expected, eps, what) => assert.ok(Math.abs(actual - expected) <= eps, `${what}: ${actual} ≉ ${expected} ± ${eps}`);
const n = BREAKERS.length;

test('the breakers are in order, inside the loop, and between half and all of the loudest', () => {
  BREAKERS.forEach(([t, loud], i) => {
    assert.ok(t > 0 && t < SURF_LOOP, `breaker ${i} at ${t}`);
    if (i) assert.ok(t > BREAKERS[i - 1][0], `breaker ${i} after the one before`);
    assert.ok(loud > .5 && loud <= 1, `breaker ${i} loudness ${loud}`);
  });
  assert.equal(Math.max(...BREAKERS.map(([, loud]) => loud)), 1);
});

test('the sea is at a whole wave exactly as each breaker is heard', () => {
  BREAKERS.forEach(([t], k) => {
    near(surfPhase(t), k, 1e-9, `breaker ${k}`);
    near(surfPhase(t + SURF_LOOP), k + n, 1e-9, `breaker ${k}, one loop on`);
  });
});

test('the waves only come in, never jolt, and run straight on round the loop', () => {
  const dt = 0.01;
  let last = surfPhase(-SURF_LOOP), lastSpeed = null;
  for (let t = -SURF_LOOP + dt; t < 2 * SURF_LOOP; t += dt) {
    const w = surfPhase(t), speed = (w - last) / dt;
    assert.ok(speed > 0, `the sea runs backwards at ${t.toFixed(2)} s`);
    assert.ok(speed < 0.25, `the sea races at ${t.toFixed(2)} s: ${speed}`);
    if (lastSpeed !== null) assert.ok(Math.abs(speed - lastSpeed) < 0.002, `the waves' speed jumps at ${t.toFixed(2)} s`);
    last = w; lastSpeed = speed;
  }
  near(surfPhase(SURF_LOOP - 1e-9), surfPhase(SURF_LOOP), 1e-6, 'the loop joins');
});

// MPEG-1 Layer III frame headers: how long waves.mp3 plays, so the loop points sound.js uses lie inside it
function mp3Seconds(bytes) {
  const rates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], hz = [44100, 48000, 32000];
  let i = 0, seconds = 0;
  if (bytes.toString('latin1', 0, 3) === 'ID3') i = 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]);
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xfe) !== 0xfa) { i++; continue; }
    const rate = rates[bytes[i + 2] >> 4] * 1000, sr = hz[(bytes[i + 2] >> 2) & 3], pad = (bytes[i + 2] >> 1) & 1;
    if (!rate || !sr) { i++; continue; }
    seconds += 1152 / sr; i += Math.floor(144 * rate / sr) + pad;
  }
  return seconds;
}

test('waves.mp3 holds the whole loop and its padding either side', () => {
  const seconds = mp3Seconds(readFileSync(new URL('../public/assets/audio/waves.mp3', import.meta.url)));
  near(seconds, SURF_LOOP + 1, 0.1, 'waves.mp3 length');
});
