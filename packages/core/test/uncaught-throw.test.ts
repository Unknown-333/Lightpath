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

async function run(files: Record<string, string>, call: () => unknown): Promise<Map<string, ScriptCoverage>> {
  for (const [name, code] of Object.entries(files)) runInThisContext(code, { filename: `/repo/${name}` });
  await session.post('Profiler.takePreciseCoverage');
  try {
    await call();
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

  it('follows a throw through 4 scripts (retest N1)', async () => {
    const files: Record<string, string> = {
      'chain1.js': 'function lvA(n) {\n  const v = lvB(n);\n  return v + 1;\n}\nglobalThis.__lp_chain = lvA;',
      'chain2.js': 'function lvB(n) {\n  const v = lvC(n);\n  return v + 2;\n}',
      'chain3.js': 'function lvC(n) {\n  const v = lvD(n);\n  return v + 3;\n}',
      'chain4.js': "function lvD(n) {\n  if (n > 1) throw new Error('deep');\n  return n;\n}",
    };
    const cov = await run(files, () =>
      (globalThis as unknown as Record<string, (n: number) => void>).__lp_chain?.(5),
    );
    // The caller first: the order that needs one pass per file.
    const scripts = Object.entries(files).map(([name, source]) => ({
      name,
      coverage: cov.get(name) as ScriptCoverage,
      source,
    }));
    const throwers = deltaThrowers(scripts);
    for (const s of scripts.slice(0, 3))
      expect(mapScript({ ...s, throwers }, ctx).unknown.get(s.name)).toEqual(
        new Map([
          [3, 2],
          [4, 2],
        ]),
      );
  });

  it('lets a throw out through try/finally, and keeps the finally block (retest 4)', async () => {
    const source = [
      'function tfCheck(n) {', //                                  1
      "  if (n > 1) throw new Error('big');", //                   2
      '}', //                                                      3
      'function tfGuard(n) {', //                                  4
      '  try {', //                                                5
      '    tfCheck(n);', //                                        6
      '    n += 1;', //                                            7
      '  } finally {', //                                          8
      '    n += 2;', //                                            9
      '  }', //                                                    10
      '  return n;', //                                            11
      '}', //                                                      12
      'function tfUse(n) {', //                                    13
      '  tfGuard(n);', //                                          14
      '  return n;', //                                            15
      '}', //                                                      16
      'globalThis.__lp_tf = tfUse;',
    ].join('\n');
    const cov = await run({ 'tf.js': source }, () =>
      (globalThis as unknown as { __lp_tf: (n: number) => void }).__lp_tf(5),
    );
    const result = mapScript({ coverage: cov.get('tf.js') as ScriptCoverage, source }, ctx);
    expect(result.files.get('tf.js')?.get(9)).toBe(1);
    expect(result.files.get('tf.js')?.get(11)).toBe(0); // V8 counts what follows the try statement
    expect([...(result.unknown.get('tf.js')?.keys() ?? [])]).toEqual([7, 15, 16]);
  });

  it('follows a caller with nothing after the call, and an object property (retest 4)', async () => {
    const source = [
      'const olRules = {', //                                      1
      '  must: (n) => {', //                                       2
      "    if (n > 1) throw new Error('big');", //                 3
      '  },', //                                                   4
      '};', //                                                     5
      'const olWrap = (n) => olRules.must(n);', //                 6
      'function olUse(n) {', //                                    7
      '  olWrap(n);', //                                           8
      '  return n;', //                                            9
      '}', //                                                      10
      'globalThis.__lp_ol = olUse;',
    ].join('\n');
    const cov = await run({ 'ol.js': source }, () =>
      (globalThis as unknown as { __lp_ol: (n: number) => void }).__lp_ol(5),
    );
    const result = mapScript({ coverage: cov.get('ol.js') as ScriptCoverage, source }, ctx);
    expect([...(result.unknown.get('ol.js')?.keys() ?? [])]).toEqual([9, 10]);
  });

  it('counts .catch(h) and .then(a, h) on a rejection as caught, not on a sync throw (retest N2)', async () => {
    const source = [
      'async function pcLoad(n) {', //                              1
      "  if (n > 1) throw new Error('no');", //                     2
      '  return n;', //                                             3
      '}', //                                                       4
      'async function pcUse(n) {', //                               5
      '  const a = await pcLoad(n).catch(() => -1);', //            6
      '  const b = await pcLoad(n).then((x) => x, () => -2);', //   7
      '  return a + b;', //                                         8
      '}', //                                                       9
      'function pcSync(n) {', //                                    10
      "  if (n > 1) throw new Error('sync');", //                   11
      '  return Promise.resolve(n);', //                            12
      '}', //                                                       13
      'function pcCall(n) {', //                                    14
      '  const p = pcSync(n).catch(() => 0);', //                   15
      '  return p;', //                                             16
      '}', //                                                       17
      'globalThis.__lp_pc = async (n) => [await pcUse(n), await pcCall(n)];',
    ].join('\n');
    const cov = await run({ 'pc.js': source }, () =>
      (globalThis as unknown as Record<string, (n: number) => Promise<unknown>>).__lp_pc?.(5),
    );
    const result = mapScript({ coverage: cov.get('pc.js') as ScriptCoverage, source }, ctx);
    expect(result.files.get('pc.js')?.get(8)).toBe(1);
    // A sync throw leaves before `.catch` is called: the line after it didn't run.
    expect(result.unknown.get('pc.js')).toEqual(
      new Map([
        [16, 15],
        [17, 15],
      ]),
    );
  });

  it('does not take JSON.parse for a user parse that threw, and follows this.name( to a method (retest N3)', async () => {
    const source = [
      'function parse(t) {', //                                                           1
      "  if (t === '') throw new Error('empty');", //                                     2
      '  return t;', //                                                                   3
      '}', //                                                                             4
      'function ncRead(t) {', //                                                          5
      '  const o = JSON.parse(t);', //                                                    6
      '  return Object.keys(o).length;', //                                               7
      '}', //                                                                             8
      'class NcBox {', //                                                                 9
      '  check(n) {', //                                                                  10
      "    if (n > 1) throw new Error('big');", //                                        11
      '    return n;', //                                                                 12
      '  }', //                                                                           13
      '  use(n) {', //                                                                    14
      '    const v = this.check(n);', //                                                  15
      '    return v;', //                                                                 16
      '  }', //                                                                           17
      '}', //                                                                             18
      'async function ncRun() {', //                                                      19
      "  const p = await Promise.resolve().then(() => parse('')).catch(() => 'none');", //  20
      '  const n = ncRead(\'{"a":1}\');', //                                              21
      '  try { new NcBox().use(5); } catch {}', //                                        22
      '  return p + n;', //                                                               23
      '}', //                                                                             24
      'globalThis.__lp_nc = ncRun;',
    ].join('\n');
    const cov = await run({ 'nc.js': source }, () =>
      (globalThis as unknown as Record<string, () => Promise<unknown>>).__lp_nc?.(),
    );
    const result = mapScript({ coverage: cov.get('nc.js') as ScriptCoverage, source }, ctx);
    expect(result.files.get('nc.js')?.get(7)).toBe(1);
    expect(result.files.get('nc.js')?.get(23)).toBe(1);
    expect(result.unknown.get('nc.js')).toEqual(
      new Map([
        [16, 15],
        [17, 15],
      ]),
    );
  });
});
