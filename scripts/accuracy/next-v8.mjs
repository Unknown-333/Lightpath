// Ground truth for the Next.js server scenarios (README section 5): fixtures/nextjs under `next dev`
// with NODE_V8_COVERAGE and no Lightpath, in both bundlers. Each scenario's request is sent alone,
// between two v8.takeCoverage() calls in every Node process (lib/v8-take.cjs), so each coverage file
// holds that request only. Every script V8 reports (files under .next/, webpack-internal:// modules,
// eval'd code) is mapped at the generated-range level: each source-map mapping point gets the count of
// the V8 block at its generated offset (lineLengths from Node's source-map-cache), and an original
// line gets the highest count of its points, the same line rule as the marks. No Lightpath code maps
// anything here. The result is compared with the hand-written marks.
//
// Usage: node scripts/accuracy/next-v8.mjs [turbopack|webpack] [--json <file>]
//
// Where the map comes from: Node's source-map-cache in the coverage file (Turbopack's .next/ files,
// keys URL-encoded); the .map next to a .next/ file Next ran through `vm` (Edge runtime chunks, which
// Node doesn't cache); and for `next dev --webpack`, whose modules run through eval and are in neither,
// the module's own string and inline map read from the .next/ chunk that holds it (`evalModule`).
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NEXT_CASES,
  NEXT_VARIANTS,
  nextRoot,
  readNextScenarios,
  requireOption,
  startNext,
  warm,
} from './lib/next.mjs';
import { core, here, repo, sleep } from './lib/util.mjs';

const { FlattenMap, eachMapping } = createRequire(join(repo, 'packages', 'core', 'package.json'))(
  '@jridgewell/trace-mapping',
);

/**
 * A TraceMap for a map from Node's source-map-cache. Turbopack writes index maps (`sections`), which
 * FlattenMap flattens into one. Windows paths in `sources` (`C:\...`) become file URLs first, or the
 * URL resolution against the map's URL would mangle them.
 */
function traceMapOf(data, url) {
  const fix = (m) => {
    if (Array.isArray(m?.sections))
      return { ...m, sections: m.sections.map((s) => ({ ...s, map: fix(s.map) })) };
    if (!Array.isArray(m?.sources)) return m;
    const win = (s) => typeof s === 'string' && /^[a-zA-Z]:[\\/]/.test(s);
    return { ...m, sources: m.sources.map((s) => (win(s) ? `file:///${s.replace(/\\/g, '/')}` : s)) };
  };
  return FlattenMap(fix(data), url);
}

const args = process.argv.slice(2);
const jsonAt = args.indexOf('--json');
const jsonFile = jsonAt >= 0 ? args[jsonAt + 1] : undefined;
const parts = args.filter((a, i) => !a.startsWith('--') && (jsonAt < 0 || i !== jsonAt + 1));
const variants = Object.keys(NEXT_VARIANTS).filter((v) => parts.length === 0 || parts.includes(v));
const scenarios = readNextScenarios();
const MARKER = 'scripts/accuracy/fixtures/nextjs/';
const rootSlash = `${nextRoot.replace(/\\/g, '/').toLowerCase()}/`;

/** A source-map `sources` entry as a fixture-relative path, or undefined when it's not a fixture file. */
function fixturePath(source) {
  let s = decodeURIComponent(source).replace(/\\/g, '/');
  s = s.replace(/^file:\/\/\/?/, '').replace(/\?.*$/, '');
  const at = s.toLowerCase().indexOf(MARKER);
  if (at >= 0) return s.slice(at + MARKER.length);
  if (s.toLowerCase().startsWith(rootSlash)) return s.slice(rootSlash.length);
  // webpack://_N_E/./lib/x.ts, webpack-internal:///(rsc)/./lib/x.ts: paths relative to the app.
  const rel = /^(?:webpack(?:-internal)?:\/\/\/?(?:\([^)]*\)\/|_N_E\/)?)?\.\/(.+)$/.exec(s);
  if (rel && !rel[1].startsWith('node_modules/') && !rel[1].startsWith('.next/')) return rel[1];
  return undefined;
}

/** Original line counts per fixture file, from one coverage file. Also lists each script seen. */
function mapCoverageFile(file) {
  const json = JSON.parse(readFileSync(file, 'utf8'));
  const cache = json['source-map-cache'] ?? {};
  const cacheByDecoded = new Map(Object.entries(cache).map(([k, v]) => [safeDecode(k), v]));
  const counts = new Map();
  const scripts = [];
  for (const script of json.result) {
    const ran = script.functions.some((f) => f.ranges[0]?.count > 0);
    if (!ran) continue;
    const kind = script.url.startsWith('webpack-internal:')
      ? 'webpack-internal'
      : script.url.includes('/.next/') || script.url.includes('\\.next\\')
        ? '.next'
        : script.url.startsWith('file:')
          ? 'file'
          : script.url === ''
            ? 'eval (no url)'
            : 'other';
    // Files on disk count only inside the fixture app (its .next/ included); webpack-internal:// and
    // eval'd scripts have no disk path, so they're always mapped.
    const onDisk =
      script.url.startsWith('file:') || /^[a-z]:[\\/]/i.test(script.url) || script.url.startsWith('/');
    if (onDisk && !script.url.replace(/\\/g, '/').toLowerCase().includes(MARKER)) continue;
    if (script.url.startsWith('node:')) continue;
    // Node keys the cache by the encoded file URL (`%5Broot-of-the-server%5D`), V8 reports it as is.
    const entry =
      cache[script.url] ??
      cacheByDecoded.get(safeDecode(script.url)) ??
      (kind === 'webpack-internal' ? evalModule(script.url) : undefined) ??
      (kind === '.next' ? fileWithMap(script.url) : undefined);
    if (!entry?.data || !entry.lineLengths) {
      scripts.push({ url: script.url, kind, mapped: 'no map in Node source-map-cache' });
      // A fixture file run as is (no map): its own lines. Offsets need the file's own text.
      if (kind === 'file' && script.url.startsWith('file:')) {
        const abs = fileURLToPath(script.url);
        const path = fixturePath(abs);
        if (path) {
          const index = new core.LineIndex(readFileSync(abs, 'utf8'));
          const segs = core.flattenRanges(script.functions);
          const lines = core.rangesToLines(segs, index);
          counts.set(path, mergeMax(counts.get(path), lines));
        }
      }
      continue;
    }
    const starts = [0];
    for (const len of entry.lineLengths) starts.push(starts[starts.length - 1] + len + 1);
    const segs = core.flattenRanges(script.functions);
    const map = traceMapOf(entry.data, entry.url);
    const sources = map.sources ?? [];
    const toFixture = sources.map((s) => (s == null ? undefined : fixturePath(s)));
    let hits = 0;
    const texts = new Map();
    const lineText = (idx, line) => {
      if (!texts.has(idx)) texts.set(idx, map.sourcesContent?.[idx]?.split('\n'));
      return texts.get(idx)?.[line - 1];
    };
    eachMapping(map, (m) => {
      if (m.source == null || m.originalLine == null) return;
      const idx = sources.indexOf(m.source);
      const path = toFixture[idx] ?? fixturePath(m.source);
      if (!path) return;
      // A `}` that closes the block above belongs to that block, not to this line's code: the same
      // line rule as the marks (`} else if (...)` counts by its condition).
      const text = lineText(idx, m.originalLine);
      if (
        text?.[m.originalColumn] === '}' &&
        text
          .slice(m.originalColumn + 1)
          .replace(/\/\/.*$/, '')
          .trim()
      )
        return;
      const offset = starts[m.generatedLine - 1] + m.generatedColumn;
      const count = core.countAt(segs, offset);
      if (count === undefined) return;
      hits++;
      if (!counts.has(path)) counts.set(path, new Map());
      const lines = counts.get(path);
      lines.set(m.originalLine, Math.max(lines.get(m.originalLine) ?? 0, count));
    });
    scripts.push({
      url: script.url,
      kind,
      mapped: hits ? `${hits} mapping points in fixture files` : 'no fixture lines',
    });
  }
  return { counts, scripts };
}

/**
 * The source V8 ran for a webpack `eval` module, and its inline map, read from the `.next/` chunk
 * that holds it: webpack writes each module as `eval(… "<code>\n//# sourceURL=<url>\n//#
 * sourceMappingURL=data:…" …)`, a JSON string. Node's coverage file has neither for eval'd code.
 */
function evalModule(url) {
  const needle = `//# sourceURL=${url}`;
  for (const file of nextChunks()) {
    const text = readFileSync(file, 'utf8');
    const at = text.indexOf(JSON.stringify(needle).slice(1, -1));
    if (at < 0) continue;
    // Back to the string's opening quote: the first unescaped `"` before `at` that follows `eval(`.
    const evalAt = text.lastIndexOf('eval(', at);
    const open = text.indexOf('"', evalAt);
    let i = open + 1;
    for (; i < text.length; i++) {
      if (text[i] === '\\') i++;
      else if (text[i] === '"') break;
    }
    let code;
    try {
      code = JSON.parse(text.slice(open, i + 1));
    } catch {
      continue;
    }
    const m =
      /\/\/# sourceMappingURL=data:application\/json;(?:charset=utf-8;)?base64,([A-Za-z0-9+/=]+)/.exec(code);
    if (!m) return undefined;
    return {
      data: JSON.parse(Buffer.from(m[1], 'base64').toString('utf8')),
      lineLengths: code.split('\n').map((l) => l.length),
    };
  }
  return undefined;
}

/**
 * A `.next/` file and the `.map` next to it, read from disk. Next runs Edge runtime chunks (middleware,
 * `runtime = 'edge'`) through `vm`, and Node keeps no map for those in its coverage file.
 */
function fileWithMap(url) {
  try {
    const path = url.startsWith('file:') ? fileURLToPath(url) : url;
    const text = readFileSync(path, 'utf8');
    const ref = /\/\/# sourceMappingURL=(\S+)\s*$/.exec(text)?.[1];
    if (!ref || ref.startsWith('data:')) return undefined;
    const mapPath = join(dirname(path), decodeURIComponent(ref));
    return {
      data: JSON.parse(readFileSync(mapPath, 'utf8')),
      lineLengths: text.split('\n').map((l) => l.length),
    };
  } catch {
    return undefined;
  }
}

/** The webpack server chunks of the fixture app, read when a module is looked up. */
function nextChunks() {
  const out = [];
  const walk = (d) => {
    let entries = [];
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js')) out.push(p);
    }
  };
  walk(join(nextRoot, '.next', 'dev', 'server'));
  walk(join(nextRoot, '.next', 'server'));
  return out;
}

function safeDecode(url) {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

/** Line -> highest count of two maps (a `LineCounts` array from core is turned into a map). */
function mergeMax(a, b) {
  const out = new Map(a ?? []);
  const add = b instanceof Map ? b : new Map(b.map((x) => [x.line, x.count]));
  for (const [k, v] of add) out.set(k, Math.max(out.get(k) ?? 0, v));
  return out;
}

/** Compares V8's line counts for one scenario with its marks and with the other scenarios' blocks. */
function compareMarks(id, counts) {
  const s = scenarios.get(id);
  const out = [];
  for (const [path, file] of s.files) {
    const lines = counts.get(path);
    for (const m of file.marks) {
      if (m.expect === '?') continue;
      const got = lines?.get(m.line) ?? 0;
      const ok = m.expect === '+' ? got >= 1 : got === m.expect;
      if (!ok) out.push({ path, line: m.line, expected: m.expect, got, text: m.text });
    }
  }
  for (const other of scenarios.values()) {
    if (other.id === id) continue;
    for (const [path, file] of other.files) {
      const lines = counts.get(path);
      for (const m of file.marks) {
        if (m.expect === '?' || s.files.get(path)?.marks.some((x) => x.line === m.line)) continue;
        const got = lines?.get(m.line) ?? 0;
        if (got > 0) out.push({ path, line: m.line, expected: `0 (line of ${other.id})`, got, text: m.text });
      }
    }
  }
  return out;
}

/**
 * Asks every process to write its coverage, then waits until each one that has answered before says
 * it wrote this round (lib/v8-take.cjs writes `<trigger>.<pid>` right after v8.takeCoverage). A fixed
 * sleep let a slow process's file of the round before land in the next scenario on Linux and macOS
 * (CI), which then showed other scenarios' lines.
 */
let processes = 0;
async function takeAll(trigger, n) {
  writeFileSync(trigger, String(n));
  const dir = dirname(trigger);
  const name = `${trigger.slice(dir.length + 1)}.`;
  const deadline = Date.now() + 5000;
  let stableSince = Date.now();
  let last = -1;
  await sleep(100);
  while (Date.now() < deadline) {
    const markers = readdirSync(dir).filter((f) => f.startsWith(name));
    const done = markers.every((f) => {
      try {
        return readFileSync(join(dir, f), 'utf8') === String(n);
      } catch {
        return false;
      }
    });
    if (markers.length !== last) {
      last = markers.length;
      stableSince = Date.now();
    }
    // Every process seen so far has written this round, and no new one turned up for 500 ms.
    if (done && markers.length >= Math.max(1, processes) && Date.now() - stableSince >= 500) {
      processes = markers.length;
      return;
    }
    await sleep(50);
  }
}

const report = {};
let disagreements = 0;
for (const variant of variants) {
  const dir = mkdtempSync(join(tmpdir(), 'lp-next-v8-'));
  const trigger = join(dir, 'take');
  processes = 0;
  writeFileSync(trigger, '0');
  const t0 = Date.now();
  const next = await startNext(variant, {
    NODE_OPTIONS: requireOption(join(here, 'v8-take.cjs')),
    NODE_V8_COVERAGE: join(dir, 'cov'),
    LP_V8_TRIGGER: trigger,
  });
  const results = [];
  try {
    await warm(next.base);
    let n = 1;
    await takeAll(trigger, n++);
    for (const c of NEXT_CASES.filter((x) => x.request)) {
      const before = new Set(readdirSync(join(dir, 'cov')));
      // One retry: on a slow machine next dev sometimes resets the first connection (ECONNRESET).
      const get = () => fetch(`${next.base}${c.request}`).then((r) => r.text());
      await get().catch(async () => {
        await sleep(500);
        return get();
      });
      await takeAll(trigger, n++);
      const fresh = readdirSync(join(dir, 'cov')).filter((f) => !before.has(f));
      const counts = new Map();
      const scripts = [];
      for (const f of fresh) {
        const one = mapCoverageFile(join(dir, 'cov', f));
        for (const [path, lines] of one.counts) counts.set(path, mergeMax(counts.get(path), lines));
        scripts.push(...one.scripts.map((s) => ({ ...s, file: f })));
      }
      // D-179: V8 has no counter after a call that threw, so it counts the caller's next line as
      // run. Those lines are the case's `unknown` ones, which Lightpath shows as unknown.
      const diffs = compareMarks(c.id, counts).filter(
        (d) => !(c.unknown?.path === d.path && c.unknown.lines.includes(d.line)),
      );
      // Edge runtime code runs in Next's `vm` sandbox with no file or map in Node's cache, so V8's
      // coverage can't place it either; the case is a stated limit (README section 4, `edge`).
      if (!c.limit) disagreements += diffs.length;
      results.push({
        scenario: c.id,
        files: fresh.length,
        scripts,
        lines: Object.fromEntries(
          [...counts].map(([p, l]) => [p, Object.fromEntries([...l].filter(([, v]) => v > 0))]),
        ),
        diffs,
      });
      console.log(
        `${diffs.length ? (c.limit ? `STATED (limit ${c.limit})` : 'DIFF') : 'AGREE'} v8 ${variant} ${c.id} (${fresh.length} coverage files, ${scripts.length} fixture scripts)`,
      );
      for (const s of scripts) console.log(`    script ${s.kind} ${s.url.slice(0, 140)}: ${s.mapped}`);
      for (const d of diffs)
        console.log(`    V8 ${d.path}:${d.line} mark ${d.expected}, V8 ${d.got}   ${d.text}`);
    }
  } finally {
    await next.app.stop();
    rmSync(dir, { recursive: true, force: true });
  }
  report[variant] = { ms: Date.now() - t0, results };
  console.log(`v8 ${variant}: ${Math.round((Date.now() - t0) / 1000)} s`);
}
if (jsonFile) writeFileSync(jsonFile, JSON.stringify(report, null, 2));
console.log(
  disagreements === 0
    ? '\nV8 AGREES WITH EVERY MARK'
    : `\nV8 DISAGREES WITH ${disagreements} MARKS (each is a wrong mark, a V8 limit, or a script V8 saw that has no map)`,
);
process.exit(disagreements === 0 ? 0 : 1);
