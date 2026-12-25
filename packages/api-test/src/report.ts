import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fitText, redact, summarizeTrace } from '@lightpath-dev/mcp';
import type { Trace } from '@lightpath-dev/protocol';

/** One request a test sent through its client, and its trace when one came back. */
export interface RequestRecord {
  method: string;
  /** Path only: a query can hold a secret, so it never reaches the output. */
  path: string;
  status: number;
  trace?: Trace | undefined;
}

/** A node:test `TestContext`, by the parts this package reads. */
export interface NodeTestContextLike {
  name: string;
  fullName?: string;
  diagnostic(message: string): void;
}

/** A Vitest test context (`test('x', async (ctx) => ...)`), by the parts this package reads. */
export interface VitestContextLike {
  task: { name: string; fullName?: string; meta: object };
  annotate?: (message: string, type?: string) => Promise<unknown>;
}

/** What `app.for()` takes: a node:test or Vitest context, a name, or nothing. */
export type TestLike = NodeTestContextLike | VitestContextLike | string | undefined;

/** Added to a trace whose request shared the app with another request in flight (D-180). */
export const OVERLAP_NOTE =
  'note: another request was in flight in the app at the same time (another test file or client), so its lines may be in this trace. ' +
  'Run test files one at a time: node --test --test-concurrency=1, or vitest --no-file-parallelism.';

/** The text of one request: the trace text get_trace gives, redacted and cut to 16,000 characters. */
export function requestText(r: RequestRecord): string {
  if (!r.trace) {
    return `${r.method} ${r.path} -> ${r.status}: no trace. No backend lines arrived; the app isn't running under Lightpath's agent, or Lightpath skips its process.`;
  }
  const extra = r.trace.requests.some((q) => q.overlapped) ? [OVERLAP_NOTE] : [];
  return fitText(redact(summarizeTrace(r.trace, extra)), undefined, r.trace.id);
}

/** Every request of one test, in the order sent. */
export function testText(records: readonly RequestRecord[]): string {
  if (records.length === 0)
    return 'Lightpath: this test sent no requests through its client, so it has no trace.\n';
  const head = `Lightpath: ${records.length} request${records.length === 1 ? '' : 's'}, sent one at a time.`;
  return `${[head, ...records.map(requestText)].join('\n\n')}\n`;
}

/** For `task.meta.lightpath`: ids, routes, statuses and server files, for custom reporters. */
export function metaOf(records: readonly RequestRecord[]) {
  return {
    requests: records.map((r) => ({
      method: r.method,
      path: r.path,
      status: r.status,
      traceId: r.trace?.id ?? null,
      overlapped: Boolean(r.trace?.requests.some((q) => q.overlapped)),
      files: (r.trace?.files ?? []).filter((f) => !f.background).map((f) => f.path),
    })),
  };
}

/** A test name as a file name: letters, digits, `.`, `_` and `-` only, at most 120 characters. */
export function fileName(name: string): string {
  const safe = name
    .replace(/[^\w.-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 120);
  return `${safe || 'test'}.txt`;
}

/** Vitest's test context is a function with properties, so both kinds of value count. */
const isContext = (t: TestLike): t is Exclude<TestLike, string | undefined> =>
  (typeof t === 'object' || typeof t === 'function') && t !== null;

export function isVitest(t: TestLike): t is VitestContextLike {
  return isContext(t) && 'task' in t && typeof t.task === 'object' && t.task !== null;
}

export function isNodeTest(t: TestLike): t is NodeTestContextLike {
  return isContext(t) && 'diagnostic' in t && typeof t.diagnostic === 'function';
}

export function testName(t: TestLike): string | undefined {
  if (typeof t === 'string') return t;
  if (isVitest(t)) return t.task.fullName ?? t.task.name;
  if (isNodeTest(t)) return t.fullName ?? t.name;
  return undefined;
}

/**
 * Puts the newest request's text where the test framework shows it, and rewrites the test's file
 * in `traceDir`. Runs after each request, so a test that fails later still has its traces. A
 * reporting error never fails the test.
 */
export async function report(
  t: TestLike,
  records: readonly RequestRecord[],
  latest: string,
  traceDir: string | undefined,
): Promise<void> {
  try {
    if (isNodeTest(t)) t.diagnostic(latest);
    else if (isVitest(t)) {
      (t.task.meta as { lightpath?: unknown }).lightpath = metaOf(records);
      await t.annotate?.(latest, 'lightpath');
    }
  } catch {
    // The test may have ended (a request still running after it); its output is gone, not its result.
  }
  const name = testName(t);
  if (!traceDir || name === undefined) return;
  try {
    await mkdir(traceDir, { recursive: true });
    await writeFile(join(traceDir, fileName(name)), testText(records));
  } catch {
    // A folder that can't be written loses the file, never the test.
  }
}
