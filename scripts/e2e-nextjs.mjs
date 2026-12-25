// End-to-end test for examples/nextjs, the Harbor invoices app on the Next.js App Router. Nothing is
// started by hand: the agent's first run_action makes `lightpath mcp` start `lightpath dev` from the
// app's config (D-122). Run once per bundler: Turbopack (`next dev`, Next 16's default) and webpack
// (`next dev --webpack`).
//
// Each run plants the README demo bug the same way scripts/e2e-invoices-fix.mjs does: markPaid() no
// longer clears the summary cache. "Mark as paid" on Kestrel Labs calls the payInvoice server action;
// getSummary() then takes its early return, so the lines that sum the invoices must be listed as not
// run. Then the fix goes back, and "Mark as paid" on Oakline Coffee (a second click, after a hot
// reload) must show those lines as run.
//
// Usage: pnpm build && node scripts/e2e-nextjs.mjs [turbopack|webpack]
// The app listens on PORT (default 7801 here, so a `node dev.mjs` on 7800 can keep running).

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(repo, 'examples', 'nextjs');
process.env.PORT ??= '7801';
const ORIGIN = `http://127.0.0.1:${process.env.PORT}`;
const VARIANTS = { turbopack: 'node dev.mjs', webpack: 'node dev.mjs --webpack' };
const wanted = process.argv.slice(2).filter((a) => a in VARIANTS);
const variants = wanted.length ? wanted : Object.keys(VARIANTS);

const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const up = () =>
  fetch(`${ORIGIN}/api/summary`, { signal: AbortSignal.timeout(5_000) }).then(
    () => true,
    () => false,
  );
const portFree = async () => {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (!(await up())) return true;
    await sleep(200);
  }
  return false;
};
/**
 * True once lightpath dev is gone: its discovery file removed, or the process it names no longer
 * running. On Windows the MCP server ends lightpath dev with taskkill, which gives it no time to
 * remove the file (a stale file is a stated case, README Troubleshooting), so the pid decides.
 */
const devExited = async () => {
  const discovery = join(app, '.lightpath', 'daemon.json');
  const alive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (!existsSync(discovery)) return true;
    let pid;
    try {
      pid = JSON.parse(readFileSync(discovery, 'utf8')).pid;
    } catch {
      pid = undefined;
    }
    if (typeof pid === 'number' && !alive(pid)) return true;
    await sleep(200);
  }
  return false;
};
/** "16-27, 30" -> [16, ..., 27, 30]. */
const expand = (ranges) =>
  ranges.split(',').flatMap((part) => {
    const [a, b = a] = part.trim().split('-').map(Number);
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  });
const namesFile = (out, path) =>
  new RegExp(`^ {2}${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`, 'm').test(out);

const ledgerPath = join(app, 'lib', 'ledger.ts');
const original = readFileSync(ledgerPath, 'utf8');
const lf = original.replace(/\r\n/g, '\n');
const FIX_LINE = '  cache.harborSummary = null; // the totals changed\n';
const lineOf = (text) => lf.split('\n').findIndex((l) => l.includes(text)) + 1;
// The lines getSummary skips when it takes its early return (hand-picked from lib/ledger.ts).
const SUM_LINE = lineOf('summary.outstandingCents += inv.amountCents;');
const LOOP_LINE = lineOf('for (const inv of invoices) {');
const EARLY_LINE = lineOf('if (cache.harborSummary) return cache.harborSummary;');
const config = join(app, 'lightpath.config.json');

const requireMcp = createRequire(join(repo, 'packages', 'mcp', 'package.json'));
const { Client } = requireMcp('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = requireMcp('@modelcontextprotocol/sdk/client/stdio.js');

check(lf.includes(FIX_LINE), 'lib/ledger.ts has the line the demo bug removes');
check(
  SUM_LINE > 0 && LOOP_LINE > 0 && EARLY_LINE > 0,
  'lib/ledger.ts has the getSummary lines the test reads',
);
const times = {};

for (const variant of variants) {
  const t0 = Date.now();
  console.log(`\n=== ${variant} (${VARIANTS[variant]}) on ${ORIGIN}`);
  check(await portFree(), `${variant}: nothing is listening on ${ORIGIN} before the test`);
  // A fresh .next, so the first click compiles the route (the cold case). On macOS, next dev can still
  // be writing into it for a moment after it exits, so the delete retries.
  rmSync(join(app, '.next'), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  const agent = new Client({ name: 'e2e-nextjs', version: '0.0.0' });
  try {
    // 1. The demo bug: the cache isn't cleared after a payment.
    writeFileSync(ledgerPath, lf.replace(FIX_LINE, ''));
    writeFileSync(config, JSON.stringify({ command: VARIANTS[variant], autoStart: true }));
    await agent.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [join(repo, 'packages', 'cli', 'dist', 'bin.js'), 'mcp', '--root', app],
        env: { ...process.env },
      }),
    );
    const call = async (name, args) => {
      const res = await agent.callTool({ name, arguments: args });
      const out = res.content?.[0]?.text ?? '';
      console.log(`\n${name}(${JSON.stringify(args)}) ->\n${out}\n`);
      return { out, isError: res.isError === true };
    };

    // 2. The click with the bug. The page's first load already filled the cache (the server
    // component calls getSummary), so the click's getSummary returns early.
    const before = await call('run_action', { target: 'button "Mark as paid"', within: 'Kestrel Labs' });
    check(
      before.out.startsWith('started lightpath dev'),
      `${variant}: auto-start: the first run_action started lightpath dev`,
    );
    check(
      /\nTrace t_[a-z0-9]{12}: button: Mark as paid/.test(before.out),
      `${variant}: run_action traces "Mark as paid" on Kestrel Labs`,
    );
    check(/request: POST \/ /.test(before.out), `${variant}: the trace has the server action's POST /`);
    for (const file of ['components/Board.tsx', 'app/actions.ts', 'lib/ledger.ts'])
      check(namesFile(before.out, file), `${variant}: the trace lists ${file}`);
    check(
      !/^ {2}(\.next|_next)\//m.test(before.out),
      `${variant}: no .next/ or _next/ file is shown as code`,
    );
    check(/^ {4}markPaid /m.test(before.out), `${variant}: the trace names markPaid`);
    const early = /^ {4}getSummary (\d+)-\d+ \u00d7\d+ not run: ([\d, -]+)$/m.exec(before.out);
    const notRun = early ? expand(early[2]) : [];
    check(
      notRun.includes(SUM_LINE) && notRun.includes(LOOP_LINE) && !notRun.includes(EARLY_LINE),
      `${variant}: with the bug, getSummary took its early return (line ${EARLY_LINE} ran; ${LOOP_LINE} and ${SUM_LINE} did not)`,
    );
    const stale = await fetch(`${ORIGIN}/api/summary`).then((r) => r.json());
    check(
      stale.summary?.outstandingCents === 4_248_550,
      `${variant}: with the bug, Outstanding stays at $42,485.50 (${stale.summary?.outstandingCents})`,
    );

    // 3. The fix goes back; the next request recompiles lib/ledger.ts. The invoices and the stale
    // cache live on globalThis, so they survive the reload.
    writeFileSync(ledgerPath, lf);
    await sleep(1_500);

    // 4. A second click, on another open invoice: markPaid now clears the cache, so getSummary sums.
    const after = await call('run_action', { target: 'button "Mark as paid"', within: 'Oakline Coffee' });
    check(
      /\nTrace t_[a-z0-9]{12}: button: Mark as paid/.test(after.out) || after.out.startsWith('Trace'),
      `${variant}: run_action traces "Mark as paid" on Oakline Coffee`,
    );
    const fixed = /^ {4}getSummary (\d+)-\d+ \u00d7\d+(?: not run: ([\d, -]+))?$/m.exec(after.out);
    const fixedNotRun = fixed?.[2] ? expand(fixed[2]) : [];
    check(
      Boolean(fixed) && !fixedNotRun.includes(SUM_LINE) && !fixedNotRun.includes(LOOP_LINE),
      `${variant}: with the fix, getSummary summed the invoices (lines ${LOOP_LINE} and ${SUM_LINE} ran)`,
    );
    const fresh = await fetch(`${ORIGIN}/api/summary`).then((r) => r.json());
    check(
      fresh.summary?.outstandingCents === 3_008_550 - 386_050,
      `${variant}: with the fix, Outstanding is $26,225.00 (${fresh.summary?.outstandingCents})`,
    );
  } catch (err) {
    failures.push(`${variant}: ${String(err?.stack ?? err)}`);
    console.error(err);
  } finally {
    writeFileSync(ledgerPath, original);
    await agent.close().catch(() => {});
    check(await portFree(), `${variant}: closing the MCP client stopped lightpath dev and next dev`);
    // lightpath dev removes its discovery file only after its command (node dev.mjs, which waits for
    // next dev) has exited, so once it's gone nothing writes into .next any more.
    const exited = await devExited();
    check(
      exited,
      `${variant}: lightpath dev exited (its discovery file is gone or names no running process)`,
    );
    // A file a killed lightpath dev left behind would point the next run at a dead daemon.
    if (exited) rmSync(join(app, '.lightpath', 'daemon.json'), { force: true });
    rmSync(config, { force: true });
    const log = join(app, '.lightpath', 'dev.log');
    if (existsSync(log)) rmSync(log, { force: true });
  }
  times[variant] = Date.now() - t0;
  console.log(`${variant} took ${Math.round(times[variant] / 1000)} s`);
}

if (failures.length === 0) console.log('\nE2E NEXTJS PASSED');
else console.log(`\nE2E NEXTJS FAILED (${failures.length})\n${failures.map((f) => `- ${f}`).join('\n')}`);
process.exit(failures.length === 0 ? 0 : 1);
