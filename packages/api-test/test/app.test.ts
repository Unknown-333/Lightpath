import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startDaemon, writeDiscovery } from '@lightpath-dev/daemon';
import { registerUrl } from '@lightpath-dev/node-agent';
import { AgentEnv } from '@lightpath-dev/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequire } from '../src/app.js';
import { connectApp, OVERLAP_NOTE, startApp, type TracedApp } from '../src/index.js';

const fixture = fileURLToPath(new URL('./fixture/', import.meta.url));

/** A port that was free a moment ago. */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };
  await new Promise((r) => server.close(r));
  return port;
}

async function start(extra: Partial<Parameters<typeof startApp>[0]> = {}): Promise<TracedApp> {
  const port = await freePort();
  return startApp({
    command: [process.execPath, 'server.mjs'],
    cwd: fixture,
    url: `http://127.0.0.1:${port}`,
    ...extra,
    env: { ...extra.env, PORT: String(port) },
  });
}

describe('startApp', () => {
  let app: TracedApp;
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'lp-api-test-'));
    app = await start({ traceDir: dir });
  });
  afterAll(async () => {
    await app?.stop();
    await rm(dir, { recursive: true, force: true });
  });

  it('gives each request its own trace with the service lines that ran and did not', async () => {
    const api = app.for('price');
    const res = await api.get('/price');
    expect(await res.text()).toBe('2400');
    expect(app.traced).toBe(true);
    const [trace] = api.traces;
    expect(trace?.requests).toMatchObject([
      { method: 'GET', path: '/price', status: 200, overlapped: false },
    ]);
    const service = trace?.files.find((f) => f.path === 'service.mjs');
    expect(service?.lines.map((l) => l.line)).toEqual(expect.arrayContaining([2, 3, 6]));
    expect(service?.lines.some((l) => l.line === 4)).toBe(false);
    expect(api.text()).toMatch(/service\.mjs\n {4}price 2-7 ×1 not run: 4-5/);
  });

  it('sends requests made at once one at a time, so none is overlapped', async () => {
    const api = app.for('at once');
    await Promise.all([api.get('/slow'), api.get('/price'), app.for('other').get('/price')]);
    expect(api.traces).toHaveLength(2);
    expect(api.traces.every((t) => t.requests.every((r) => !r.overlapped))).toBe(true);
  });

  it('keeps the D-167 line for a timer made before the request that fired inside it', async () => {
    const api = app.for('timer');
    await api.get('/slow');
    expect(api.text()).toContain('other async work ran during this request');
  });

  it('says so when a request from outside this queue was in flight at the same time', async () => {
    const api = app.for('overlap');
    const slow = api.get('/slow');
    await new Promise((r) => setTimeout(r, 20));
    // Another test process's request, tagged the same way.
    await fetch(`${app.url}/price`, { headers: { 'x-lightpath-trace': 't_000000000000' } });
    await slow;
    expect(api.traces[0]?.requests[0]?.overlapped).toBe(true);
    expect(api.text()).toContain(OVERLAP_NOTE);
  });

  it("doesn't follow a redirect, and gives back the whole body and the status", async () => {
    const api = app.for('bodies');
    const moved = await api.get('/redirect');
    expect(moved.status).toBe(302);
    expect(moved.headers.get('location')).toBe('/price');
    expect((await (await api.get('/big')).text()).length).toBe(4_000_000);
    expect((await api.get('/empty')).status).toBe(204);
    expect(api.traces.map((t) => t.requests.length)).toEqual([1, 1, 1]);
  });

  it("writes each test's text to traceDir and passes it to node:test and Vitest contexts", async () => {
    const diagnostics: string[] = [];
    await app
      .for({ name: 'node test', diagnostic: (m) => diagnostics.push(m) })
      .post('/price', { json: { a: 1 } });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatch(/^Trace t_[a-z0-9]{12}: POST \/price/);

    const annotations: [string, string | undefined][] = [];
    const task = { name: 'vitest test', meta: {} as Record<string, unknown> };
    // Vitest 5's context is a function with properties.
    const ctx = Object.assign(() => {}, {
      task,
      annotate: async (m: string, type?: string) => annotations.push([m, type]),
    });
    await app.for(ctx).get('/price');
    expect(annotations[0]?.[1]).toBe('lightpath');
    expect(task.meta.lightpath).toMatchObject({
      requests: [
        {
          method: 'GET',
          path: '/price',
          status: 200,
          overlapped: false,
          files: ['server.mjs', 'service.mjs'],
        },
      ],
    });

    const files = await readdir(dir);
    expect(files).toEqual(expect.arrayContaining(['price.txt', 'node-test.txt', 'vitest-test.txt']));
    expect(await readFile(join(dir, 'price.txt'), 'utf8')).toMatch(
      /^Lightpath: 1 request, sent one at a time\.\n\nTrace /,
    );
  });
});

describe('off and unavailable', () => {
  it('with trace: false, starts the app without Lightpath and sends plain requests', async () => {
    const app = await start({ trace: false });
    try {
      const diagnostics: string[] = [];
      const api = app.for({ name: 'off', diagnostic: (m) => diagnostics.push(m) });
      expect((await api.get('/price')).status).toBe(200);
      expect(app.traced).toBe(false);
      expect(api.requests).toHaveLength(0);
      expect(diagnostics).toHaveLength(0);
    } finally {
      await app.stop();
    }
  });

  it('with LIGHTPATH_API_TEST=0, does the same', async () => {
    process.env.LIGHTPATH_API_TEST = '0';
    try {
      const app = await start();
      expect(app.traced).toBe(false);
      await app.stop();
    } finally {
      delete process.env.LIGHTPATH_API_TEST;
    }
  });

  it('connectApp with no lightpath dev running: requests go straight to the app, with one note per test', async () => {
    const plain = await start({ trace: false });
    try {
      const empty = await mkdtemp(join(tmpdir(), 'lp-no-daemon-'));
      const app = await connectApp({ url: plain.url, from: empty });
      expect(app.traced).toBe(false);
      const diagnostics: string[] = [];
      const api = app.for({ name: 'no daemon', diagnostic: (m) => diagnostics.push(m) });
      await api.get('/price');
      await api.get('/price');
      expect(diagnostics).toEqual([
        expect.stringMatching(
          /^Not traced by Lightpath: no lightpath dev runs in .*Start your app under it there first: npx @lightpath-dev\/cli dev --no-browser -- <your start command>$/,
        ),
      ]);
      await app.stop();
      await rm(empty, { recursive: true, force: true });
    } finally {
      await plain.stop();
    }
  });

  it('connectApp with a running daemon (as lightpath dev writes it): requests get traces', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lp-connect-'));
    const daemon = await startDaemon({ workspaceRoots: [fixture], port: 0, writeDiscoveryFile: false });
    // The discovery file lightpath dev would write; connectApp looks for it upward from `from`.
    await writeDiscovery(root, {
      port: daemon.port,
      token: daemon.token,
      pid: process.pid,
      protocolVersion: 1,
      startedAt: Date.now(),
    });
    const plain = await start({
      trace: false,
      env: {
        NODE_OPTIONS: withRequire(undefined, registerUrl),
        [AgentEnv.url]: daemon.url,
        [AgentEnv.token]: daemon.token,
        [AgentEnv.roots]: fixture,
      },
    });
    try {
      const app = await connectApp({ url: plain.url, from: join(root, 'sub') });
      expect(app.traced).toBe(true);
      const api = app.for('connected');
      await api.get('/price');
      expect(api.traces[0]?.files.map((f) => f.path)).toContain('service.mjs');
      await app.stop();
    } finally {
      await plain.stop();
      await daemon.close();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("throws with the app's output when the app exits before its URL answers", async () => {
    await expect(
      startApp({
        command: [process.execPath, '-e', "console.error('no database'); process.exit(3)"],
        url: `http://127.0.0.1:${await freePort()}`,
      }),
    ).rejects.toThrow(/the app exited \(3\)[\s\S]*no database/);
  });
});

describe('node --test', () => {
  it("shows a failing test's trace in its output, and writes its file", async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lp-node-test-'));
    const port = await freePort();
    const { code, out } = await new Promise<{ code: number | null; out: string }>((done) => {
      execFile(
        process.execPath,
        ['--test', '--test-reporter=spec', join(fixture, 'failing.fixture.mjs')],
        { env: { ...process.env, PORT: String(port), TRACE_DIR: dir }, timeout: 60_000 },
        (err, stdout, stderr) =>
          done({ code: err ? ((err as { code?: number }).code ?? 1) : 0, out: stdout + stderr }),
      );
    });
    try {
      expect(code).toBe(1);
      expect(out).toMatch(/Trace t_[a-z0-9]{12}: GET \/price/);
      expect(out).toContain('price 2-7 ×1 not run: 4-5');
      expect(await readdir(dir)).toEqual(['fails-after-its-request.txt']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 90_000);
});
