// End-to-end test of `lightpath open` (F3, D-165) on examples/invoices, the README demo app.
// Fake secrets are added at the end of ledger.ts for the run. Then:
// 1. Clean code: "Mark as paid" on Oakline Coffee, `lightpath open last --no-open`. markPaid()
//    clears the summary cache, so the page marks getSummary's lines 16-27 as run.
// 2. The README demo bug, planted as scripts/e2e-invoices-fix.mjs does (markPaid() no longer clears
//    the cache): "Mark as paid" on Kestrel Labs, `lightpath open last --no-open`. getSummary takes
//    its early return, so the page marks lines 16-27 not run.
// Both pages must hold none of the fake secrets, load nothing, and carry no script.
//
// Usage: pnpm build && node scripts/e2e-open.mjs

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(repo, 'examples', 'invoices');
const bin = join(repo, 'packages', 'cli', 'dist', 'bin.js');
const API = 'http://127.0.0.1:3002/api/invoices';
const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const portFree = async () => {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const up = await fetch(API).then(
      () => true,
      () => false,
    );
    if (!up) return true;
    await sleep(200);
  }
  return false;
};

// Built at run time, so no secret scanner flags this file (as in packages/mcp/test/code.test.ts).
const FAKE = {
  namedKey: `lp-fake-${'key'}-7c1e9a3b5d2f`,
  stripeKey: ['sk', 'live', 'Zq8T2mW4rL6pN1vX9bC3dF5h'].join('_'),
  token: `tok_${'fake'}_93jf02kd83nf`,
  jwt: ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiJsaWdodHBhdGgtdGVzdCJ9', 'ZmFrZS1zaWduYXR1cmU'].join('.'),
};
const SECRETS = [
  '',
  '// e2e-open: fake secrets, which the page must show as [redacted].',
  `export const e2eKeys = { apiKey: '${FAKE.namedKey}', stripe: '${FAKE.stripeKey}', token: '${FAKE.token}' };`,
  `export const e2ePreview = '${FAKE.jwt}';`,
  '',
].join('\n');

const ledgerPath = join(app, 'server', 'services', 'ledger.ts');
const original = readFileSync(ledgerPath, 'utf8');
const lf = original.replace(/\r\n/g, '\n');
const FIX_LINE = '  summaryCache = null; // the totals changed\n';
const config = join(app, 'lightpath.config.json');
const requireMcp = createRequire(join(repo, 'packages', 'mcp', 'package.json'));
const { Client } = requireMcp('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = requireMcp('@modelcontextprotocol/sdk/client/stdio.js');
const agent = new Client({ name: 'e2e-open', version: '0.0.0' });

/** `lightpath open <trace> --no-open` in the app folder: the file path it printed. */
const open = (trace) =>
  execFileSync(process.execPath, [bin, 'open', trace, '--no-open'], { cwd: app, encoding: 'utf8' }).trim();
/** Each row of ledger.ts in a page: line → its row class (s-ran, s-nr, s-unk, s-plain). */
const ledgerRows = (html) => {
  const start = html.indexOf('data-path="server/services/ledger.ts"');
  const section = start < 0 ? '' : html.slice(start, html.indexOf('</section>', start));
  return new Map(
    [...section.matchAll(/<tr class="(s-\w+)" id="[^"]+" data-line="(\d+)">/g)].map((m) => [
      Number(m[2]),
      m[1],
    ]),
  );
};
const LINES = Array.from({ length: 12 }, (_, i) => 16 + i); // getSummary's lines after the early return
const checkPage = (name, file, id) => {
  check(
    file.startsWith(join(app, '.lightpath', 'html') + sep) && file.endsWith(`${id}.html`),
    `${name}: lightpath open printed .lightpath/html/${id}.html (${file})`,
  );
  const html = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const leaked = Object.entries(FAKE).filter(([, v]) => html.includes(v));
  check(
    leaked.length === 0,
    `${name}: no fake secret in the page (${leaked.map(([k]) => k).join(', ') || 'none'})`,
  );
  check(
    html.includes('e2eKeys = { apiKey: &#39;[redacted]&#39;'),
    `${name}: the page shows the key as [redacted]`,
  );
  check(
    html.includes(`content="default-src 'none'; style-src 'unsafe-inline'`) && !/<script/i.test(html),
    `${name}: the page loads nothing (CSP default-src 'none') and has no script`,
  );
  check(html.includes('POST /api/invoices/'), `${name}: the page lists the POST request`);
  check(
    html.includes('<h2 id="g-Browser">Browser code</h2>') &&
      html.includes('<h2 id="g-Server">Server code</h2>'),
    `${name}: browser and server sections`,
  );
  return html;
};

check(await portFree(), 'nothing is listening on the API port before the test');
check(lf.includes(FIX_LINE), 'ledger.ts has the line the demo bug removes');
try {
  writeFileSync(ledgerPath, `${lf}${SECRETS}`);
  writeFileSync(config, JSON.stringify({ command: 'node dev.mjs', autoStart: true }));
  await agent.connect(
    new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp', '--root', app] }),
  );
  const call = async (name, args) => {
    const res = await agent.callTool({ name, arguments: args });
    const out = res.content?.[0]?.text ?? '';
    console.log(`\n${name}(${JSON.stringify(args)}) →\n${out}\n`);
    return out;
  };

  // 1. Clean code.
  const clean = await call('run_action', { target: 'button "Mark as paid"', within: 'Oakline Coffee' });
  const cleanId = /(?:^|\n)Trace (t_[a-z0-9]{12}): button: Mark as paid/.exec(clean)?.[1];
  check(Boolean(cleanId), 'run_action traces "Mark as paid" on Oakline Coffee (clean code)');
  const cleanPage = checkPage('clean', open('last'), cleanId);
  const cleanRows = ledgerRows(cleanPage);
  const cleanRan = LINES.filter((l) => cleanRows.get(l) === 's-ran');
  check(
    cleanRan.length === LINES.length,
    `clean: ledger.ts lines 16-27 are marked ran (${cleanRan.join(', ')})`,
  );
  check(cleanRows.get(45) === 's-ran', 'clean: line 45 (clears the cache) is marked ran');

  // 2. The README demo bug: the cache isn't cleared after a payment.
  writeFileSync(ledgerPath, `${lf.replace(FIX_LINE, '')}${SECRETS}`);
  // tsx watch restarts the server, which puts the invoices back; this load fills the cache again.
  const deadline = Date.now() + 30_000;
  let restarted = false;
  while (Date.now() < deadline && !restarted) {
    await sleep(300);
    const list = await fetch(API).then(
      (r) => r.json(),
      () => undefined,
    );
    restarted =
      list?.invoices?.find((i) => i.id === 'INV-2042')?.status === 'open' &&
      list?.invoices?.find((i) => i.id === 'INV-2041')?.status === 'overdue';
  }
  check(restarted, 'the API restarted after the edit and the cache was filled again');
  const bug = await call('run_action', { target: 'button "Mark as paid"', within: 'Kestrel Labs' });
  const bugId = /(?:^|\n)Trace (t_[a-z0-9]{12}): button: Mark as paid/.exec(bug)?.[1];
  check(Boolean(bugId), 'run_action traces "Mark as paid" on Kestrel Labs with the bug planted');
  const bugPage = checkPage('bug', open('last'), bugId);
  const bugRows = ledgerRows(bugPage);
  const notRun = LINES.filter((l) => bugRows.get(l) === 's-nr');
  check(
    notRun.length === LINES.length,
    `bug: ledger.ts lines 16-27 are marked not run (${notRun.join(', ')})`,
  );
  check(bugRows.get(15) === 's-ran', 'bug: line 15 (the early return) is marked ran');
  check(
    /<td class="st"><span aria-hidden="true">○<\/span> not run<\/td>/.test(bugPage),
    'bug: "not run" is written as text, not colour only',
  );

  // The first trace is still there by id.
  check(
    open(cleanId) === join(app, '.lightpath', 'html', `${cleanId}.html`),
    'lightpath open <id> writes the earlier trace',
  );
} catch (err) {
  failures.push(String(err?.stack ?? err));
  console.error(err);
} finally {
  writeFileSync(ledgerPath, original);
  await agent.close().catch(() => {});
  check(await portFree(), 'closing the MCP client stopped lightpath dev and the app');
  rmSync(config, { force: true });
  const log = join(app, '.lightpath', 'dev.log');
  if (existsSync(log)) rmSync(log, { force: true });
  check(readFileSync(ledgerPath, 'utf8') === original, 'ledger.ts is back as it was');
}

if (failures.length === 0) console.log('\nE2E OPEN PASSED');
else console.log(`\nE2E OPEN FAILED (${failures.length})\n${failures.map((f) => `- ${f}`).join('\n')}`);
process.exit(failures.length === 0 ? 0 : 1);
