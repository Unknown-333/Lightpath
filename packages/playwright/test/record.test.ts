import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type RunningDaemon, startDaemon } from '@lightpath-dev/daemon';
import type { IngestMessage } from '@lightpath-dev/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestRecorder } from '../src/record.js';

let root: string;
let daemon: RunningDaemon;
const send = (agent: string, message: IngestMessage) => daemon.correlator.ingest(agent, message);
const hello = (agent: string, kind: 'browser' | 'node') =>
  send(agent, {
    type: 'hello',
    protocolVersion: 1,
    kind,
    pid: 1,
    processTitle: agent,
    cwd: root,
    runtime: { name: kind, version: '1' },
  });
const click = (traceId: string, at: number) => {
  send('browser', { type: 'traceStart', traceId, label: 'button: Pay', target: { name: 'Pay' }, at });
  send('browser', { type: 'traceEnd', traceId, at: at + 300, settled: 'quiet' });
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lightpath-pw-rec-'));
  daemon = await startDaemon({ workspaceRoots: [root], writeDiscoveryFile: false });
  hello('browser', 'browser');
  hello('node', 'node');
});
afterEach(async () => {
  await daemon.close();
  await rm(root, { recursive: true, force: true });
});

describe('TestRecorder', () => {
  it('keeps the browser traces that started during the test, and the last copy of each', async () => {
    click('t_before000000', Date.now() - 60_000); // an earlier test's click
    const recorder = await TestRecorder.start(daemon.port, daemon.token);
    const at = Date.now();
    click('t_first0000000', at);
    click('t_second000000', at + 1);
    // A late backend delta for the first click: the daemon sends that trace again.
    send('node', {
      type: 'delta',
      traceId: 't_first0000000',
      phase: 'action',
      startedAt: at + 10,
      endedAt: at + 20,
      request: { method: 'POST', path: '/api/pay', status: 200 },
      coverage: [],
    });
    // A request from a page Lightpath doesn't watch: a backend-only trace, not this test's.
    send('node', {
      type: 'delta',
      phase: 'action',
      startedAt: at + 30,
      endedAt: at + 40,
      request: { method: 'GET', path: '/api/other', status: 200 },
      coverage: [],
    });
    const traces = await recorder.finish(200, 2000);
    expect(traces.map((t) => t.id)).toEqual(['t_first0000000', 't_second000000']);
    expect(traces[0]?.requests.map((r) => r.path)).toEqual(['/api/pay']);
  });

  it('returns nothing for a test that made no click', async () => {
    const recorder = await TestRecorder.start(daemon.port, daemon.token);
    expect(await recorder.finish(100, 1000)).toEqual([]);
  });
});
