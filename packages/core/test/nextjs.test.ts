import { readFileSync } from 'node:fs';
import type { SectionedSourceMapInput } from '@jridgewell/trace-mapping';
import type { ScriptCoverage } from '@lightpath-dev/protocol';
import { describe, expect, it } from 'vitest';
import type { LineCounts } from '../src/lines.js';
import { mapScript, type ScriptInput } from '../src/pipeline.js';
import type { ResolveContext } from '../src/resolve.js';

/**
 * One click in a Next.js 16.5.3 dev app (App Router and Pages Router), captured by
 * scripts/capture-nextjs.mjs under `next dev` (Turbopack) and `next dev --webpack` (D-176, D-177).
 * The app's files are listed in docs/design/nextjs-browser-notes.md. The expected lines were
 * checked by hand against those files; App Router renders twice per update in dev (Strict Mode),
 * so render lines count 2 there and 1 in the Pages Router.
 */
interface Fixture {
  name: string;
  origin: string;
  /** The app root as written in the fixture (each folder name masked, same length). */
  root: string;
  scripts: {
    url: string;
    /** `data:` for an inline map, else the map URL as the script names it. */
    sourceMapURL: string;
    coverage: ScriptCoverage;
    source: string;
    sourceMap?: SectionedSourceMapInput;
  }[];
}

const load = (name: string): Fixture =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

const ctxFor = (f: Fixture): ResolveContext => ({
  workspaceRoots: [f.root],
  devServers: [{ origin: f.origin, root: f.root }],
});

const inputs = (f: Fixture): ScriptInput[] =>
  f.scripts.map((s) => ({
    coverage: s.coverage,
    source: s.source,
    ...(s.sourceMap ? { sourceMap: s.sourceMap } : {}),
    ...(s.sourceMapURL && s.sourceMapURL !== 'data:'
      ? { sourceMapUrl: new URL(s.sourceMapURL, s.url).href }
      : {}),
  }));

/** Every file the fixture's scripts map to, as runs like `10-12:0`. */
function mapAll(f: Fixture, ctx = ctxFor(f)) {
  const files: Record<string, string[]> = {};
  const unmapped: { path: string; reason: string }[] = [];
  for (const input of inputs(f)) {
    const r = mapScript(input, ctx);
    for (const [path, lines] of r.files) files[path] = runs(lines);
    unmapped.push(...r.unmapped);
  }
  return { files, unmapped };
}

function runs(counts: LineCounts): string[] {
  const out: string[] = [];
  const lines = [...counts].sort((a, b) => a[0] - b[0]);
  let i = 0;
  while (i < lines.length) {
    const [from, count] = lines[i] as [number, number];
    let to = from;
    while (i + 1 < lines.length && lines[i + 1]?.[0] === to + 1 && lines[i + 1]?.[1] === count) {
      to++;
      i++;
    }
    out.push(from === to ? `${from}:${count}` : `${from}-${to}:${count}`);
    i++;
  }
  return out;
}

// Click "Add" once (count 0 → 1). onAdd ran once without its early return (10-12); onReset (15-17)
// did not run; Counter and applyDiscount rendered twice; applyDiscount's `n > 10` branch (3-4) did not run.
const COUNTER = {
  'app/components/Counter.tsx': ['5-6:2', '7-9:1', '10-12:0', '13-14:1', '15-17:0', '18-22:2', '25:2'],
  'lib/price.ts': ['1-2:2', '3-4:0', '5-6:2'],
};
// Click "Add apple" in the route group page app/(shop)/cart/page.tsx: `add` ran once (7-8).
const CART = { 'app/(shop)/cart/page.tsx': ['4-6:2', '7-8:1', '9-12:2', '15:2'] };
// Click "Off" in pages/legacy.tsx: toggle took the else branch, so `setOn(false)` (7) did not run.
const LEGACY = { 'pages/legacy.tsx': ['3-6:1', '7:0', '8-13:1'] };

describe.each([
  ['turbopack', 'nextjs-turbopack', COUNTER],
  ['webpack', 'nextjs-webpack', COUNTER],
  ['turbopack', 'nextjs-turbopack-group', CART],
  ['webpack', 'nextjs-webpack-group', CART],
  ['turbopack', 'nextjs-turbopack-pages', LEGACY],
  ['webpack', 'nextjs-webpack-pages', LEGACY],
])('next dev (%s): %s', (_bundler, name, expected) => {
  const f = load(name);

  it('maps the click to the user files, with not-run lines kept', () => {
    expect(mapAll(f)).toEqual({ files: expected, unmapped: [] });
  });

  it('gives the same lines when every file is on disk, and none when none is', () => {
    expect(mapAll(f, { ...ctxFor(f), exists: () => true }).files).toEqual(expected);
    const missing = mapAll(f, { ...ctxFor(f), exists: () => false });
    expect(missing.files).toEqual({});
    expect(missing.unmapped).toEqual(
      expect.arrayContaining(Object.keys(expected).map((path) => ({ path, reason: 'no-source-map' }))),
    );
  });
});

describe('Next.js scripts that cannot be mapped (D-174, D-177)', () => {
  const turbo = load('nextjs-turbopack');
  const chunk = turbo.scripts[0];
  if (!chunk?.sourceMap) throw new Error('fixture nextjs-turbopack has no map');
  const chunkPath = new URL(chunk.url).pathname.slice(1);

  it('Turbopack writes external index maps', () => {
    expect(chunk.sourceMapURL).toMatch(/\.js\.map$/);
    expect(chunk.sourceMap).toHaveProperty('sections');
  });

  it('a Turbopack chunk without its map is generated output, never shown', () => {
    const r = mapScript({ coverage: chunk.coverage, source: chunk.source }, ctxFor(turbo));
    expect(r.files.size).toBe(0);
    expect(r.unmapped).toEqual([{ path: chunkPath, reason: 'generated' }]);
    expect([...r.dropped]).toEqual([['no-source-map', 1]]);
  });

  it('a chunk whose map was over the cap says so', () => {
    const r = mapScript(
      { coverage: chunk.coverage, source: chunk.source, mapProblem: 'map-over-cap' },
      ctxFor(turbo),
    );
    expect(r.files.size).toBe(0);
    expect(r.unmapped).toEqual([{ path: chunkPath, reason: 'map-over-cap' }]);
  });

  it('a chunk whose map names only files outside the roots', () => {
    // The dev server root is the workspace, but the map's files are in another folder.
    const elsewhere: ResolveContext = {
      workspaceRoots: ['C:/elsewhere'],
      devServers: [{ origin: turbo.origin, root: 'C:/elsewhere' }],
    };
    const [input] = inputs(turbo);
    if (!input) throw new Error('no input');
    const r = mapScript(input, elsewhere);
    expect(r.files.size).toBe(0);
    expect(r.unmapped).toEqual([{ path: chunkPath, reason: 'map-sources-outside-roots' }]);
  });

  it('a webpack module without a map is listed under its own path', () => {
    const web = load('nextjs-webpack');
    const counter = web.scripts.find((s) => s.url.endsWith('Counter.tsx'));
    if (!counter) throw new Error('no Counter.tsx in nextjs-webpack');
    const r = mapScript({ coverage: counter.coverage, source: counter.source }, ctxFor(web));
    expect(r.files.size).toBe(0);
    expect(r.unmapped).toEqual([{ path: 'app/components/Counter.tsx', reason: 'no-source-map' }]);
  });

  const plain = (url: string): ScriptInput => ({
    coverage: {
      scriptId: '1',
      url,
      functions: [
        { functionName: '', isBlockCoverage: true, ranges: [{ startOffset: 0, endOffset: 9, count: 1 }] },
      ],
    },
    source: 'run();\n//',
  });

  it("a page's inline script (its URL is the route) is dropped and not listed", () => {
    const ctx = { ...ctxFor(turbo), exists: () => false };
    for (const url of [`${turbo.origin}/legacy`, `${turbo.origin}/`, `${turbo.origin}/docs/cart?x=1`]) {
      const r = mapScript(plain(url), ctx);
      expect(r.files.size).toBe(0);
      expect(r.unmapped).toEqual([]);
    }
    // A missing file is still listed.
    expect(mapScript(plain(`${turbo.origin}/src/gone.js`), ctx).unmapped).toEqual([
      { path: 'src/gone.js', reason: 'no-source-map' },
    ]);
  });

  it('a .next/ server chunk with no map is generated output', () => {
    const r = mapScript(plain(`file:///${turbo.root}/.next/dev/server/chunks/ssr/a._.js`), ctxFor(turbo));
    expect(r.files.size).toBe(0);
    expect(r.unmapped).toEqual([{ path: '.next/dev/server/chunks/ssr/a._.js', reason: 'generated' }]);
  });

  it.each([
    'about://React/Server/webpack-internal:///(rsc)/./app/page.tsx?2',
    'webpack-internal://nextjs/webpack.js',
    'webpack-internal:///(app-pages-browser)/./node_modules/next/dist/client/app-index.js',
    'chrome-extension://abc/content.js',
    `file:///${turbo.root}/node_modules/next/dist/client/index.js`,
  ])('%s is dropped and not listed', (url) => {
    const r = mapScript(plain(url), ctxFor(turbo));
    expect(r.files.size).toBe(0);
    expect(r.unmapped).toEqual([]);
  });

  it('a plain workspace script whose map was over the cap keeps its own lines and is listed', () => {
    const r = mapScript(
      { ...plain(`file:///${turbo.root}/public/legacy.js`), mapProblem: 'map-over-cap' },
      ctxFor(turbo),
    );
    expect([...r.files.keys()]).toEqual(['public/legacy.js']);
    expect(r.unmapped).toEqual([{ path: 'public/legacy.js', reason: 'map-over-cap' }]);
  });
});
