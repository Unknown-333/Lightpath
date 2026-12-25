import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

// A stand-in for the real browser: start() fetches the URL the way page.goto would load it, and
// fails the same way when nothing listens yet (D-126). No Chrome is needed.
const opened = vi.hoisted(() => [] as string[]);
const openedUrls = vi.hoisted(() => [] as string[]);
vi.mock('@lightpath-dev/browser', () => ({
  BrowserCollector: class {
    readonly #url: string;
    constructor(opts: { url: string }) {
      this.#url = opts.url;
    }
    async start(): Promise<void> {
      openedUrls.push(this.#url);
      try {
        await fetch(this.#url);
        opened.push('ok');
      } catch {
        opened.push('refused');
        throw new Error(`page.goto: net::ERR_CONNECTION_REFUSED at ${this.#url}`);
      }
    }
    async stop(): Promise<void> {}
  },
}));

const { dev } = await import('../src/dev.js');

const dir = mkdtempSync(join(tmpdir(), 'lightpath-url-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  opened.length = 0;
  openedUrls.length = 0;
});

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const s = createServer();
    s.once('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => done(port));
    });
  });
}

/** A dev command whose server starts listening after `listenAfterMs` (never, if undefined). */
function devScript(name: string, port: number, listenAfterMs: number | undefined, exitAfterMs: number) {
  const file = join(dir, `${name}.cjs`);
  writeFileSync(
    file,
    [
      "const http = require('node:http');",
      listenAfterMs === undefined
        ? ''
        : `setTimeout(() => http.createServer((q, s) => s.end('ok')).listen(${port}, '127.0.0.1', () => console.log('Local: http://127.0.0.1:${port}/')), ${listenAfterMs});`,
      `setTimeout(() => process.exit(0), ${exitAfterMs});`,
    ].join('\n'),
  );
  return [process.execPath, file];
}

describe('lightpath dev --url (D-126)', () => {
  it('opens the page once the dev server answers, not before', async () => {
    const port = await freePort();
    const code = await dev({
      command: devScript('late', port, 1500, 5000),
      url: `http://127.0.0.1:${port}`,
      cwd: dir,
    });
    expect(code).toBe(0);
    expect(opened).toEqual(['ok']);
  }, 20_000);

  it('opens at once when the server already answers', async () => {
    const port = await freePort();
    const server = createHttpServer((_q, s) => s.end('ok'));
    await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
    try {
      const code = await dev({
        command: devScript('early', port, undefined, 2000),
        url: `http://127.0.0.1:${port}`,
        cwd: dir,
      });
      expect(code).toBe(0);
      expect(opened).toEqual(['ok']);
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  }, 20_000);

  it('opens nothing and still exits when the URL never answers', async () => {
    const port = await freePort();
    const code = await dev({
      command: devScript('never', port, undefined, 1500),
      url: `http://127.0.0.1:${port}`,
      cwd: dir,
    });
    expect(code).toBe(0);
    expect(opened).toEqual([]);
  }, 20_000);

  it('without --url, still opens the URL the command prints', async () => {
    const port = await freePort();
    const code = await dev({ command: devScript('detect', port, 500, 3000), cwd: dir });
    expect(code).toBe(0);
    expect(opened).toEqual(['ok']);
  }, 20_000);
});

describe('waitForUrl', () => {
  it('gives up after its time limit when nothing listens', async () => {
    const { waitForUrl } = await import('../src/ready.js');
    const port = await freePort();
    const t0 = Date.now();
    expect(await waitForUrl(`http://127.0.0.1:${port}`, { timeoutMs: 400, intervalMs: 50 })).toBe(false);
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it('stops waiting when aborted', async () => {
    const { waitForUrl } = await import('../src/ready.js');
    const port = await freePort();
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 200);
    expect(await waitForUrl(`http://127.0.0.1:${port}`, { signal: stop.signal })).toBe(false);
  });
});

/** Everything `dev` prints to stderr while `fn` runs, without ANSI colors. */
async function stderrOf<T>(fn: () => Promise<T>): Promise<{ value: T; err: string }> {
  const chunks: string[] = [];
  const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
    chunks.push(String(chunk));
    return true;
  });
  try {
    const value = await fn();
    // biome-ignore lint/suspicious/noControlCharactersInRegex: removing ANSI colors.
    return { value, err: chunks.join('').replace(/\u001b\[[0-9;]*m/g, '') };
  } finally {
    spy.mockRestore();
  }
}

describe('lightpath dev input and failures (QA m1, m2, m6)', () => {
  it('--url that is not a URL gets one line and exit code 1, not a stack trace (m1)', async () => {
    for (const url of ['notaurl', 'localhost:5173']) {
      const { value, err } = await stderrOf(() =>
        dev({ command: [process.execPath, '-e', '1'], url, cwd: dir }),
      );
      expect(value).toBe(1);
      expect(err).toBe(
        `lightpath --url "${url}" is not an app address. Give the full URL, like --url http://localhost:5173\n`,
      );
    }
    expect(opened).toEqual([]);
  });

  it('--debug opens the app URL, not the daemon URL the Node agent prints first (m2)', async () => {
    const port = await freePort();
    const { value, err } = await stderrOf(() =>
      dev({ command: devScript('debug', port, 300, 3000), cwd: dir, debug: true }),
    );
    expect(value).toBe(0);
    expect(err).toMatch(/agent started, reporting to http:\/\/127\.0\.0\.1:\d+/);
    expect(openedUrls).toEqual([`http://127.0.0.1:${port}`]);
  }, 20_000);

  it('says in one line when the dev command fails, and what to check (m6)', async () => {
    const { value, err } = await stderrOf(() =>
      dev({ command: 'nosuchcmd-lightpath-xyz', browser: false, cwd: dir }),
    );
    expect(value).not.toBe(0);
    const ours = err.split('\n').filter((l) => l.startsWith('lightpath your dev command'));
    expect(ours).toHaveLength(1);
    expect(ours[0]).toMatch(
      process.platform === 'win32'
        ? /^lightpath your dev command "nosuchcmd-lightpath-xyz" exited with code 1\. Run it alone in .+ to see why, then try again\.$/
        : /^lightpath your dev command "nosuchcmd-lightpath-xyz" was not found \(exit code 127\)\. Check the command name, and that it is installed in .+\.$/,
    );
  }, 20_000);
});
