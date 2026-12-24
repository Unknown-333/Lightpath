// Builds the Lightpath promo film (v3) with Remotion: gathers the real runs (prepare.mjs),
// synthesizes the score (sound.mjs) and trims it to -14 LUFS, renders the three cuts at 60 fps,
// the posters and the review stills, makes the GIF, then checks every output.
//   FFMPEG=<full path to ffmpeg> pnpm promo:build            everything
//   pnpm promo:build --only wide                              one cut (wide | square | tall)
// Outputs go to docs/media/promo/. The numbers of the last build go to check.json.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { prepare } from './prepare.mjs';
import { renderScore } from './sound.mjs';
import { FPS, LENGTH } from './src/timeline.js';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const out = join(repo, 'docs/media/promo');
const { values } = parseArgs({ options: { only: { type: 'string' } } });
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const FFPROBE = FFMPEG.replace(/ffmpeg(\.exe)?$/i, (_m, ext) => `ffprobe${ext ?? ''}`);
const MP4_MAX = 15 * 1024 * 1024;
const GIF_MAX = 8 * 1024 * 1024;
const SECONDS = [20, 35];
const BANNED = ['prevents hallucinations', 'faster', 'guess', 'nothing else does this'];

const SHAPES = {
  wide: { file: 'lightpath-promo-16x9', poster: 'poster.png' },
  square: { file: 'lightpath-promo-1x1', poster: 'poster-1x1.png' },
  tall: { file: 'lightpath-promo-9x16', poster: 'poster-9x16.png' },
};
// The poster: the hook's editor, where lines 16-27 did not run (the README's alt text says so).
const POSTER_AT = 2.4;
// Eight stills of the wide cut, across the film, for review.
const STILLS = [
  ['still-1-click', 0.45],
  ['still-2-ran', 2.4],
  ['still-3-habit', 4.6],
  ['still-4-name', 6.4],
  ['still-5-trace', 10.6],
  ['still-6-check', 14.4],
  ['still-7-follow', 16.6],
  ['still-8-end', 23.6],
];

// The words on screen and in the docs must not use the project's banned claims.
const words = [
  ...readdirSync(join(here, 'src'))
    .filter((f) => /\.(jsx|js)$/.test(f))
    .map((f) => join(here, 'src', f)),
  ...['README.md', 'RESEARCH.md', 'CREDITS.md'].map((f) => join(here, f)),
];
for (const f of words) {
  const src = readFileSync(f, 'utf8').toLowerCase();
  for (const w of BANNED) if (src.includes(w)) throw new Error(`${f} uses a banned word: ${w}`);
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr?.slice(-800)}`);
  return `${r.stdout}${r.stderr}`;
}

/** Integrated loudness and true peak of a file, by ffmpeg's EBU R128 meter. */
function loudness(file) {
  const log = run(FFMPEG, [
    '-hide_banner',
    '-nostats',
    '-i',
    file,
    '-af',
    'ebur128=peak=true',
    '-f',
    'null',
    '-',
  ]);
  const i = Number(/I:\s+(-?[\d.]+) LUFS/.exec(log.slice(log.lastIndexOf('Summary')))?.[1]);
  const tp = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(log.slice(log.lastIndexOf('Summary')))?.[1]);
  return { lufs: i, truePeakDb: tp };
}

function probe(file) {
  const j = JSON.parse(
    run(FFPROBE, [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,codec_name,width,height,r_frame_rate:format=duration',
      '-of',
      'json',
      file,
    ]),
  );
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  return {
    codec: v.codec_name,
    width: v.width,
    height: v.height,
    fps: v.r_frame_rate,
    audio: a?.codec_name ?? null,
    seconds: Number(Number(j.format.duration).toFixed(2)),
  };
}

// 1. the real runs, 2. the score at -14 LUFS
prepare();
mkdirSync(join(here, 'public'), { recursive: true });
const wav = join(here, 'public/score.wav');
writeFileSync(wav, renderScore(1, 1));
const first = loudness(wav);
const level = 10 ** ((-14 - first.lufs) / 20);
writeFileSync(wav, renderScore(1, level));
const score = loudness(wav);
console.log(`score: ${score.lufs} LUFS, true peak ${score.truePeakDb} dBFS`);

// 3. render
const serveUrl = await bundle({ entryPoint: join(here, 'src/index.jsx') });
const shapes = values.only ? [values.only] : Object.keys(SHAPES);
mkdirSync(join(out, 'stills'), { recursive: true });
const opts = {
  concurrency: Math.max(2, Math.min(8, Math.floor(cpus().length / 2))),
  chromiumOptions: { gl: 'angle' },
};
const mp4s = {};
for (const shape of shapes) {
  const composition = await selectComposition({ serveUrl, id: shape, inputProps: { sound: true } });
  const file = join(out, `${SHAPES[shape].file}.mp4`);
  const t0 = Date.now();
  await renderMedia({
    serveUrl,
    composition,
    codec: 'h264',
    outputLocation: file,
    inputProps: { sound: true },
    crf: 25,
    x264Preset: 'slow',
    pixelFormat: 'yuv420p',
    audioCodec: 'aac',
    audioBitrate: '320k',
    onProgress: ({ progress }) => {
      if (Math.round(progress * 100) % 10 === 0)
        process.stdout.write(`\r${shape}: ${Math.round(progress * 100)}%   `);
    },
    ...opts,
  });
  console.log(`\n${shape}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  mp4s[shape] = file;
  // Posters and stills are drawn with no grain: crisp, and PNGs a tenth of the size.
  const flat = { sound: false, grain: false };
  const still = await selectComposition({ serveUrl, id: shape, inputProps: flat });
  const frameAt = (s) => Math.round(s * FPS);
  await renderStill({
    serveUrl,
    composition: still,
    frame: frameAt(POSTER_AT),
    output: join(out, SHAPES[shape].poster),
    inputProps: flat,
    ...opts,
  });
  if (shape === 'wide') {
    for (const f of readdirSync(join(out, 'stills'))) rmSync(join(out, 'stills', f));
    for (const [name, at] of STILLS)
      await renderStill({
        serveUrl,
        composition: still,
        frame: frameAt(at),
        output: join(out, 'stills', `${name}.png`),
        inputProps: flat,
        ...opts,
      });
  }
}

// 4. the GIF: the wide cut drawn again at half size with no grain (grain makes a GIF huge),
// then 15 fps and a palette made from the film
let gifFile = null;
if (mp4s.wide) {
  const composition = await selectComposition({
    serveUrl,
    id: 'wide',
    inputProps: { sound: false, grain: false },
  });
  const src = join(here, '.peek', 'gif-source.mp4');
  mkdirSync(dirname(src), { recursive: true });
  await renderMedia({
    serveUrl,
    composition,
    codec: 'h264',
    outputLocation: src,
    inputProps: { sound: false, grain: false },
    scale: 0.5,
    crf: 16,
    muted: true,
    ...opts,
  });
  gifFile = join(out, 'lightpath-promo.gif');
  for (const [w, fps, colours] of [
    [960, 15, 128],
    [800, 12, 96],
    [640, 12, 64],
    [640, 10, 64],
    [560, 10, 48],
  ]) {
    const fc = `[0:v]fps=${fps},scale=${w}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colours}:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
    run(FFMPEG, ['-y', '-loglevel', 'error', '-i', src, '-filter_complex', fc, '-loop', '0', gifFile]);
    if (statSync(gifFile).size < GIF_MAX) break;
  }
}

// 5. checks
const report = { seconds: LENGTH, fps: FPS, score, files: {} };
const fails = [];
for (const f of [...Object.values(mp4s), ...(gifFile ? [gifFile] : [])]) {
  const bytes = statSync(f).size;
  const info = { bytes, mb: Number((bytes / 1048576).toFixed(2)), ...probe(f) };
  report.files[f.slice(out.length + 1)] = info;
  if (f.endsWith('.mp4')) {
    if (bytes >= MP4_MAX) fails.push(`${f} is ${info.mb} MB (limit 15 MB)`);
    if (info.codec !== 'h264') fails.push(`${f} is ${info.codec}, not h264`);
    if (info.audio !== 'aac') fails.push(`${f} has no AAC sound`);
  } else if (bytes >= GIF_MAX) fails.push(`${f} is ${info.mb} MB (limit 8 MB)`);
  if (info.seconds < SECONDS[0] || info.seconds > SECONDS[1])
    fails.push(`${f} is ${info.seconds} s, not ${SECONDS.join('-')} s`);
}
for (const s of shapes) if (!existsSync(join(out, SHAPES[s].poster))) fails.push(`no ${SHAPES[s].poster}`);
if (Math.abs(score.lufs + 14) > 1) fails.push(`score is ${score.lufs} LUFS, not -14`);
report.ok = fails.length === 0;
if (!values.only) writeFileSync(join(out, 'check.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (fails.length) {
  console.error(`promo check failed:\n${fails.join('\n')}`);
  process.exit(1);
}
console.log('promo check passed');
