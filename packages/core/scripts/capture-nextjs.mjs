// Captures test/fixtures/nextjs-*.json from a running Next.js dev server (D-176, D-177).
//
//   node packages/core/scripts/capture-nextjs.mjs <origin> <app root> <name> <script url regex> [path] [button text]
//
// The app is the one in docs/design/nextjs-browser-notes.md (Counter.tsx, lib/price.ts), run with
// `next dev -p 7810` (Turbopack) or `next dev --webpack -p 7811`. The script opens `/`, takes
// precise coverage (as the collector does), clicks "Add" once, and takes it again: that delta is
// the click. For each script whose URL matches, it keeps the delta, the source V8 ran, and its
// source map exactly as served (external maps are fetched raw, data: maps decoded). The app root
// is replaced by C:/next-app so the fixture is the same on every OS. sourcesContent is dropped.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../browser/package.json', import.meta.url));
const { chromium } = require('playwright-core');

const [origin, root, name, pattern, path = '/', click = 'Add'] = process.argv.slice(2);
if (!pattern) throw new Error('usage: capture-nextjs.mjs <origin> <app root> <name> <script url regex>');
const rootForward = root.replace(/\\/g, '/').replace(/\/$/, '');
// The root and each folder above it (not the drive), each segment replaced by x's of the same
// length: every form below keeps its length, so V8's offsets into the source still line up (the
// source holds the path too, in JSX dev `fileName` strings).
const segments = rootForward.split('/');
const ancestors = segments.slice(2).map((_, i) => segments.slice(0, segments.length - i).join('/'));
const masked = (r) =>
  r
    .split('/')
    .map((s, i) => (i === 0 ? s : 'x'.repeat(s.length)))
    .join('/');
const PORTABLE = masked(rootForward);
// Every form a path takes in the JSON text: as a file URL, with / or \, JSON-escaped, and
// percent-encoded (webpack puts loader options with the path into module URLs).
const forms = (r) => {
  const back = r.replace(/\//g, '\\');
  const json = back.replace(/\\/g, '\\\\');
  const json2 = json.replace(/\\/g, '\\\\');
  return [
    encodeURI(`file:///${r}`),
    `file:///${r}`,
    encodeURIComponent(json),
    encodeURIComponent(back),
    json2,
    json,
    r,
  ];
};
const portable = (text) => {
  let out = text;
  for (const a of ancestors) {
    const to = forms(masked(a));
    forms(a).forEach((from, i) => {
      out = out.split(from).join(to[i]);
    });
  }
  const last = segments.at(-1);
  const at = out.indexOf(last);
  if (at >= 0) throw new Error(`the app root is still in the fixture: ${out.slice(at - 120, at + 40)}`);
  return out;
};

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ serviceWorkers: 'block' });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const scripts = new Map();
cdp.on('Debugger.scriptParsed', (s) => scripts.set(s.scriptId, s));
await cdp.send('Debugger.enable');
await cdp.send('Profiler.enable');
await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await cdp.send('Profiler.takePreciseCoverage');
await page.getByText(click, { exact: true }).click();
await page.waitForTimeout(500);
const { result } = await cdp.send('Profiler.takePreciseCoverage');

const out = [];
for (const coverage of result) {
  const info = scripts.get(coverage.scriptId);
  if (!info || info.url.startsWith('about:')) continue;
  if (pattern !== 'user' && !new RegExp(pattern).test(info.url)) continue;
  const { scriptSource } = await cdp.send('Debugger.getScriptSource', { scriptId: coverage.scriptId });
  let sourceMap;
  let sourceMapURL = info.sourceMapURL ?? '';
  if (sourceMapURL.startsWith('data:')) {
    const body = sourceMapURL.slice(sourceMapURL.indexOf(',') + 1);
    sourceMap = JSON.parse(Buffer.from(body, 'base64').toString('utf8'));
    sourceMapURL = 'data:';
  } else if (sourceMapURL) {
    sourceMap = await (await fetch(new URL(sourceMapURL, info.url))).json();
  }
  const strip = (m) => {
    if (!m) return m;
    if (m.sections) return { ...m, sections: m.sections.map((s) => ({ ...s, map: strip(s.map) })) };
    const { sourcesContent: _, ...rest } = m;
    return rest;
  };
  // With the pattern `user`, keep only scripts whose map names a file of the app outside node_modules.
  if (pattern === 'user') {
    const sources = JSON.stringify(sourceMap ?? {}).match(/"sources":\[[^\]]*\]/g) ?? [];
    const own = sources.some((s) =>
      s.split(',').some((x) => !x.includes('node_modules') && portable(x) !== x),
    );
    if (!own) continue;
  }
  out.push({
    url: info.url,
    sourceMapURL,
    coverage: { ...coverage, url: info.url },
    source: scriptSource,
    sourceMap: strip(sourceMap),
  });
}
await browser.close();
const file = new URL(`../test/fixtures/${name}.json`, import.meta.url);
const text = JSON.stringify({ name, origin, root: PORTABLE, scripts: out });
const fixture = portable(text);
// Same length means no offset moved (see `masked`).
if (fixture.length !== text.length) throw new Error('masking changed the length of the fixture');
writeFileSync(file, `${fixture}\n`);
console.log(`${name}: ${out.length} scripts → ${file.pathname}`);
