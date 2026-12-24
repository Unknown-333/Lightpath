// Lightpath + Playwright MCP (D-161). `lightpath dev` runs examples/invoices with "cdpPort", and
// another program drives Lightpath's own browser through that port: first Playwright's
// connectOverCDP, then the real Playwright MCP server (`npx @playwright/mcp`, `browser_click`).
// Each click must be traced, and the agent reads it with Lightpath's tools. The demo bug is
// planted (markPaid() no longer clears the summary cache), so getSummary's summing lines must show
// as not run: that proves the click ran the app's code, not only that a trace opened.
//
// Usage: pnpm build && node scripts/e2e-playwright-mcp.mjs [--no-playwright-mcp]

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(repo, 'examples', 'invoices');
const API = 'http://127.0.0.1:3002/api/invoices';
const CDP_PORT = 9333;
const CDP = `http://127.0.0.1:${CDP_PORT}`;
const PLAYWRIGHT_MCP = '@playwright/mcp@0.0.88';
const withPlaywrightMcp = !process.argv.includes('--no-playwright-mcp');
const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};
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

const ledgerPath = join(app, 'server', 'services', 'ledger.ts');
const original = readFileSync(ledgerPath, 'utf8');
const lf = original.replace(/\r\n/g, '\n');
const FIX_LINE = '  summaryCache = null; // the totals changed\n';
const lineOf = (text) => lf.split('\n').findIndex((l) => l.includes(text)) + 1;
// getSummary's summing lines, from the line after its early return to its last return: 16-27 in
// the README's example.
const notRun = `${lineOf('if (summaryCache) return summaryCache;') + 1}-${lf.split('\n').findIndex((l) => l.trim() === 'return summary;') + 1}`;
const config = join(app, 'lightpath.config.json');
const requireMcp = createRequire(join(repo, 'packages', 'mcp', 'package.json'));
const { Client } = requireMcp('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = requireMcp('@modelcontextprotocol/sdk/client/stdio.js');
const { chromium } = createRequire(join(repo, 'packages', 'browser', 'package.json'))('playwright-core');

/** Starts an MCP client over stdio and returns a `call` that prints each answer. */
async function mcpClient(name, command, args) {
  const client = new Client({ name, version: '0.0.0' });
  await client.connect(new StdioClientTransport({ command, args, cwd: app, stderr: 'inherit' }));
  const call = async (tool, input) => {
    const res = await client.callTool({ name: tool, arguments: input });
    const out = (res.content ?? []).map((c) => c.text ?? '').join('\n');
    console.log(`\n${name} ${tool}(${JSON.stringify(input)}) →\n${out.slice(0, 4000)}\n`);
    return { out, isError: res.isError === true };
  };
  return { client, call };
}

/** The Lightpath answer for the last "Mark as paid" click, checked for the planted bug. */
async function checkTrace(lightpath, row, invoice) {
  const found = await lightpath.call('find_code_for_action', { action: 'Mark as paid' });
  check(
    /^Trace t_[a-z0-9]{12}: button: Mark as paid/m.test(found.out),
    `${row}: find_code_for_action returns the click's trace`,
  );
  check(
    found.out.includes(`request: POST /api/invoices/${invoice}/pay → 200`),
    `${row}: the trace has POST /api/invoices/${invoice}/pay → 200`,
  );
  check(
    new RegExp(`^ {4}getSummary \\d+-\\d+ ×1 not run: ${notRun}$`, 'm').test(found.out),
    `${row}: getSummary shows not run: ${notRun} (the stale cache)`,
  );
  check(/^ {4}markPaid /m.test(found.out), `${row}: the trace names markPaid`);
  return /^Trace (t_[a-z0-9]{12})/m.exec(found.out)?.[1];
}

let dev;
let lightpath;
let browser;
let playwrightMcp;
check(!(await answers(API)), 'nothing is listening on the API port before the test');
check(!(await answers(`${CDP}/json/version`)), `nothing is listening on port ${CDP_PORT} before the test`);
check(lf.includes(FIX_LINE), 'ledger.ts has the line the demo bug removes');
try {
  writeFileSync(ledgerPath, lf.replace(FIX_LINE, ''));
  writeFileSync(config, JSON.stringify({ command: 'node dev.mjs', cdpPort: CDP_PORT }));
  const out = [];
  dev = spawn(process.execPath, [join(repo, 'packages', 'cli', 'dist', 'bin.js'), 'dev', '--headless'], {
    cwd: app,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  for (const s of [dev.stdout, dev.stderr]) s.on('data', (d) => out.push(String(d)));
  const watching = await until(() => out.join('').includes('Click anything in the browser window'), 90_000);
  const log = out.join('');
  console.log(log);
  check(watching, 'lightpath dev opened its browser');
  check(
    log.includes(`debugging port is open on 127.0.0.1:${CDP_PORT}`) &&
      log.includes('any program on this computer can drive this browser'),
    'lightpath dev prints the debugging port and its risk line',
  );
  check(await answers(`${CDP}/json/version`), `the debugging port answers on 127.0.0.1:${CDP_PORT}`);

  lightpath = await mcpClient('lightpath', process.execPath, [
    join(repo, 'packages', 'cli', 'dist', 'bin.js'),
    'mcp',
    '--root',
    app,
  ]);

  // 1. Playwright over CDP: the default context's first page is Lightpath's page.
  browser = await chromium.connectOverCDP(CDP);
  const page = browser
    .contexts()[0]
    ?.pages()
    .find((p) => p.url().startsWith('http'));
  check(Boolean(page), "connectOverCDP's first context has Lightpath's page of the app");
  if (page) {
    // The page can load before the API listens and then shows no rows (D-156): wait for the API,
    // then reload once if the row isn't there, as a person would.
    check(await until(() => answers(API), 60_000), 'the API answers');
    const row = page.getByRole('row').filter({ hasText: 'Kestrel Labs' });
    if (!(await row.isVisible())) {
      await page.reload();
      await row.waitFor({ timeout: 15_000 });
    }
    await row.getByRole('button', { name: 'Mark as paid' }).click({ timeout: 10_000 });
    await page.getByText('INV-2041 marked as paid').waitFor({ timeout: 10_000 });
    check(true, 'connectOverCDP: the click marked Kestrel Labs as paid in the page');
    await sleep(1500); // the settle window and the backend lines
    await checkTrace(lightpath, 'connectOverCDP', 'INV-2041');
  }
  await browser.close(); // disconnects; Lightpath's browser stays open
  browser = undefined;

  // 2. The real Playwright MCP server, attached with --cdp-endpoint.
  if (withPlaywrightMcp) {
    const npx = ['-y', PLAYWRIGHT_MCP, '--cdp-endpoint', CDP];
    playwrightMcp =
      process.platform === 'win32'
        ? await mcpClient('playwright', 'cmd', ['/c', 'npx', ...npx])
        : await mcpClient('playwright', 'npx', npx);
    const snap = await playwrightMcp.call('browser_snapshot', {});
    // The Oakline Coffee row's "Mark as paid" button: the first such button after the row's cell.
    const lines = snap.out.split('\n');
    const at = lines.findIndex((l) => l.includes('cell "Oakline Coffee'));
    const ref = lines
      .slice(at + 1)
      .map((l) => /button "Mark as paid" \[ref=(e\d+)\]/.exec(l)?.[1])
      .find(Boolean);
    check(at >= 0 && Boolean(ref), "Playwright MCP's snapshot shows the Oakline Coffee row and its button");
    if (ref) {
      // 0.0.88 names the snapshot ref `target` (older versions: `ref`).
      const clicked = await playwrightMcp.call('browser_click', {
        element: 'Mark as paid button in the Oakline Coffee row',
        target: ref,
      });
      check(!clicked.isError, 'Playwright MCP browser_click succeeded');
      await sleep(1500);
      const list = await fetch(API).then((r) => r.json());
      check(
        list.invoices?.find((i) => i.id === 'INV-2042')?.status === 'paid',
        'Playwright MCP: the click marked Oakline Coffee (INV-2042) as paid',
      );
      const id = await checkTrace(lightpath, 'Playwright MCP', 'INV-2042');
      const listed = await lightpath.call('list_traces', {});
      check(Boolean(id) && listed.out.includes(id), 'list_traces lists the Playwright MCP click');
    }
  }
} catch (err) {
  failures.push(String(err?.stack ?? err));
  console.error(err);
} finally {
  await browser?.close().catch(() => {});
  await playwrightMcp?.client.close().catch(() => {});
  await lightpath?.client.close().catch(() => {});
  if (dev?.pid) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(dev.pid), '/T', '/F']);
    else process.kill(-dev.pid, 'SIGTERM');
  }
  writeFileSync(ledgerPath, original);
  rmSync(config, { force: true });
  check(await until(async () => !(await answers(API)), 20_000), 'stopping lightpath dev stopped the app');
  check(
    await until(async () => !(await answers(`${CDP}/json/version`)), 20_000),
    'stopping lightpath dev closed the debugging port',
  );
  const log = join(app, '.lightpath', 'dev.log');
  if (existsSync(log)) rmSync(log, { force: true });
}

if (failures.length === 0) console.log('\nE2E PLAYWRIGHT MCP PASSED');
else
  console.log(
    `\nE2E PLAYWRIGHT MCP FAILED (${failures.length})\n${failures.map((f) => `- ${f}`).join('\n')}`,
  );
process.exit(failures.length === 0 ? 0 : 1);
