// Builds public/assets/audio/waves.mp3, the sea outside the window, from a recording of the beach:
//   node scripts/make-waves.mjs "<recording.mp4|wav>"   (needs ffmpeg on the PATH)
//
// The loop is LOOP_START..LOOP_END of the recording: both ends sit in the lull after a breaker, so the gap between
// the last breaker and the first one across the seam (8.1 s) is close to the clip's own rhythm (about 9 s). The
// first FADE seconds of the loop are an equal-power crossfade from what follows LOOP_END into LOOP_START, so the
// sound runs on unbroken from the loop's end into its start.
//
// The file is then padded circularly: PAD seconds of the loop's tail before it and of its head after it. sound.js
// loops between PAD and PAD + length, and if a browser leaves the MP3 encoder's few milliseconds of priming in the
// decoded audio, the loop points still span exactly one period of the same sound, so the seam stays seamless.
//
// The breakers' times in the loop (surf.js) were measured from this recording's loudness: when each one's roar
// starts to rise.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const RATE = 48000, LOOP_START = 7.55, LOOP_END = 68.0, FADE = 2.0, PAD = 0.5;
const LOUDNESS = -29.7;                                     // LUFS, as loud as the old waves.mp3 so WAVES_VOLUME still fits

const source = process.argv[2];
if (!source) { console.error('usage: node scripts/make-waves.mjs <recording>'); process.exit(1); }
const out = fileURLToPath(new URL('../public/assets/audio/waves.mp3', import.meta.url));

const run = (args, input) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', ...args], {input, maxBuffer: 1 << 30});
  if (r.status !== 0) throw new Error(`ffmpeg ${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
};

// mono float samples (the recording is mono in two channels), with the rumble below 30 Hz taken out
const raw = run(['-i', source, '-vn', '-ac', '1', '-ar', String(RATE), '-af', 'highpass=f=30', '-f', 'f32le', '-']);
const x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));

const a = Math.round(LOOP_START * RATE), b = Math.round(LOOP_END * RATE), n = b - a, f = Math.round(FADE * RATE);
if (b + f > x.length) throw new Error('the recording ends before the loop and its crossfade');
const loop = new Float32Array(n);
for (let i = 0; i < n; i++) {
  if (i < f) {
    const th = (i / f) * Math.PI / 2;                      // equal power: the sea's noise does not dip in the middle
    loop[i] = Math.cos(th) * x[b + i] + Math.sin(th) * x[a + i];
  } else loop[i] = x[a + i];
}

const p = Math.round(PAD * RATE), file = new Float32Array(n + 2 * p);
file.set(loop.subarray(n - p), 0); file.set(loop, p); file.set(loop.subarray(0, p), p + n);

// one fixed gain for the whole file (loudnorm's gain would drift, and the loop's two ends would no longer meet)
const pcm = Buffer.from(file.buffer), input = ['-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-'];
const measured = spawnSync('ffmpeg', ['-hide_banner', ...input, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], {input: pcm, maxBuffer: 1 << 30});
const now = Number(/I:\s+(-?[\d.]+) LUFS/.exec(String(measured.stderr))?.[1]);
if (!Number.isFinite(now)) throw new Error('could not measure the loudness');
run(['-y', ...input, '-af', `volume=${(LOUDNESS - now).toFixed(2)}dB`, '-c:a', 'libmp3lame', '-b:a', '96k', out], pcm);
console.log(`waves.mp3: ${(n / RATE).toFixed(4)} s loop between ${PAD} s and ${(PAD + n / RATE).toFixed(4)} s`);
