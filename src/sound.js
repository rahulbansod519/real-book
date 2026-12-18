// A soft paper page-turn sound, synthesised (no audio files needed):
// a filtered noise swish followed by a faint landing flutter.
let ctx = null;
let noise = null;

function setup() {
  if (ctx) return;
  ctx = new AudioContext();
  const len = ctx.sampleRate * 1.2;
  noise = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noise.getChannelData(0);
  let b = 0;
  for (let i = 0; i < len; i++) {
    // slightly brown-ish noise with paper "crackle"
    const w = Math.random() * 2 - 1;
    b = 0.86 * b + 0.14 * w;
    d[i] = b * 2.2 + (Math.random() < 0.002 ? (Math.random() - 0.5) * 1.5 : 0);
  }
}

function burst(t0, dur, f0, f1, gainPeak, q) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = q;
  bp.frequency.setValueAtTime(f0, t0);
  bp.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 300;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gainPeak, t0 + dur * 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(bp).connect(hp).connect(g).connect(ctx.destination);
  src.start(t0, Math.random() * 0.4, dur + 0.05);
}

export function playPageTurn(durationMs = 650) {
  try {
    setup();
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + 0.01;
    const d = Math.max(0.25, Math.min(0.7, durationMs / 1000));
    const v = 0.85 + Math.random() * 0.3;
    burst(t, d * 0.75, 2600 + Math.random() * 900, 900, 0.16 * v, 0.9);
    burst(t + d * 0.55, d * 0.45, 1800, 500, 0.07 * v, 0.7);
  } catch {
    /* audio unavailable: stay silent */
  }
}
