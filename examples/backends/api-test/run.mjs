// API tests through @lightpath-dev/api-test (D-180), the way a user's suite would run them:
//   1. node --test on orders.test.ts (Express, then Fastify), each test's traces written to a folder
//   2. Vitest on orders.vitest.ts (Express): task.meta, annotations, a retried test
//   3. node --test again with LIGHTPATH_API_TEST=0: the same tests pass, with no trace at all
// Usage (after pnpm build): pnpm --filter backends api-test
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const backends = fileURLToPath(new URL('..', import.meta.url));
const [major, minor] = process.versions.node.split('.').map(Number);
const strip = major === 22 && minor < 18 ? ['--experimental-strip-types'] : [];
const vitestPkg = createRequire(join(backends, 'package.json')).resolve('vitest/package.json');
const vitestBin = join(dirname(vitestPkg), JSON.parse(readFileSync(vitestPkg, 'utf8')).bin.vitest);

const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};

function run(name, args, env) {
  const dir = mkdtempSync(join(tmpdir(), 'lp-api-test-'));
  console.log(`\n--- ${name}: node ${args.join(' ')}`);
  const started = Date.now();
  const res = spawnSync(process.execPath, args, {
    cwd: backends,
    env: { ...process.env, TRACE_DIR: dir, ...env },
    encoding: 'utf8',
    timeout: 180_000,
  });
  const out = `${res.stdout}${res.stderr}`;
  console.log(out);
  const files = readdirSync(dir).sort();
  const texts = new Map(files.map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
  rmSync(dir, { recursive: true, force: true });
  check(res.status === 0, `${name}: exit code 0 (got ${res.status}, ${Date.now() - started} ms)`);
  return { out, files, read: (f) => texts.get(f) ?? '' };
}

const nodeTest = ['--test', '--test-concurrency=1', '--test-reporter=spec', 'api-test/orders.test.ts'];

const on = run('node:test', [...strip, ...nodeTest]);
for (const app of ['express', 'fastify']) {
  const file = `${app}-POST-api-orders-runs-the-checkout-loop-and-answers-201.txt`;
  const text = on.read(file);
  check(text.startsWith('Lightpath: 1 request, sent one at a time.'), `node:test: ${file} written`);
  check(
    text.includes(`  ${app}/server.ts\n`) && text.includes('  shared/checkout.ts\n'),
    `node:test: ${app}'s trace names its route and shared/checkout.ts`,
  );
  check(!text.includes('overlapped'), `node:test: ${app}'s trace is not overlapped`);
}
check(
  on.files.includes('express-requests-sent-at-once-run-one-at-a-time-so-no-trace-is-overlapped.txt'),
  'node:test: the three-at-once test wrote its file',
);
check(
  !on.files.some((f) => f.includes('sends-no-request')),
  'node:test: a test with no request writes no file',
);
check(
  /ℹ Trace t_[a-z0-9]{12}: POST \/api\/orders/.test(on.out),
  'node:test: the trace is in the test output',
);

const vi = run('vitest', [...strip, vitestBin, 'run', '--config', 'api-test/vitest.config.mjs']);
check(vi.files.length === 2, `vitest: two test files written (${vi.files.join(', ')})`);

const off = run('LIGHTPATH_API_TEST=0', [...strip, ...nodeTest], { LIGHTPATH_API_TEST: '0' });
check(off.files.length === 0, 'LIGHTPATH_API_TEST=0: no trace files');
check(!/Trace t_/.test(off.out), 'LIGHTPATH_API_TEST=0: no trace in the output');

if (failures.length === 0) console.log('\nAPI TEST PASSED');
else console.log(`\nAPI TEST FAILED (${failures.length})\n${failures.map((f) => `- ${f}`).join('\n')}`);
process.exit(failures.length === 0 ? 0 : 1);
