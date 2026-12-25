import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import {
  MAX_MAP_BYTES,
  mapSources,
  readExternalSourceMap,
  webpackModule,
  webpackSourcesToFiles,
  withWebpackFiles,
} from '../src/sourcemap-file.js';

const base = mkdtempSync(join(tmpdir(), 'lightpath-map-'));
const workspace = join(base, 'app');
const outside = join(base, 'elsewhere');
mkdirSync(join(workspace, 'dist', 'maps'), { recursive: true });
mkdirSync(outside, { recursive: true });
afterAll(() => rmSync(base, { recursive: true, force: true }));

const url = (...parts: string[]) => pathToFileURL(join(...parts)).href;
const workspaceUrl = url(workspace);
const inWorkspace = (u: string) => u.toLowerCase().startsWith(`${workspaceUrl.toLowerCase()}/`);
const script = url(workspace, 'dist', 'a.js');
const map = (sources: string[], extra: object = {}) =>
  JSON.stringify({ version: 3, sources, names: [], mappings: 'AAAA', ...extra });
const decode = (dataUrl: unknown) =>
  typeof dataUrl === 'string' &&
  JSON.parse(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64').toString('utf8'));

describe('readExternalSourceMap', () => {
  it('reads a map next to the script and makes its sources absolute', () => {
    writeFileSync(join(workspace, 'dist', 'a.js.map'), map(['../src/a.ts']));
    const result = readExternalSourceMap(script, 'a.js.map', inWorkspace);
    expect(typeof result === 'string' && result.startsWith('data:application/json;base64,')).toBe(true);
    expect(decode(result)).toMatchObject({ version: 3, sources: [url(workspace, 'src', 'a.ts')] });
  });

  it('resolves sources against the map location and its sourceRoot', () => {
    writeFileSync(join(workspace, 'dist', 'maps', 'b.js.map'), map(['b.ts'], { sourceRoot: '../../src' }));
    const result = decode(readExternalSourceMap(script, 'maps/b.js.map?v=3', inWorkspace));
    expect(result.sources).toEqual([url(workspace, 'src', 'b.ts')]);
    expect(result.sourceRoot).toBeUndefined();
  });

  it('turns Windows absolute sources into file URLs', () => {
    writeFileSync(join(workspace, 'dist', 'c.js.map'), map(['C:\\repo\\src\\c.ts']));
    expect(decode(readExternalSourceMap(script, 'c.js.map', inWorkspace)).sources).toEqual([
      'file:///C:/repo/src/c.ts',
    ]);
  });

  it.each([
    ['an inline map (already handled by V8)', 'data:application/json;base64,e30='],
    ['no map', ''],
    ['a network map', 'https://example.com/a.js.map'],
    ['a map outside the workspace', url(outside, 'secret.js.map')],
    ['a relative path that climbs out of the workspace', '../../elsewhere/secret.js.map'],
  ])('refuses %s', (_label, sourceMapURL) => {
    writeFileSync(join(outside, 'secret.js.map'), map(['secret.ts']));
    expect(readExternalSourceMap(script, sourceMapURL, inWorkspace)).toBeUndefined();
  });

  // D-174: the script's own lines are generated code, so it is named instead of shown.
  it('says no-source-map for a missing workspace map and for files that are not version 3 maps', () => {
    writeFileSync(join(workspace, 'dist', 'bad.js.map'), '{"not": "a map"}');
    writeFileSync(join(workspace, 'dist', 'broken.js.map'), '{');
    for (const name of ['missing.js.map', 'bad.js.map', 'broken.js.map'])
      expect(readExternalSourceMap(script, name, inWorkspace)).toEqual({ unmapped: 'no-source-map' });
  });

  it(`says map-over-cap for maps larger than ${MAX_MAP_BYTES} bytes`, () => {
    writeFileSync(join(workspace, 'dist', 'huge.js.map'), map(['a.ts'], { pad: 'x'.repeat(MAX_MAP_BYTES) }));
    expect(readExternalSourceMap(script, 'huge.js.map', inWorkspace)).toEqual({ unmapped: 'map-over-cap' });
  });

  // D-173: Turbopack writes index maps, `sources: []` with one map per section.
  it('makes the sources of every section absolute, and lists them', () => {
    const sectioned = {
      version: 3,
      sources: [],
      sections: [
        { offset: { line: 3, column: 0 }, map: JSON.parse(map(['../src/a.ts'])) },
        { offset: { line: 9, column: 0 }, map: JSON.parse(map(['b.ts'], { sourceRoot: '../src' })) },
      ],
    };
    writeFileSync(join(workspace, 'dist', 'sections.js.map'), JSON.stringify(sectioned));
    const result = readExternalSourceMap(script, 'sections.js.map', inWorkspace);
    expect(typeof result).toBe('string');
    const decoded = decode(result as string);
    expect(decoded.sections.map((s: { map: { sources: string[] } }) => s.map.sources)).toEqual([
      [url(workspace, 'src', 'a.ts')],
      [url(workspace, 'src', 'b.ts')],
    ]);
    expect(decoded.sections[1].map.sourceRoot).toBeUndefined();
    expect(mapSources(result as string)).toEqual([
      url(workspace, 'src', 'a.ts'),
      url(workspace, 'src', 'b.ts'),
    ]);
    expect(mapSources('data:application/json;base64,e30')).toEqual([]);
    expect(mapSources('not a data url')).toBeUndefined();
  });

  it('ignores scripts that are not files', () => {
    expect(readExternalSourceMap('node:internal/x', 'x.js.map', inWorkspace)).toBeUndefined();
    expect(readExternalSourceMap('http://localhost:5173/a.js', 'a.js.map', inWorkspace)).toBeUndefined();
  });
});

// D-172: webpack's sources are relative to its `context`, which the map doesn't name.
describe('webpack sources', () => {
  // The app lives in app/api (webpack's context); Lightpath runs in app (the workspace root).
  const api = join(workspace, 'api');
  mkdirSync(join(api, 'src'), { recursive: true });
  mkdirSync(join(api, 'dist', 'webpack'), { recursive: true });
  writeFileSync(join(api, 'src', 'server.ts'), '');
  writeFileSync(join(workspace, 'top.ts'), '');
  writeFileSync(join(base, 'outside.ts'), '');
  const inRoot = (u: string) => u.toLowerCase() === workspaceUrl.toLowerCase() || inWorkspace(u);
  const bundle = url(api, 'dist', 'webpack', 'server.cjs');
  const sources = [
    'webpack://api/./src/server.ts',
    'webpack://api/./top.ts',
    'webpack://api/./src/missing.ts',
    'webpack://api/./node_modules/fastify/fastify.js',
    'webpack://api/webpack/runtime/define property getters',
    'webpack://api/../../outside.ts',
  ];
  const expected = [
    url(api, 'src', 'server.ts'),
    url(workspace, 'top.ts'),
    'webpack://api/src/missing.ts',
    'webpack://api/node_modules/fastify/fastify.js',
    'webpack://api/webpack/runtime/define%20property%20getters',
    'webpack://api/outside.ts',
  ];

  it('finds each source in the nearest folder from the .map up to the workspace root', () => {
    writeFileSync(join(api, 'dist', 'webpack', 'server.cjs.map'), map(sources));
    const result = decode(readExternalSourceMap(bundle, 'server.cjs.map', inRoot));
    expect(result.sources).toEqual(expected);
  });

  it('does the same for inline maps, and keeps a map with no webpack source as it is', () => {
    const inline = `data:application/json;base64,${Buffer.from(map(sources)).toString('base64')}`;
    const result = decode(withWebpackFiles(inline, join(api, 'dist', 'webpack'), inRoot));
    expect(result.sources.slice(0, 2)).toEqual(expected.slice(0, 2));
    expect(result.sources[3]).toBe(sources[3]);
    const plain = `data:application/json;base64,${Buffer.from(map(['../src/a.ts'])).toString('base64')}`;
    expect(withWebpackFiles(plain, api, inRoot)).toBe(plain);
    expect(withWebpackFiles(inline, undefined, inRoot)).toBe(inline);
    expect(withWebpackFiles('data:application/json;base64,e30', api, inRoot)).toBe(
      'data:application/json;base64,e30',
    );
  });

  it('never looks above the workspace root', () => {
    expect(webpackSourcesToFiles(['webpack://api/./outside.ts'], api, inRoot)).toEqual([
      'webpack://api/./outside.ts',
    ]);
  });

  it.each([
    ['webpack://api/./src/a.ts?4f2a', './src/a.ts'],
    ['webpack-internal:///./src/a.ts', './src/a.ts'],
    ['webpack://api/css-loader!./src/a.css', './src/a.css'],
    ['webpack://api/./node_modules/x/a.js', undefined],
    ['webpack://api/webpack/bootstrap', undefined],
    ['file:///repo/src/a.ts', undefined],
  ])('reads the module path of %s', (input, path) => {
    expect(webpackModule(input)).toBe(path);
  });
});
