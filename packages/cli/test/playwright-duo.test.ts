import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { cdpPortCheck } from '../src/doctor.js';
import {
  AGENT_SETUP,
  agentsBlock,
  DEFAULT_CDP_PORT,
  findBlock,
  genericSnippet,
  init,
  mcpCommand,
  playwrightCommand,
} from '../src/init.js';

// Lightpath + Playwright MCP (D-161): init --with-playwright, the config key and doctor's check.
const TOOLS = ['run_action', 'list_traces', 'get_trace', 'find_code_for_action', 'diff_traces'];
const V = '9.9.9';
let dir: string;
let lines: string[];
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'lightpath duo '));
  lines = [];
  write('package.json', JSON.stringify({ name: 'app', scripts: { dev: 'vite' } }));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});
function write(file: string, text: string) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text);
}
const json = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'));
const run = (platform: NodeJS.Platform, agent: 'claude-code' | 'vscode' | 'other' = 'claude-code') =>
  init({
    cwd: dir,
    agent,
    version: V,
    tools: TOOLS,
    platform,
    out: (l) => lines.push(l),
    withPlaywright: true,
  });

describe('playwrightCommand', () => {
  it('pins Playwright MCP on the debugging port, with cmd /c on Windows', () => {
    const args = ['-y', '@playwright/mcp@0.0.88', '--cdp-endpoint', 'http://127.0.0.1:9333'];
    expect(playwrightCommand(9333, 'linux')).toEqual({ command: 'npx', args });
    expect(playwrightCommand(9333, 'win32')).toEqual({ command: 'cmd', args: ['/c', 'npx', ...args] });
  });
});

describe('lightpath init --with-playwright', () => {
  for (const platform of ['linux', 'win32'] as const) {
    it(`${platform}: adds both servers, cdpPort and the Playwright line, then changes nothing`, async () => {
      write('.mcp.json', JSON.stringify({ mcpServers: { other: { command: 'node', args: ['x.js'] } } }));
      expect(await run(platform)).toBe(0);
      expect(json('.mcp.json')).toEqual({
        mcpServers: {
          other: { command: 'node', args: ['x.js'] },
          lightpath: mcpCommand(V, platform),
          playwright: playwrightCommand(DEFAULT_CDP_PORT, platform),
        },
      });
      expect(json('lightpath.config.json')).toMatchObject({ cdpPort: DEFAULT_CDP_PORT });
      const block = findBlock(readFileSync(join(dir, 'AGENTS.md'), 'utf8'));
      expect(block).toBe(agentsBlock(TOOLS, { playwright: true }));
      expect(block).toContain('Playwright MCP drives the same browser');
      expect(agentsBlock(TOOLS)).not.toContain('Playwright');

      const before = ['.mcp.json', 'AGENTS.md', 'lightpath.config.json'].map((f) =>
        readFileSync(join(dir, f), 'utf8'),
      );
      lines = [];
      expect(await run(platform)).toBe(0);
      expect(
        ['.mcp.json', 'AGENTS.md', 'lightpath.config.json'].map((f) => readFileSync(join(dir, f), 'utf8')),
      ).toEqual(before);
    });
  }

  it("uses the config's own cdpPort, and VS Code's entry shape", async () => {
    write('lightpath.config.json', JSON.stringify({ cdpPort: 9444 }));
    await run('linux', 'vscode');
    expect(json('.vscode/mcp.json').servers.playwright).toEqual({
      ...AGENT_SETUP.vscode.extra,
      ...playwrightCommand(9444, 'linux'),
    });
    expect(json('lightpath.config.json').cdpPort).toBe(9444);
    expect((await loadConfig(dir))?.config.cdpPort).toBe(9444);
  });

  it('never replaces a "playwright" server that is already there, and says what it needs', async () => {
    const mine = { command: 'npx', args: ['@playwright/mcp@latest'] };
    write('.mcp.json', JSON.stringify({ mcpServers: { playwright: mine } }));
    expect(await run('linux')).toBe(0);
    expect(json('.mcp.json').mcpServers.playwright).toEqual(mine);
    expect(lines.join('\n')).toContain('--cdp-endpoint http://127.0.0.1:9333');
  });

  it('--agent other prints both entries', async () => {
    expect(await run('win32', 'other')).toBe(0);
    expect(lines.join('\n')).toContain(genericSnippet(V, 'win32', DEFAULT_CDP_PORT));
    expect(JSON.parse(genericSnippet(V, 'win32', DEFAULT_CDP_PORT)).mcpServers.playwright).toEqual(
      playwrightCommand(DEFAULT_CDP_PORT, 'win32'),
    );
  });
});

describe('"cdpPort" in lightpath.config.json', () => {
  it('is a port number from 1024', async () => {
    write('lightpath.config.json', JSON.stringify({ cdpPort: 80 }));
    await expect(loadConfig(dir)).rejects.toThrow(/cdpPort/);
  });
});

describe('doctor: debugging port (D-161)', () => {
  it('is fine when off or not open yet, and fails when another program answers on it', async () => {
    const check = () => cdpPortCheck(dir).run();
    expect(await check()).toMatchObject({ ok: true, detail: expect.stringContaining('off') });

    const server = http.createServer((_req, res) => res.end(JSON.stringify({ Browser: 'Chrome/1.0' })));
    server.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const port = (server.address() as AddressInfo).port;
    try {
      write('lightpath.config.json', JSON.stringify({ cdpPort: port }));
      const other = await check();
      expect(other.ok).toBe(false);
      expect(other.detail).toContain("isn't Lightpath's browser");
    } finally {
      await new Promise((r) => server.close(r));
    }
    expect(await check()).toMatchObject({
      ok: true,
      detail: expect.stringContaining('opens when lightpath dev starts'),
    });
  });
});
