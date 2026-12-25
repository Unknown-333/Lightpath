// The film's sound: the music, the sound design, and the mix at -14 LUFS.
//
// Music: "Gravity Turn" (action version) by vitalezzz, CC0, from OpenGameArt (CREDITS.md). It is
// downloaded once into .cache/ and checked by its SHA-256, slowed from 130 to 118 BPM with
// ffmpeg's atempo, and cut so a beat lands on the first click (timeline.js puts the film's cuts
// on that grid). Its level follows the story: low under the click, rising through the reveal,
// fullest when the lines light, then out under the end card.
//
// Sound design: made here, in code, from sine waves and seeded noise (no samples): a soft
// trackpad click on each press, quiet key ticks while the fix types, a low swell as the lens
// opens, a soft low hit when 16-27 stay dark, a bright, airy resolve when every line lights,
// and a soft hit when the logo lands. The effects sit over the music.
//
//   FFMPEG=<path to ffmpeg> node sound.mjs     writes public/mix.wav and prints its loudness
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, BEAT, LENGTH, T } from './src/timeline.js';

const here = dirname(fileURLToPath(import.meta.url));
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const SR = 48000;

export const MUSIC = {
  title: 'Gravity Turn (action version)',
  author: 'vitalezzz',
  licence: 'CC0 1.0',
  page: 'https://opengameart.org/content/gravity-turn',
  file: 'https://opengameart.org/sites/default/files/gravity_turn_action.flac',
  from: 24, // seconds into the original
  tempo: 118 / 130,
  // the first beat of the slowed cut, measured with an onset comb (0.496 s); the cut starts one beat
  // earlier than the click minus that, so a beat lands on the click at 1.0 s
  phase: 0.4963,
};

function run(args) {
  const r = spawnSync(FFMPEG, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr?.slice(-600)}`);
  return `${r.stdout}${r.stderr}`;
}

async function musicFile() {
  const cache = join(here, '.cache');
  mkdirSync(cache, { recursive: true });
  const f = join(cache, 'gravity_turn_action.flac');
  if (!existsSync(f)) {
    const res = await fetch(MUSIC.file);
    if (!res.ok) throw new Error(`${MUSIC.file}: HTTP ${res.status}`);
    writeFileSync(f, Buffer.from(await res.arrayBuffer()));
  }
  const sum = createHash('sha256').update(readFileSync(f)).digest('hex');
  const pinned = readPinned();
  if (pinned && pinned !== sum) throw new Error(`${f}: SHA-256 ${sum}, expected ${pinned}`);
  return { f, sum };
}

function readPinned() {
  try {
    return /sha256: ([0-9a-f]{64})/.exec(readFileSync(join(here, 'CREDITS.md'), 'utf8'))?.[1] ?? null;
  } catch {
    return null;
  }
}

// ---------- synthesis ----------

const N = Math.ceil(LENGTH * SR) + SR;
const L = new Float32Array(N);
const R = new Float32Array(N);

let seed = 7;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const noise = () => rnd() * 2 - 1;

function add(at, len, fn, pan = 0) {
  const i0 = Math.round(at * SR);
  const gl = Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < len * SR && i0 + i < N; i++) {
    if (i0 + i < 0) continue;
    const v = fn(i / SR);
    L[i0 + i] += v * gl;
    R[i0 + i] += v * gr;
  }
}

/** A soft trackpad click: a short bright tick, a small body, and the release 80 ms later. */
function click(at) {
  let lp = 0;
  const tick = (t, amp) => {
    const n = noise();
    lp += 0.35 * (n - lp);
    return (
      amp * (n - lp) * Math.exp(-t / 0.0018) +
      amp * 0.5 * Math.sin(2 * Math.PI * 2100 * t) * Math.exp(-t / 0.006)
    );
  };
  add(at, 0.03, (t) => tick(t, 0.75), 0.15);
  add(at + 0.08, 0.03, (t) => tick(t, 0.32), 0.15);
}

/** Quiet key ticks while the fix types. */
function keys(t0, t1, count) {
  for (let i = 0; i < count; i++) {
    const at = t0 + ((t1 - t0) * i) / count + (rnd() - 0.5) * 0.012;
    const amp = 0.09 + rnd() * 0.04;
    let lp = 0;
    add(
      at,
      0.025,
      (t) => {
        const n = noise();
        lp += 0.5 * (n - lp);
        return amp * lp * Math.exp(-t / 0.004);
      },
      (rnd() - 0.5) * 0.3,
    );
  }
}

/** A low swell: two low sines and dark noise rising to a peak, then a short release. */
function swell(at, rise) {
  let lp = 0;
  add(at, rise + 0.6, (t) => {
    const env = t < rise ? (1 - Math.cos((Math.PI * t) / rise)) / 2 : Math.exp(-(t - rise) / 0.18);
    const f = 0.01 + 0.06 * Math.min(1, t / rise);
    lp += f * (noise() - lp);
    const tone = Math.sin(2 * Math.PI * 55 * t) + 0.5 * Math.sin(2 * Math.PI * 82.5 * t);
    return env * (0.16 * tone + 0.5 * lp);
  });
}

/** A soft low hit: a pitch-dropping sine and a muffled thump. */
function hit(at, amp = 0.55, decay = 0.7) {
  let ph = 0;
  let lp = 0;
  add(at, decay * 4, (t) => {
    const f = 45 + 50 * Math.exp(-t / 0.05);
    ph += (2 * Math.PI * f) / SR;
    lp += 0.04 * (noise() - lp);
    return amp * (Math.sin(ph) * Math.exp(-t / decay) + 0.8 * lp * Math.exp(-t / 0.08));
  });
}

/** A bright resolve: an airy rise of noise, then a scatter of high, short glints (no fixed key). */
function resolve(at, amp = 1) {
  let hp = 0;
  let prev = 0;
  add(at - 0.35, 0.55, (t) => {
    const n = noise();
    hp = 0.96 * (hp + n - prev);
    prev = n;
    const env = t < 0.35 ? (t / 0.35) ** 2 : Math.exp(-(t - 0.35) / 0.06);
    return amp * 0.13 * hp * env;
  });
  for (let i = 0; i < 14; i++) {
    const f = 2600 + rnd() * 3400;
    const d = 0.25 + rnd() * 0.5;
    const a = amp * (0.05 + rnd() * 0.04);
    add(
      at + i * 0.045 + rnd() * 0.02,
      d * 4,
      (t) => a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / d) * Math.min(1, t / 0.004),
      (rnd() - 0.5) * 1.2,
    );
  }
}

click(T.click1);
click(T.click2);
swell(T.lensOpen[0] - 0.1, 1.7);
hit(T.lit28, 0.38, 0.8);
keys(T.type[0], T.type[1], 22);
swell(T.reopen[0], T.reopen[1] - T.reopen[0] - 0.1);
resolve(T.relight[0]);
hit(T.relight[0], 0.35, 0.5);
resolve(T.dot, 0.6);
hit(T.draw[1], 0.3, 0.6);

function wav(file, l, r) {
  const buf = Buffer.alloc(44 + l.length * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + l.length * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(l.length * 4, 40);
  for (let i = 0; i < l.length; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, l[i])) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r[i])) * 32767), 46 + i * 4);
  }
  writeFileSync(file, buf);
}

/** Integrated loudness and true peak, by ffmpeg's EBU R128 meter. */
export function loudness(file) {
  const log = run(['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const s = log.slice(log.lastIndexOf('Summary'));
  return {
    lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(s)?.[1]),
    truePeak: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(s)?.[1]),
  };
}

export async function buildSound() {
  const pub = join(here, 'public');
  mkdirSync(pub, { recursive: true });
  const { f, sum } = await musicFile();
  const sfx = join(here, '.cache', 'sfx.wav');
  wav(sfx, L, R);
  // the cut: a beat of the slowed track on the click at 1.0 s
  const lead = (((MUSIC.phase - B(0)) % BEAT) + BEAT) % BEAT; // seconds into the slowed cut at film 0
  const ss = MUSIC.from + lead * MUSIC.tempo;
  // the music's level over the film, in dB: under the click, rising through the reveal, fullest
  // when the lines light, out under the end card
  const pts = [
    [0, -10],
    [T.lensOpen[0], -9],
    [T.lit28, -5],
    [T.traceOff[0], -6],
    [T.click2, -7],
    [T.relight[0], -2],
    [T.end, -3],
    [T.repo, -6],
    [LENGTH, -40],
  ];
  const seg = pts
    .slice(1)
    .map(([t1, d1], i) => {
      const [t0, d0] = pts[i];
      return `between(t,${t0.toFixed(3)},${t1.toFixed(3)})*(${d0}+(${d1 - d0})*(t-${t0.toFixed(3)})/${(t1 - t0).toFixed(3)})`;
    })
    .join('+');
  const raw = join(here, '.cache', 'mix-raw.wav');
  run([
    '-y',
    '-loglevel',
    'error',
    '-ss',
    ss.toFixed(4),
    '-i',
    f,
    '-i',
    sfx,
    '-filter_complex',
    `[0:a]atempo=${MUSIC.tempo.toFixed(5)},aresample=${SR},atrim=0:${LENGTH},asetpts=PTS-STARTPTS,volume='pow(10,(${seg})/20)':eval=frame[m];` +
      `[m][1:a]amix=inputs=2:normalize=0:duration=first[a]`,
    '-map',
    '[a]',
    '-ac',
    '2',
    '-ar',
    String(SR),
    raw,
  ]);
  // -14 LUFS: measure, set the gain, then a limiter 2 dB under full scale, so the true peak stays under -1 dBTP
  const first = loudness(raw);
  const gain = -14 - first.lufs;
  const out = join(pub, 'mix.wav');
  run([
    '-y',
    '-loglevel',
    'error',
    '-i',
    raw,
    '-af',
    `volume=${gain.toFixed(2)}dB,alimiter=limit=0.79:level=disabled:attack=2:release=60`,
    '-ar',
    String(SR),
    out,
  ]);
  const level = loudness(out);
  return { file: out, sha256: sum, ...level };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await buildSound();
  console.log(JSON.stringify(s));
}
