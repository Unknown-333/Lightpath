// Builds the v6-B film ("Follow the light"): gathers the real runs and code (prepare.mjs), then
// renders with Remotion. Headless only; one render at a time, at most 4 tabs.
//   node brand/promo/v6-b/build.mjs --stills [--out <dir>]        the 6 review stills, 16:9 and 9:16
//   node brand/promo/v6-b/build.mjs --at 6.2,9.5 [--only wide]     any frames, into .peek/
//   node brand/promo/v6-b/build.mjs --draft [--out <dir>]          the 16:9 draft MP4 (no sound)
//   node brand/promo/v6-b/build.mjs --final --only tall            a cut, for after the owner's pick
// --out defaults to C:\Users\user\Desktop\lightpath promo\v6\B (set V6B_OUT to change it).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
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
  ...['README.md', 'RESEARCH.md'].map((f) => join(here, f)),
]) {
  let src;
  try {
    src = readFileSync(f, 'utf8').toLowerCase();
  } catch {
    continue;
  }
  // the scene code's own list of words is allowed to name them
  for (const w of BANNED) if (src.includes(w) && !f.endsWith('build.mjs')) throw new Error(`${f} uses a banned word: ${w}`);
}

const story = await prepare();
if (story.after.todo) console.log('note: the after-fix numbers are a TODO placeholder (no Kestrel re-capture yet)');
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
      const file = join(dir, `${name}-${shape === 'wide' ? '16x9' : '9x16'}.png`);
      await renderStill({ serveUrl, composition, frame: Math.round(s * FPS), output: file, inputProps: composition.props, ...opts });
      console.log(file);
    }
  }
}

function probe(file) {
  const r = spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,r_frame_rate:format=duration', '-of', 'json', file], {
    encoding: 'utf8',
  });
  return r.status === 0 ? JSON.parse(r.stdout) : null;
}

if (values.draft || values.final) {
  for (const shape of values.draft ? ['wide'] : shapes) {
    const composition = await comp(shape);
    const file = join(out, values.draft ? 'draft-16x9.mp4' : `lightpath-promo-v6-b-${shape === 'wide' ? '16x9' : '9x16'}.mp4`);
    mkdirSync(dirname(file), { recursive: true });
    const t0 = Date.now();
    let last = -1;
    await renderMedia({
      serveUrl,
      composition,
      codec: 'h264',
      outputLocation: file,
      inputProps: composition.props,
      crf: 20,
      x264Preset: 'slow',
      pixelFormat: 'yuv420p',
      muted: true,
      onProgress: ({ progress }) => {
        const p = Math.floor(progress * 20);
        if (p !== last) {
          last = p;
          console.log(`${shape}: ${p * 5}%`);
        }
      },
      ...opts,
    });
    const info = probe(file);
    if (statSync(file).size >= 15 * 1024 * 1024) throw new Error(`${file} is 15 MB or more`);
    console.log(
      JSON.stringify({ file, seconds: LENGTH, mb: Number((statSync(file).size / 1048576).toFixed(2)), took: Math.round((Date.now() - t0) / 1000), info }),
    );
  }
}
