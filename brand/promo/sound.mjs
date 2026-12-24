// The score, synthesized in code: no samples, no recordings, nothing to license. A 120 BPM track
// (A minor: Am F C G) and the sound effects, all placed from the cue list in src/timeline.js, the
// same file the scenes read. Writes a 48 kHz stereo 16-bit WAV.
//   node sound.mjs [out.wav] [level]
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BEAT, CUES, LENGTH, shotStart } from './src/timeline.js';

const SR = 48000;
const N = Math.ceil(LENGTH * SR);

// A tiny seeded noise source, so every build writes the same file.
let seed = 12345;
const noise = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
};
const midi = (m) => 440 * 2 ** ((m - 69) / 12);

/** A state-variable filter (Chamberlin). mode: low | band | high. */
function svf() {
  let low = 0;
  let band = 0;
  return (x, fc, q = 0.7, mode = 'low') => {
    const f = 2 * Math.sin((Math.PI * Math.min(fc, SR / 6)) / SR);
    low += f * band;
    const high = x - low - q * band;
    band += f * high;
    return mode === 'low' ? low : mode === 'band' ? band : high;
  };
}

export function renderScore(gain = 1, level = 1) {
  const L = new Float32Array(N);
  const R = new Float32Array(N);
  const add = (i, v, pan = 0) => {
    if (i < 0 || i >= N) return;
    L[i] += v * (1 - Math.max(0, pan));
    R[i] += v * (1 + Math.min(0, pan));
  };
  const at = (s) => Math.round(s * SR);

  // ---- instruments ---------------------------------------------------------------------------
  const kick = (t0, amp = 0.9) => {
    let ph = 0;
    for (let k = 0; k < SR * 0.42; k++) {
      const t = k / SR;
      const f = 45 + 110 * Math.exp(-t * 28);
      ph += (2 * Math.PI * f) / SR;
      const v = Math.sin(ph) * Math.exp(-t * 7) + (k < 90 ? noise() * 0.3 * (1 - k / 90) : 0);
      add(at(t0) + k, v * amp);
    }
  };
  const snare = (t0, amp = 0.45) => {
    const hp = svf();
    for (let k = 0; k < SR * 0.22; k++) {
      const t = k / SR;
      const n = hp(noise(), 1800, 0.8, 'high') * Math.exp(-t * 18);
      const tone = Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 30) * 0.6;
      add(at(t0) + k, (n + tone) * amp, 0.05);
    }
  };
  const hat = (t0, amp = 0.12, open = false) => {
    const hp = svf();
    const d = open ? 9 : 45;
    for (let k = 0; k < SR * (open ? 0.25 : 0.06); k++) {
      add(at(t0) + k, hp(noise(), 7000, 0.6, 'high') * Math.exp((-k / SR) * d) * amp, 0.25);
    }
  };
  const clap = (t0, amp = 0.3) => {
    const bp = svf();
    for (let k = 0; k < SR * 0.2; k++) {
      const t = k / SR;
      const env = (t < 0.03 ? (Math.floor(t / 0.01) % 2 ? 0.4 : 1) : 1) * Math.exp(-t * 16);
      add(at(t0) + k, bp(noise(), 1400, 0.5, 'band') * env * amp * 2.2, -0.1);
    }
  };
  const synth = (
    t0,
    dur,
    note,
    { amp = 0.12, cut = 2400, env = 6, detune = [0, 7, -7], pan = 0, attack = 0.005, wave = 'saw' } = {},
  ) => {
    const lp = svf();
    const phases = detune.map(() => Math.random() * 0); // deterministic
    const n = Math.round(dur * SR);
    for (let k = 0; k < n + SR * 0.12; k++) {
      const t = k / SR;
      let v = 0;
      detune.forEach((c, j) => {
        const f = midi(note) * 2 ** (c / 1200);
        phases[j] = (phases[j] + f / SR) % 1;
        v += wave === 'saw' ? phases[j] * 2 - 1 : phases[j] < 0.5 ? 1 : -1;
      });
      v /= detune.length;
      const a = Math.min(1, t / attack) * (k < n ? 1 : Math.exp(-(k - n) / (SR * 0.03)));
      const fc = 180 + cut * Math.exp(-t * env);
      add(at(t0) + k, lp(v, fc, 0.6) * a * amp, pan);
    }
  };
  const boom = (t0, big) => {
    let ph = 0;
    const lp = svf();
    for (let k = 0; k < SR * (big ? 1.6 : 0.8); k++) {
      const t = k / SR;
      const f = 38 + 90 * Math.exp(-t * 9);
      ph += (2 * Math.PI * f) / SR;
      const sub = Math.sin(ph) * Math.exp(-t * (big ? 2.6 : 4.5));
      const crack = lp(noise(), 5000 * Math.exp(-t * 6) + 300, 0.5) * Math.exp(-t * (big ? 5 : 9));
      add(at(t0) + k, (sub * 0.95 + crack * 0.55) * (big ? 1 : 0.75));
    }
  };
  const whoosh = (t0, dur = 0.45, amp = 0.35) => {
    const bp = svf();
    const n = dur * SR;
    for (let k = 0; k < n; k++) {
      const p = k / n;
      const env = Math.sin(Math.PI * p) ** 2;
      add(at(t0) + k, bp(noise(), 400 + 5200 * p * p, 0.35, 'band') * env * amp * 2, p * 1.2 - 0.6);
    }
  };
  const riser = (t0, t1) => {
    const bp = svf();
    const n = (t1 - t0) * SR;
    let ph = 0;
    for (let k = 0; k < n; k++) {
      const p = k / n;
      ph = (ph + (220 + 1400 * p * p) / SR) % 1;
      const v = bp(noise(), 300 + 6000 * p ** 1.5, 0.3, 'band') * 0.6 + (ph * 2 - 1) * 0.12;
      add(at(t0) + k, v * p ** 2 * 0.45);
    }
  };
  const zip = (t0, t1) => {
    const n = (t1 - t0) * SR;
    let ph = 0;
    for (let k = 0; k < n; k++) {
      const p = k / n;
      const f = 900 + 1500 * p + Math.sin(k / 400) * 40;
      ph += (2 * Math.PI * f) / SR;
      const env = Math.min(1, p * 8) * (1 - p) ** 0.5;
      add(at(t0) + k, Math.sin(ph) * env * 0.07, Math.sin(p * Math.PI * 2) * 0.5);
    }
  };
  const blip = (t0, f0, f1, dur, amp, pan = 0) => {
    let ph = 0;
    for (let k = 0; k < dur * SR; k++) {
      const t = k / SR;
      const f = f1 + (f0 - f1) * Math.exp(-t * 40);
      ph += (2 * Math.PI * f) / SR;
      add(at(t0) + k, Math.sin(ph) * Math.exp(-t / (dur * 0.35)) * amp, pan);
    }
  };
  const stamp = (t0) => {
    boom(t0, false);
    const bp = svf();
    for (let k = 0; k < SR * 0.12; k++)
      add(at(t0) + k, bp(noise(), 900, 0.4, 'band') * Math.exp((-k / SR) * 30) * 0.6);
  };
  const click = (t0) => {
    for (const d of [0, 0.045])
      for (let k = 0; k < SR * 0.012; k++) add(at(t0 + d) + k, noise() * Math.exp((-k / SR) * 500) * 0.5);
  };

  // ---- the music -----------------------------------------------------------------------------
  const CH = { Am: [57, 60, 64], F: [53, 57, 60], C: [48, 52, 55], G: [55, 59, 62] };
  const ROOT = { Am: 33, F: 29, C: 36, G: 31 };
  const PROG = ['Am', 'F', 'C', 'G'];
  const bar = 4 * BEAT;
  const ask = shotStart('ask');
  const app = shotStart('app');
  const bug = shotStart('bug');
  const drop = shotStart('name');
  const end = shotStart('end');
  // hook: a low pulse that tightens, hats getting busier, a kick on every beat
  for (let s = 0; s < ask; s += BEAT / 2) {
    synth(s, BEAT * 0.4, ROOT.Am, { amp: 0.16 + s * 0.03, cut: 500 + s * 300, env: 10, detune: [0, 5] });
    hat(s, 0.05 + s * 0.015);
    if (s >= 1) hat(s + BEAT / 4, 0.06);
    if (Math.abs((s / BEAT) % 1) < 1e-6) kick(s, 0.7);
  }
  // ask: air, a soft pad
  for (const n of CH.Am)
    synth(ask, app - ask - 0.15, n, { amp: 0.05, cut: 900, env: 1, attack: 0.25, pan: (n % 3) * 0.3 - 0.3 });
  // app: the groove comes in, until the click
  for (let s = app; s < app + 2 - 1e-6; s += BEAT) {
    const ch = s < app + 1 ? 'Am' : 'F';
    kick(s, 0.75);
    hat(s + BEAT / 2, 0.1);
    synth(s, BEAT * 0.45, ROOT[ch], { amp: 0.2, cut: 900, env: 8, detune: [0, 6] });
    synth(s + BEAT / 2, BEAT * 0.35, ROOT[ch] + 12, { amp: 0.12, cut: 900, env: 9, detune: [0, 6] });
  }
  // after the click nothing happens: a low drone, then the build into the drop
  synth(app + 2.05, drop - app - 2.1, ROOT.Am, { amp: 0.1, cut: 300, env: 1, attack: 0.1 });
  for (let k = 0; k < 16; k++) snare(bug + 0.5 + k * (1 / 16) * (1 - k * 0.012), 0.08 + k * 0.016);
  // the drop, from the name to the end card: kick on the beat, snare and clap on 2 and 4, bass in
  // eighths, chord stabs, an arp in sixteenths
  for (let s = drop; s < end - 1e-6; s += BEAT) {
    const beatN = Math.round((s - drop) / BEAT);
    const chord = PROG[Math.floor((s - drop) / bar) % 4];
    kick(s, 0.85);
    if (beatN % 2 === 1) {
      snare(s, 0.38);
      clap(s, 0.22);
    }
    hat(s + BEAT / 2, 0.11, beatN % 4 === 3);
    hat(s + BEAT / 4, 0.05);
    hat(s + (3 * BEAT) / 4, 0.05);
    for (const o of [0, BEAT / 2])
      synth(s + o, BEAT * 0.42, ROOT[chord] + (o ? 12 : 0), { amp: 0.2, cut: 1100, env: 7, detune: [0, 6] });
    if (beatN % 4 === 0)
      for (const n of CH[chord])
        synth(s, BEAT * 0.9, n + 12, { amp: 0.045, cut: 3200, env: 5, pan: (n % 3) * 0.4 - 0.4 });
    // the arp: chord tones in sixteenths, up an octave
    const tones = [...CH[chord], CH[chord][0] + 12];
    for (let q = 0; q < 4; q++)
      synth(s + (q * BEAT) / 4, (BEAT / 4) * 0.6, tones[(beatN * 4 + q) % 4] + 12, {
        amp: 0.03,
        cut: 2600,
        env: 14,
        wave: 'square',
        detune: [0],
        pan: q % 2 ? 0.35 : -0.35,
      });
  }
  // end: the logo lands on a bright C major that rings out
  for (const n of [...CH.C, 64 + 12])
    synth(end + 0.7, LENGTH - end - 0.8, n + 12, {
      amp: 0.07,
      cut: 2600,
      env: 1.2,
      pan: (n % 3) * 0.3 - 0.3,
    });
  synth(end + 0.7, LENGTH - end - 0.8, ROOT.C, { amp: 0.22, cut: 500, env: 1.5, detune: [0, 6] });
  kick(end + 0.7, 0.9);

  // ---- the cues ------------------------------------------------------------------------------
  for (const c of CUES) {
    if (c.kind === 'hit') boom(c.at, c.big);
    else if (c.kind === 'whoosh') whoosh(c.at - 0.2);
    else if (c.kind === 'riser') riser(c.at, c.to);
    else if (c.kind === 'zip') zip(c.at, c.to);
    else if (c.kind === 'pop') blip(c.at, 1100, 420, 0.09, 0.22);
    else if (c.kind === 'tick') blip(c.at, 2600, 2000, 0.03, 0.1, 0.3);
    else if (c.kind === 'stamp') stamp(c.at);
    else if (c.kind === 'click') click(c.at);
  }

  // ---- master: soft clip, fade out, 16-bit ---------------------------------------------------
  const out = Buffer.alloc(44 + N * 4);
  const fadeFrom = at(LENGTH - 0.8);
  let peak = 0;
  for (let i = 0; i < N; i++) {
    const f = i > fadeFrom ? 1 - (i - fadeFrom) / (N - fadeFrom) : 1;
    L[i] = Math.tanh(L[i] * gain) * f;
    R[i] = Math.tanh(R[i] * gain) * f;
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  }
  const norm = Math.min(1, 0.89 / peak) * level; // peak at about -1 dBFS, then the loudness trim
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + N * 4, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(2, 22);
  out.writeUInt32LE(SR, 24);
  out.writeUInt32LE(SR * 4, 28);
  out.writeUInt16LE(4, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * norm)) * 32767), 44 + i * 4);
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * norm)) * 32767), 46 + i * 4);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  const file = process.argv[2] ?? join(here, 'public/score.wav');
  writeFileSync(file, renderScore(1, Number(process.argv[3] ?? 1)));
  console.log(file);
}
