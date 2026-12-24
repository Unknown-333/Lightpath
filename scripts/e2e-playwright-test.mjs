// @lightpath-dev/playwright (D-166) on examples/invoices: Playwright Test runs the example test in
// examples/invoices/e2e, and its report must carry the Lightpath trace of the test's click.
//
// 1. No lightpath dev: the app runs on its own, the test passes, and the report has no Lightpath
//    attachment.
// 2. lightpath dev runs the app with "cdpPort" and the demo bug planted (markPaid() no longer
//    clears the summary cache, as scripts/e2e-invoices-fix.mjs plants it). The test clicks
//    "Mark as paid" in the Kestrel Labs row; its attachment must show getSummary not run: 16-27.
// 3. Nearby inputs, generated as temporary spec files: a click with no request, a test that fails
//    after its click, a test that passes on its retry (each attempt gets its own trace), and two
//    parallel workers (worker 0 is traced, the other gets a note; both pass).
//
// Usage: pnpm build && node scripts/e2e-playwright-test.mjs
// The HTML report of step 2 is left in examples/invoices/e2e/playwright-report (CI uploads it).

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(repo, 'examples', 'invoices');
const e2e = join(app, 'e2e');
const API = 'http://127.0.0.1:3002/api/invoices';
const WEB = 'http://localhost:5174/api/invoices';
const CDP_PORT = 9333;
const CDP = `http://127.0.0.1:${CDP_PORT}`;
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
// getSummary's summing lines, from the line after its early return to its last return: 16-27.
const notRun = `${lineOf('if (summaryCache) return summaryCache;') + 1}-${lf.split('\n').findIndex((l) => l.trim() === 'return summary;') + 1}`;
const config = join(app, 'lightpath.config.json');
const playwrightCli = createRequire(join(e2e, 'package.json')).resolve('@playwright/test/cli');
const tempSpecs = [join(e2e, 'checks.tmp.spec.ts'), join(e2e, 'parallel.tmp.spec.ts')];
const jsonOut = join(tmpdir(), `lightpath-pwtest-${process.pid}.json`);

/** Runs `playwright test` in examples/invoices/e2e and returns its exit code and JSON report. */
function playwright(args, { html = false } = {}) {
  const run = spawnSync(
    process.execPath,
    [playwrightCli, 'test', ...args, `--reporter=${html ? 'json,html' : 'json'}`],
    {
      cwd: e2e,
      encoding: 'utf8',
      timeout: 240_000,
      env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: jsonOut, PLAYWRIGHT_HTML_OPEN: 'never' },
    },
  );
  if (run.stderr) console.log(run.stderr.slice(-4000));
  const report = existsSync(jsonOut) ? JSON.parse(readFileSync(jsonOut, 'utf8')) : { suites: [] };
  rmSync(jsonOut, { force: true });
  return { status: run.status, tests: testsOf(report) };
}

/** Every test in a JSON report: its title, final status and attempts, attachment bodies decoded. */
function testsOf(report) {
  const out = [];
  const walk = (suite) => {
    for (const s of suite.suites ?? []) walk(s);
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        out.push({
          title: spec.title,
          status: t.status, // expected, unexpected, flaky, skipped
          results: (t.results ?? []).map((r) => ({
            status: r.status,
            retry: r.retry,
            parallelIndex: r.parallelIndex,
            attachments: (r.attachments ?? []).map((a) => ({
              name: a.name,
              body: a.body ? Buffer.from(a.body, 'base64').toString('utf8') : '',
            })),
          })),
        });
      }
    }
  };
  for (const s of report.suites ?? []) walk(s);
  return out;
}

const traceOf = (result) => result?.attachments.find((a) => a.name.startsWith('lightpath trace '));
const traceId = (body) => /^Lightpath trace (t_[a-z0-9]{12}): /m.exec(body ?? '')?.[1];
const lightpathAttachments = (result) =>
  result?.attachments.filter((a) => a.name.startsWith('lightpath')) ?? [];

let dev;
let plain;
/** Stops a process started with spawn above, and its children. */
const stop = (child) => {
  if (!child?.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
  else process.kill(-child.pid, 'SIGTERM');
};
check(!(await answers(API)), 'nothing is listening on the API port before the test');
check(!(await answers(`${CDP}/json/version`)), `nothing is listening on port ${CDP_PORT} before the test`);
check(lf.includes(FIX_LINE), 'ledger.ts has the line the demo bug removes');
try {
  // 1. Lightpath not running: the app runs on its own (npm run dev); nothing is attached.
  plain = spawn(process.execPath, ['dev.mjs'], {
    cwd: app,
    stdio: 'ignore',
    detached: process.platform !== 'win32',
  });
  check(await until(() => answers(WEB), 60_000), 'without Lightpath: the app answers');
  {
    const { status, tests } = playwright(['invoices.spec.ts', '--workers=1']);
    const [t] = tests;
    check(status === 0 && t?.status === 'expected', 'without Lightpath: the example test passes');
    check(
      Boolean(t) && lightpathAttachments(t.results[0]).length === 0,
      'without Lightpath: the report has no Lightpath attachment',
    );
  }
  stop(plain);
  plain = undefined;
  check(await until(async () => !(await answers(API)), 20_000), 'without Lightpath: the app stopped');

  // 2. Under lightpath dev with cdpPort and the demo bug.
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
  check(watching, 'lightpath dev opened its browser');
  check(await until(() => answers(API), 60_000), 'the API answers');
  check(await until(() => answers(WEB), 30_000), "Vite's proxy answers");
  {
    const { status, tests } = playwright(['invoices.spec.ts', '--workers=1'], { html: true });
    const [t] = tests;
    check(status === 0 && t?.status === 'expected', 'with Lightpath: the example test passes');
    const result = t?.results[0];
    const trace = traceOf(result);
    console.log(`\n${trace?.name}\n${trace?.body}\n`);
    check(
      trace?.name === 'lightpath trace 1 (button: Mark as paid)',
      'the report has the trace of the click',
    );
    check(Boolean(traceId(trace?.body)), 'the attachment names the trace id');
    check(
      /^browser files: .*src\/InvoiceTable\.tsx/m.test(trace?.body ?? ''),
      'the attachment lists src/InvoiceTable.tsx under browser files',
    );
    check(
      /^server files: .*server\/services\/ledger\.ts/m.test(trace?.body ?? ''),
      'the attachment lists server/services/ledger.ts under server files',
    );
    check(
      /^request: POST \/api\/invoices\/INV-2041\/pay \S+ 200 /m.test(trace?.body ?? ''),
      'the attachment has POST /api/invoices/INV-2041/pay 200',
    );
    check(
      new RegExp(`^ {4}getSummary \\d+-\\d+ \\S+ not run: ${notRun}$`, 'm').test(trace?.body ?? ''),
      `the attachment shows getSummary not run: ${notRun} (the stale cache)`,
    );
    const index = result?.attachments.find((a) => a.name === 'lightpath.json');
    const parsed = index ? JSON.parse(index.body) : undefined;
    check(
      parsed?.traces?.[0]?.id === traceId(trace?.body) &&
        parsed.traces[0].serverFiles.includes('server/services/ledger.ts'),
      'lightpath.json has the trace id and its server files',
    );
  }

  // 3. Nearby inputs.
  const tab = (name) =>
    `await page.goto('/');\n  await page.getByRole('tab', { name: '${name}' }).click();\n  await expect(page.getByRole('tab', { name: '${name}' })).toHaveAttribute('aria-selected', 'true');`;
  writeFileSync(
    tempSpecs[0],
    `import { expect, test } from '@lightpath-dev/playwright';
test('a click with no request', async ({ page }) => {
  ${tab('Overdue')}
});
test('a test that fails after its click', async ({ page }) => {
  ${tab('Open')}
  expect('the page', 'fails on purpose').toBe('another page');
});
test('a test that passes on its retry', async ({ page }, testInfo) => {
  ${tab('Draft')}
  expect(testInfo.retry, 'fails on the first attempt on purpose').toBe(1);
});
`,
  );
  {
    const { status, tests } = playwright(['checks.tmp.spec.ts', '--workers=1', '--retries=1']);
    check(status === 1, 'the checks run fails, as one test fails on purpose');
    const by = (title) => tests.find((t) => t.title === title);
    const quiet = by('a click with no request');
    const quietTrace = traceOf(quiet?.results[0])?.body ?? '';
    check(quiet?.status === 'expected', 'a click with no request: passes');
    check(
      quietTrace.startsWith('Lightpath trace t_') && quietTrace.includes(': tab: Overdue'),
      'a click with no request: has its trace',
    );
    check(
      /^browser files: .*src\/App\.tsx/m.test(quietTrace) && /^server files: none$/m.test(quietTrace),
      'a click with no request: browser files only, "server files: none"',
    );
    const failed = by('a test that fails after its click');
    check(
      failed?.status === 'unexpected' && failed.results.length === 2,
      'a test that fails: fails on both attempts',
    );
    check(
      Boolean(failed) && failed.results.every((r) => (traceOf(r)?.body ?? '').includes(': tab: Open')),
      'a test that fails: each failed attempt still has its trace',
    );
    const flaky = by('a test that passes on its retry');
    const ids = (flaky?.results ?? []).map((r) => traceId(traceOf(r)?.body));
    check(flaky?.status === 'flaky', 'a test that passes on its retry: reported flaky');
    check(
      ids.length === 2 && ids.every(Boolean) && ids[0] !== ids[1],
      'a test that passes on its retry: each attempt has its own trace',
    );
  }
  writeFileSync(
    tempSpecs[1],
    `import { expect, test } from '@lightpath-dev/playwright';
test('worker click Paid', async ({ page }) => {
  ${tab('Paid')}
});
test('worker click All', async ({ page }) => {
  ${tab('All')}
});
`,
  );
  {
    const { status, tests } = playwright(['parallel.tmp.spec.ts', '--workers=2', '--fully-parallel']);
    check(status === 0 && tests.every((t) => t.status === 'expected'), 'two workers: both tests pass');
    const results = tests.map((t) => ({ title: t.title, r: t.results[0] }));
    check(
      new Set(results.map(({ r }) => r?.parallelIndex)).size === 2,
      'two workers: the tests ran in two workers',
    );
    check(
      results.every(({ title, r }) =>
        r?.parallelIndex === 0
          ? (traceOf(r)?.body ?? '').includes(`: tab: ${title.split(' ').at(-1)}`)
          : lightpathAttachments(r).some((a) => a.name === 'lightpath' && a.body.includes('--workers=1')),
      ),
      "two workers: worker 0's test has its own trace, the other names --workers=1",
    );
  }
} catch (err) {
  failures.push(String(err?.stack ?? err));
  console.error(err);
} finally {
  stop(plain);
  stop(dev);
  writeFileSync(ledgerPath, original);
  rmSync(config, { force: true });
  for (const f of tempSpecs) rmSync(f, { force: true });
  check(await until(async () => !(await answers(API)), 20_000), 'stopping lightpath dev stopped the app');
  check(
    await until(async () => !(await answers(`${CDP}/json/version`)), 20_000),
    'stopping lightpath dev closed the debugging port',
  );
  const log = join(app, '.lightpath', 'dev.log');
  if (existsSync(log)) rmSync(log, { force: true });
}

if (failures.length === 0) console.log('\nE2E PLAYWRIGHT TEST PASSED');
else
  console.log(
    `\nE2E PLAYWRIGHT TEST FAILED (${failures.length})\n${failures.map((f) => `- ${f}`).join('\n')}`,
  );
process.exit(failures.length === 0 ? 0 : 1);
