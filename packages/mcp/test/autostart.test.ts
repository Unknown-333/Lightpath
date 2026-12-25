import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDiscovery } from '@lightpath-dev/daemon';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AutoStarter } from '../src/autostart.js';
import { createMcpServer } from '../src/server.js';

// Auto-start (D-122) with a fake `lightpath dev` whose browser opens 1.5 s after its daemon.
const bin = fileURLToPath(new URL('./fixtures/fake-dev.mjs', import.meta.url));
let root: string;
const pids: number[] = [];

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const discovery = () => join(root, '.lightpath', 'daemon.json');
const daemonPid = () => (JSON.parse(readFileSync(discovery(), 'utf8')) as { pid: number }).pid;

async function gone(pid: number, ms = 15_000) {
  const deadline = Date.now() + ms;
  while (alive(pid) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  return !alive(pid);
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lightpath-mcp-autostart-'));
});
afterEach(async () => {
  for (const pid of pids.splice(0)) {
    if (alive(pid)) process.kill(pid);
    await gone(pid);
  }
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

describe('auto-start (D-122)', () => {
  it('run_action waits for the browser when another tool started Lightpath (QA M1)', async () => {
    const server = createMcpServer({
      workspaceRoot: root,
      autoStart: { bin, command: 'npm run dev', autoStart: true },
    });
    const client = new Client({ name: 'test', version: '0.0.0' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    try {
      const list = (await client.callTool({ name: 'list_traces', arguments: {} })) as {
        content: { text: string }[];
      };
      pids.push(daemonPid());
      expect(list.content[0]?.text).toContain('started lightpath dev ("npm run dev") in the background');
      // The fake's browser is not open yet: the call waits for it instead of answering no_browser.
      const res = (await client.callTool({
        name: 'run_action',
        arguments: { target: 'button "Mark as paid"' },
      })) as { content: { text: string }[]; isError?: boolean };
      expect(res.content[0]?.text).toMatch(/^Trace t_fake\d{8}: button: Mark as paid/);
      expect(res.isError ?? false).toBe(false);
    } finally {
      await client.close();
    }
  }, 30_000);

  it('right after its start, run_action tries a target that was not actionable again (D-186)', async () => {
    const server = createMcpServer({
      workspaceRoot: root,
      autoStart: { bin, command: 'npm run dev', autoStart: true },
    });
    const client = new Client({ name: 'test', version: '0.0.0' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    try {
      // The call starts the fake, which inherits the variable: its first two presses answer not_actionable.
      process.env.FAKE_NOT_ACTIONABLE = '2';
      const res = (await client.callTool({
        name: 'run_action',
        arguments: { target: 'button "Mark as paid"' },
      })) as { content: { text: string }[]; isError?: boolean };
      pids.push(daemonPid());
      expect(res.content[0]?.text).toContain('started lightpath dev ("npm run dev") in the background');
      expect(res.content[0]?.text).toMatch(/Trace t_fake00000001: button: Mark as paid/);
      expect(res.isError ?? false).toBe(false);
    } finally {
      delete process.env.FAKE_NOT_ACTIONABLE;
      await client.close();
    }
  }, 30_000);

  it('stop() lets lightpath dev close cleanly, so its discovery file is gone (QA M2)', async () => {
    const starter = new AutoStarter(root, { bin, command: 'npm run dev', autoStart: true });
    starter.start();
    // The daemon is up once its discovery file reads whole, as every client checks (D-186).
    const deadline = Date.now() + 15_000;
    let info = await readDiscovery(root);
    while (!info && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
      info = await readDiscovery(root);
    }
    expect(info).toBeDefined();
    const pid = info?.pid as number;
    pids.push(pid);
    starter.stop();
    expect(await gone(pid)).toBe(true);
    expect(existsSync(discovery())).toBe(false);
  }, 30_000);

  it('names a start command that works without a global install (QA m4)', () => {
    expect(new AutoStarter(root, { bin, command: 'npm run dev' }).notRunning()).toBe(
      `Lightpath isn't running in ${root}. Start it with: npx @lightpath-dev/cli dev (it runs "npm run dev" from lightpath.config.json). ` +
        'To let tools start it by themselves, set "autoStart": true in lightpath.config.json.',
    );
    expect(new AutoStarter(root, undefined).notRunning()).toBe(
      `Lightpath isn't running in ${root}. Start it with: npx @lightpath-dev/cli dev -- <your dev command>`,
    );
  });
});
