// Builds the v5 film: reads the real runs (prepare.mjs), finds the owner's phone clips and voice
// in <out>/life/, renders the three cuts at 60 fps with Remotion (no sound), mixes the sound
// (mix.mjs), puts the two together, makes the poster and six stills, and checks every output.
//   FFMPEG=<path to ffmpeg> node brand/promo/v5/build.mjs --out <folder>
//   ... --only wide          one cut (wide | square | tall)
// <out>/life/shot02.mp4, shot04, shot06, shot11, shot13 replace the stand-ins; <out>/life/vo.wav
// adds the voice. Nothing else changes, so the same command re-renders the film with them.
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { mix } from './mix.mjs';
import { prepare } from './prepare.mjs';
import { FPS, LENGTH, SHOTS } from './src/timeline.js';

const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({ options: { out: { type: 'string' }, only: { type: 'string' } } });
const out = resolve(values.out ?? join(here, 'out'));
const lifeDir = join(out, 'life');
const work = join(here, '.cache', 'build');
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const FFPROBE = FFMPEG.replace(/ffmpeg(\.exe)?$/i, (_m, ext) => `ffprobe${ext ?? ''}`);
const MP4_MAX = 15 * 1024 * 1024;
const SHAPES = { wide: '16x9', square: '1x1', tall: '9x16' };
// Words the project never uses about itself, and words that read as machine-written copy.
const BANNED = [
  'prevents hallucinations',
  'faster',
  'guess',
  'nothing else does this',
  'saves time',
  'fixes bugs',
  'more efficient',
  'efficiency',
  'elevate',
  'unlock',
  'revolutioni',
  'seamless',
  'game-changer',
  'game changer',
  'delve',
  'in a world where',
];
// The poster and the six stills of the 16:9 cut, in seconds.
const POSTER_AT = 19.2;
const STILLS = [
  ['still-1-hook', 1.4],
  ['still-2-reads', 5.7],
  ['still-3-init', 13.7],
  ['still-4-ran', 17.2],
  ['still-5-missed', 19.2],
  ['still-6-fixed', 23.6],
];

for (const f of [
  ...readdirSync(join(here, 'src'))
    .filter((f) => /\.(jsx|js)$/.test(f))
    .map((f) => join(here, 'src', f)),
  ...['README.md', 'CREDITS.md'].map((f) => join(here, f)),
]) {
  const src = readFileSync(f, 'utf8').toLowerCase();
  for (const w of BANNED) if (src.includes(w)) throw new Error(`${f} uses a banned word: ${w}`);
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr?.slice(-800)}`);
  return `${r.stdout}${r.stderr}`;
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

// 1. the real runs; the owner's clips and voice
prepare();
mkdirSync(out, { recursive: true });
mkdirSync(lifeDir, { recursive: true });
const pubLife = join(here, 'public', 'life');
rmSync(pubLife, { recursive: true, force: true });
mkdirSync(pubLife, { recursive: true });
const life = {};
const lifePaths = {};
for (const s of SHOTS.filter((x) => x.life)) {
  const f = join(lifeDir, `${s.life}.mp4`);
  if (!existsSync(f)) continue;
  copyFileSync(f, join(pubLife, `${s.life}.mp4`));
  life[s.life] = `${s.life}.mp4`;
  lifePaths[s.life] = f;
}
const vo = existsSync(join(lifeDir, 'vo.wav')) ? join(lifeDir, 'vo.wav') : null;
console.log(
  `life clips: ${Object.keys(life).join(', ') || 'none (stand-ins)'}; voice: ${vo ? 'vo.wav' : 'none'}`,
);

// 2. the sound
const sound = await mix({ ffmpeg: FFMPEG, work, life: lifePaths, vo });
console.log(`mix: ${sound.lufs} LUFS (stems ${JSON.stringify(sound.stems)})`);

// 3. the picture, then picture + sound
const serveUrl = await bundle({ entryPoint: join(here, 'src/index.jsx'), publicDir: join(here, 'public') });
const opts = {
  concurrency: Math.max(2, Math.min(8, Math.floor(cpus().length / 2))),
  chromiumOptions: { gl: 'angle' },
};
const props = { life };
const shapes = values.only ? [values.only] : Object.keys(SHAPES);
const files = {};
for (const shape of shapes) {
  const composition = await selectComposition({ serveUrl, id: shape, inputProps: props });
  const silent = join(work, `${shape}-picture.mp4`);
  const t0 = Date.now();
  await renderMedia({
    serveUrl,
    composition,
    codec: 'h264',
    outputLocation: silent,
    inputProps: props,
    crf: 20,
    x264Preset: 'slow',
    pixelFormat: 'yuv420p',
    muted: true,
    onProgress: ({ progress }) => {
      if (Math.round(progress * 100) % 10 === 0)
        process.stdout.write(`\r${shape}: ${Math.round(progress * 100)}%   `);
    },
    ...opts,
  });
  console.log(`\n${shape}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  const file = join(out, `lightpath-promo-v5-${SHAPES[shape]}.mp4`);
  run(FFMPEG, [
    '-y',
    '-v',
    'error',
    '-i',
    silent,
    '-i',
    sound.file,
    '-map',
    '0:v',
    '-map',
    '1:a',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    '-shortest',
    file,
  ]);
  files[shape] = file;
  if (shape === 'wide') {
    const still = await selectComposition({ serveUrl, id: 'wide', inputProps: props });
    const frameAt = (s) => Math.round(s * FPS);
    await renderStill({
      serveUrl,
      composition: still,
      frame: frameAt(POSTER_AT),
      output: join(out, 'lightpath-promo-v5-poster.png'),
      inputProps: props,
      ...opts,
    });
    mkdirSync(join(out, 'stills'), { recursive: true });
    for (const [name, at] of STILLS)
      await renderStill({
        serveUrl,
        composition: still,
        frame: frameAt(at),
        output: join(out, 'stills', `${name}.png`),
        inputProps: props,
        ...opts,
      });
  }
}

// 4. the owner's notes next to the film
for (const f of ['README.md', 'CREDITS.md']) copyFileSync(join(here, f), join(out, f));

// 5. checks
const report = { seconds: LENGTH, fps: FPS, life: Object.keys(life), vo: Boolean(vo), sound, files: {} };
const fails = [];
for (const [shape, f] of Object.entries(files)) {
  const bytes = statSync(f).size;
  const info = { bytes, mb: Number((bytes / 1048576).toFixed(2)), ...probe(f) };
  report.files[shape] = info;
  if (bytes >= MP4_MAX) fails.push(`${f} is ${info.mb} MB (limit 15 MB)`);
  if (info.codec !== 'h264') fails.push(`${f} is ${info.codec}, not h264`);
  if (info.audio !== 'aac') fails.push(`${f} has no AAC sound`);
  if (info.fps !== '60/1') fails.push(`${f} is ${info.fps} fps, not 60`);
  if (Math.abs(info.seconds - LENGTH) > 0.1) fails.push(`${f} is ${info.seconds} s, not ${LENGTH} s`);
}
if (files.wide && !existsSync(join(out, 'lightpath-promo-v5-poster.png'))) fails.push('no poster');
report.ok = fails.length === 0;
if (!values.only) writeFileSync(join(out, 'check.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report.files, null, 2));
if (fails.length) {
  console.error(`v5 check failed:\n${fails.join('\n')}`);
  process.exit(1);
}
console.log(`v5 check passed: ${out}`);
