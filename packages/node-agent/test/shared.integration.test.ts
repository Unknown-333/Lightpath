// D-167: timer callbacks the request did not create, running inside its window, are counted.
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { IngestBatch, IngestMessage } from '@lightpath-dev/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const registerPath = fileURLToPath(new URL('../dist/register.js', import.meta.url));
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const workUrl = pathToFileURL(`${fixtures}shared-work.mjs`).href;
const TOKEN = 't'.repeat(43);

type Delta = Extract<IngestMessage, { type: 'delta' }>;
const received: IngestMessage[] = [];
let daemon: http.Server;
let child: ChildProcess;
let port = '';
let n = 0;

beforeAll(async () => {
  daemon = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
    });
    req.on('end', () => {
      received.push(...(JSON.parse(body) as IngestBatch).messages);
      res.writeHead(204).end();
    });
  });
  daemon.listen(0, '127.0.0.1');
  await once(daemon, 'listening');
  if (!existsSync(registerPath)) return;
  child = spawn(process.execPath, [`--import=${pathToFileURL(registerPath).href}`, `${fixtures}shared.mjs`], {
    env: {
      ...process.env,
      LIGHTPATH_URL: `http://127.0.0.1:${(daemon.address() as AddressInfo).port}`,
      LIGHTPATH_TOKEN: TOKEN,
      LIGHTPATH_ROOTS: fixtures,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const [line] = (await once(child.stdout as NodeJS.ReadableStream, 'data')) as [Buffer];
  port = /ready (\d+)/.exec(line.toString())?.[1] ?? '';
}, 20_000);

afterAll(async () => {
  if (child && child.exitCode === null) {
    const exited = once(child, 'exit');
    await fetch(`http://127.0.0.1:${port}/stop`).catch(() => {});
    await exited;
  }
  daemon.close();
});

/** Sends a tagged /slow (after `arm`, when given) and returns its action delta. */
async function slow(arm?: string): Promise<Delta> {
  if (arm) await fetch(`http://127.0.0.1:${port}/arm/${arm}`);
  const traceId = `t_shared${String(++n).padStart(6, '0')}`;
  await fetch(`http://127.0.0.1:${port}/slow`, { headers: { 'x-lightpath-trace': traceId } });
  return waitForDelta(traceId);
}

async function waitForDelta(traceId: string): Promise<Delta> {
  for (let i = 0; i < 100; i++) {
    const d = received.find((m): m is Delta => m.type === 'delta' && m.traceId === traceId);
    if (d) return d;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`no delta for ${traceId}`);
}

/** How often `name` in shared-work.mjs ran in this delta. */
const calls = (d: Delta, name: string) =>
  d.coverage.find((s) => s.url === workUrl)?.functions.find((f) => f.functionName === name)?.ranges[0]
    ?.count ?? 0;

describe.skipIf(!existsSync(registerPath))('other async work in a request window (D-167)', () => {
  it('a request with only its own timers, immediates and ticks has no marker', async () => {
    const d = await slow();
    expect(d.shared).toBeUndefined();
    expect(calls(d, 'ownWork')).toBe(1);
  });

  it('two overlapping requests are still overlapped', async () => {
    const ids = ['t_overlapa0000', 't_overlapb0000'];
    await Promise.all(
      ids.map((id) => fetch(`http://127.0.0.1:${port}/slow`, { headers: { 'x-lightpath-trace': id } })),
    );
    const [a, b] = await Promise.all(ids.map(waitForDelta));
    expect(a?.overlapped).toEqual([ids[1]]);
    expect(b?.overlapped).toEqual([ids[0]]);
  });

  it('a setTimeout made before the request that fires inside it is counted, and its lines are there', async () => {
    const d = await slow('timeout');
    expect(d.shared).toEqual({ timers: 1 });
    expect(calls(d, 'background')).toBe(1); // why the marker matters: its lines are in the delta
  });

  it('a promise resolved by an older timer counts once, through the timer', async () => {
    const d = await slow('promise');
    expect(d.shared).toEqual({ timers: 1 });
    expect(calls(d, 'background')).toBe(1);
  });

  it('node:timers/promises sleep counts', async () => {
    const d = await slow('sleep');
    expect(d.shared).toEqual({ timers: 1 });
  });

  it('a worker thread is not counted: its timers run in its own isolate', async () => {
    const d = await slow('worker');
    // Its messages reach this thread as MessagePort callbacks, which are not counted (a limit,
    // docs/shared-isolate.md): background() still ran here, so its lines are in the delta.
    expect(d.shared).toBeUndefined();
    expect(calls(d, 'background')).toBeGreaterThan(0);
    await fetch(`http://127.0.0.1:${port}/stop-worker`).catch(() => {});
  });

  it('a setImmediate queued before the request counts; ones it queues inside the window do not', async () => {
    const d = await slow('immediates');
    await fetch(`http://127.0.0.1:${port}/stop-immediates`);
    // A limit (docs/shared-isolate.md): each link of the chain is made inside the window by the
    // one before, so only the first counts, though spin() ran many times.
    expect(d.shared).toEqual({ timers: 1 });
    expect(calls(d, 'spin')).toBeGreaterThan(1);
  });

  it('an interval set up before the request counts each tick', async () => {
    const d = await slow('interval');
    expect(d.shared?.timers).toBeGreaterThanOrEqual(5);
    expect(calls(d, 'tick')).toBe(d.shared?.timers);
  });
});
