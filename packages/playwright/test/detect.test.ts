import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeDiscovery } from '@lightpath-dev/daemon';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detect } from '../src/detect.js';

/** A local server that answers the given paths with JSON, or undefined once it is closed. */
async function serve(routes: Record<string, unknown>): Promise<{ port: number; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    const body = routes[req.url ?? ''];
    if (body === undefined) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    port: (server.address() as AddressInfo).port,
    close: () => new Promise((r) => server.close(() => r())),
  };
}

let root: string;
let tests: string;
const closers: (() => Promise<void>)[] = [];
const input = (over: Partial<Parameters<typeof detect>[0]> = {}) => ({
  from: tests,
  browserName: 'chromium',
  parallelIndex: 0,
  ...over,
});
const daemon = async () => {
  const d = await serve({ '/v1/health': { ok: true, protocolVersion: 1 } });
  closers.push(d.close);
  await writeDiscovery(root, {
    port: d.port,
    token: 'x'.repeat(32),
    pid: 1,
    protocolVersion: 1,
    startedAt: 0,
  });
  return d;
};
const config = (json: unknown) => writeFile(join(root, 'lightpath.config.json'), JSON.stringify(json));

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lightpath-pw-'));
  tests = join(root, 'e2e');
  await mkdir(tests);
});
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  await rm(root, { recursive: true, force: true });
});

describe('detect', () => {
  it('is off when no lightpath dev runs here', async () => {
    expect(await detect(input())).toEqual({ state: 'off' });
  });

  it('is off when the discovery file is left from a lightpath dev that stopped', async () => {
    const d = await daemon();
    await closers.pop()?.();
    expect(d.port).toBeGreaterThan(0);
    expect(await detect(input())).toEqual({ state: 'off' });
  });

  it('names the fix when cdpPort is not set', async () => {
    await daemon();
    const found = await detect(input());
    expect(found.state).toBe('skip');
    expect(found.state === 'skip' && found.reason).toContain('has no "cdpPort"');
    expect(found.state === 'skip' && found.reason).toContain('Add "cdpPort": 9333');
  });

  it('skips other browsers and other workers', async () => {
    await daemon();
    await config({ cdpPort: 9333 });
    const firefox = await detect(input({ browserName: 'firefox' }));
    expect(firefox.state === 'skip' && firefox.reason).toContain('Chromium pages only');
    const worker = await detect(input({ parallelIndex: 1 }));
    expect(worker.state === 'skip' && worker.reason).toContain('--workers=1');
  });

  it("says so when the debugging port doesn't answer", async () => {
    await daemon();
    const cdp = await serve({});
    await cdp.close();
    await config({ cdpPort: cdp.port });
    const found = await detect(input());
    expect(found.state === 'skip' && found.reason).toContain(
      `127.0.0.1:${cdp.port} (cdpPort) doesn't answer`,
    );
  });

  it('is on with the daemon and the debugging port', async () => {
    const d = await daemon();
    const cdp = await serve({ '/json/version': { Browser: 'Chrome' } });
    closers.push(cdp.close);
    await config({ command: 'node dev.mjs', cdpPort: cdp.port });
    expect(await detect(input())).toEqual({
      state: 'on',
      root,
      port: d.port,
      token: 'x'.repeat(32),
      cdpEndpoint: `http://127.0.0.1:${cdp.port}`,
    });
  });
});
