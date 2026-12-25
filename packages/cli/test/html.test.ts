import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type RunningDaemon, startDaemon } from '@lightpath-dev/daemon';
import type { FunctionHit, Trace } from '@lightpath-dev/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_LINE_CHARS, MAX_PAGE_SOURCE_CHARS, renderTraceHtml } from '../src/html.js';
import { openTrace } from '../src/open.js';

// F3 (D-165): `lightpath open` writes one trace as one HTML page that loads nothing, with every
// string redacted as MCP answers are, then HTML-escaped.

const fn = (over: Partial<FunctionHit> & Pick<FunctionHit, 'path' | 'name' | 'startLine' | 'endLine'>) =>
  ({ collector: 'browser', count: 1, phase: 0, ...over }) as FunctionHit;
const hits = (lines: number[], count = 1) => lines.map((line) => ({ line, count }));

// The fake secrets are built at run time, so no secret scanner flags this file (as in mcp's code.test.ts).
const FAKE = {
  namedKey: `lp-fake-${'key'}-7c1e9a3b5d2f`,
  stripeKey: ['sk', 'live', 'Zq8T2mW4rL6pN1vX9bC3dF5h'].join('_'),
  token: `tok_${'fake'}_93jf02kd83nf`,
  bearer: `fakeBearer${'Q2x9Lm3Np7Rt'}`,
  jwt: ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiJsaWdodHBhdGgtdGVzdCJ9', 'ZmFrZS1zaWduYXR1cmU'].join('.'),
  query: `qv-${'secret'}-5521`,
  message: `pw-${'msg'}-8812`,
};

const configSrc = [
  'export async function connect(url) {', //                                  1
  `  const apiKey = "${FAKE.namedKey}";`, //                                   2
  `  const stripe = '${FAKE.stripeKey}';`, //                                  3
  `  const token = '${FAKE.token}';`, //                                       4
  `  const header = 'Bearer ${FAKE.bearer}';`, //                              5
  `  const preview = '${FAKE.jwt}';`, //                                       6
  '  const html = "</script><img src=x onerror=alert(1)>";', //                7
  '  if (!url) return null;', //                                               8
  '  try {', //                                                                9
  '    await ping(url);', //                                                   10
  '    return done(html);', //                                                 11
  '  } catch {', //                                                            12
  '    return null;', //                                                       13
  '  }', //                                                                    14
  '}', //                                                                      15
].join('\n');

const routeSrc = ['export function save(req, res) {', '  res.json({ ok: true });', '}'].join('\n');

const trace: Trace = {
  id: 't_html00000001',
  label: 'button: Connect <b>now</b>',
  origin: 'browser',
  startedAt: 1_000,
  endedAt: 1_042,
  files: [
    {
      path: 'src/config.ts',
      collector: 'browser',
      lines: hits([1, 2, 3, 4, 5, 6, 7, 9, 10], 3),
      firstSeenAt: 1,
    },
    { path: 'server/routes/save.ts', collector: 'node', lines: hits([1, 2]), firstSeenAt: 2 },
    { path: 'src/vendor.min.js', collector: 'browser', lines: hits([1]), firstSeenAt: 3 },
  ],
  requests: [
    {
      collector: 'node',
      pid: 1,
      method: 'POST',
      path: `/api/save?token=${FAKE.query}`,
      status: 500,
      durationMs: 4,
      overlapped: false,
    },
  ],
  dropped: [{ reason: 'node_modules', count: 12 }],
  phases: [
    { kind: 'before-request', request: 0 },
    { kind: 'backend', request: 0 },
  ],
  functions: [
    fn({
      path: 'src/config.ts',
      name: 'connect',
      startLine: 1,
      endLine: 15,
      count: 3,
      notRun: [8, 13],
      unknown: [{ lines: [11], threwAfter: 9 }],
    }),
    fn({
      path: 'server/routes/save.ts',
      name: 'save',
      startLine: 1,
      endLine: 3,
      collector: 'node',
      phase: 1,
    }),
  ],
  problems: [
    {
      collector: 'node',
      kind: 'exception',
      message: `Error: password: ${FAKE.message} <i>bad</i>`,
      at: 1_010,
    },
  ],
};

const sources = new Map([
  ['src/config.ts', { text: configSrc, mtimeMs: 0 }],
  ['server/routes/save.ts', { text: routeSrc, mtimeMs: 0 }],
  ['src/vendor.min.js', { text: `var a=1;${'x'.repeat(MAX_LINE_CHARS + 500)}`, mtimeMs: 0 }],
]);

/** The rows of one file's section, by line number: class and status text. */
function rows(html: string, path: string): Map<number, { cls: string; status: string; code: string }> {
  const start = html.indexOf(`data-path="${path}"`);
  const section = html.slice(start, html.indexOf('</section>', start));
  const out = new Map<number, { cls: string; status: string; code: string }>();
  for (const m of section.matchAll(
    /<tr class="s-(\w+)" id="[^"]+" data-line="(\d+)"><td class="n">\d+<\/td><td class="st">(.*?)<\/td><td class="code">(.*?)<\/td><\/tr>/g,
  ))
    out.set(Number(m[2]), {
      cls: m[1] as string,
      // The words a screen reader reads: the icon is aria-hidden.
      status: (m[3] as string).replace(/<span aria-hidden="true">.*?<\/span>/g, '').trim(),
      code: m[4] as string,
    });
  return out;
}

describe('renderTraceHtml', () => {
  const html = renderTraceHtml(trace, { version: '9.9.9', sources });

  it('hides every seeded secret: source, request path, problem message', () => {
    for (const [name, value] of Object.entries(FAKE)) expect(html, name).not.toContain(value);
    expect(html).toContain('const apiKey = &quot;[redacted]&quot;;');
    expect(html).toContain('/api/save?token=[redacted]');
  });

  it('HTML-escapes source and runtime strings, and has no script or network load', () => {
    expect(html).not.toContain('<img');
    expect(html).not.toContain('</script>');
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('button: Connect &lt;b&gt;now&lt;/b&gt;');
    expect(html).toContain('&lt;i&gt;bad&lt;/i&gt;');
    expect(html).toContain(`content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;`);
    expect(html).not.toMatch(/\bsrc="https?:|href="https?:|@import|url\(/i);
  });

  it('marks ran ×N, not run and unknown lines, with words as well as colour', () => {
    const r = rows(html, 'src/config.ts');
    expect(r.get(2)).toMatchObject({ cls: 'ran', status: 'ran ×3' });
    expect(r.get(8)).toMatchObject({ cls: 'nr', status: 'not run' });
    expect(r.get(13)).toMatchObject({ cls: 'nr', status: 'not run' });
    expect(r.get(11)?.cls).toBe('unk');
    expect(r.get(11)?.status).toBe('unknown');
    expect(r.get(11)?.code).toContain('a call threw on or after line 9');
    expect(r.get(12)).toMatchObject({ cls: 'plain', status: '' });
    expect(r.size).toBe(15);
  });

  it('has browser and server sections, the requests, the problems and the hidden scripts', () => {
    expect(html).toContain('<h2 id="g-Browser">Browser code</h2>');
    expect(html).toContain('<h2 id="g-Server">Server code</h2>');
    expect(html).toContain('POST /api/save?token=[redacted] → 500 (node, 4 ms)');
    expect(html).toContain('Errors (1)');
    expect(html).toContain('Failed requests (1)');
    expect(html).toContain('12 node_modules');
    expect(html).toContain('<code>save 1-3 ×1</code>');
  });

  it('cuts a very long line and says how much', () => {
    const r = rows(html, 'src/vendor.min.js');
    expect(r.get(1)?.code).toContain('… (508 more characters)');
  });

  it('shows line numbers only for a file it cannot read, and says why', () => {
    const page = renderTraceHtml(trace, { version: '9.9.9', sources: new Map([...sources].slice(0, 1)) });
    expect(page).toContain('No source: this file could not be read from the workspace.');
    const r = rows(page, 'server/routes/save.ts');
    expect([...r.keys()]).toEqual([1, 2]);
    expect(r.get(1)).toMatchObject({ cls: 'ran', code: '<code></code>' });
  });

  it('leaves source out past the page budget, most-used files first, and says so', () => {
    // Code-like text: redactSource is slow on one very long run of word characters.
    const line = 'const total = sum(a, b) + 1; ';
    const big = line.repeat(Math.ceil((MAX_PAGE_SOURCE_CHARS / 2 + 1) / line.length));
    const page = renderTraceHtml(trace, {
      version: '9.9.9',
      sources: new Map([
        ['src/config.ts', { text: configSrc, mtimeMs: 0 }],
        ['server/routes/save.ts', { text: big, mtimeMs: 0 }],
        ['src/vendor.min.js', { text: big, mtimeMs: 0 }],
      ]),
    });
    expect(page).toMatch(
      /Source left out of this page for 1 file, to keep it under 4 MB of code: .*src\/vendor\.min\.js/,
    );
    expect(page.length).toBeLessThan(MAX_PAGE_SOURCE_CHARS + 200_000);
  });

  it('shows only the marked lines and a few around them in a very long file', () => {
    const long = Array.from({ length: 5000 }, (_, i) => `line ${i + 1}`).join('\n');
    const t: Trace = {
      ...trace,
      files: [{ path: 'src/big.ts', collector: 'browser', lines: hits([2500]), firstSeenAt: 1 }],
      functions: [],
    };
    const page = renderTraceHtml(t, {
      version: '9.9.9',
      sources: new Map([['src/big.ts', { text: long, mtimeMs: 0 }]]),
    });
    expect([...rows(page, 'src/big.ts').keys()]).toEqual([
      2496, 2497, 2498, 2499, 2500, 2501, 2502, 2503, 2504,
    ]);
    expect(page).toContain('… lines not shown');
  });

  it('renders a backend-only trace (run_request) and a file changed after the trace', () => {
    const t: Trace = {
      ...trace,
      origin: 'backend',
      label: 'POST /api/save',
      files: [trace.files[1] as Trace['files'][number]],
      phases: [{ kind: 'backend', request: 0 }],
      functions: [{ ...(trace.functions?.[1] as FunctionHit), phase: 0 }],
      problems: [],
      problemsDropped: 3,
      settleTimeout: { afterMs: 5000, inFlight: [{ method: 'GET', path: '/api/jobs/7' }], total: 1 },
    };
    const page = renderTraceHtml(t, {
      version: '9.9.9',
      sources: new Map([['server/routes/save.ts', { text: routeSrc, mtimeMs: 5_000 }]]),
    });
    expect(page).toContain('<dd>backend request</dd>');
    expect(page).not.toContain('Browser code');
    expect(page).toContain('Changed after this trace');
    expect(page).toContain('3 more problems happened than the trace keeps');
    expect(page).toContain('the trace closed at 5000 ms with 1 request still in flight: GET /api/jobs/7');
  });

  it('says when other timer callbacks ran during a request (D-167)', () => {
    expect(html).not.toContain('other async work');
    const requests = trace.requests.map((r) => ({ ...r, shared: { timers: 2 } }));
    expect(renderTraceHtml({ ...trace, requests }, { version: '9.9.9', sources })).toContain(
      'other async work ran during',
    );
  });
});

describe('openTrace against a daemon', () => {
  let root: string;
  let daemon: RunningDaemon;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'lightpath-open-'));
    for (const [path, s] of sources) {
      await mkdir(join(root, path, '..'), { recursive: true });
      await writeFile(join(root, path), s.text);
    }
    daemon = await startDaemon({ workspaceRoots: [root] });
  });
  afterAll(async () => {
    await daemon.close();
    await rm(root, { recursive: true, force: true });
  });

  it('says there is no trace yet, then writes the last one under .lightpath/html and opens it', async () => {
    const err: string[] = [];
    expect(
      await openTrace({ cwd: root, version: '9.9.9', open: false, err: (l) => err.push(l), out: () => {} }),
    ).toBe(1);
    expect(err.join('\n')).toContain('no traces yet');

    daemon.store.put({ ...trace, startedAt: Date.now() });
    const out: string[] = [];
    const opened: string[] = [];
    const code = await openTrace({
      cwd: join(root, 'src'),
      version: '9.9.9',
      trace: 'last',
      out: (l) => out.push(l),
      openFile: (f) => opened.push(f),
    });
    expect(code).toBe(0);
    const file = join(root, '.lightpath', 'html', `${trace.id}.html`);
    expect(out).toEqual([file]);
    expect(opened).toEqual([file]);
    const page = readFileSync(file, 'utf8');
    for (const [name, value] of Object.entries(FAKE)) expect(page, name).not.toContain(value);
    expect(rows(page, 'src/config.ts').get(8)?.status).toBe('not run');
  });

  // QA 0.1.8 p5: a background poll after the click is newer, but "last" is the click (D-184).
  it('"last" opens the newest click, not a newer background request', async () => {
    const poll: Trace = {
      ...trace,
      id: 't_pollpollpoll',
      origin: 'backend',
      label: 'GET /api/exports/exp-3/progress',
      startedAt: Date.now() + 1000,
    };
    daemon.store.put(poll);
    const out: string[] = [];
    expect(await openTrace({ cwd: root, version: '9.9.9', open: false, out: (l) => out.push(l) })).toBe(0);
    expect(out).toEqual([join(root, '.lightpath', 'html', `${trace.id}.html`)]);
  });

  it('does not open the file with open: false, and refuses a bad or missing id', async () => {
    const opened: string[] = [];
    const err: string[] = [];
    const base = {
      cwd: root,
      version: '9.9.9',
      out: () => {},
      err: (l: string) => err.push(l),
      openFile: (f: string) => opened.push(f),
    };
    expect(await openTrace({ ...base, trace: trace.id, open: false })).toBe(0);
    expect(opened).toEqual([]);
    expect(await openTrace({ ...base, trace: 'nope' })).toBe(1);
    expect(await openTrace({ ...base, trace: 't_000000000000' })).toBe(1);
    expect(err.join('\n')).toContain('no trace t_000000000000');
  });

  it('gives the start command when no daemon is running', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'lightpath-open-none-'));
    try {
      const err: string[] = [];
      expect(await openTrace({ cwd: empty, version: '9.9.9', err: (l) => err.push(l), out: () => {} })).toBe(
        1,
      );
      expect(err.join('\n')).toContain('npx @lightpath-dev/cli dev -- <your dev command>');
      expect(existsSync(join(empty, '.lightpath'))).toBe(false);
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });
});
