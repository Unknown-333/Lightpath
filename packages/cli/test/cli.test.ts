import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import type { Trace } from '@lightpath-dev/protocol';
import { describe, expect, it, vi } from 'vitest';
import { findLocalUrl, UrlWatcher } from '../src/detect.js';
import { agentEnv, nodeVersionProblem, toShellCommand, withRequire } from '../src/env.js';
import { formatTrace } from '../src/format.js';
import { main } from '../src/main.js';

const url =
  process.platform === 'win32'
    ? 'file:///C:/Users/me/my%20tools/node-agent/dist/register.js'
    : 'file:///home/me/my%20tools/node-agent/dist/register.js';
const path =
  process.platform === 'win32'
    ? 'C:/Users/me/my tools/node-agent/dist/register.js'
    : '/home/me/my tools/node-agent/dist/register.js';

describe('withRequire', () => {
  it('adds a quoted --require flag with a forward-slash path', () => {
    expect(withRequire(undefined, url)).toBe(`--require="${path}"`);
  });
  it("keeps the user's own options", () => {
    expect(withRequire('--max-old-space-size=4096', url)).toBe(
      `--max-old-space-size=4096 --require="${path}"`,
    );
  });
  it('is idempotent', () => {
    expect(withRequire(withRequire('', url), url)).toBe(`--require="${path}"`);
  });
});

describe('agentEnv', () => {
  it('keeps require hooks working, like ts-node needs (D-085)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lightpath-require-'));
    try {
      const agent = join(dir, 'agent.mjs');
      writeFileSync(agent, 'globalThis.agentLoaded = true;\n');
      writeFileSync(
        join(dir, 'hook.cjs'),
        "require.extensions['.tsx-like'] = (m, f) => m._compile(require('node:fs').readFileSync(f, 'utf8'), f);\n",
      );
      writeFileSync(
        join(dir, 'main.tsx-like'),
        "console.log('main ran', globalThis.agentLoaded === true);\n",
      );
      const env = agentEnv(process.env, {
        daemonUrl: 'http://127.0.0.1:9',
        token: 'tok',
        roots: [dir],
        registerUrl: pathToFileURL(agent).href,
      });
      const out = execFileSync(process.execPath, ['-r', './hook.cjs', 'main.tsx-like'], {
        cwd: dir,
        env,
        encoding: 'utf8',
      });
      // A child that inherits FORCE_COLOR (set when the tests run in a color terminal) prints
      // `true` in yellow, so compare the text without its color codes.
      expect(stripVTControlCharacters(out).trim()).toBe('main ran true');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('sets everything the agent reads', () => {
    const env = agentEnv(
      { PATH: '/bin' },
      {
        daemonUrl: 'http://127.0.0.1:4000',
        token: 'tok',
        roots: ['C:\\a', 'C:\\b'],
        registerUrl: url,
        debug: true,
      },
    );
    expect(env).toMatchObject({
      PATH: '/bin',
      LIGHTPATH_URL: 'http://127.0.0.1:4000',
      LIGHTPATH_TOKEN: 'tok',
      LIGHTPATH_ROOTS: 'C:\\a,C:\\b',
      LIGHTPATH_DEBUG: '1',
    });
    expect(env.NODE_OPTIONS).toContain('--require=');
    expect(env.LIGHTPATH_SKIP).toBeUndefined();
  });
});

describe('toShellCommand', () => {
  it('leaves simple arguments alone and quotes the rest', () => {
    expect(toShellCommand(['npm', 'run', 'dev'])).toBe('npm run dev');
    expect(toShellCommand(['node', 'C:\\my app\\server.js', '--port=3000'])).toBe(
      'node "C:\\my app\\server.js" --port=3000',
    );
    expect(toShellCommand(['echo', 'say "hi"'])).toBe('echo "say ""hi"""');
  });
});

describe('nodeVersionProblem', () => {
  it.each([
    ['v24.13.0', false],
    ['v22.12.0', false],
    ['v22.11.0', true],
    ['v20.18.1', true],
  ])('%s problem=%s', (v, problem) => {
    expect(Boolean(nodeVersionProblem(v))).toBe(problem);
  });
});

describe('findLocalUrl', () => {
  it.each([
    [
      '  \u001b[32m➜\u001b[39m  \u001b[1mLocal\u001b[22m:   \u001b[36mhttp://localhost:\u001b[1m5173\u001b[22m/\u001b[39m',
      'http://localhost:5173',
    ],
    ['Server listening on http://127.0.0.1:3000', 'http://127.0.0.1:3000'],
    ['ready - started server on 0.0.0.0:3000, url: http://localhost:3000', 'http://localhost:3000'],
    ['see https://vitejs.dev/config for help', undefined],
  ])('%s → %s', (line, expected) => {
    expect(findLocalUrl(line)).toBe(expected);
  });

  it('handles URLs split across chunks', () => {
    const w = new UrlWatcher();
    expect(w.push('  Local:   http://local')).toBeUndefined();
    expect(w.push('host:5173/\n')).toBe('http://localhost:5173');
    expect(w.push('Network: http://localhost:9999\n')).toBeUndefined();
    expect(w.found).toBe('http://localhost:5173');
  });
});

describe('formatTrace with background files', () => {
  it('lists background files last, with a note', () => {
    const file = (path: string, background?: boolean) => ({
      path,
      collector: 'browser' as const,
      lines: [{ line: 3, count: 1 }],
      firstSeenAt: 0,
      ...(background ? { background } : {}),
    });
    const trace: Trace = {
      id: 't_abc123def456',
      label: 'button: Save',
      origin: 'browser',
      startedAt: 0,
      endedAt: 10,
      files: [file('src/clock.ts', true), file('src/Save.tsx')],
      requests: [],
      dropped: [],
    };
    const out = formatTrace(trace, false).split('\n');
    expect(out[1]).toContain('src/Save.tsx');
    expect(out[2]).toContain('src/clock.ts');
    expect(out[2]).toContain('(background)');
    expect(out[1]).not.toContain('(background)');
  });
});
describe('formatTrace', () => {
  it('prints a readable tree without colors', () => {
    const trace: Trace = {
      id: 't_abc123def456',
      label: 'button: Checkout',
      origin: 'browser',
      startedAt: 1000,
      endedAt: 1340,
      files: [
        {
          path: 'web/src/Cart.tsx',
          collector: 'browser',
          lines: [
            { line: 10, count: 1 },
            { line: 11, count: 4 },
          ],
          firstSeenAt: 0,
        },
        {
          path: 'server/routes/orders.ts',
          collector: 'node',
          lines: [{ line: 5, count: 1 }],
          firstSeenAt: 1,
        },
      ],
      requests: [
        {
          collector: 'node',
          pid: 1,
          method: 'POST',
          path: '/api/orders',
          status: 201,
          durationMs: 9,
          overlapped: false,
        },
      ],
      dropped: [{ reason: 'node_modules', count: 3 }],
    };
    expect(formatTrace(trace, false)).toBe(
      [
        '◆ button: Checkout 340 ms t_abc123def456',
        '  → POST /api/orders 201',
        '  ├─ web/src/Cart.tsx :10-11 ×4',
        '  └─ server/routes/orders.ts :5',
        '  3 scripts hidden (node_modules)',
      ].join('\n'),
    );
    // D-167: other timer callbacks in the request's window get one line; the files stay.
    const [r] = trace.requests;
    if (!r) throw new Error('bad fixture');
    const out = formatTrace({ ...trace, requests: [{ ...r, shared: { timers: 1 } }] }, false).split('\n');
    expect(out[2]).toBe(
      '  other async work ran during this request (1 timer callback); its lines may be in this trace',
    );
    expect(out).toHaveLength(6);
  });

  const base: Trace = {
    id: 't_abc123def456',
    label: 'button: Start job',
    origin: 'browser',
    startedAt: 1000,
    endedAt: 1340,
    files: [],
    requests: [],
    dropped: [],
  };

  it("prints D-159's timeout line, redacted, like the MCP answers", () => {
    const trace: Trace = {
      ...base,
      settleTimeout: {
        afterMs: 500,
        inFlight: [{ method: 'GET', path: '/api/reset/token=zq9x77' }],
        total: 1,
      },
    };
    const out = formatTrace(trace, false).split('\n');
    expect(out).toContain(
      '  timeout: the trace closed at 500 ms with 1 request still in flight: GET /api/reset/token=[redacted]. Lines marked "not run" may only be not run yet.',
    );
    expect(formatTrace(base, false)).not.toContain('timeout:');
  });

  it('marks follow-up requests and prints the follow line, never as a timeout (D-164)', () => {
    const poll = {
      collector: 'node' as const,
      pid: 1,
      method: 'GET',
      path: '/api/jobs/j1',
      durationMs: 2,
      overlapped: false,
    };
    const trace: Trace = {
      ...base,
      requests: [
        { ...poll, method: 'POST', path: '/api/jobs', status: 202 },
        { ...poll, status: 404, follow: true },
        { ...poll, status: 200, follow: true },
      ],
      follow: {
        match: '/api/jobs',
        startedAt: 1340,
        forMs: 4000,
        endedAt: 5340,
        matched: 2,
        inFlight: [],
        total: 0,
      },
    };
    const out = formatTrace(trace, false).split('\n');
    expect(out.slice(1, 5)).toEqual([
      '  → POST /api/jobs 202',
      '  → GET /api/jobs/j1 404 (follow-up)',
      '  → GET /api/jobs/j1 200 (follow-up)',
      '  follow: 2 requests to paths containing "/api/jobs" joined after the click settled (window 4,000 ms); they are marked follow-up.',
    ]);
    expect(out.join('\n')).not.toContain('timeout:');
  });
});

// QA 0.1.8 p1: cac prints "(default: true)" after --no-<x> flags, which reads as if they were on.
describe('help', () => {
  it.each(['dev', 'open', 'try'])(
    "%s --help prints no '(default: true)' after a --no- flag",
    async (command) => {
      const log = vi.spyOn(console, 'info').mockImplementation(() => {});
      try {
        await main(['node', 'lightpath', command, '--help']);
        const text = log.mock.calls.map((c) => String(c[0])).join('\n');
        expect(text).toMatch(/--no-(browser|open) /);
        expect(text).not.toContain('(default: true)');
      } finally {
        log.mockRestore();
      }
    },
  );
});
