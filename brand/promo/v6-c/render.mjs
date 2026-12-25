// Renders concept C with Remotion's headless Chrome, one job at a time.
//   node render.mjs --stills [--out <dir>]            6 review stills at 16:9, 1:1 and 9:16
//   node render.mjs --draft  [--out <dir>]            the 16:9 draft MP4 (muted, H.264)
//   node render.mjs --final  [--out <dir>]            the three social cuts with sound, posters, checks
//   node render.mjs --at 9.5,16.4 [--shape tall]      any frames, for the design loop (out/peek/)
// Set V6_REAL to the folder of the Kestrel Labs re-capture to use its after-fix number, and FFMPEG
// to ffmpeg (with ffprobe next to it) for --final.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { prepare } from './prepare.mjs';
import { buildSound, loudness, MUSIC } from './sound.mjs';
import { FPS } from './src/look.js';
import { LENGTH } from './src/timeline.js';

const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: {
    stills: { type: 'boolean' },
    draft: { type: 'boolean' },
    final: { type: 'boolean' },
    at: { type: 'string' },
    shape: { type: 'string', default: 'wide' },
    out: { type: 'string' },
  },
});

// On-screen words and the notes must not use the project's banned claims.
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
for (const f of ['src/Film.jsx', 'src/timeline.js', 'README.md', 'RESEARCH.md', 'CREDITS.md']) {
  let src = '';
  try {
    src = readFileSync(join(here, f), 'utf8').toLowerCase();
  } catch {
    continue;
  }
  for (const w of BANNED) if (src.includes(w)) throw new Error(`${f} uses a banned word: ${w}`);
}

// The six review stills: the stuck number, the lens, the hero, the fix, the lines lit, the end card.
export const STILLS = [
  ['1-stuck', 2.0],
  ['2-lens', 4.4],
  ['3-not-run', 10.0],
  ['4-fix', 16.8],
  ['5-all-ran', 22.4],
  ['6-end', 28.6],
];
// The poster of each cut: the hero, the card over the dark block with the trace line
const POSTER_AT = 10.0;
const NAME = { wide: '16x9', square: '1x1', tall: '9x16' };
const MP4_MAX = 15 * 1024 * 1024;

const story = prepare();
console.log(`after-fix figure: ${story.after.text} (${story.after.from})`);
const serveUrl = await bundle({ entryPoint: join(here, 'src/index.jsx') });
const opts = { concurrency: 4, chromiumOptions: { gl: 'angle' } };
const comp = (id) => selectComposition({ serveUrl, id, inputProps: { shape: id } });
const still = async (shape, at, file) => {
  const composition = await comp(shape);
  await renderStill({
    serveUrl,
    composition,
    frame: Math.round(at * FPS),
    output: file,
    inputProps: { shape },
    ...opts,
  });
  console.log(file);
};

if (values.stills || values.at) {
  const dir = values.out ?? join(here, 'out', values.stills ? 'stills' : 'peek');
  mkdirSync(dir, { recursive: true });
  const list = values.stills ? STILLS : values.at.split(',').map((s) => [`at-${s}`, Number(s)]);
  const shapes = values.stills ? ['wide', 'square', 'tall'] : [values.shape];
  for (const shape of shapes)
    for (const [name, at] of list) await still(shape, at, join(dir, `${NAME[shape]}-${name}.png`));
}

/** Renders one cut with no sound; the 1:1 cut at 30 fps (every second frame). */
async function video(shape, file, crf) {
  const composition = await comp(shape);
  const t0 = Date.now();
  await renderMedia({
    serveUrl,
    composition,
    codec: 'h264',
    outputLocation: file,
    inputProps: { shape },
    crf,
    x264Preset: 'slow',
    pixelFormat: 'yuv420p',
    muted: true,
    onProgress: ({ progress }) => {
      const pc = Math.round(progress * 100);
      if (pc % 10 === 0) process.stdout.write(`\r${shape}: ${pc}%   `);
    },
    ...opts,
  });
  console.log(
    `\n${file}: ${(statSync(file).size / 1048576).toFixed(2)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s`,
  );
}

if (values.draft) {
  const dir = values.out ?? join(here, 'out');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'draft-16x9.mp4');
  await video('wide', file, 23);
  if (statSync(file).size >= MP4_MAX) throw new Error(`${file} is 15 MB or more`);
}

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const FFPROBE = FFMPEG.replace(/ffmpeg(\.exe)?$/i, (_m, ext) => `ffprobe${ext ?? ''}`);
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
  return {
    codec: v.codec_name,
    width: v.width,
    height: v.height,
    fps: v.r_frame_rate,
    audio: a?.codec_name ?? null,
    seconds: Number(Number(j.format.duration).toFixed(2)),
  };
}

if (values.final) {
  const dir = values.out ?? join(here, 'out', 'final');
  mkdirSync(join(here, 'out'), { recursive: true });
  mkdirSync(dir, { recursive: true });
  const sound = await buildSound();
  console.log(`mix: ${sound.lufs} LUFS, true peak ${sound.truePeak} dBTP`);
  const report = {
    seconds: LENGTH,
    music: MUSIC,
    mix: { lufs: sound.lufs, truePeak: sound.truePeak },
    after: story.after.from,
    files: {},
  };
  const fails = [];
  for (const shape of ['wide', 'square', 'tall']) {
    const silent = join(here, 'out', `${shape}-silent.mp4`);
    await video(shape, silent, 23);
    const file = join(dir, `final-${NAME[shape]}.mp4`);
    // the 1:1 cut is kept at 30 fps for size; the others stay at 60
    const vf =
      shape === 'square'
        ? ['-vf', 'fps=30', '-c:v', 'libx264', '-crf', '21', '-preset', 'slow', '-pix_fmt', 'yuv420p']
        : ['-c:v', 'copy'];
    run(FFMPEG, [
      '-y',
      '-loglevel',
      'error',
      '-i',
      silent,
      '-i',
      sound.file,
      '-map',
      '0:v',
      '-map',
      '1:a',
      ...vf,
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-shortest',
      '-movflags',
      '+faststart',
      file,
    ]);
    const bytes = statSync(file).size;
    const info = { mb: Number((bytes / 1048576).toFixed(2)), ...probe(file), ...loudness(file) };
    report.files[`final-${NAME[shape]}.mp4`] = info;
    if (bytes >= MP4_MAX) fails.push(`${file} is ${info.mb} MB (limit 15 MB)`);
    if (info.codec !== 'h264' || info.audio !== 'aac')
      fails.push(`${file} is ${info.codec} + ${info.audio}, not h264 + aac`);
    if (Math.abs(info.seconds - LENGTH) > 0.2) fails.push(`${file} is ${info.seconds} s, not ${LENGTH} s`);
    if (Math.abs(info.lufs + 14) > 1) fails.push(`${file} is ${info.lufs} LUFS, not -14`);
    await still(shape, POSTER_AT, join(dir, `poster-${NAME[shape]}.png`));
  }
  report.ok = fails.length === 0;
  writeFileSync(join(here, 'out', 'check.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (fails.length) {
    console.error(`final check failed:\n${fails.join('\n')}`);
    process.exit(1);
  }
  console.log('final check passed');
}
