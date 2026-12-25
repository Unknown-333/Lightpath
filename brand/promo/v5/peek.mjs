// Design loop for the v5 film: PNG frames of one shape at given seconds, into v5/.cache/peek/.
//   node brand/promo/v5/peek.mjs --shape wide --at 0.3,1.5,5
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { prepare } from './prepare.mjs';
import { FPS } from './src/timeline.js';

const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: { shape: { type: 'string', default: 'wide' }, at: { type: 'string' } },
});
prepare();
const out = join(here, '.cache', 'peek');
mkdirSync(out, { recursive: true });
const serveUrl = await bundle({ entryPoint: join(here, 'src/index.jsx'), publicDir: join(here, 'public') });
const composition = await selectComposition({ serveUrl, id: values.shape, inputProps: { life: {} } });
for (const s of values.at.split(',').map(Number)) {
  const file = join(out, `${values.shape}-${s.toFixed(2)}.png`);
  await renderStill({
    serveUrl,
    composition,
    frame: Math.round(s * FPS),
    output: file,
    inputProps: { life: {} },
  });
  console.log(file);
}
