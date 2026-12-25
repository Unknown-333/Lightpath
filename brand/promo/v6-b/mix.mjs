// The film's sound: a CC0 track (music/, see CREDITS.md) lined up on the picture's beat grid, plus
// sound effects synthesized here from the same timeline (src/timing.js), mixed to -14 LUFS with
// the music under the effects. The picture never needs it: every beat is also shown.
//   node brand/promo/v6-b/mix.mjs [--out <wav>]       (FFMPEG=<path to ffmpeg>)
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BAR0, BEAT, LENGTH, T } from './src/timing.js';

const here = dirname(fileURLToPath(import.meta.url));
export const TRACK = {
  file: join(here, 'music', 'holiznacc0-projector-screen.mp3'),
  // measured from the file, not by ear: the tempo from the hi-hat onsets' 16- and 64-beat
  // autocorrelation, the first beat from the kick drum (below 140 Hz), the key from a chroma
  // profile (C major)
  bpm: 97.4,
  firstBeat: 0.192, // seconds into the file
  downbeat: 2, // the strongest kick of each 4 beats, counted from firstBeat
};
const SR = 48000;
const N = Math.ceil((LENGTH + 0.2) * SR);

// --- tiny synth -----------------------------------------------------------------------------
let seed = 7;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647 - 0.5;
};
const L = new Float32Array(N);
const R = new Float32Array(N);
const at = (t) => Math.round(t * SR);
const midi = (m) => 440 * 2 ** ((m - 69) / 12);

/** A soft bell: a few inharmonic partials with their own decays, a 4 ms attack, panned. */
function bell(t, freq, gain, { decay = 1.6, pan = 0, bright = 1 } = {}) {
  const parts = [
    [1, 1, 1],
    [2.0, 0.28 * bright, 0.6],
    [2.76, 0.12 * bright, 0.4],
    [5.4, 0.04 * bright, 0.25],
  ];
  const len = Math.ceil(decay * 4 * SR);
  const s0 = at(t);
  const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < len && s0 + i < N; i++) {
    const x = i / SR;
    const atk = Math.min(1, x / 0.004);
    let v = 0;
    for (const [r, a, d] of parts) v += a * Math.exp(-x / (decay * d)) * Math.sin(2 * Math.PI * freq * r * x);
    v *= atk;
    L[s0 + i] += v * gl;
    R[s0 + i] += v * gr;
  }
}

/** A trackpad click: a short bright tick and a small damped body, then a quieter release. */
function click(t, gain) {
  for (const [dt, g] of [
    [0, 1],
    [0.085, 0.45],
  ]) {
    const s0 = at(t + dt);
    let lp = 0;
    for (let i = 0; i < 0.03 * SR && s0 + i < N; i++) {
      const x = i / SR;
      const n = rnd();
      lp += 0.35 * (n - lp);
      const tick = (n - lp) * Math.exp(-x / 0.0018);
      const body = Math.sin(2 * Math.PI * 1900 * x) * Math.exp(-x / 0.006) * 0.35;
      const v = (tick + body) * gain * g;
      L[s0 + i] += v;
      R[s0 + i] += v;
    }
  }
}

/** Air: filtered noise whose level follows `level(t)` and whose brightness follows it too. */
function air(t0, t1, level, gain) {
  let b1l = 0;
  let b2l = 0;
  let b1r = 0;
  let b2r = 0;
  for (let s = at(t0); s < at(t1) && s < N; s++) {
    const t = s / SR;
    const k = level(t);
    if (k <= 0) continue;
    // two-pole low-pass on white noise, cutoff 700-2600 Hz with the level
    const fc = 700 + 1900 * k;
    const a = Math.exp((-2 * Math.PI * fc) / SR);
    b1l = (1 - a) * rnd() + a * b1l;
    b2l = (1 - a) * b1l + a * b2l;
    b1r = (1 - a) * rnd() + a * b1r;
    b2r = (1 - a) * b1r + a * b2r;
    L[s] += b2l * gain * k * 9;
    R[s] += b2r * gain * k * 9;
  }
}

/** A soft low note with a slow swell, for the skip. */
function low(t, freq, gain, dur) {
  const s0 = at(t);
  for (let i = 0; i < dur * SR && s0 + i < N; i++) {
    const x = i / SR;
    const env = Math.min(1, x / 0.12) * Math.exp(-x / (dur * 0.45));
    const v = (Math.sin(2 * Math.PI * freq * x) + 0.25 * Math.sin(2 * Math.PI * freq * 2 * x)) * env * gain;
    L[s0 + i] += v;
    R[s0 + i] += v;
  }
}

/** A key tick, for typing. */
function key(t, gain) {
  const s0 = at(t);
  let lp = 0;
  for (let i = 0; i < 0.012 * SR && s0 + i < N; i++) {
    const n = rnd();
    lp += 0.2 * (n - lp);
    const v = lp * Math.exp(-i / SR / 0.002) * gain;
    L[s0 + i] += v;
    R[s0 + i] += v;
  }
}

const hump = (a, b) => (t) => (t < a || t > b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)) ** 1.5);

// --- the cue sheet (all times from src/timing.js) ---------------------------------------------
const C = 60; // C4
// 1. the clicks
click(T.press, 0.5);
click(T.press2, 0.5);
// 2. the light travels: air while it moves, quiet
air(T.born, T.L14, hump(T.lift - 0.2, T.L14), 0.05);
air(T.L14 - 0.1, T.arc[1], hump(T.L14 - 0.1, T.arc[1]), 0.025);
air(T.born2, T.L14b, hump(T.born2, T.L14b), 0.045);
air(T.L47b, T.card, hump(T.L47b - 0.1, T.card), 0.05);
air(T.end, T.dot, hump(T.end, T.dot + 0.1), 0.035);
// 3. the lines that ran light with a small bell (first run: 14, 15, 28)
bell(T.L14, midi(C + 12), 0.05, { decay: 0.6, pan: -0.2 });
bell(T.L15, midi(C + 16), 0.05, { decay: 0.6, pan: -0.1 });
// the skip over 16-27: a soft low A (the relative minor) under the arc, then 28 lands
low(T.arc[0], midi(C - 27), 0.12, 3.2);
low(T.arc[0], midi(C - 15), 0.06, 2.4);
bell(T.arc[1], midi(C + 7), 0.045, { decay: 0.9, pan: 0.1 });
// 4. the fix: a tick per two typed characters, then a small confirm on the beat
for (let t = T.type[0]; t < T.type[1]; t += (T.type[1] - T.type[0]) / 22) key(t + rnd() * 0.006, 0.09);
bell(T.type[1], midi(C + 19), 0.04, { decay: 0.7 });
// 5. the run after the fix: every line lights, a rising C major pentatonic, then the resolve
const penta = [0, 2, 4, 7, 9];
const lit = [];
for (let i = 0; i < 15; i++) lit.push(T.L14b + ((T.L28b - T.L14b) * i) / 14);
lit.forEach((t, i) => {
  const step = penta[i % 5] + 12 * Math.floor(i / 5);
  bell(t, midi(C + 12 + step), 0.028 + 0.002 * i, { decay: 0.5, pan: -0.4 + (0.8 * i) / 14 });
});
for (const m of [C, C + 4, C + 7, C + 11, C + 14])
  bell(T.L28b, midi(m + 12), 0.04, { decay: 2.2, pan: (m - C - 7) / 14 });
low(T.L28b, midi(C - 24), 0.12, 2.5);
// markPaid 38-47 lights, quickly
for (let i = 0; i < 4; i++)
  bell(T.L28b + 0.15 + i * 0.12, midi(C + 24 + penta[i]), 0.015, { decay: 0.35, pan: 0.3 });
// 6. Outstanding rolls to the new total
bell(T.card, midi(C + 19), 0.05, { decay: 0.8 });
bell(T.card + BEAT / 2, midi(C + 24), 0.045, { decay: 1.2 });
// 7. the mark: the dot, the stem, then the warm chord on the bar line under the words
bell(T.dot, midi(C + 12), 0.06, { decay: 0.9 });
for (const m of [C, C + 7, C + 11, C + 16])
  bell(T.tagline, midi(m), 0.04, { decay: 3.0, bright: 0.6, pan: (m - C - 8) / 20 });
low(T.tagline, midi(C - 12), 0.1, 3.0);

function wav(file) {
  const data = Buffer.alloc(N * 4);
  for (let i = 0; i < N; i++) {
    data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), i * 4);
    data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([h, data]));
}

function run(ff, args) {
  const r = spawnSync(ff, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr?.slice(-800)}`);
  return `${r.stdout}${r.stderr}`;
}

/** Writes the mixed score: the track stretched to 96 BPM and started on its first beat, under the effects, at -14 LUFS. */
export function mix(outFile, ffmpeg = process.env.FFMPEG ?? 'ffmpeg') {
  mkdirSync(dirname(outFile), { recursive: true });
  const sfx = join(dirname(outFile), 'sfx.wav');
  wav(sfx);
  const tempo = 60 / (BEAT * TRACK.bpm); // atempo < 1 slows the track to exactly 96 BPM (pitch kept)
  // start three bars into the groove (past the track's quiet intro), on the beat that puts one of
  // its bar lines at BAR0 in the film
  const firstDownbeat = TRACK.firstBeat / tempo + TRACK.downbeat * BEAT;
  const start = firstDownbeat + 3 * 4 * BEAT - BAR0;
  const fadeOut = LENGTH - 1.6;
  // the music sits well under the effects (about -10 dB against them) and dips 3.5 dB more while the hero holds
  const graph = [
    `[0:a]aresample=${SR},atempo=${tempo.toFixed(5)},atrim=start=${start.toFixed(4)},asetpts=PTS-STARTPTS,atrim=end=${LENGTH},`,
    `afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOut}:d=1.6,`,
    `volume='if(between(t,${T.arc[1]},${T.toFix}),0.2,0.3)':eval=frame[m];`,
    `[1:a]volume=1.8[s];`,
    `[m][s]amix=inputs=2:normalize=0,alimiter=limit=0.89[pre]`,
  ].join('');
  const pre = join(dirname(outFile), 'pre.wav');
  run(ffmpeg, [
    '-y',
    '-loglevel',
    'error',
    '-i',
    TRACK.file,
    '-i',
    sfx,
    '-filter_complex',
    graph,
    '-map',
    '[pre]',
    '-ar',
    String(SR),
    pre,
  ]);
  // two-pass loudness normalisation to -14 LUFS, true peak -1.5 dBTP
  const m = run(ffmpeg, [
    '-hide_banner',
    '-i',
    pre,
    '-af',
    'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json',
    '-f',
    'null',
    '-',
  ]);
  const j = JSON.parse(m.slice(m.lastIndexOf('{'), m.lastIndexOf('}') + 1));
  const ln = `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
  run(ffmpeg, ['-y', '-loglevel', 'error', '-i', pre, '-af', ln, '-ar', String(SR), outFile]);
  const log = run(ffmpeg, [
    '-hide_banner',
    '-nostats',
    '-i',
    outFile,
    '-af',
    'ebur128=peak=true',
    '-f',
    'null',
    '-',
  ]);
  const sum = log.slice(log.lastIndexOf('Summary'));
  return {
    lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(sum)?.[1]),
    truePeakDb: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(sum)?.[1]),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { out: { type: 'string' } } });
  const out = resolve(values.out ?? join(here, '.cache', 'score.wav'));
  console.log(JSON.stringify({ out, ...mix(out) }));
}
