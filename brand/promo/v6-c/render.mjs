// Renders concept C with Remotion's headless Chrome, one job at a time.
//   node render.mjs --stills [--out <dir>]            6 review stills at 16:9 and the same 6 at 9:16
//   node render.mjs --draft  [--out <dir>]            the 16:9 draft MP4 (muted, H.264)
//   node render.mjs --at 9.5,16.4 [--shape tall]      any frames, for the design loop (out/peek/)
// Set V6_REAL to the folder of the Kestrel Labs re-capture to use its after-fix number.
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { prepare } from './prepare.mjs';
import { FPS } from './src/look.js';

const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: {
    stills: { type: 'boolean' },
    draft: { type: 'boolean' },
    at: { type: 'string' },
    shape: { type: 'string', default: 'wide' },
    out: { type: 'string' },
  },
});

// On-screen words must not use the project's banned claims.
const BANNED = [
  'prevents hallucinations',
  'faster',
  'guess',
  'nothing else does this',
  'elevate',
  'unlock',
  'revolutionize',
  'seamless',
  'game-changer',
  'delve',
];
for (const f of ['src/Film.jsx', 'src/timeline.js', 'README.md', 'RESEARCH.md']) {
  let src = '';
  try {
    src = readFileSync(join(here, f), 'utf8').toLowerCase();
  } catch {
    continue;
  }
  for (const w of BANNED) if (src.includes(w)) throw new Error(`${f} uses a banned word: ${w}`);
}

// The six review stills: the click, the stuck number, the lens, the hero, the fix, the new look; and the end.
export const STILLS = [
  ['1-stuck', 2.0],
  ['2-lens', 4.4],
  ['3-not-run', 10.0],
  ['4-fix', 16.8],
  ['5-all-ran', 22.4],
  ['6-end', 26.8],
];

const story = prepare();
console.log(`after-fix figure: ${story.after.text} (${story.after.from})`);
const serveUrl = await bundle({ entryPoint: join(here, 'src/index.jsx') });
const opts = { concurrency: 4, chromiumOptions: { gl: 'angle' } };
const comp = (id) => selectComposition({ serveUrl, id, inputProps: { shape: id } });

if (values.stills || values.at) {
  const dir = values.out ?? join(here, 'out', values.stills ? 'stills' : 'peek');
  mkdirSync(dir, { recursive: true });
  const list = values.stills ? STILLS : values.at.split(',').map((s) => [`at-${s}`, Number(s)]);
  const shapes = values.stills ? ['wide', 'tall'] : [values.shape];
  for (const shape of shapes) {
    const composition = await comp(shape);
    for (const [name, at] of list) {
      const file = join(dir, `${shape === 'wide' ? '16x9' : '9x16'}-${name}.png`);
      await renderStill({
        serveUrl,
        composition,
        frame: Math.round(at * FPS),
        output: file,
        inputProps: { shape },
        ...opts,
      });
      console.log(file);
    }
  }
}

if (values.draft) {
  const dir = values.out ?? join(here, 'out');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'draft-16x9.mp4');
  const composition = await comp('wide');
  const t0 = Date.now();
  await renderMedia({
    serveUrl,
    composition,
    codec: 'h264',
    outputLocation: file,
    inputProps: { shape: 'wide' },
    // flat colour compresses well: crf 23 keeps the type crisp and the file under 15 MB
    crf: 23,
    x264Preset: 'slow',
    pixelFormat: 'yuv420p',
    muted: true,
    onProgress: ({ progress }) => {
      const pc = Math.round(progress * 100);
      if (pc % 10 === 0) process.stdout.write(`\rwide: ${pc}%   `);
    },
    ...opts,
  });
  const mb = statSync(file).size / 1048576;
  console.log(`\n${file}: ${mb.toFixed(2)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (mb >= 15) throw new Error(`${file} is ${mb.toFixed(2)} MB; the limit is 15 MB`);
}
