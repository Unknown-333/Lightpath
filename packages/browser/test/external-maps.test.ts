import { readFileSync } from 'node:fs';
import { decodeDataUrlSourceMap, mapScript } from '@lightpath-dev/core';
import { describe, expect, it } from 'vitest';
import {
  ExternalMaps,
  externalMapUrl,
  type FetchLike,
  fetchExternalMap,
  MAX_MAP_BYTES,
} from '../src/external-maps.js';

const APP = 'http://localhost:3000';
const CHUNK = `${APP}/_next/static/chunks/_1atjfh4i154zl._.js`;
const map = (extra: object = {}) => ({
  version: 3,
  sources: ['a.ts'],
  names: [],
  mappings: 'AAAA',
  ...extra,
});

/** A fetch that answers every URL with `body`, and records what it was asked. */
function fakeFetch(body: BodyInit, init: ResponseInit = {}) {
  const calls: { url: string; redirect: string }[] = [];
  const fetchImpl: FetchLike = async (url, opts) => {
    calls.push({ url, redirect: opts.redirect });
    return new Response(body, init);
  };
  return { fetchImpl, calls };
}

const decode = (url: string | undefined) => (url ? decodeDataUrlSourceMap(url) : undefined);

describe('externalMapUrl', () => {
  it.each([
    [CHUNK, '_1atjfh4i154zl._.js.map', `${APP}/_next/static/chunks/_1atjfh4i154zl._.js.map`],
    [CHUNK, '/maps/a.js.map#x', `${APP}/maps/a.js.map`],
    [`${APP}/docs/_next/static/chunks/a.js`, 'a.js.map', `${APP}/docs/_next/static/chunks/a.js.map`], // basePath
  ])('%s + %s → %s', (script, ref, expected) => {
    expect(externalMapUrl(script, ref, [APP])?.href).toBe(expected);
  });

  it.each([
    ['another origin', CHUNK, 'http://evil.example/a.js.map'],
    ['protocol-relative to another host', CHUNK, '//evil.example/a.js.map'],
    ['another port', CHUNK, 'http://localhost:3001/a.js.map'],
    ['a file: map', CHUNK, 'file:///C:/Windows/win.ini'],
    ['a file: script', 'file:///C:/app/a.js', 'a.js.map'],
    ['an origin the app is not served from', 'http://localhost:4000/a.js', 'a.js.map'],
    ['Next.js server map endpoint', 'about://React/Server/x.js?0', `${APP}/__nextjs_source-map?filename=x`],
    ['Next.js server map endpoint on the app origin', CHUNK, '/__nextjs_source-map?filename=C%3A%5Ca.js'],
    ['an inline map', CHUNK, 'data:application/json;base64,e30='],
    ['no map', CHUNK, ''],
    ['a bad URL', 'not a url', 'a.js.map'],
  ])('refuses %s', (_why, script, ref) => {
    expect(externalMapUrl(script, ref, [APP])).toBeUndefined();
  });
});

describe('fetchExternalMap', () => {
  it('inlines the map with sources made absolute against the map URL, and refuses redirects', async () => {
    const { fetchImpl, calls } = fakeFetch(JSON.stringify(map({ sources: ['../../../app/page.tsx'] })));
    const answer = await fetchExternalMap(CHUNK, 'x.js.map', [APP], fetchImpl);
    expect(calls).toEqual([{ url: `${APP}/_next/static/chunks/x.js.map`, redirect: 'error' }]);
    expect(decode(answer.sourceMapURL)).toMatchObject({ sources: [`${APP}/app/page.tsx`] });
  });

  it('applies sourceRoot, keeps file: URLs and Windows paths, and drops sourceRoot', async () => {
    const body = map({ sourceRoot: '/src/', sources: ['a.ts', 'file:///C:/app/b.ts', 'C:\\app\\c.ts'] });
    const answer = await fetchExternalMap(
      CHUNK,
      'x.js.map',
      [APP],
      fakeFetch(JSON.stringify(body)).fetchImpl,
    );
    const out = decode(answer.sourceMapURL) as { sources: string[]; sourceRoot?: string };
    expect(out.sources).toEqual([`${APP}/src/a.ts`, 'file:///C:/app/b.ts', 'C:\\app\\c.ts']);
    expect(out.sourceRoot).toBeUndefined();
  });

  it('makes the sources of every section absolute (Turbopack index maps)', async () => {
    const body = {
      version: 3,
      sources: [],
      sections: [
        { offset: { line: 0, column: 0 }, map: map({ sources: ['file:///C:/app/a.tsx'] }) },
        { offset: { line: 9, column: 0 }, map: map({ sources: ['b.ts'] }) },
      ],
    };
    const answer = await fetchExternalMap(
      CHUNK,
      'x.js.map',
      [APP],
      fakeFetch(JSON.stringify(body)).fetchImpl,
    );
    const out = decode(answer.sourceMapURL) as { sections: { map: { sources: string[] } }[] };
    expect(out.sections.map((s) => s.map.sources)).toEqual([
      ['file:///C:/app/a.tsx'],
      [`${APP}/_next/static/chunks/b.ts`],
    ]);
  });

  it("accepts the )]}' prefix", async () => {
    const answer = await fetchExternalMap(
      CHUNK,
      'x.js.map',
      [APP],
      fakeFetch(`)]}'\n${JSON.stringify(map())}`).fetchImpl,
    );
    expect(answer.sourceMapURL).toMatch(/^data:application\/json;base64,/);
  });

  it('says map-over-cap for a map over the cap, by header or by its body', async () => {
    const big = new Uint8Array(MAX_MAP_BYTES + 1).fill(32);
    expect(await fetchExternalMap(CHUNK, 'x.js.map', [APP], fakeFetch(big).fetchImpl)).toEqual({
      sourceMapProblem: 'map-over-cap',
    });
    const declared = fakeFetch('{}', { headers: { 'content-length': String(MAX_MAP_BYTES + 1) } });
    expect(await fetchExternalMap(CHUNK, 'x.js.map', [APP], declared.fetchImpl)).toEqual({
      sourceMapProblem: 'map-over-cap',
    });
  });

  it.each([
    ['a 404', fakeFetch('nope', { status: 404 }).fetchImpl],
    ['not JSON', fakeFetch('<html>').fetchImpl],
    ['version 2', fakeFetch(JSON.stringify(map({ version: 2 }))).fetchImpl],
    ['no sources', fakeFetch(JSON.stringify({ version: 3, mappings: '' })).fetchImpl],
    [
      'a section with a url',
      fakeFetch(JSON.stringify({ version: 3, sections: [{ offset: {}, url: 'b.map' }] })).fetchImpl,
    ],
    [
      'a fetch that fails',
      (async () => {
        throw new TypeError('redirect');
      }) as FetchLike,
    ],
  ])('gives no map for %s', async (_why, fetchImpl) => {
    expect(await fetchExternalMap(CHUNK, 'x.js.map', [APP], fetchImpl)).toEqual({});
  });

  it('never fetches a refused URL', async () => {
    const { fetchImpl, calls } = fakeFetch(JSON.stringify(map()));
    expect(await fetchExternalMap(CHUNK, 'http://evil.example/x.map', [APP], fetchImpl)).toEqual({});
    expect(calls).toEqual([]);
  });
});

describe('ExternalMaps', () => {
  it('fetches once per script hash, and again when the script changed', async () => {
    const { fetchImpl, calls } = fakeFetch(JSON.stringify(map()));
    const maps = new ExternalMaps([APP], fetchImpl);
    const script = { url: CHUNK, hash: 'h1', sourceMapURL: 'x.js.map' };
    await maps.get(script);
    await maps.get({ ...script }); // a reload: same file, new script id
    expect(calls).toHaveLength(1);
    await maps.get({ ...script, hash: 'h2' }); // the file was edited
    expect(calls).toHaveLength(2);
  });

  it('passes inline maps through and fetches nothing for refused ones', async () => {
    const { fetchImpl, calls } = fakeFetch(JSON.stringify(map()));
    const maps = new ExternalMaps([APP], fetchImpl);
    const inline = 'data:application/json;base64,e30=';
    expect(await maps.get({ url: CHUNK, hash: 'h', sourceMapURL: inline })).toEqual({ sourceMapURL: inline });
    expect(
      await maps.get({
        url: 'about://React/Server/x?0',
        hash: 'h',
        sourceMapURL: `${APP}/__nextjs_source-map`,
      }),
    ).toEqual({});
    expect(calls).toEqual([]);
  });
});

describe('a Turbopack chunk from next dev, through the collector path', () => {
  // Captured by packages/core/scripts/capture-nextjs.mjs (see packages/core/test/nextjs.test.ts).
  const fixture = JSON.parse(
    readFileSync(new URL('../../core/test/fixtures/nextjs-turbopack.json', import.meta.url), 'utf8'),
  );
  const chunk = fixture.scripts[0];

  it('fetches the external index map and maps the click to Counter.tsx and price.ts', async () => {
    const answer = await fetchExternalMap(
      chunk.url,
      chunk.sourceMapURL,
      [fixture.origin],
      fakeFetch(JSON.stringify(chunk.sourceMap)).fetchImpl,
    );
    const sourceMap = decode(answer.sourceMapURL);
    expect(sourceMap).toBeDefined();
    const r = mapScript(
      { coverage: chunk.coverage, source: chunk.source, ...(sourceMap ? { sourceMap } : {}) },
      { workspaceRoots: [fixture.root], devServers: [{ origin: fixture.origin, root: fixture.root }] },
    );
    expect([...r.files.keys()].sort()).toEqual(['app/components/Counter.tsx', 'lib/price.ts']);
    expect(r.files.get('app/components/Counter.tsx')?.get(10)).toBe(0); // the early return did not run
    expect(r.files.get('app/components/Counter.tsx')?.get(13)).toBe(1);
    expect(r.unmapped).toEqual([]);
  });
});
