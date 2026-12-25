// The v5 sound: room tone under everything, real trackpad clicks and typing on the cues, and a
// quiet piano that enters at shot 7, played from single CC0 piano notes (sounds.json). With
// life/vo.wav the voice goes to -16 LUFS and the music 12 dB under it; a LIFE clip's own sound,
// when it has one, plays under its shot. Everything is measured with ffmpeg's EBU R128 meter.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BPM, CUES, LENGTH, MUSIC_IN, SHOTS } from './src/timeline.js';

const here = dirname(fileURLToPath(import.meta.url));
const RATE = 48000;
const N = Math.round(LENGTH * RATE);

function run(ffmpeg, args, encoding = 'utf8') {
  const r = spawnSync(ffmpeg, args, { encoding, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${String(r.stderr).slice(-600)}`);
  return r;
}

/** Downloads every sound in sounds.json that is not in .cache/sounds yet. */
export async function fetchSounds() {
  const dir = join(here, '.cache', 'sounds');
  mkdirSync(dir, { recursive: true });
  const { sounds } = JSON.parse(readFileSync(join(here, 'sounds.json'), 'utf8'));
  for (const s of sounds) {
    if (s.licence !== 'CC0 1.0') throw new Error(`sounds.json: ${s.key} is not CC0`);
    const file = join(dir, `${s.key}.mp3`);
    if (existsSync(file)) continue;
    const res = await fetch(s.preview, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`could not download ${s.preview}: ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return Object.fromEntries(sounds.map((s) => [s.key, join(dir, `${s.key}.mp3`)]));
}

/** A file decoded to 48 kHz stereo float: [left, right]. */
function decode(ffmpeg, file, { from = 0, dur } = {}) {
  const args = ['-v', 'error', '-ss', String(from), ...(dur ? ['-t', String(dur)] : []), '-i', file];
  const r = run(ffmpeg, [...args, '-f', 'f32le', '-ac', '2', '-ar', String(RATE), '-'], 'buffer');
  const f = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4);
  const n = f.length / 2;
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    L[i] = f[2 * i];
    R[i] = f[2 * i + 1];
  }
  return [L, R];
}

const peakOf = ([L, R]) => {
  let p = 0;
  for (let i = 0; i < L.length; i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i]));
  return p;
};
/** Index of the first sample above `k` of the peak: where a hit starts. */
function onset(buf, k = 0.05) {
  const p = peakOf(buf) * k;
  const [L, R] = buf;
  for (let i = 0; i < L.length; i++) if (Math.abs(L[i]) > p || Math.abs(R[i]) > p) return i;
  return 0;
}
const empty = () => [new Float32Array(N), new Float32Array(N)];

/** Adds src (from sample `start`, `len` samples, faded out over `fade` s) into dst at `at` s. */
function add(
  dst,
  src,
  at,
  { gain = 1, start = 0, len = src[0].length - start, fade = 0.02, fadeIn = 0.002, pan = 0 } = {},
) {
  const o = Math.round(at * RATE);
  const fo = Math.max(1, Math.round(fade * RATE));
  const fi = Math.max(1, Math.round(fadeIn * RATE));
  const gl = gain * Math.min(1, 1 - pan);
  const gr = gain * Math.min(1, 1 + pan);
  for (let i = 0; i < len; i++) {
    const j = o + i;
    if (j < 0) continue;
    if (j >= N || start + i >= src[0].length) break;
    const env = Math.min(1, i / fi, (len - i) / fo);
    dst[0][j] += src[0][start + i] * env * gl;
    dst[1][j] += src[1][start + i] * env * gr;
  }
}

function writeWav(file, [L, R], gain = 1) {
  const b = Buffer.alloc(44 + N * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + N * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * gain)) * 32767), 44 + i * 4);
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * gain)) * 32767), 46 + i * 4);
  }
  writeFileSync(file, b);
}

/** Integrated loudness of a WAV, by ffmpeg's EBU R128 meter (-70 for silence). */
function lufs(ffmpeg, file) {
  const r = run(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-']);
  const log = `${r.stdout}${r.stderr}`;
  const v = Number(/I:\s+(-?[\d.]+) LUFS/.exec(log.slice(log.lastIndexOf('Summary')))?.[1]);
  return Number.isFinite(v) ? v : -70;
}

// ---------------------------------------------------------------------------------------------
// The score: 3/4 at 90 BPM in D major, one bar per 2 s shot from shot 7. Each bar: the bass and a
// low tone on beat 1, a middle tone on beat 2, the tune on beat 3. Bar 8 is the end card's chord.
const BEAT = 60 / BPM;
const BARS = [
  ['D2', 'A3', 'E4', 'F#4'], // 7  So I added Lightpath.
  ['B1', 'F#3', 'D4', 'A4'], // 8  Now it clicks the button itself.
  ['G2', 'D3', 'B3', 'F#4'], // 9  And sees the lines that ran.
  ['E2', 'B3', 'D4', 'G4'], // 10 And the lines that didn't.
  ['A2', 'E3', 'C#4', 'E4'], // 11 That's where the bug was. (held open)
  ['F#2', 'A3', 'D4', 'F#4', 'A4'], // 12 Fix. Click again. Now they run.
  ['G2', 'B3', 'D4', 'A4'], // 13 Lightpath. Free, open source...
];
const LAST = ['D2', 'A2', 'F#3', 'D4', 'A4', 'E5']; // 14 the end card, left to ring

/** Seeded jitter, so the piano is not quantized and every build sounds the same. */
let seed = 7;
const jitter = (a) => {
  seed = (seed * 16807) % 2147483647;
  return ((seed / 2147483647) * 2 - 1) * a;
};

function score(ffmpeg, files) {
  const out = empty();
  const notes = {};
  const note = (n) => {
    if (!notes[n]) {
      const buf = decode(ffmpeg, files[`piano-${n.replace('#', 's')}`]);
      const p = peakOf(buf);
      notes[n] = {
        buf: [buf[0].map((v) => v / p), buf[1].map((v) => v / p)],
        start: Math.max(0, onset(buf) - 240),
      };
    }
    return notes[n];
  };
  const play = (n, at, vel, hold = 3.2) => {
    const { buf, start } = note(n);
    const pan = (['B1', 'D2', 'E2', 'F#2', 'G2', 'A2'].includes(n) ? -0.15 : 0.12) + jitter(0.05);
    add(out, buf, at + jitter(0.008), {
      gain: vel * (1 + jitter(0.08)),
      start,
      len: Math.round(hold * RATE),
      fade: 0.9,
      pan,
    });
  };
  BARS.forEach(([bass, low, mid, tune, extra], i) => {
    const t0 = MUSIC_IN + i * 3 * BEAT;
    play(bass, t0, 0.42);
    play(low, t0 + 0.02, 0.26);
    play(mid, t0 + BEAT, 0.24);
    play(tune, t0 + 2 * BEAT, 0.34);
    if (extra) play(extra, t0 + 2.5 * BEAT, 0.22);
  });
  const end = MUSIC_IN + BARS.length * 3 * BEAT; // 26 s
  LAST.forEach((n, k) => {
    play(n, end + k * 0.035, k === 0 ? 0.42 : 0.26, LENGTH - end - k * 0.035 - 0.05);
  });
  // the last 1.5 s fade to room tone alone
  const f0 = Math.round(28.4 * RATE);
  for (let i = f0; i < N; i++) {
    const g = Math.max(0, 1 - (i - f0) / (1.4 * RATE)) ** 2;
    out[0][i] *= g;
    out[1][i] *= g;
  }
  return out;
}

function foley(ffmpeg, files) {
  const out = empty();
  const click = decode(ffmpeg, files.click);
  const c0 = Math.max(0, onset(click, 0.2) - 48);
  const cp = peakOf(click);
  const typing = decode(ffmpeg, files.typing);
  const tp = peakOf(typing);
  for (const cue of CUES) {
    if (cue.kind === 'click')
      add(out, click, cue.at - 0.004, {
        gain: 0.7 / cp,
        start: c0,
        len: Math.round(0.22 * RATE),
        fade: 0.05,
      });
    if (cue.kind === 'typing') {
      // a busy stretch of the recording, as long as the typing on screen
      const from = Math.round(2.0 * RATE);
      add(out, typing, cue.at, {
        gain: 0.75 / tp,
        start: from,
        len: Math.round((cue.to - cue.at + 0.05) * RATE),
        fade: 0.04,
        fadeIn: 0.02,
      });
    }
    if (cue.kind === 'enter') {
      const k = onset(
        [typing[0].subarray(Math.round(4 * RATE)), typing[1].subarray(Math.round(4 * RATE))],
        0.6,
      );
      add(out, typing, cue.at - 0.004, {
        gain: 0.85 / tp,
        start: Math.round(4 * RATE) + k - 48,
        len: Math.round(0.12 * RATE),
        fade: 0.04,
      });
    }
  }
  return out;
}

function roomTone(ffmpeg, files) {
  const out = empty();
  const room = decode(ffmpeg, files.room, { from: 1, dur: LENGTH + 1 });
  add(out, room, 0, { len: Math.min(room[0].length, N), fade: 0.5, fadeIn: 0.3 });
  return out;
}

/**
 * Mixes the film's sound into <work>/mix.wav and returns what it measured.
 * life: { shot02: '<path to clip>' ... } for the clips that are there; vo: path to vo.wav or null.
 */
export async function mix({ ffmpeg, work, life = {}, vo = null }) {
  mkdirSync(work, { recursive: true });
  const files = await fetchSounds();
  const stems = { room: roomTone(ffmpeg, files), fx: foley(ffmpeg, files), music: score(ffmpeg, files) };
  if (vo) stems.vo = decode(ffmpeg, vo, { dur: LENGTH });
  const clips = empty();
  let anyClip = false;
  for (const s of SHOTS) {
    const f = s.life && life[s.life];
    if (!f) continue;
    const probe = spawnSync(
      ffmpeg,
      ['-v', 'error', '-i', f, '-map', '0:a:0', '-t', '0.1', '-f', 'null', '-'],
      { encoding: 'utf8' },
    );
    if (probe.status !== 0) continue; // a clip with no sound
    const a = decode(ffmpeg, f, { dur: s.dur });
    add(clips, a, s.from, { fade: 0.06, fadeIn: 0.03 });
    anyClip = true;
  }
  if (anyClip) stems.clips = clips;

  // levels: voice -16 LUFS, music 12 dB under it; with no voice the quiet piano sits at -21, so
  // the clicks and the typing stay on top of it
  const target = { vo: -16, music: vo ? -28 : -21, room: vo ? -50 : -44, clips: vo ? -32 : -28 };
  const gains = {};
  const measured = {};
  for (const [k, buf] of Object.entries(stems)) {
    if (k === 'fx') continue;
    const f = join(work, `stem-${k}.wav`);
    writeWav(f, buf);
    measured[k] = lufs(ffmpeg, f);
    gains[k] = measured[k] <= -69 ? 0 : 10 ** ((target[k] - measured[k]) / 20);
  }
  gains.fx = vo ? 0.8 : 1;
  const out = empty();
  for (const [k, buf] of Object.entries(stems))
    add(out, buf, 0, { gain: gains[k], fade: 0.001, fadeIn: 0.001 });
  // a safety trim, never a squash: the whole mix comes down if a peak passes -1 dBFS
  const peak = peakOf(out);
  const trim = peak > 0.89 ? 0.89 / peak : 1;
  const file = join(work, 'mix.wav');
  writeWav(file, out, trim);
  return { file, lufs: lufs(ffmpeg, file), stems: measured, gains, trim, vo: Boolean(vo), clips: anyClip };
}
