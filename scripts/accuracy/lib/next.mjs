// The Next.js side of the audit (README section 5): fixtures/nextjs under `next dev`, once with
// Turbopack (Next 16's default) and once with `--webpack`. Lightpath's real Node agent loads through
// NODE_OPTIONS, as `lightpath dev` does it; server scenarios go through run_request and click scenarios
// through run_action, both via `lightpath mcp`. Every trace is compared with the hand-written marks.
import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareScenario, limitLine } from './compare.mjs';
import { readScenarios } from './marks.mjs';
import {
  accuracyDir,
  browserPkg,
  daemonPkg,
  mcpClient,
  node,
  registerUrl,
  sleep,
  startProcess,
  traceIdOf,
} from './util.mjs';

export const nextRoot = join(accuracyDir, 'fixtures', 'nextjs');
export const nextBin = (() => {
  const pkg = createRequire(join(accuracyDir, 'package.json')).resolve('next/package.json');
  return join(dirname(pkg), JSON.parse(readFileSync(pkg, 'utf8')).bin.next);
})();

/** `next dev` flags per variant. Next 16 runs Turbopack unless `--webpack` is given. */
export const NEXT_VARIANTS = { turbopack: [], webpack: ['--webpack'] };

/**
 * What each scenario does. The marks are in the fixture files; this table only says how to run them.
 * `request`: run_request on that path. `click`: run_action on that target, on /lab.
 * `limit`: the answer must have a `limit (<code>):` line (README section 4).
 * `say`: text the answer must contain. `unmapped`: a generated file the answer must name
 * `[unmapped source]`, with no lines shown for it.
 */
export const NEXT_CASES = [
  { id: 'next-else-if', request: '/api/s/next-else-if' },
  { id: 'next-early-return', request: '/api/s/next-early-return' },
  { id: 'next-loop', request: '/api/s/next-loop' },
  { id: 'next-try-catch-finally', request: '/api/s/next-try-catch-finally' },
  { id: 'next-route-handler', request: '/api/handler?kind=json' },
  { id: 'next-pages-api', request: '/api/legacy?n=21' },
  { id: 'next-server-component', request: '/server-page' },
  { id: 'next-suspense', request: '/suspense-page' },
  { id: 'next-edge', request: '/api/edge' },
  { id: 'next-middleware', request: '/api/mw/hello' },
  { id: 'next-unmapped', request: '/api/vendor', unmapped: 'vendor/legacy.cjs' },
  // Never warmed: the request compiles the route and evaluates lib/cold.ts (its top level is in the marks).
  { id: 'next-cold-module', request: '/api/cold', cold: true },
  // Never warmed, with an await: the code before the await runs while the route compiles (D-179).
  { id: 'next-cold-await', request: '/api/cold-await', cold: true },
  // lib/boom.ts throws and nothing catches it (500): line 12 after the call is unknown (D-179).
  { id: 'next-throw', request: '/api/boom?n=5', unknown: { path: 'app/api/boom/route.ts', lines: [12] } },
  { id: 'next-client-handler', click: 'button "Add one"' },
  // D-179: a caught rejection and JSON.parse after a user parse threw keep every line run in the browser.
  { id: 'next-client-catch', click: 'button "Load total"' },
  { id: 'next-server-action', click: 'button "Save note"' },
  {
    id: 'next-overlap',
    click: 'button "Warm and save"',
    say: ['POST /lab', 'GET /api/slow', 'overlapped with another request'],
    // Lightpath may hold the click's first request for its coverage read; then the answer says so.
    statedBy: { 'overlapped with another request': 'overlap' },
  },
];

export function readNextScenarios() {
  const files = [
    'lib/branches.ts',
    'lib/cold.ts',
    'lib/boom.ts',
    'app/api/boom/route.ts',
    'app/api/cold-await/route.ts',
    'app/api/handler/route.ts',
    'app/api/edge/route.ts',
    'app/api/slow/route.ts',
    'pages/api/legacy.ts',
    'app/server-page/page.tsx',
    'app/suspense-page/Slow.tsx',
    'middleware.ts',
    'app/lab/actions.ts',
    'app/lab/Lab.tsx',
  ].map((f) => join(nextRoot, f));
  const scenarios = readScenarios(nextRoot, files);
  // A scenario with no marks of its own (the unmapped one) still needs an entry.
  for (const c of NEXT_CASES) if (!scenarios.has(c.id)) scenarios.set(c.id, { id: c.id, files: new Map() });
  return scenarios;
}

/** Longest one run_request or run_action call may take before the case fails as no answer. */
const CALL_TIMEOUT_MS = 30_000;
const port = () => Number(process.env.ACCURACY_NEXT_PORT ?? 7805);
const cdpPort = () => Number(process.env.ACCURACY_CDP_PORT ?? 7890);

/** NODE_OPTIONS with `--require` of a file, as `lightpath dev` writes it (forward slashes, quoted). */
export const requireOption = (file) => `--require="${file.replace(/\\/g, '/')}"`;

/** Starts `next dev` for a variant in fixtures/nextjs, after removing `.next`. */
export async function startNext(variant, env) {
  rmSync(join(nextRoot, '.next'), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  const p = port();
  const app = await startProcess(
    node,
    [nextBin, 'dev', '-p', String(p), '-H', '127.0.0.1', ...NEXT_VARIANTS[variant]],
    {
      cwd: nextRoot,
      env: { NEXT_TELEMETRY_DISABLED: '1', ...env },
      ready: /Ready in/,
      name: `next dev (${variant})`,
    },
  );
  return { app, base: `http://127.0.0.1:${p}` };
}

/** Loads every route once with no trace, so on-demand compiles and module loading are done. */
export async function warm(base) {
  for (const path of [
    ...NEXT_CASES.filter((c) => c.request && !c.cold).map((c) => c.request),
    '/api/slow',
    '/lab',
  ]) {
    for (let i = 0; i < 3; i++) {
      const ok = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(60_000) }).then(
        (r) => r.text().then(() => true),
        () => false,
      );
      if (ok) break;
      await sleep(500);
    }
  }
}

/** Runs every Next.js scenario in one variant; returns `{ results, timings }`. */
export async function runNextVariant(variant, scenarios, log) {
  const started = Date.now();
  const store = new daemonPkg.MemoryStore();
  const daemon = await daemonPkg.startDaemon({ workspaceRoots: [nextRoot], store });
  const results = [];
  const timings = {};
  let next;
  let collector;
  let mcp;
  try {
    next = await startNext(variant, {
      NODE_OPTIONS: requireOption(fileURLToPath(registerUrl)),
      LIGHTPATH_URL: daemon.url,
      LIGHTPATH_TOKEN: daemon.token,
      LIGHTPATH_ROOTS: nextRoot,
    });
    timings.ready = Date.now() - started;
    log(`  ${variant}: next dev ready in ${timings.ready} ms; warming routes`);
    await warm(next.base);
    timings.warm = Date.now() - started - timings.ready;
    log(`  ${variant}: warm in ${timings.warm} ms; opening the browser`);
    const origin = new URL(next.base).origin;
    daemon.correlator.addDevServer(origin, nextRoot);
    collector = new browserPkg.BrowserCollector({
      url: `${next.base}/lab`,
      backendOrigins: [origin],
      headless: process.env.ACCURACY_HEADED !== '1',
      cdpPort: cdpPort(),
      send: (m) => daemon.correlator.ingest('browser', m),
      notice: (m) => log(`browser: ${m}`),
    });
    await collector.start();
    daemon.setActionRunner((request) => collector.runAction(request));
    mcp = await mcpClient(nextRoot);
    // One server action before the measured clicks, so app/lab/actions.ts is already loaded (its first
    // evaluation would put the module's top level, which covers each `export `, into a click's trace).
    log(`  ${variant}: warm-up click`);
    await mcp.call('run_action', { target: 'button "Warm up"' });
    for (const c of NEXT_CASES) {
      const t0 = Date.now();
      log(`  ${variant} ${c.id} ...`);
      const call = c.request
        ? mcp.call('run_request', { method: 'GET', url: `${next.base}${c.request}` })
        : mcp.call('run_action', { target: c.click });
      const answer = await Promise.race([
        call,
        sleep(CALL_TIMEOUT_MS).then(() => `(no answer in ${CALL_TIMEOUT_MS} ms)`),
      ]);
      timings[c.id] = Date.now() - t0;
      const trace = store.get(traceIdOf(answer) ?? '');
      results.push(checkNext(variant, c, scenarios, trace, answer));
    }
  } finally {
    await mcp?.close().catch(() => {});
    await collector?.stop().catch(() => {});
    await next?.app.stop();
    await daemon.close();
  }
  timings.total = Date.now() - started;
  log(`nextjs ${variant}: ${results.length} scenarios in ${Math.round(timings.total / 1000)} s`);
  return { results, timings };
}

const sourceCache = new Map();
function sourceLines(path) {
  if (!sourceCache.has(path)) {
    try {
      sourceCache.set(path, readFileSync(join(nextRoot, path), 'utf8').split(/\r?\n/));
    } catch {
      sourceCache.set(path, undefined);
    }
  }
  return sourceCache.get(path);
}

const mismatch = (scenario, kind, expected, got, path = '', line = 0) => ({
  scenario,
  path,
  line,
  kind,
  expected: String(expected),
  got: String(got),
  text: '',
});

/** Compares one answer and its trace with the case's marks and rules. */
export function checkNext(variant, c, scenarios, trace, answer) {
  const s = scenarios.get(c.id);
  const out = [];
  if (!trace) {
    out.push(mismatch(c.id, 'no-trace', 'a trace', answer.slice(0, 300).replace(/\n/g, ' / ')));
  } else {
    out.push(...compareScenario(trace, s, scenarios, { sourceOf: sourceLines }));
    // Generated code is never shown as the user's file (README section 5).
    // `_next/` is the URL path of Next's client chunks; `.next/` is where its output is on disk.
    const generated = trace.files
      .filter((f) => /(^|\/)(\.next|_next|node_modules)\//.test(f.path))
      .map((f) => f.path);
    if (generated.length)
      out.push(mismatch(c.id, 'path', 'no .next/, _next/ or node_modules/ path', generated.join(', ')));
  }
  if (c.unmapped) {
    if (trace?.files.some((f) => f.path === c.unmapped))
      out.push(mismatch(c.id, 'unmapped', `no ${c.unmapped} lines (no map)`, `${c.unmapped} lines shown`));
    const named = answer.split('\n').some((l) => l.includes(c.unmapped) && l.includes('[unmapped source]'));
    if (!named)
      out.push(mismatch(c.id, 'unmapped', `${c.unmapped} [unmapped source] in the answer`, 'not named'));
  }
  // D-179: lines after a call that threw out of the function are unknown, never run or not run.
  if (c.unknown && trace) {
    const listed = (trace.functions ?? []).flatMap((f) =>
      f.path === c.unknown.path ? (f.unknown ?? []).flatMap((u) => u.lines) : [],
    );
    const missing = c.unknown.lines.filter((l) => !listed.includes(l));
    if (missing.length)
      out.push(
        mismatch(
          c.id,
          'unknown',
          `unknown: ${c.unknown.lines.join(', ')}`,
          listed.join(', ') || 'none',
          c.unknown.path,
          missing[0],
        ),
      );
  }
  for (const text of c.say ?? []) {
    if (answer.includes(text)) continue;
    const m = mismatch(c.id, 'answer', `the answer says "${text}"`, 'missing');
    // D-179: text the answer may leave out only when a `limit (<code>):` line says why.
    const code = c.statedBy?.[text];
    if (code && limitLine(answer, code)) m.stated = true;
    out.push(m);
  }
  // A limit line excuses only the difference it names (statedBy above), never a line mark.
  if (c.limit && !limitLine(answer, c.limit))
    out.push(mismatch(c.id, 'limit', `limit (${c.limit}): line`, 'none'));
  return { variant, scenario: c.id, mismatches: out, answer, traceId: trace?.id };
}
