import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DISCOVERY_FILE } from '@lightpath-dev/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readDiscovery, writeDiscovery } from '../src/discovery.js';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lightpath-discovery-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const info = (port: number) => ({
  port,
  token: 'x'.repeat(43),
  pid: process.pid,
  protocolVersion: 1,
  startedAt: Date.now(),
});

// A client in its own process, as `lightpath mcp` and `doctor` are: reads the file about every
// millisecond until `stop` appears, then prints how many reads found it and the ones that didn't parse.
const READER = `
const { existsSync, readFileSync } = require('node:fs');
const [file, stop] = process.argv.slice(1);
const tick = new Int32Array(new SharedArrayBuffer(4));
let reads = 0;
const partial = [];
process.stdout.write('ready\\n');
while (!existsSync(stop)) {
  let raw;
  try { raw = readFileSync(file, 'utf8'); } catch { raw = undefined; }
  if (raw !== undefined) {
    reads++;
    try { JSON.parse(raw); } catch { partial.push(raw); }
  }
  Atomics.wait(tick, 0, 0, 1);
}
process.stdout.write(JSON.stringify({ reads, partial }) + '\\n');
`;

describe('discovery file (D-186)', () => {
  it('a client reading while the daemon writes it never sees a partial file', async () => {
    // The race of CI run 51736960918: a client saw the file, read it, and got "" because a plain
    // write creates the file empty first and fills it after.
    const file = join(root, DISCOVERY_FILE);
    const stop = join(root, 'stop');
    const reader = spawn(process.execPath, ['-e', READER, file, stop], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let out = '';
    reader.stdout.on('data', (d: Buffer) => {
      out += d.toString();
    });
    const exited = new Promise((r) => reader.on('exit', r));
    while (!out.includes('ready')) await new Promise((r) => setTimeout(r, 10));
    for (let i = 0; i < 300; i++) await writeDiscovery(root, info(1000 + i));
    await writeFile(stop, '');
    await exited;
    const { reads, partial } = JSON.parse(out.split('\n')[1] as string) as {
      reads: number;
      partial: string[];
    };
    expect(reads).toBeGreaterThan(0);
    expect(partial).toEqual([]);
    expect(await readDiscovery(root)).toMatchObject({ port: 1299 });
    // The temporary file is renamed, never left behind.
    expect((await readdir(join(root, '.lightpath'))).sort()).toEqual(['.gitignore', 'daemon.json']);
  }, 30_000);

  it('a reader that keeps the file open does not fail the write (D-187)', async () => {
    // Windows refuses to rename over an open file: this failed with EPERM after 2 s.
    await writeDiscovery(root, info(1000));
    const held = openSync(join(root, DISCOVERY_FILE), 'r');
    try {
      await writeDiscovery(root, info(1001));
    } finally {
      closeSync(held);
    }
    expect(await readDiscovery(root)).toMatchObject({ port: 1001 });
    expect((await readdir(join(root, '.lightpath'))).sort()).toEqual(['.gitignore', 'daemon.json']);
  }, 30_000);
});
