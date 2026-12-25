// Re-records the two runs the v6 films show, both on the Kestrel Labs row, so the "after the fix"
// numbers are real: run_action with the demo bug planted, then the fix put back and run_action
// again on the same row with compareTo "last". Steps 1 and 2 of brand/promo/capture.mjs, on one
// client. Starts examples/invoices with `lightpath dev --headless`, so it needs Chrome free.
//   pnpm build && node brand/promo/v6-b/capture-kestrel.mjs [--out <dir>]
// Writes 1-run_action-kestrel.txt, 2-compare-kestrel.txt and capture-kestrel.json (with the
// page's totals after each click). --out defaults to C:\Users\user\Desktop\lightpath promo\v6\real.
// ledger.ts is put back as it was at the end, whatever happens.
import { execSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const app = join(repo, 'examples', 'invoices');
const { values: args } = parseArgs({ options: { out: { type: 'string' } } });
const out = resolve(args.out ?? 'C:\\Users\\user\\Desktop\\lightpath promo\\v6\\real');
const API = 'http://127.0.0.1:3002/api/invoices';
const CDP_PORT = 9333;
const CDP = `http://127.0.0.1:${CDP_PORT}`;
const VIEW = { width: 1280, height: 820 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const answers = (url) =>
  fetch(url, { signal: AbortSignal.timeout(2000) }).then(
    (r) => r.ok,
    () => false,
  );
const until = async (fn, ms) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await fn()) return true;
    await sleep(250);
  }
  return false;
};
const must = (ok, message) => {
  if (!ok) throw new Error(`capture stopped: ${message}`);
  console.log(`ok  ${message}`);
};

const ledgerPath = join(app, 'server', 'services', 'ledger.ts');
const original = readFileSync(ledgerPath, 'utf8');
const lf = original.replace(/\r\n/g, '\n');
const FIX_LINE = '  summaryCache = null; // the totals changed\n';
const config = join(app, 'lightpath.config.json');
const requireMcp = createRequire(join(repo, 'packages', 'mcp', 'package.json'));
const { Client } = requireMcp('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = requireMcp('@modelcontextprotocol/sdk/client/stdio.js');
const { chromium } = createRequire(join(repo, 'packages', 'browser', 'package.json'))('playwright-core');

must(!(await answers(API)), 'nothing is listening on the API port');
must(!(await answers(`${CDP}/json/version`)), `nothing is listening on port ${CDP_PORT}`);
must(lf.includes(FIX_LINE), 'ledger.ts has the line the demo bug removes');
mkdirSync(out, { recursive: true });

const meta = {
  date: new Date().toISOString(),
  lightpathCommit: execSync('git rev-parse HEAD', { cwd: repo, encoding: 'utf8' }).trim(),
  node: process.version,
  steps: [],
};
let dev;
let client;
let browser;
try {
  writeFileSync(ledgerPath, lf.replace(FIX_LINE, ''));
  writeFileSync(config, JSON.stringify({ command: 'node dev.mjs', cdpPort: CDP_PORT }));
  const log = [];
  dev = spawn(process.execPath, [join(repo, 'packages', 'cli', 'dist', 'bin.js'), 'dev', '--headless'], {
    cwd: app,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  for (const s of [dev.stdout, dev.stderr]) s.on('data', (d) => log.push(String(d)));
  must(
    await until(() => log.join('').includes('Click anything in the browser window'), 90_000),
    'lightpath dev opened its browser',
  );
  must(await until(() => answers(API), 60_000), 'the API answers');
  client = new Client({ name: 'capture-kestrel', version: '0.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(repo, 'packages', 'cli', 'dist', 'bin.js'), 'mcp', '--root', app],
      cwd: app,
      stderr: 'inherit',
    }),
  );
  const call = async (tool, input) => {
    const res = await client.callTool({ name: tool, arguments: input });
    const text = (res.content ?? []).map((c) => c.text ?? '').join('\n');
    console.log(`\n${tool}(${JSON.stringify(input)})\n${text.slice(0, 1200)}\n`);
    if (res.isError) throw new Error(`${tool} answered an error`);
    return text;
  };

  browser = await chromium.connectOverCDP(CDP);
  const page = browser
    .contexts()[0]
    ?.pages()
    .find((p) => p.url().startsWith('http'));
  must(Boolean(page), "Lightpath's page of the app is open");
  await page.setViewportSize(VIEW);
  const kestrel = page.getByRole('row').filter({ hasText: 'Kestrel Labs' });
  if (!(await kestrel.isVisible())) {
    await page.reload();
    await kestrel.waitFor({ timeout: 15_000 });
  }
  // the page's three totals, the open count and Kestrel Labs' action cell, as the page shows them
  const totals = async () => {
    await sleep(500);
    const fig = (sel) => page.locator(sel).first().textContent();
    return {
      outstanding: (await page.getByTestId('outstanding').textContent())?.trim(),
      overdue: (await fig('.figure.overdue'))?.trim(),
      paid: (await fig('.figure.paid'))?.trim(),
      open: (await page.locator('.card .hint').first().textContent())?.trim(),
      kestrel: (await kestrel.locator('td').last().textContent())?.trim(),
    };
  };
  meta.start = await totals();

  // 1. The bug, on Kestrel Labs.
  const m1 = await call('run_action', { target: 'button "Mark as paid"', within: 'Kestrel Labs' });
  writeFileSync(join(out, '1-run_action-kestrel.txt'), m1);
  must(/getSummary 14-28 ×1 not run: 16-27$/m.test(m1), 'getSummary 14-28 ×1 not run: 16-27');
  meta.bug = await totals();
  must(meta.bug.outstanding === meta.start.outstanding, `Outstanding stayed ${meta.bug.outstanding}`);
  meta.steps.push({ file: '1-run_action-kestrel.txt', trace: /^Trace (t_[a-z0-9]{12})/m.exec(m1)?.[1] });

  // 2. The fix. tsx watch restarts the server and the invoices come back, so Kestrel Labs is
  // overdue again; one page load fills the cache, as a page view would.
  writeFileSync(ledgerPath, lf);
  must(
    await until(async () => {
      const list = await fetch(API).then(
        (r) => r.json(),
        () => undefined,
      );
      return list?.invoices?.find((i) => i.id === 'INV-2041')?.status === 'overdue';
    }, 30_000),
    'the API restarted with the fix',
  );
  await page.reload();
  await kestrel.getByRole('button', { name: 'Mark as paid' }).waitFor({ timeout: 15_000 });
  meta.reloaded = await totals();
  const m2 = await call('run_action', {
    target: 'button "Mark as paid"',
    within: 'Kestrel Labs',
    compareTo: 'last',
  });
  writeFileSync(join(out, '2-compare-kestrel.txt'), m2);
  must(/getSummary[^\n]*: now runs 16-27/.test(m2), 'the diff says getSummary now runs 16-27');
  const after = await totals();
  must(after.outstanding !== meta.start.outstanding, `Outstanding moved to ${after.outstanding}`);
  meta.after = {
    outstanding: after.outstanding,
    overdue: after.overdue,
    paid: after.paid,
    open: after.open,
    paidOn: after.kestrel,
  };
  meta.steps.push({ file: '2-compare-kestrel.txt', trace: /^Trace (t_[a-z0-9]{12})/m.exec(m2)?.[1] });
  meta.ok = true;
} finally {
  await browser?.close().catch(() => {});
  await client?.close().catch(() => {});
  if (dev?.pid) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(dev.pid), '/T', '/F']);
    else process.kill(-dev.pid, 'SIGTERM');
  }
  writeFileSync(ledgerPath, original);
  rmSync(config, { force: true });
  const devLog = join(app, '.lightpath', 'dev.log');
  if (existsSync(devLog)) rmSync(devLog, { force: true });
  meta.ledgerRestored = readFileSync(ledgerPath, 'utf8') === original;
  writeFileSync(join(out, 'capture-kestrel.json'), `${JSON.stringify(meta, null, 2)}\n`);
}
console.log(meta.ok ? 'capture done' : 'capture failed');
