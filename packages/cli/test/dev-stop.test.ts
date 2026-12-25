import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

// `lightpath dev` removes .lightpath/daemon.json on every way it ends (QA M2, D-182). In this
// process, a browser whose close fails stands in for Chrome that already got the Ctrl+C.
vi.mock('@lightpath-dev/browser', () => ({
  BrowserCollector: class {
    async start(): Promise<void> {}
    async stop(): Promise<void> {
      throw new Error('Target page, context or browser has been closed');
    }
  },
}));

const { dev } = await import('../src/dev.js');
const bin = fileURLToPath(new URL('../dist/bin.js', import.meta.url));
const devJs = pathToFileURL(fileURLToPath(new URL('../dist/dev.js', import.meta.url))).href;
const browserJs = pathToFileURL(fileURLToPath(new URL('../../browser/dist/index.js', import.meta.url))).href;

const dir = mkdtempSync(join(tmpdir(), 'lightpath-stop-'));
const pids: number[] = [];
/** Processes that end by themselves once a killed one is gone (the shell around a dev command). */
const parents: number[] = [];
afterEach(async () => {
  for (const pid of pids) {
    try {
      process.kill(pid);
    } catch {
      // Already gone.
    }
  }
  // A process that still runs holds its working folder open on Windows, so the folder could not be
  // removed (EBUSY in CI). Each test ends once they are all gone.
  for (const pid of [...pids.splice(0), ...parents.splice(0)]) await until(() => !alive(pid), 10_000);
});
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const discovery = (root: string) => join(root, '.lightpath', 'daemon.json');
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
async function until(ok: () => boolean, ms = 15_000): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (!ok() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  return ok();
}
const exited = (child: ChildProcess) =>
  new Promise<number | null>((done) => {
    if (child.exitCode !== null) done(child.exitCode);
    else child.once('exit', (code) => done(code));
  });

/**
 * A project folder whose dev server prints its URL and writes its pid to app.pid. It stays up, or
 * exits after `exitAfterMs`.
 */
function project(name: string, exitAfterMs?: number): string {
  const root = join(dir, name);
  mkdirSync(root, { recursive: true });
  writeFileSync(
    join(root, 'app.cjs'),
    [
      "const fs = require('node:fs');",
      "fs.writeFileSync(require('node:path').join(__dirname, 'app.pid'), process.pid + ' ' + process.ppid);",
      "const s = require('node:http').createServer((q, r) => r.end('ok')).listen(0, '127.0.0.1', () => console.log(\"Local: http://127.0.0.1:\" + s.address().port + \"/\"));",
      exitAfterMs === undefined ? '' : `setTimeout(() => process.exit(0), ${exitAfterMs});`,
    ].join('\n'),
  );
  return root;
}
const appPid = (root: string) => Number(readFileSync(join(root, 'app.pid'), 'utf8').split(' ')[0]);
/** The dev command's parent: on Windows the shell `lightpath dev` runs it in, which outlives a dead `lightpath dev`. */
const appParent = (root: string) => Number(readFileSync(join(root, 'app.pid'), 'utf8').split(' ')[1]);

describe('lightpath dev removes its discovery file (QA M2)', () => {
  it('when the browser fails to close', async () => {
    const root = project('browser-error', 1500);
    const run = dev({ command: [process.execPath, 'app.cjs'], cwd: root });
    expect(await until(() => existsSync(discovery(root)))).toBe(true);
    expect(await run).toBe(0);
    expect(existsSync(discovery(root))).toBe(false);
  }, 20_000);

  it('when an auto-starting MCP server asks it to stop over IPC, and its dev command stops too', async () => {
    const root = project('ipc-stop');
    const child = spawn(process.execPath, [bin, 'dev', '--no-browser', '--', process.execPath, 'app.cjs'], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      windowsHide: true,
    });
    if (child.pid) pids.push(child.pid);
    expect(await until(() => existsSync(discovery(root)) && existsSync(join(root, 'app.pid')))).toBe(true);
    const app = appPid(root);
    pids.push(app);
    child.send('lightpath:stop');
    const code = await Promise.race([
      exited(child),
      new Promise((r) => setTimeout(() => r('timeout'), 15_000)),
    ]);
    expect(code).not.toBe('timeout');
    expect(existsSync(discovery(root))).toBe(false);
    expect(await until(() => !alive(app), 5000)).toBe(true);
  }, 30_000);

  // QA 0.1.8 M1: an MCP client kills the server 2 s after closing it, and Chrome can close slower.
  it('as soon as it is asked to stop, while the browser is still closing', async () => {
    const root = project('slow-browser');
    writeFileSync(
      join(root, 'run.mjs'),
      [
        "import { writeFileSync } from 'node:fs';",
        `const { BrowserCollector } = await import(${JSON.stringify(browserJs)});`,
        "BrowserCollector.prototype.start = async () => writeFileSync('browser.up', '');",
        'BrowserCollector.prototype.stop = () => new Promise(() => {});',
        `const { dev } = await import(${JSON.stringify(devJs)});`,
        "await dev({ command: [process.execPath, 'app.cjs'] });",
      ].join('\n'),
    );
    const child = spawn(process.execPath, ['run.mjs'], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      windowsHide: true,
    });
    if (child.pid) pids.push(child.pid);
    expect(await until(() => existsSync(discovery(root)) && existsSync(join(root, 'browser.up')))).toBe(true);
    pids.push(appPid(root));
    child.send('lightpath:stop');
    expect(await until(() => !existsSync(discovery(root)), 3000)).toBe(true);
    expect(child.exitCode).toBeNull();
    await exited(child);
  }, 30_000);

  it('when something calls process.exit, as Playwright does on SIGINT, SIGTERM and SIGHUP', async () => {
    const root = project('process-exit');
    writeFileSync(
      join(root, 'run.mjs'),
      [
        "import { existsSync } from 'node:fs';",
        `const { dev } = await import(${JSON.stringify(devJs)});`,
        "void dev({ command: [process.execPath, 'app.cjs'], browser: false });",
        "const t = setInterval(() => { if (existsSync('.lightpath/daemon.json') && existsSync('app.pid')) { clearInterval(t); process.exit(130); } }, 50);",
      ].join('\n'),
    );
    const child = spawn(process.execPath, ['run.mjs'], { cwd: root, stdio: 'ignore', windowsHide: true });
    expect(await exited(child)).toBe(130);
    pids.push(appPid(root));
    if (process.platform === 'win32') parents.push(appParent(root));
    expect(existsSync(discovery(root))).toBe(false);
  }, 30_000);
});
