import type { IngestMessage } from '@lightpath-dev/protocol';
import { describe, expect, it } from 'vitest';
import { Correlator } from '../src/correlator.js';
import { MemoryStore } from '../src/store.js';

const source = [
  'export function createOrder(cart) {', // 1
  '  if (cart.items.length === 0) {', //    2
  "    throw new Error('empty');", //       3
  '  }', //                                 4
  '  return { id: 1 };', //                 5
  '}', //                                   6
].join('\n');
const url = 'file:///repo/server/orders.js';
const blockStart = source.indexOf('{', source.indexOf('if ('));
const blockEnd = source.indexOf('}', blockStart) + 1;

function setup() {
  const store = new MemoryStore();
  const correlator = new Correlator(store, { workspaceRoots: ['/repo'] });
  const send = (m: IngestMessage, agent = 'node-1') => correlator.ingest(agent, m);
  send({
    type: 'hello',
    protocolVersion: 1,
    kind: 'node',
    pid: 1,
    processTitle: 'server',
    cwd: '/repo',
    runtime: { name: 'node', version: '24' },
  });
  send({ type: 'scripts', scripts: [{ scriptId: '9', url, hash: 'h1', length: source.length }] });
  send({ type: 'source', scriptId: '9', hash: 'h1', url, source });
  return { store, send };
}

const delta = (traceId?: string): IngestMessage => ({
  type: 'delta',
  phase: 'action',
  startedAt: 1000,
  endedAt: 1012,
  request: { method: 'POST', path: '/api/orders', status: 201 },
  ...(traceId ? { traceId } : {}),
  coverage: [
    {
      scriptId: '9',
      url,
      functions: [
        {
          functionName: 'createOrder',
          isBlockCoverage: true,
          ranges: [
            { startOffset: 0, endOffset: source.length, count: 1 },
            { startOffset: blockStart, endOffset: blockEnd, count: 0 },
          ],
        },
      ],
    },
  ],
});

describe('Correlator', () => {
  it('maps a backend delta to workspace lines, skipping the untaken branch', () => {
    const { store, send } = setup();
    send(delta());
    const [summary] = store.list();
    const trace = summary && store.get(summary.id);
    expect(trace).toMatchObject({ origin: 'backend', label: 'POST /api/orders' });
    expect(trace?.files).toEqual([
      {
        path: 'server/orders.js',
        collector: 'node',
        firstSeenAt: 1000,
        lines: [1, 2, 5, 6].map((line) => ({ line, count: 1 })),
      },
    ]);
    expect(trace?.requests).toEqual([
      {
        collector: 'node',
        pid: 1,
        method: 'POST',
        path: '/api/orders',
        status: 201,
        durationMs: 12,
        overlapped: false,
      },
    ]);
    expect(trace?.requests[0]).not.toHaveProperty('shared');
  });

  it('attaches backend deltas to the browser trace with the same id', () => {
    const { store, send } = setup();
    send(
      {
        type: 'traceStart',
        traceId: 't_abc123def456',
        label: 'button: Checkout',
        target: { name: 'Checkout' },
        at: 900,
      },
      'browser',
    );
    send(delta('t_abc123def456'));
    send({ type: 'traceEnd', traceId: 't_abc123def456', at: 1400, settled: 'quiet' }, 'browser');
    expect(store.list()).toHaveLength(1);
    expect(store.get('t_abc123def456')).toMatchObject({
      origin: 'browser',
      label: 'button: Checkout',
      startedAt: 900,
      endedAt: 1400,
      files: [{ path: 'server/orders.js' }],
    });
  });

  it('keeps a browser trace open until traceEnd, even after its backend delta', () => {
    const { store, send } = setup();
    send(
      { type: 'traceStart', traceId: 't_abc123def456', label: 'button: Checkout', target: {}, at: 900 },
      'browser',
    );
    send(delta('t_abc123def456'));
    expect(store.get('t_abc123def456')?.endedAt).toBeUndefined();
    send({ type: 'traceEnd', traceId: 't_abc123def456', at: 1400, settled: 'quiet' }, 'browser');
    expect(store.get('t_abc123def456')?.endedAt).toBe(1400);
    expect(store.get('t_abc123def456')?.settleTimeout).toBeUndefined();
  });

  it('keeps the requests still in flight when a browser trace ends at its cap (D-159)', () => {
    const { store, send } = setup();
    send(
      { type: 'traceStart', traceId: 't_abc123def456', label: 'button: Slow', target: {}, at: 900 },
      'browser',
    );
    const settleTimeout = { afterMs: 500, inFlight: [{ method: 'GET', path: '/api/slow' }], total: 1 };
    send(
      { type: 'traceEnd', traceId: 't_abc123def456', at: 1400, settled: 'timeout', settleTimeout },
      'browser',
    );
    expect(store.get('t_abc123def456')?.settleTimeout).toEqual(settleTimeout);
  });

  it('merges a traceStart that arrives after the backend delta', () => {
    const { store, send } = setup();
    send(delta('t_abc123def456'));
    send(
      { type: 'traceStart', traceId: 't_abc123def456', label: 'button: Checkout', target: {}, at: 900 },
      'browser',
    );
    send({ type: 'traceEnd', traceId: 't_abc123def456', at: 1400, settled: 'quiet' }, 'browser');
    expect(store.get('t_abc123def456')).toMatchObject({
      label: 'button: Checkout',
      origin: 'browser',
      startedAt: 900,
      files: [{ path: 'server/orders.js' }],
    });
  });

  it('counts scripts it cannot map instead of guessing', () => {
    const { store, send } = setup();
    send({
      type: 'delta',
      phase: 'action',
      startedAt: 1,
      endedAt: 2,
      coverage: [
        { scriptId: '99', url: 'file:///repo/server/unknown.js', functions: [] },
        { scriptId: '98', url: 'file:///repo/node_modules/x/index.js', functions: [] },
      ],
    });
    const trace = store.get(store.list()[0]?.id ?? 't_000000000000');
    expect(trace?.dropped).toEqual(
      expect.arrayContaining([
        { reason: 'no-source', count: 1 },
        { reason: 'node_modules', count: 1 },
      ]),
    );
  });

  it('names scripts the agent marked unmapped, once each and only inside the roots (D-174)', () => {
    const { store, send } = setup();
    send({
      type: 'scripts',
      scripts: [
        {
          scriptId: '50',
          url: 'file:///repo/.next/dev/server/chunks/a.js',
          hash: 'u1',
          length: 9,
          unmapped: 'map-over-cap',
        },
        { scriptId: '51', url: 'file:///elsewhere/b.js', hash: 'u2', length: 9, unmapped: 'no-source-map' },
      ],
    });
    const coverage = [
      { scriptId: '50', url: 'file:///repo/.next/dev/server/chunks/a.js', functions: [] },
      { scriptId: '51', url: 'file:///elsewhere/b.js', functions: [] },
    ];
    send({ ...delta('t_abc123def456'), coverage } as IngestMessage);
    send({ ...delta('t_abc123def456'), coverage } as IngestMessage);
    expect(store.get('t_abc123def456')?.unmapped).toEqual([
      { path: '.next/dev/server/chunks/a.js', reason: 'map-over-cap' },
    ]);
    // No unmapped field when nothing was unmapped (older clients see the same trace as before).
    send(delta('t_bbbbbbbbbbbb'));
    expect(store.get('t_bbbbbbbbbbbb')).not.toHaveProperty('unmapped');
  });

  it('names a script whose map the mapper rejects and keeps the rest of the trace (D-174)', () => {
    const { store, send } = setup();
    // A map the mapper throws on: an index map section that points at another URL.
    const bad = Buffer.from(
      JSON.stringify({ version: 3, sections: [{ offset: { line: 0, column: 0 }, url: 'other.js.map' }] }),
    ).toString('base64');
    const badUrl = 'file:///repo/.next/server/chunk.js';
    send({
      type: 'scripts',
      scripts: [
        {
          scriptId: '60',
          url: badUrl,
          hash: 'b1',
          length: 5,
          sourceMapURL: `data:application/json;base64,${bad}`,
        },
      ],
    });
    send({ type: 'source', scriptId: '60', hash: 'b1', url: badUrl, source: 'x();\n' });
    const ok = delta('t_abc123def456') as Extract<IngestMessage, { type: 'delta' }>;
    const coverage = [
      {
        scriptId: '60',
        url: badUrl,
        functions: [
          { functionName: '', isBlockCoverage: true, ranges: [{ startOffset: 0, endOffset: 5, count: 1 }] },
        ],
      },
      ...ok.coverage,
    ];
    send({ ...ok, coverage });
    const trace = store.get('t_abc123def456');
    expect(trace?.files.map((f) => f.path)).toEqual(['server/orders.js']);
    expect(trace?.unmapped).toEqual([{ path: '.next/server/chunk.js', reason: 'no-source-map' }]);
  });

  it('marks requests served by next dev (D-179)', () => {
    const { store, send } = setup();
    send(
      {
        type: 'hello',
        protocolVersion: 1,
        kind: 'node',
        pid: 2,
        processTitle: 'C:\\app\\node_modules\\next\\dist\\server\\lib\\start-server.js',
        cwd: '/repo',
        runtime: { name: 'node', version: '24' },
      },
      'node-next',
    );
    send(
      { type: 'scripts', scripts: [{ scriptId: '9', url, hash: 'h1', length: source.length }] },
      'node-next',
    );
    send(delta('t_abc123def456'), 'node-next');
    send(delta('t_bbbbbbbbbbbb'));
    expect(store.get('t_abc123def456')?.requests[0]?.framework).toBe('next');
    expect(store.get('t_bbbbbbbbbbbb')?.requests[0]).not.toHaveProperty('framework');
  });

  it('keeps how long the first request was held for the read before it (D-179)', () => {
    const { store, send } = setup();
    send(
      { type: 'traceStart', traceId: 't_abc123def456', label: 'button: Both', target: {}, at: 900 },
      'browser',
    );
    const read = (beforeRequest: { method: string; path: string; heldMs?: number }): IngestMessage => ({
      type: 'delta',
      phase: 'action',
      startedAt: 950,
      endedAt: 960,
      traceId: 't_abc123def456',
      beforeRequest,
      coverage: [],
    });
    send(read({ method: 'GET', path: '/api/slow', heldMs: 563.4 }), 'browser');
    expect(store.get('t_abc123def456')?.held).toEqual({ method: 'GET', path: '/api/slow', ms: 563 });
    expect(store.get('t_abc123def456')?.phases?.[0]).toMatchObject({ kind: 'before-request' });
  });

  it('ignores background deltas', () => {
    const { store, send } = setup();
    send({ ...delta(), phase: 'background' } as IngestMessage);
    expect(store.list()).toHaveLength(0);
  });

  it('accepts Python line reports', () => {
    const store = new MemoryStore();
    const correlator = new Correlator(store, { workspaceRoots: ['C:/repo'] });
    correlator.ingest('py-7', {
      type: 'lines',
      traceId: 't_abc123def456',
      pid: 7,
      startedAt: 5,
      endedAt: 9,
      request: { method: 'GET', path: '/api/items', status: 200 },
      files: [{ path: 'C:\\repo\\api\\items.py', lines: [10, 11, 14] }],
    });
    expect(store.get('t_abc123def456')?.files).toEqual([
      {
        path: 'api/items.py',
        collector: 'python',
        firstSeenAt: 5,
        lines: [10, 11, 14].map((line) => ({ line, count: 1 })),
      },
    ]);
  });
});

describe('MemoryStore', () => {
  it('evicts the oldest trace and lists newest first', () => {
    const store = new MemoryStore(2);
    for (const id of ['t_000000000001', 't_000000000002', 't_000000000003']) {
      store.put({ id, label: id, origin: 'backend', startedAt: 0, files: [], requests: [], dropped: [] });
    }
    expect(store.list().map((t) => t.id)).toEqual(['t_000000000003', 't_000000000002']);
    expect(store.get('t_000000000001')).toBeUndefined();
  });

  it('marks a file background when only periodic code ran in it, without removing its lines', () => {
    const { store, send } = setup();
    // A second script with a timer callback that runs while the app is idle.
    const timerSrc = 'export function poll() {\n  return 1;\n}';
    const timerUrl = 'file:///repo/server/poll.js';
    send({
      type: 'scripts',
      scripts: [{ scriptId: '10', url: timerUrl, hash: 'h2', length: timerSrc.length }],
    });
    send({ type: 'source', scriptId: '10', hash: 'h2', url: timerUrl, source: timerSrc });
    const pollCoverage = {
      scriptId: '10',
      url: timerUrl,
      functions: [
        {
          functionName: 'poll',
          isBlockCoverage: true,
          ranges: [{ startOffset: 0, endOffset: timerSrc.length, count: 1 }],
        },
      ],
    };
    for (let i = 0; i < 3; i++) {
      send({ type: 'delta', phase: 'background', startedAt: i, endedAt: i, coverage: [pollCoverage] });
    }
    const action = delta('t_aaaaaaaaaaaa');
    if (action.type !== 'delta') throw new Error('bad fixture');
    // The timer fired inside the request (D-167): the request says so, and D-083 still applies.
    send({ ...action, shared: { timers: 1 }, coverage: [...action.coverage, pollCoverage] });
    const trace = store.get('t_aaaaaaaaaaaa');
    expect(trace?.requests[0]?.shared).toEqual({ timers: 1 });
    expect(trace?.files.find((f) => f.path === 'server/poll.js')).toMatchObject({ background: true });
    expect(trace?.files.find((f) => f.path === 'server/poll.js')?.lines).toEqual([
      { line: 1, count: 1 },
      { line: 2, count: 1 },
      { line: 3, count: 1 },
    ]);
    expect(trace?.files.find((f) => f.path === 'server/orders.js')?.background).toBeUndefined();
  });
});

describe('run_action follow-ups (D-164)', () => {
  const id = 't_abc123def456';
  const window = { match: '/api/orders', startedAt: 1500, forMs: 3000, matched: 0, inFlight: [], total: 0 };
  const at = (startedAt: number, status: number): IngestMessage => ({
    ...(delta(id) as Extract<IngestMessage, { type: 'delta' }>),
    startedAt,
    endedAt: startedAt + 5,
    request: { method: 'POST', path: '/api/orders', status },
  });

  it('marks requests that start in the window as follow-ups, after the closing browser phase', () => {
    const { store, send } = setup();
    send({ type: 'traceStart', traceId: id, label: 'button: Start', target: {}, at: 900 }, 'browser');
    send(at(1000, 201));
    send({ type: 'follow', traceId: id, follow: window }, 'browser');
    // The click's closing browser read, after its own request.
    send(
      { type: 'delta', phase: 'action', traceId: id, startedAt: 1300, endedAt: 1390, coverage: [] },
      'browser',
    );
    send({ type: 'traceEnd', traceId: id, at: 1400, settled: 'quiet' }, 'browser');
    send(at(2000, 404));
    send(at(3000, 200));
    send({ type: 'follow', traceId: id, follow: { ...window, endedAt: 4500, matched: 2 } }, 'browser');
    const trace = store.get(id);
    expect(trace?.requests.map((r) => [r.status, r.follow])).toEqual([
      [201, undefined],
      [404, true],
      [200, true],
    ]);
    expect(trace?.follow).toMatchObject({ endedAt: 4500, matched: 2 });
    expect(trace?.phases).toEqual([
      { kind: 'backend', request: 0 },
      { kind: 'browser' },
      { kind: 'backend', request: 1 },
      { kind: 'backend', request: 2 },
    ]);
  });

  it('keeps a follow-up foreground even when its code also runs while idle (D-083)', () => {
    const { store, send } = setup();
    const coverage = (delta() as Extract<IngestMessage, { type: 'delta' }>).coverage;
    for (let i = 0; i < 5; i++)
      send({ type: 'delta', phase: 'background', startedAt: i, endedAt: i, coverage });
    send({ type: 'traceStart', traceId: id, label: 'button: Start', target: {}, at: 900 }, 'browser');
    send(at(1000, 201));
    send({ type: 'traceEnd', traceId: id, at: 1400, settled: 'quiet' }, 'browser');
    expect(store.get(id)?.files[0]?.background).toBe(true);
    send({ type: 'follow', traceId: id, follow: { ...window, startedAt: 1400 } }, 'browser');
    send(at(2000, 200));
    expect(store.get(id)?.files[0]?.background).toBeUndefined();
  });

  it('leaves traces without a follow window as before', () => {
    const { store, send } = setup();
    send({ type: 'traceStart', traceId: id, label: 'button: Start', target: {}, at: 900 }, 'browser');
    send(at(1000, 201));
    send({ type: 'traceEnd', traceId: id, at: 1400, settled: 'quiet' }, 'browser');
    send(at(2000, 200));
    const trace = store.get(id);
    expect(trace?.follow).toBeUndefined();
    expect(trace?.requests.every((r) => r.follow === undefined)).toBe(true);
  });
});
