// Builds the Lightpath promo film from code: every frame is an SVG drawn by story.mjs around the
// real runs in brand/promo/real/ (made by capture.mjs), rendered by Chrome (playwright-core) and
// piped into ffmpeg.
//   FFMPEG=<full path to ffmpeg> pnpm promo:build            all cuts, GIF, posters, stills, checks
//   pnpm promo:build --only wide                               one cut (wide | square | tall)
//   pnpm promo:build --peek 1.5,7.2 [--to <dir>]               a few PNG frames, no video
// Outputs go to docs/media/promo/.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { resetIds } from './art.mjs';
import { duration, frame, loadStory, SCENES } from './story.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const FFPROBE = FFMPEG.replace(/ffmpeg(\.exe)?$/i, (_m, ext) => `ffprobe${ext ?? ''}`);
const FPS = 30;
const MAX_BYTES = 8 * 1024 * 1024;
const LENGTH = [20, 40]; // seconds; RESEARCH.md
const BANNED = ['prevents hallucinations', 'faster', 'guess', 'nothing else does this'];

const SHAPES = {
  wide: { w: 1920, h: 1080, file: 'lightpath-promo-16x9', poster: 'poster.png' },
  square: { w: 1080, h: 1080, file: 'lightpath-promo-1x1', poster: 'poster-1x1.png' },
  tall: { w: 1080, h: 1920, file: 'lightpath-promo-9x16', poster: 'poster-9x16.png' },
};
// Frames saved as PNG: a poster per cut and three stills of the wide cut (scene name, seconds into it).
const STILLS = [
  { file: 'still-1-bug', scene: 'bug', at: 2.6 },
  { file: 'still-2-not-run', scene: 'moment-1', at: 4.6 },
  { file: 'still-3-compare', scene: 'moment-2', at: 3.8 },
];
const POSTER = { scene: 'moment-1', at: 4.6 };

const scenes = SCENES;
const out = join(repo, 'docs/media/promo');

// The words on screen must not use the project's banned claims.
for (const f of ['story.mjs', 'art.mjs', 'RESEARCH.md', 'README.md']) {
  const src = readFileSync(join(here, f), 'utf8').toLowerCase();
  for (const w of BANNED) {
    if (src.includes(w)) throw new Error(`${f} uses a banned word: ${w}`);
  }
}

const story = loadStory(repo);
const total = duration(scenes);
const frames = Math.round(total * FPS);
const sceneStart = (name) => {
  let t = 0;
  for (const s of scenes) {
    if (s.name === name) return t;
    t += s.dur;
  }
  throw new Error(`no scene ${name}`);
};
const frameAt = ({ scene, at }) => Math.round((sceneStart(scene) + at) * FPS);

const font = (file, family, weight) =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(join(repo, 'site/src/fonts', file)).toString('base64')}) format('woff2')}`;
const PAGE = `<!doctype html><html><head><style>
${font('ibm-plex-sans-latin-400-normal.woff2', 'Plex Sans', 400)}
${font('ibm-plex-sans-latin-600-normal.woff2', 'Plex Sans', 600)}
${font('ibm-plex-mono-latin-400-normal.woff2', 'Plex Mono', 400)}
${font('ibm-plex-mono-latin-600-normal.woff2', 'Plex Mono', 600)}
html,body{margin:0;padding:0;overflow:hidden}svg{display:block}
</style></head><body><div id="d"></div><div id="r"></div></body></html>`;

function encoder(file) {
  const ff = spawn(
    FFMPEG,
    [
      ...['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-'],
      ...['-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation', '-crf', '20'],
      ...['-pix_fmt', 'yuv420p', '-movflags', '+faststart', file],
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const done = new Promise((res, rej) => {
    ff.on('error', rej);
    ff.on('close', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exited ${code} for ${file}`))));
  });
  const write = (buf) =>
    new Promise((res) => {
      if (ff.stdin.write(buf)) res();
      else ff.stdin.once('drain', res);
    });
  const end = () => {
    ff.stdin.end();
    return done;
  };
  return { write, end };
}

async function openPage(page) {
  await page.setContent(PAGE);
  await page.evaluate(() =>
    Promise.all(
      ['400 40px "Plex Sans"', '600 40px "Plex Sans"', '400 40px "Plex Mono"', '600 40px "Plex Mono"'].map(
        (f) => document.fonts.load(f, 'Ag×·…→›⋯’'),
      ),
    ),
  );
  // The screenshots go into the page once, as defs every frame uses; each is decoded before frame 0.
  await page.evaluate(async (defs) => {
    document.getElementById('d').innerHTML = defs;
    await Promise.all(
      [...document.querySelectorAll('#d image')].map((im) => {
        const img = new Image();
        img.src = im.getAttribute('href');
        return img.decode();
      }),
    );
  }, story.defs);
}

async function show(page, svg) {
  await page.evaluate((s) => {
    document.getElementById('r').innerHTML = s;
  }, svg);
}

async function renderCut(browser, shape) {
  const { w, h, file, poster } = SHAPES[shape];
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await openPage(page);
  // Warm-up: draw every screenshot once so none is still loading on its first frame.
  for (const s of Object.values(story.shots)) {
    await show(
      page,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><use href="#${s.id}"/></svg>`,
    );
    await page.screenshot({ type: 'png' });
  }

  const mp4 = join(out, `${file}.mp4`);
  const enc = encoder(mp4);
  const keep = new Map();
  if (shape === 'wide') for (const s of STILLS) keep.set(frameAt(s), `stills/${s.file}.png`);
  const posterFrame = frameAt(POSTER);
  const t0 = Date.now();
  for (let i = 0; i < frames; i++) {
    resetIds();
    await show(page, frame(story, scenes, shape, w, h, i / FPS));
    const png = await page.screenshot({ type: 'png' });
    await enc.write(png);
    if (keep.has(i)) writeFileSync(join(out, keep.get(i)), png);
    if (i === posterFrame) writeFileSync(join(out, poster), png);
    if (i % 150 === 0)
      console.log(`${shape}: frame ${i}/${frames} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  await enc.end();
  await ctx.close();
  return mp4;
}

function gif(mp4) {
  // 960 px, 15 fps. The palette comes from the film itself (the real screenshots carry the app's
  // own colours), with ordered dither so flat brand areas stay flat.
  const file = join(out, 'lightpath-promo.gif');
  const fc =
    '[0:v]fps=15,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle';
  const r = spawnSync(
    FFMPEG,
    ['-y', '-loglevel', 'error', '-i', mp4, '-filter_complex', fc, '-loop', '0', file],
    {
      stdio: 'inherit',
    },
  );
  if (r.status !== 0) throw new Error('ffmpeg gif failed');
  return file;
}

function probe(file) {
  const r = spawnSync(
    FFPROBE,
    [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name,width,height,r_frame_rate:format=duration',
      '-of',
      'json',
      file,
    ],
    { encoding: 'utf8' },
  );
  if (r.status !== 0) throw new Error(`ffprobe failed on ${file}`);
  const j = JSON.parse(r.stdout);
  const s = j.streams[0];
  return {
    codec: s.codec_name,
    width: s.width,
    height: s.height,
    fps: s.r_frame_rate,
    seconds: Number(Number(j.format.duration).toFixed(2)),
  };
}

const browser = await chromium.launch({ channel: process.env.LP_BROWSER_CHANNEL ?? 'chrome' });
const shapes = only ? [only] : Object.keys(SHAPES);

if (args.includes('--peek')) {
  // design loop: a few frames as PNG, no video. --peek 1.5,7.2 (seconds) [--to <dir>]
  const times = args[args.indexOf('--peek') + 1].split(',').map(Number);
  const dir = args.includes('--to') ? args[args.indexOf('--to') + 1] : join(here, '.peek');
  mkdirSync(dir, { recursive: true });
  for (const s of shapes) {
    const { w, h } = SHAPES[s];
    const page = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage();
    await openPage(page);
    for (const t of times) {
      resetIds();
      await show(page, frame(story, scenes, s, w, h, t));
      await page.screenshot({ path: join(dir, `${s}-${t}.png`) });
    }
  }
  await browser.close();
  process.exit(0);
}
mkdirSync(join(out, 'stills'), { recursive: true });
const mp4s = {};
try {
  await Promise.all(
    shapes.map(async (s) => {
      mp4s[s] = await renderCut(browser, s);
    }),
  );
} finally {
  await browser.close();
}
const outputs = [];
for (const s of shapes) outputs.push(mp4s[s]);
if (mp4s.wide) outputs.push(gif(mp4s.wide));

const report = {
  seconds: Number(total.toFixed(2)),
  fps: FPS,
  sceneSeconds: Object.fromEntries(scenes.map((s) => [s.name, s.dur])),
  files: {},
};
const fails = [];
for (const f of outputs) {
  const bytes = statSync(f).size;
  const info = { bytes, mb: Number((bytes / 1048576).toFixed(2)), ...probe(f) };
  report.files[f.slice(out.length + 1)] = info;
  if (bytes >= MAX_BYTES) fails.push(`${f} is ${info.mb} MB (limit 8 MB)`);
  if (f.endsWith('.mp4') && info.codec !== 'h264') fails.push(`${f} is ${info.codec}, not h264`);
}
if (total < LENGTH[0] || total > LENGTH[1]) fails.push(`film is ${total} s, not ${LENGTH[0]}-${LENGTH[1]} s`);
for (const s of shapes) if (!existsSync(join(out, SHAPES[s].poster))) fails.push(`no ${SHAPES[s].poster}`);
report.ok = fails.length === 0;
writeFileSync(join(out, 'check.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (fails.length) {
  console.error(`promo check failed:\n${fails.join('\n')}`);
  process.exit(1);
}
console.log('promo check passed');
