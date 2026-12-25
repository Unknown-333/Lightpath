// Records the real runs the promo film shows, into brand/promo/real/. Nothing in the film that looks
// like tool output or the app is typed in: story.mjs reads it from these files.
//   pnpm build && pnpm promo:capture
// It runs Lightpath on examples/invoices the way the e2e tests do (scripts/e2e-invoices-fix.mjs and
// scripts/e2e-playwright-mcp.mjs), with the demo bug planted and then fixed:
//   1. run_action: "Mark as paid" within "Kestrel Labs", bug planted   -> real/1-run_action.txt
//   2. the fix put back, run_action within "Oakline Coffee",
//      compareTo "last"                                               -> real/2-compare.txt
//   3. Playwright MCP's browser_click on "Mark as paid" in the
//      "Mira Health" row, then Lightpath's find_code_for_action       -> real/3-playwright-click.txt,
//                                                                        real/3-lightpath.txt
//   4. run_action on "Export CSV" with follow "/api/exports/"         -> real/4-follow.txt
//   5. the CLI's --help (its lightpath login line)                     -> real/5-help.txt
// plus `lightpath open last` after step 1 as a screenshot (real/open-page.png), screenshots of the
// app's page at each step (real/app-*.png) and real/capture.json. The app runs in Lightpath's
// own brand look (VITE_THEME=hero) with its export job (VITE_EXAMPLE_JOBS=1); both are off by default.
// ledger.ts is put back as it was at the end, whatever happens.
import { execSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const app = join(repo, 'examples', 'invoices');
// --out <dir> writes the runs elsewhere (the v5 film uses brand/promo/v5/real); --scale 2 takes the
// app's screenshots at twice the pixels (boxes in capture.json stay in CSS pixels).
const { values: args } = parseArgs({ options: { out: { type: 'string' }, scale: { type: 'string' } } });
const out = args.out ? resolve(args.out) : join(here, 'real');
const SCALE = Number(args.scale ?? 1);
const API = 'http://127.0.0.1:3002/api/invoices';
const CDP_PORT = 9333;
const CDP = `http://127.0.0.1:${CDP_PORT}`;
const PLAYWRIGHT_MCP = '@playwright/mcp@0.0.88'; // the version scripts/e2e-playwright-mcp.mjs pins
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

async function mcpClient(name, command, args) {
  const client = new Client({ name, version: '0.0.0' });
  await client.connect(new StdioClientTransport({ command, args, cwd: app, stderr: 'inherit' }));
  const call = async (tool, input) => {
    const res = await client.callTool({ name: tool, arguments: input });
    const text = (res.content ?? []).map((c) => c.text ?? '').join('\n');
    console.log(`\n${name} ${tool}(${JSON.stringify(input)})\n${text.slice(0, 1500)}\n`);
    if (res.isError) throw new Error(`${name} ${tool} answered an error`);
    return text;
  };
  return { client, call };
}

must(!(await answers(API)), 'nothing is listening on the API port');
must(!(await answers(`${CDP}/json/version`)), `nothing is listening on port ${CDP_PORT}`);
must(lf.includes(FIX_LINE), 'ledger.ts has the line the demo bug removes');
mkdirSync(out, { recursive: true });

const meta = {
  date: new Date().toISOString(),
  lightpathCommit: execSync('git rev-parse HEAD', { cwd: repo, encoding: 'utf8' }).trim(),
  node: process.version,
  playwrightMcp: PLAYWRIGHT_MCP,
  steps: [],
};
let dev;
let lightpath;
let browser;
let playwrightMcp;
try {
  writeFileSync(ledgerPath, lf.replace(FIX_LINE, ''));
  writeFileSync(config, JSON.stringify({ command: 'node dev.mjs', cdpPort: CDP_PORT }));
  const log = [];
  dev = spawn(process.execPath, [join(repo, 'packages', 'cli', 'dist', 'bin.js'), 'dev', '--headless'], {
    cwd: app,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
    // the app in Lightpath's own brand look (theme-hero.css) and with its export job, both flags
    // that are off by default
    env: { ...process.env, VITE_THEME: 'hero', VITE_EXAMPLE_JOBS: '1' },
  });
  for (const s of [dev.stdout, dev.stderr]) s.on('data', (d) => log.push(String(d)));
  must(
    await until(() => log.join('').includes('Click anything in the browser window'), 90_000),
    'lightpath dev opened its browser',
  );
  // biome-ignore lint/suspicious/noControlCharactersInRegex: strips the terminal's colour codes
  writeFileSync(join(out, 'dev.txt'), log.join('').replace(/\x1b\[[0-9;]*m/g, ''));
  must(await until(() => answers(API), 60_000), 'the API answers');
  lightpath = await mcpClient('lightpath', process.execPath, [
    join(repo, 'packages', 'cli', 'dist', 'bin.js'),
    'mcp',
    '--root',
    app,
  ]);

  // The page Lightpath's browser shows, for screenshots only; clicks go through the tools.
  browser = await chromium.connectOverCDP(CDP);
  const page = browser
    .contexts()[0]
    ?.pages()
    .find((p) => p.url().startsWith('http'));
  must(Boolean(page), "Lightpath's page of the app is open");
  await page.setViewportSize(VIEW);
  // at --scale 2 Chrome draws the page again at twice the pixels for the screenshot itself
  const cdp = SCALE === 1 ? null : await page.context().newCDPSession(page);
  const kestrel = page.getByRole('row').filter({ hasText: 'Kestrel Labs' });
  if (!(await kestrel.isVisible())) {
    await page.reload();
    await kestrel.waitFor({ timeout: 15_000 });
  }
  // Where things are in each screenshot, in its pixels, so the film can point at them.
  const box = async (loc) => {
    const b = await loc.boundingBox();
    return b && Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v)]));
  };
  const outstanding = page.getByTestId('outstanding');
  const toast = (id) =>
    page
      .getByText(`${id} marked as paid`)
      .waitFor({ timeout: 5000 })
      .catch(() => {});
  const shot = async (name, boxes = {}) => {
    await sleep(400);
    if (cdp) {
      const clip = { x: 0, y: 0, ...VIEW, scale: SCALE };
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip });
      writeFileSync(join(out, `app-${name}.png`), Buffer.from(data, 'base64'));
    } else await page.screenshot({ path: join(out, `app-${name}.png`) });
    const at = { outstanding: await box(outstanding) };
    for (const [k, loc] of Object.entries(boxes)) at[k] = await box(loc);
    meta.screenshots[name] = {
      file: `app-${name}.png`,
      ...VIEW,
      scale: SCALE,
      text: await outstanding.textContent(),
      at,
    };
  };
  meta.screenshots = {};
  const pay = (client) =>
    page.getByRole('row').filter({ hasText: client }).getByRole('button', { name: 'Mark as paid' });
  await shot('0-start', { kestrelButton: pay('Kestrel Labs'), kestrelRow: kestrel });

  // 1. The bug.
  const m1 = await lightpath.call('run_action', { target: 'button "Mark as paid"', within: 'Kestrel Labs' });
  writeFileSync(join(out, '1-run_action.txt'), m1);
  must(/getSummary 14-28 ×1 not run: 16-27$/m.test(m1), 'getSummary 14-28 ×1 not run: 16-27');
  await toast('INV-2041');
  await shot('1-bug', { kestrelRow: kestrel });
  meta.steps.push({ file: '1-run_action.txt', trace: /^Trace (t_[a-z0-9]{12})/m.exec(m1)?.[1] });

  // 1b. `lightpath open last`: the same trace as a self-contained HTML page, screenshotted.
  const htmlFile = execSync(
    `"${process.execPath}" "${join(repo, 'packages', 'cli', 'dist', 'bin.js')}" open last --no-open`,
    {
      cwd: app,
      encoding: 'utf8',
    },
  ).trim();
  must(existsSync(htmlFile) && htmlFile.endsWith('.html'), `lightpath open wrote ${htmlFile}`);
  {
    const viewer = await chromium.launch({ channel: 'chrome' });
    const vp = await (await viewer.newContext({ viewport: VIEW, deviceScaleFactor: 2 })).newPage();
    await vp.goto(pathToFileURL(htmlFile).href);
    const row = vp.locator('[data-path="server/services/ledger.ts"]');
    if (await row.count()) await row.first().scrollIntoViewIfNeeded();
    await vp.screenshot({ path: join(out, 'open-page.png') });
    meta.openPage = {
      file: 'open-page.png',
      ...VIEW,
      from: htmlFile.slice(app.length + 1).replace(/\\/g, '/'),
    };
    await viewer.close();
  }

  // 2. The fix. tsx watch restarts the server and the invoices come back; one load fills the cache
  // again, as a page view would (see scripts/e2e-invoices-fix.mjs).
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
  await kestrel.waitFor({ timeout: 15_000 });
  await shot('2-reloaded', { oaklineButton: pay('Oakline Coffee') });
  const m2 = await lightpath.call('run_action', {
    target: 'button "Mark as paid"',
    within: 'Oakline Coffee',
    compareTo: 'last',
  });
  writeFileSync(join(out, '2-compare.txt'), m2);
  must(/getSummary[^\n]*: now runs 16-27/.test(m2), 'the diff says getSummary now runs 16-27');
  await toast('INV-2042');
  await shot('2-fixed');
  meta.steps.push({ file: '2-compare.txt', trace: /^Trace (t_[a-z0-9]{12})/m.exec(m2)?.[1] });

  // 3. Playwright MCP clicks in Lightpath's browser; Lightpath traces the click.
  const npx = ['-y', PLAYWRIGHT_MCP, '--cdp-endpoint', CDP];
  playwrightMcp =
    process.platform === 'win32'
      ? await mcpClient('playwright', 'cmd', ['/c', 'npx', ...npx])
      : await mcpClient('playwright', 'npx', npx);
  const snap = await playwrightMcp.call('browser_snapshot', {});
  const lines = snap.split('\n');
  const rowAt = lines.findIndex((l) => l.includes('cell "Mira Health'));
  const ref = lines
    .slice(rowAt + 1)
    .map((l) => /button "Mark as paid" \[ref=(e\d+)\]/.exec(l)?.[1])
    .find(Boolean);
  must(rowAt >= 0 && Boolean(ref), 'the snapshot has the Mira Health row and its button');
  await shot('3-before', { miraButton: pay('Mira Health') });
  const click = await playwrightMcp.call('browser_click', {
    element: 'Mark as paid button in the Mira Health row',
    target: ref,
  });
  writeFileSync(join(out, '3-playwright-click.txt'), click);
  await sleep(1500); // the settle window and the backend lines
  const m3 = await lightpath.call('find_code_for_action', { action: 'Mark as paid' });
  writeFileSync(join(out, '3-lightpath.txt'), m3);
  must(m3.includes('POST /api/invoices/INV-2043/pay'), "Lightpath's trace has the Playwright MCP click");
  await toast('INV-2043');
  await shot('3-playwright');
  meta.steps.push({ file: '3-lightpath.txt', trace: /^Trace (t_[a-z0-9]{12})/m.exec(m3)?.[1] });

  // 4. follow (D-164): the export job's progress polls join the click's trace.
  const m4 = await lightpath.call('run_action', { target: 'button "Export CSV"', follow: '/api/exports/' });
  writeFileSync(join(out, '4-follow.txt'), m4);
  must(
    /\nfollow: \d+ requests to paths containing "\/api\/exports\/"/.test(m4),
    'the follow line is in the answer',
  );
  meta.steps.push({ file: '4-follow.txt', trace: /^Trace (t_[a-z0-9]{12})/m.exec(m4)?.[1] });

  // 5. `lightpath login` (D-163): its line in the CLI's own help.
  const help = execSync(`"${process.execPath}" "${join(repo, 'packages', 'cli', 'dist', 'bin.js')}" --help`, {
    cwd: app,
    encoding: 'utf8',
  });
  writeFileSync(join(out, '5-help.txt'), help);
  must(/^\s+login \[url\]\s+Open the browser/m.test(help), 'the help lists lightpath login');
  meta.ok = true;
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
  rmSync(join(app, '.lightpath', 'html'), { recursive: true, force: true });
  const devLog = join(app, '.lightpath', 'dev.log');
  if (existsSync(devLog)) rmSync(devLog, { force: true });
  meta.ledgerRestored = readFileSync(ledgerPath, 'utf8') === original;
  writeFileSync(join(out, 'capture.json'), `${JSON.stringify(meta, null, 2)}\n`);
}
console.log(meta.ok ? 'capture done' : 'capture failed');
