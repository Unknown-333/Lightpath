import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { IngestMessage, ScriptCoverage } from '@lightpath-dev/protocol';
import { afterAll, describe, expect, it } from 'vitest';
import { Agent } from '../src/agent.js';
import { normalizeRoot } from '../src/config.js';
import type { InspectorSession, ParsedScript } from '../src/inspector.js';

type Script = Omit<ParsedScript, 'scriptId'>;

const base = mkdtempSync(join(tmpdir(), 'lightpath-agent-'));
const root = join(base, 'app');
const chunks = join(root, '.next', 'dev', 'server', 'chunks');
mkdirSync(chunks, { recursive: true });
afterAll(() => rmSync(base, { recursive: true, force: true }));

const url = (...parts: string[]) => pathToFileURL(join(...parts)).href;
const map = (sources: string[]) => ({ version: 3, sources, names: [], mappings: 'AAAA' });
/** A Turbopack-style index map next to a chunk, as `next dev` writes them (D-173). */
function chunk(name: string, sources: string[]): Script {
  writeFileSync(
    join(chunks, `${name}.js.map`),
    JSON.stringify({
      version: 3,
      sources: [],
      sections: [{ offset: { line: 0, column: 0 }, map: map(sources) }],
    }),
  );
  return { url: url(chunks, `${name}.js`), hash: name, length: 10, sourceMapURL: `${name}.js.map` };
}

/** Runs one tagged request over `scripts` and returns what the agent sent. */
function run(scripts: Script[]): IngestMessage[] {
  const byId = new Map(scripts.map((s, i) => [String(i), { ...s, scriptId: String(i) }]));
  const coverage: ScriptCoverage[] = scripts.map((s, i) => ({
    scriptId: String(i),
    url: s.url,
    functions: [],
  }));
  let taken = 0;
  const session = {
    scripts: byId,
    take: () => (taken++ === 0 ? [] : coverage),
    source: () => 'generated code',
    functionUrl: () => undefined,
  } as unknown as InspectorSession;
  const sent: IngestMessage[] = [];
  const agent = new Agent(
    session,
    { url: 'http://127.0.0.1:1', token: 't', roots: [normalizeRoot(root)], debug: false },
    (m) => sent.push(m),
    'file:///lightpath/agent/dist/agent.js',
  );
  const req = { method: 'GET', url: '/api/x', headers: { 'x-lightpath-trace': 't_abc123def456' } };
  agent.onRequestStart(req);
  agent.onResponseFinish(req, { statusCode: 200 });
  return sent;
}

const scriptsSent = (sent: IngestMessage[]) =>
  sent
    .flatMap((m) => (m.type === 'scripts' ? m.scripts : []))
    .map((s) => ({ hash: s.hash, unmapped: s.unmapped }));
const sourcesSent = (sent: IngestMessage[]) => sent.flatMap((m) => (m.type === 'source' ? [m.hash] : []));

describe('Next.js build output (D-173, D-174)', () => {
  it('sends a .next chunk only when its map leads to the user files', () => {
    const sent = run([
      chunk('user', [url(root, 'app', 'api', 'route.ts')]),
      chunk('next-runtime', [url(root, 'node_modules', 'next', 'dist', 'server.js')]),
      chunk('elsewhere', [url(base, 'other', 'lib.ts')]),
      {
        url: url(root, '.next', 'dev', 'server', 'app', 'page.js'),
        hash: 'no-map',
        length: 10,
        sourceMapURL: '',
      },
    ]);
    expect(scriptsSent(sent)).toEqual([
      { hash: 'user', unmapped: undefined },
      { hash: 'elsewhere', unmapped: 'map-sources-outside-roots' },
    ]);
    // Generated code goes out only for the chunk that maps to the user's files.
    expect(sourcesSent(sent)).toEqual(['user']);
  });

  it('names a workspace script whose map is missing, and never sends its code', () => {
    const dist = join(root, 'dist');
    mkdirSync(dist, { recursive: true });
    const sent = run([
      { url: url(dist, 'server.js'), hash: 'lost', length: 10, sourceMapURL: 'server.js.map' },
    ]);
    expect(scriptsSent(sent)).toEqual([{ hash: 'lost', unmapped: 'no-source-map' }]);
    expect(sourcesSent(sent)).toEqual([]);
  });

  it('sends the script info again when the same code runs as a new script, but its source once', () => {
    const module = { url: 'webpack-internal:///(api-node)/./pages/api/x.ts', length: 10, sourceMapURL: '' };
    const sent = run([
      { ...module, hash: 'same' },
      { ...module, hash: 'same' },
    ]);
    expect(scriptsSent(sent)).toEqual([
      { hash: 'same', unmapped: undefined },
      { hash: 'same', unmapped: undefined },
    ]);
    expect(sent.flatMap((m) => (m.type === 'scripts' ? m.scripts.map((s) => s.scriptId) : []))).toEqual([
      '0',
      '1',
    ]);
    expect(sourcesSent(sent)).toEqual(['same']);
  });

  it('counts a request without a trace header as overlapping (D-179)', () => {
    const session = {
      scripts: new Map(),
      take: () => [],
      source: () => '',
      functionUrl: () => undefined,
    } as unknown as InspectorSession;
    const sent: IngestMessage[] = [];
    const agent = new Agent(
      session,
      { url: 'http://127.0.0.1:1', token: 't', roots: [normalizeRoot(root)], debug: false },
      (m) => sent.push(m),
      'file:///lightpath/agent/dist/agent.js',
    );
    const tagged = { method: 'POST', url: '/lab', headers: { 'x-lightpath-trace': 't_abc123def456' } };
    const plain = { method: 'GET', url: '/api/slow', headers: {} };
    agent.onRequestStart(tagged);
    agent.onRequestStart(plain);
    agent.onResponseFinish(plain, { statusCode: 200 });
    agent.onResponseFinish(tagged, { statusCode: 200 });
    const deltas = sent.flatMap((m) => (m.type === 'delta' && m.phase === 'action' ? [m] : []));
    expect(deltas.map((d) => [d.request?.path, d.overlapped, d.overlappedUntagged])).toEqual([
      ['/api/slow', ['t_abc123def456'], undefined],
      ['/lab', undefined, 1],
    ]);
  });

  it('keeps a workspace script with no map comment as it was', () => {
    const sent = run([{ url: url(root, 'server.js'), hash: 'plain', length: 10, sourceMapURL: '' }]);
    expect(scriptsSent(sent)).toEqual([{ hash: 'plain', unmapped: undefined }]);
    expect(sourcesSent(sent)).toEqual(['plain']);
  });
});
