// End-to-end test for run_action's `follow` (D-164) on examples/invoices with its export job
// (VITE_EXAMPLE_JOBS=1). "Export CSV" starts a job; the page polls its progress every 500 ms. The
// first poll comes before the job wrote anything and gets a 404; a later one gets "done". Without
// `follow` the trace is the click's own, as before. With it, the polls join the trace as follow-ups,
// each with its status and its own server lines.
//
// Usage: pnpm build && node scripts/e2e-invoices-follow.mjs

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(repo, 'examples', 'invoices');
const API = 'http://127.0.0.1:3002/api/invoices';
const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};
const portFree = async () => {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const up = await fetch(API).then(
      () => true,
      () => false,
    );
    if (!up) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
};
const routes = 'server/routes/exports.ts';
const lineOf = (text) =>
  readFileSync(join(app, routes), 'utf8')
    .split('\n')
    .findIndex((l) => l.includes(text)) + 1;
/** The lines of one phase block: its title line, then its indented file and function lines. */
const block = (out, title) => {
  const lines = out.split('\n');
  const start = lines.findIndex((l) => l.startsWith(title));
  if (start < 0) return [];
  const end = lines.findIndex((l, i) => i > start && !l.startsWith(' '));
  return lines.slice(start, end < 0 ? undefined : end);
};
/** The `not run:` line numbers of exportProgress in one block. */
const notRun = (lines) => {
  const fn = lines.find((l) => /^ {4}exportProgress /.test(l)) ?? '';
  const m = / not run: ([\d, -]+)/.exec(fn);
  const out = new Set();
  for (const part of (m?.[1] ?? '').split(', ').filter(Boolean)) {
    const [a, b] = part.split('-').map(Number);
    for (let n = a; n <= (b ?? a); n++) out.add(n);
  }
  return { ran: fn !== '', notRun: out };
};

check(await portFree(), 'nothing is listening on the API port before the test');
const config = join(app, 'lightpath.config.json');
writeFileSync(config, JSON.stringify({ command: 'node dev.mjs', autoStart: true }));
const requireMcp = createRequire(join(repo, 'packages', 'mcp', 'package.json'));
const { Client } = requireMcp('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = requireMcp('@modelcontextprotocol/sdk/client/stdio.js');
const agent = new Client({ name: 'e2e-invoices-follow', version: '0.0.0' });
try {
  await agent.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(repo, 'packages', 'cli', 'dist', 'bin.js'), 'mcp', '--root', app],
      // The flag reaches the auto-started `lightpath dev`, then the API and Vite.
      env: { ...process.env, VITE_EXAMPLE_JOBS: '1' },
    }),
  );
  const call = async (name, args) => {
    const res = await agent.callTool({ name, arguments: args });
    const out = res.content?.[0]?.text ?? '';
    console.log(`\n${name}(${JSON.stringify(args)}) →\n${out}\n`);
    return { out, isError: res.isError === true };
  };

  // Without follow: the click and its POST only, as before D-164.
  const plain = await call('run_action', { target: 'button "Export CSV"' });
  check(/\nTrace t_[a-z0-9]{12}: button: Export CSV/.test(plain.out), 'run_action returns the click trace');
  check(plain.out.includes('request: POST /api/exports → 202'), 'the trace has POST /api/exports → 202');
  check(!plain.out.includes('/progress'), 'without follow, no progress poll is in the trace');
  check(!/follow/.test(plain.out), 'without follow, the answer has no follow line or follow-up mark');

  // Let the first job's polls end before the second click.
  await new Promise((r) => setTimeout(r, 3000));

  const followed = await call('run_action', {
    target: 'button "Export CSV"',
    follow: '/api/exports/',
    timeoutMs: 4000,
  });
  const out = followed.out;
  const id =
    /request: POST \/api\/exports → 202/.test(out) && /\/api\/exports\/(exp-\d+)\/progress/.exec(out)?.[1];
  check(Boolean(id), `the followed trace has the job's progress polls (${id})`);
  const poll = `GET /api/exports/${id}/progress`;
  check(
    new RegExp(`request: ${poll} → 404 \\(node, \\d+ ms, follow-up\\)`).test(out),
    'the first poll is in the trace as a follow-up with its 404',
  );
  check(
    new RegExp(`request: ${poll} → 200 \\(node, \\d+ ms, follow-up\\)`).test(out),
    'a later poll is in the trace as a follow-up with its 200',
  );
  check(
    /\nfollow: \d+ requests to paths containing "\/api\/exports\/" joined after the click settled \(window [\d,]+ ms\); they are marked follow-up\./.test(
      out,
    ),
    'the answer says what the follow window did',
  );
  check(!out.includes('still in flight'), 'no matching request was still running when the window closed');
  check(
    out.includes('failed requests: 1 (first: GET /api/exports/'),
    'the 404 poll is listed as a failed request',
  );

  // Each poll's own server lines: the 404 poll ran the not-found branch, a 200 poll the other one.
  const branch404 = lineOf("res.status(404).json({ error: 'no progress yet' });");
  const branch200 = lineOf('res.json(progress);');
  const first = notRun(block(out, `follow-up: ${poll} → 404 [node`));
  const later = notRun(block(out, `follow-up: ${poll} → 200 [node`));
  check(first.ran && later.ran, `both polls list ${routes} exportProgress with their own lines`);
  check(
    first.ran && !first.notRun.has(branch404) && first.notRun.has(branch200),
    `the 404 poll ran line ${branch404} (no progress yet) and not line ${branch200}`,
  );
  check(
    later.ran && later.notRun.has(branch404) && !later.notRun.has(branch200),
    `the 200 poll ran line ${branch200} (the progress) and not line ${branch404}`,
  );
  check(
    out.indexOf('[browser]') < out.indexOf(`follow-up: ${poll}`),
    "follow-ups come after the click's own phases",
  );
  check(followed.out.length <= 16_000, `the answer is at most 16,000 characters (${followed.out.length})`);

  // get_trace shows the same follow-ups later.
  const traceId = /Trace (t_[a-z0-9]{12})/.exec(out)?.[1];
  const again = await call('get_trace', { traceId });
  check(again.out.includes(`follow-up: ${poll} → 200`), 'get_trace shows the follow-ups too');
} catch (err) {
  failures.push(String(err?.stack ?? err));
  console.error(err);
} finally {
  await agent.close().catch(() => {});
  check(await portFree(), 'closing the MCP client stopped lightpath dev and the app');
  rmSync(config, { force: true });
  const log = join(app, '.lightpath', 'dev.log');
  if (existsSync(log)) rmSync(log, { force: true });
}

if (failures.length === 0) console.log('\nE2E INVOICES FOLLOW PASSED');
else
  console.log(
    `\nE2E INVOICES FOLLOW FAILED (${failures.length})\n${failures.map((f) => `- ${f}`).join('\n')}`,
  );
process.exit(failures.length === 0 ? 0 : 1);
