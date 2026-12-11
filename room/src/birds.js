// Birds outside the window, made on the spot with Web Audio (no recordings to download). A few kinds of song — a
// whistled phrase, a two-note "fee-bee", a trill, a single chip — each sung by a bird with its own pitch and place
// left or right, now and then; more often, and louder, the higher the level (daycycle.js birdLevel: the morning).
// Heard through the glass, so a little dull and quiet under the sea.
const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];

export function createBirds(ctx, out) {
  const glass = ctx.createBiquadFilter();
  glass.type = 'lowpass'; glass.frequency.value = 6500; glass.Q.value = 0.3;
  const master = ctx.createGain();
  master.gain.value = 0;
  glass.connect(master); master.connect(out);
  let level = 0, timer = 0;
  const birds = Array.from({length: 5}, () => ({pitch: rand(0.85, 1.2), pan: rand(-0.7, 0.7), song: pick(['whistle', 'whistle', 'feebee', 'trill', 'chip'])}));

  // one note: a sine sliding from f0 to f1, with a quick rise and a soft fall, and a faint overtone for a reedy edge
  function note(bird, t, f0, f1, dur, vol) {
    const osc = ctx.createOscillator(), over = ctx.createOscillator(), env = ctx.createGain(), overGain = ctx.createGain(), pan = ctx.createStereoPanner();
    osc.frequency.setValueAtTime(f0 * bird.pitch, t); osc.frequency.exponentialRampToValueAtTime(f1 * bird.pitch, t + dur);
    over.frequency.setValueAtTime(2 * f0 * bird.pitch, t); over.frequency.exponentialRampToValueAtTime(2 * f1 * bird.pitch, t + dur);
    overGain.gain.value = 0.12;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.012, dur / 3));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    pan.pan.value = bird.pan;
    osc.connect(env); over.connect(overGain); overGain.connect(env); env.connect(pan); pan.connect(glass);
    for (const o of [osc, over]) { o.start(t); o.stop(t + dur + 0.02); }
  }

  const SONGS = {
    whistle(bird, t) {                          // a phrase of three to seven sliding whistles
      let f = rand(2300, 3400);
      for (let i = 0, n = Math.floor(rand(3, 8)); i < n; i++) {
        const dur = rand(0.08, 0.17), to = f * rand(0.75, 1.3);
        note(bird, t, f, to, dur, rand(0.25, 0.45));
        t += dur + rand(0.05, 0.13); f = Math.min(4400, Math.max(1900, to * rand(0.9, 1.15)));
      }
    },
    feebee(bird, t) {                           // high, then a step lower
      note(bird, t, 3950, 3850, 0.28, 0.35); note(bird, t + 0.36, 3350, 3250, 0.3, 0.3);
    },
    trill(bird, t) {                            // a quick run of falling chirps
      for (let i = 0, n = Math.floor(rand(9, 18)), f = rand(4200, 5200); i < n; i++, t += 0.055) note(bird, t, f, f * 0.72, 0.035, 0.22 * (1 - i / (n * 1.5)));
    },
    chip(bird, t) {
      for (let i = 0, n = Math.floor(rand(1, 4)); i < n; i++, t += rand(0.15, 0.3)) note(bird, t, rand(5200, 6200), 3600, 0.05, 0.3);
    },
  };

  function sing() {
    timer = 0;
    if (level < 0.02 || ctx.state !== 'running') return;
    const bird = pick(birds);
    SONGS[bird.song](bird, ctx.currentTime + 0.05);
    if (level > 0.6 && Math.random() < 0.35) { const other = pick(birds); SONGS[other.song](other, ctx.currentTime + rand(0.3, 0.9)); }   // the chorus overlaps
    timer = setTimeout(sing, (rand(1.4, 5) / (0.35 + level)) * 1000);
  }

  return {
    // 0..1; the songs come more often and louder as it rises, and stop at 0
    setLevel(next) {
      next = Math.max(0, Math.min(1, next));
      if (Math.abs(next - level) < 0.005 && (next > 0 || level === 0)) return;          // it is called every frame
      level = next;
      master.gain.setTargetAtTime(0.16 * Math.sqrt(level), ctx.currentTime, 0.8);
      if (level >= 0.02 && !timer) timer = setTimeout(sing, rand(300, 1500));
    },
    level: () => level,
  };
}
