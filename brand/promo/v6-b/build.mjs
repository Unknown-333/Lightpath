// Builds the v6-B film ("Follow the light"): gathers the real runs and code (prepare.mjs), then
// renders with Remotion. Headless only; one render at a time, at most 4 tabs.
//   node brand/promo/v6-b/build.mjs --stills [--out <dir>]        the 6 review stills, 16:9 and 9:16
//   node brand/promo/v6-b/build.mjs --at 6.2,9.5 [--only wide]     any frames, into .peek/
//   node brand/promo/v6-b/build.mjs --draft [--out <dir>]          the 16:9 draft MP4 (no sound)
//   FFMPEG=<path> node brand/promo/v6-b/build.mjs --final          the README film: 16:9, 9:16, 1:1 with
//     sound (mix.mjs), posters, stills, GIF and check.json into docs/media/promo/, copies to <out>
// --out defaults to C:\Users\user\Desktop\lightpath promo\v6\B (set V6B_OUT to change it).
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { mix } from './mix.mjs';
import { prepare } from './prepare.mjs';
import { FPS, LENGTH } from './src/timing.js';

const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    only: { type: 'string' },
    at: { type: 'string' },
    stills: { type: 'boolean' },
    draft: { type: 'boolean' },
    final: { type: 'boolean' },
    concurrency: { type: 'string' },
  },
});
const out = resolve(values.out ?? process.env.V6B_OUT ?? 'C:\\Users\\user\\Desktop\\lightpath promo\\v6\\B');
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const FFPROBE = FFMPEG.replace(/ffmpeg(\.exe)?$/i, (_m, ext) => `ffprobe${ext ?? ''}`);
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
// The six review stills, one per beat of the take.
const STILLS = [
  ['1-click', 2.6],
  ['2-leaves', 4.6],
  ['3-skip', 8.9],
  ['4-hero', 12.5],
  ['5-fixed', 21.75],
  ['6-end', 29.0],
];

for (const f of [
  ...readdirSync(join(here, 'src'))
    .filter((f) => /\.(jsx?|json)$/.test(f))
    .map((f) => join(here, 'src', f)),
  ...['README.md', 'RESEARCH.md', 'CREDITS.md', 'mix.mjs'].map((f) => join(here, f)),
]) {
  let src;
  try {
    src = readFileSync(f, 'utf8').toLowerCase();
  } catch {
    continue;
  }
  // the scene code's own list of words is allowed to name them
  for (const w of BANNED)
    if (src.includes(w) && !f.endsWith('build.mjs')) throw new Error(`${f} uses a banned word: ${w}`);
}

const story = await prepare();
if (story.after.todo)
  console.log('note: the after-fix numbers are a TODO placeholder (no Kestrel re-capture yet)');
const serveUrl = await bundle({ entryPoint: join(here, 'src/index.jsx'), publicDir: join(here, 'public') });
const opts = { concurrency: Math.min(4, Number(values.concurrency ?? 4)), chromiumOptions: { gl: 'angle' } };
const shapes = values.only ? [values.only] : ['wide', 'tall'];
const comp = (id) => selectComposition({ serveUrl, id, inputProps: { shape: id, todoMark: true } });

if (values.at || values.stills) {
  const list = values.stills ? STILLS : values.at.split(',').map((s) => [`at-${s}`, Number(s)]);
  const dir = values.stills ? join(out, 'stills') : join(here, '.peek');
  mkdirSync(dir, { recursive: true });
  for (const shape of shapes) {
    const composition = await comp(shape);
    for (const [name, s] of list) {
      const file = join(dir, `${name}-${{ wide: '16x9', tall: '9x16', square: '1x1' }[shape]}.png`);
      await renderStill({
        serveUrl,
        composition,
        frame: Math.round(s * FPS),
        output: file,
        inputProps: composition.props,
        ...opts,
      });
      console.log(file);
    }
  }
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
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
  const bytes = statSync(file).size;
  return {
    bytes,
    mb: Number((bytes / 1048576).toFixed(2)),
    codec: v.codec_name,
    width: v.width,
    height: v.height,
    fps: v.r_frame_rate,
    audio: a?.codec_name ?? null,
    seconds: Number(Number(j.format.duration).toFixed(2)),
  };
}

const SUFFIX = { wide: '16x9', tall: '9x16', square: '1x1' };
const MP4_MAX = 15_000_000;
const GIF_MAX = 8 * 1024 * 1024;

/** Renders one cut with no sound (Remotion), at a CRF that keeps it under 15 MB with its sound. */
async function renderCut(shape, file, crf) {
  const composition = await comp(shape);
  mkdirSync(dirname(file), { recursive: true });
  let last = -1;
  await renderMedia({
    serveUrl,
    composition,
    codec: 'h264',
    outputLocation: file,
    inputProps: composition.props,
    crf,
    x264Preset: 'slow',
    pixelFormat: 'yuv420p',
    muted: true,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 10);
      if (p !== last) {
        last = p;
        console.log(`${shape}: ${p * 10}%`);
      }
    },
    ...opts,
  });
}

if (values.draft) {
  const file = join(out, 'draft-16x9.mp4');
  await renderCut('wide', file, 20);
  console.log(JSON.stringify({ file, ...probe(file) }));
}

if (values.final) {
  // the sound once, for every cut (mix.mjs): the CC0 track on the beat grid, the effects, -14 LUFS
  const cache = join(here, '.cache');
  const score = join(cache, 'score.wav');
  const loud = mix(score, FFMPEG);
  console.log(`score: ${loud.lufs} LUFS, true peak ${loud.truePeakDb} dBTP`);
  const docs = join(here, '..', '..', '..', 'docs', 'media', 'promo');
  // each cut stays under 15 MB in decimal megabytes too (15,000,000 bytes)
  const crf = { wide: 22, tall: 24, square: 22 };
  const report = {
    film: 'brand/promo/v6-b ("Follow the light")',
    seconds: LENGTH,
    fps: FPS,
    score: loud,
    files: {},
  };
  const fails = [];
  for (const shape of values.only ? [values.only] : ['wide', 'tall', 'square']) {
    const silent = join(cache, `${shape}-video.mp4`);
    await renderCut(shape, silent, crf[shape]);
    const file = join(docs, `lightpath-promo-${SUFFIX[shape]}.mp4`);
    run(FFMPEG, [
      '-y',
      '-loglevel',
      'error',
      '-i',
      silent,
      '-i',
      score,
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
      '-shortest',
      '-movflags',
      '+faststart',
      file,
    ]);
    const info = probe(file);
    report.files[`lightpath-promo-${SUFFIX[shape]}.mp4`] = info;
    if (info.bytes >= MP4_MAX) fails.push(`${file} is ${info.mb} MB (limit 15 MB)`);
    if (info.codec !== 'h264' || info.audio !== 'aac' || info.fps !== '60/1')
      fails.push(`${file} is ${info.codec}/${info.audio} at ${info.fps}`);
    copyFileSync(file, join(out, `final-${SUFFIX[shape]}.mp4`));
    console.log(JSON.stringify({ file, ...info }));
  }
  // posters (the hero: lines 16-27 did not run, as the README's alt text says) and the six stills
  const flat = (shape) => comp(shape);
  const still = async (shape, s, output) => {
    const composition = await flat(shape);
    await renderStill({
      serveUrl,
      composition,
      frame: Math.round(s * FPS),
      output,
      inputProps: composition.props,
      ...opts,
    });
  };
  const POSTER = 12.0;
  await still('wide', POSTER, join(docs, 'poster.png'));
  await still('tall', POSTER, join(docs, 'poster-9x16.png'));
  await still('square', POSTER, join(docs, 'poster-1x1.png'));
  mkdirSync(join(docs, 'stills'), { recursive: true });
  for (const f of readdirSync(join(docs, 'stills'))) rmSync(join(docs, 'stills', f));
  for (const [name, s] of STILLS) await still('wide', s, join(docs, 'stills', `still-${name}.png`));
  // the GIF: the wide cut at 640 px and 12 fps, a palette made from the film, under 8 MB
  const gif = join(docs, 'lightpath-promo.gif');
  for (const [w, fps, colours] of [
    [800, 12, 96],
    [640, 12, 64],
    [640, 10, 48],
    [560, 10, 40],
  ]) {
    const fc = `[0:v]fps=${fps},scale=${w}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colours}:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
    run(FFMPEG, [
      '-y',
      '-loglevel',
      'error',
      '-i',
      join(cache, 'wide-video.mp4'),
      '-filter_complex',
      fc,
      '-loop',
      '0',
      gif,
    ]);
    if (statSync(gif).size < GIF_MAX) break;
  }
  const g = probe(gif);
  report.files['lightpath-promo.gif'] = { ...g, audio: null };
  if (g.bytes >= GIF_MAX) fails.push(`${gif} is ${g.mb} MB (limit 8 MB)`);
  if (Math.abs(loud.lufs + 14) > 1) fails.push(`the score is ${loud.lufs} LUFS, not -14`);
  report.ok = fails.length === 0;
  if (!values.only) writeFileSync(join(docs, 'check.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (fails.length) {
    console.error(`check failed:\n${fails.join('\n')}`);
    process.exit(1);
  }
}
