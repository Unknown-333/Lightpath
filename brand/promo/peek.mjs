// Design loop: render a few stills or a short range without the full build.
//   node peek.mjs --stills 1.2,3.5 [--shape wide] [--to dir]
//   node peek.mjs --range 0-10 [--shape wide] [--to file.mp4] [--scale 0.5]
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { prepare } from './prepare.mjs';
import { FPS } from './src/timeline.js';

const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: {
    stills: { type: 'string' },
    range: { type: 'string' },
    shape: { type: 'string', default: 'wide' },
    to: { type: 'string' },
    scale: { type: 'string', default: '1' },
    sound: { type: 'boolean', default: false },
  },
});
prepare();
const serveUrl = await bundle({ entryPoint: join(here, 'src/index.jsx') });
const comp = await selectComposition({ serveUrl, id: values.shape, inputProps: { sound: values.sound } });
const opts = { concurrency: 6, chromiumOptions: { gl: 'angle' } };
if (values.stills) {
  const dir = values.to ?? join(here, '.peek');
  mkdirSync(dir, { recursive: true });
  for (const s of values.stills.split(',').map(Number)) {
    const out = join(dir, `${values.shape}-${s}.png`);
    await renderStill({
      serveUrl,
      composition: comp,
      frame: Math.round(s * FPS),
      output: out,
      inputProps: { sound: false },
      scale: Number(values.scale),
      ...opts,
    });
    console.log(out);
  }
}
if (values.range) {
  const [a, b] = values.range.split('-').map(Number);
  const out = values.to ?? join(here, '.peek', `${values.shape}-${a}-${b}.mp4`);
  mkdirSync(dirname(out), { recursive: true });
  await renderMedia({
    serveUrl,
    composition: comp,
    codec: 'h264',
    outputLocation: out,
    frameRange: [Math.round(a * FPS), Math.round(b * FPS) - 1],
    inputProps: { sound: values.sound },
    scale: Number(values.scale),
    crf: 20,
    muted: !values.sound,
    ...opts,
  });
  console.log(out);
}
