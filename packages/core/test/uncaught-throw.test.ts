import { Session } from 'node:inspector/promises';
import { runInThisContext } from 'node:vm';
import type { ScriptCoverage } from '@lightpath-dev/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mapFunctions } from '../src/functions.js';
import { mapScript } from '../src/pipeline.js';
import { deltaThrowers } from '../src/throws.js';

// D-179 (R1): real V8 coverage of a handler whose callee throws with no catch on the way. Line
// numbers are the test: the source is written out line by line.
const handler = [
  'function deep(n) {', //                       1
  '  if (n > 1) {', //                            2
  "    throw new Error('too big');", //           3
  '  }', //                                       4
  '  return n;', //                               5
  '}', //                                         6
  'function handle(n) {', //                      7
  '  const v = deep(n);', //                      8
  '  return { v };', //                           9
  '}', //                                         10
  'globalThis.__lp_handle = handle;', //          11
].join('\n');
const lib = ['function check(n) {', "  if (n > 1) throw new Error('big');", '  return n;', '}'].join('\n');
const route = [
  'function route(n) {', //                       1
  '  const v = check(n);', //                      2
  '  const w = check2(n);', //                    3
  '  return v + w;', //                           4
  '}', //                                         5
  'function check2(n) { return n; }', //          6
  'globalThis.__lp_route = route;', //            7
].join('\n');

const session = new Session();
const ctx = { workspaceRoots: ['/repo'] };
beforeAll(async () => {
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
});
afterAll(() => session.disconnect());

async function run(files: Record<string, string>, call: () => void): Promise<Map<string, ScriptCoverage>> {
  for (const [name, code] of Object.entries(files)) runInThisContext(code, { filename: `/repo/${name}` });
  await session.post('Profiler.takePreciseCoverage');
  try {
    call();
  } catch {
    // The throw leaves the handler: that is the case under test.
  }
  const { result } = await session.post('Profiler.takePreciseCoverage');
  return new Map(
    (result as ScriptCoverage[])
      .filter((s) => Object.keys(files).some((n) => s.url.endsWith(n)))
      .map((s) => [s.url.split('/').pop() as string, s]),
  );
}

describe('a throw that leaves the caller with no catch (D-179)', () => {
  it('marks the caller lines after the call unknown, not run', async () => {
    const cov = await run({ 'handler.js': handler }, () =>
      (globalThis as unknown as { __lp_handle: (n: number) => void }).__lp_handle(5),
    );
    const coverage = cov.get('handler.js') as ScriptCoverage;
    const input = { coverage, source: handler };
    const result = mapScript(input, ctx);
    const lines = result.files.get('handler.js');
    expect(lines?.get(9)).toBeUndefined(); // unknown: no count, neither run nor not run
    expect(lines?.get(8)).toBe(1);
    expect(result.unknown.get('handler.js')).toEqual(
      new Map([
        [9, 8],
        [10, 8],
      ]),
    );
    const fns = mapFunctions(input, result.files, ctx, result.unknown);
    expect(fns.find((f) => f.name === 'handle')?.unknown).toEqual([{ lines: [9, 10], threwAfter: 8 }]);
  });

  it('keeps every line when the callee did not throw', async () => {
    const cov = await run({ 'handler2.js': handler.replace('__lp_handle', '__lp_handle2') }, () =>
      (globalThis as unknown as { __lp_handle2: (n: number) => void }).__lp_handle2(1),
    );
    const coverage = cov.get('handler2.js') as ScriptCoverage;
    const result = mapScript({ coverage, source: handler }, ctx);
    expect(result.files.get('handler2.js')?.get(9)).toBe(1);
    expect(result.unknown.size).toBe(0);
  });

  it('finds a thrower in another script of the same delta', async () => {
    const cov = await run({ 'lib.js': lib, 'route.js': route }, () =>
      (globalThis as unknown as { __lp_route: (n: number) => void }).__lp_route(5),
    );
    const scripts = [
      { coverage: cov.get('lib.js') as ScriptCoverage, source: lib },
      { coverage: cov.get('route.js') as ScriptCoverage, source: route },
    ];
    const throwers = deltaThrowers(scripts);
    expect(throwers.has('check')).toBe(true);
    const result = mapScript({ ...(scripts[1] as (typeof scripts)[number]), throwers }, ctx);
    // Line 3 and 4 come after check(n) threw: unknown, though route.js alone has no throw.
    expect(result.files.get('route.js')?.get(3)).toBeUndefined();
    expect(result.files.get('route.js')?.get(4)).toBeUndefined();
    expect(result.unknown.get('route.js')).toEqual(
      new Map([
        [3, 2],
        [4, 2],
        [5, 2],
      ]),
    );
    expect(
      mapScript(scripts[1] as (typeof scripts)[number], ctx)
        .files.get('route.js')
        ?.get(4),
    ).toBe(1);
  });
});
