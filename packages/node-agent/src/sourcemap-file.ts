import { readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Largest .map file the agent forwards. Base64 adds a third, so a map at this limit plus a large
 * script still fits one ingest request (MAX_BODY_BYTES in transport.ts).
 */
export const MAX_MAP_BYTES = 3 * 1024 * 1024;

const WINDOWS_ABSOLUTE = /^[a-zA-Z]:[\\/]/;

interface RawSourceMap {
  version?: unknown;
  sources?: unknown;
  sourceRoot?: unknown;
  [key: string]: unknown;
}

/**
 * Reads the external source map a script points at (`//# sourceMappingURL=app.js.map`) and returns
 * it as a `data:` URL, the only form the protocol carries (ScriptInfo.sourceMapURL).
 *
 * The URL comes from the app's own files, so it's treated as untrusted:
 * - only `file:` maps of `file:` scripts (never the network);
 * - only maps inside the workspace roots (`inWorkspace`), so a comment can't make the agent send
 *   some other file on the machine;
 * - at most MAX_MAP_BYTES, and it must parse as a version 3 source map.
 *
 * `sources` are made absolute against the map's own location (and its `sourceRoot`), so the daemon
 * resolves them correctly even when the map isn't next to the script, and webpack's are found on disk (D-172).
 * Returns `undefined` whenever any of that fails; the script is then shown as generated code.
 */
export function readExternalSourceMap(
  scriptUrl: string,
  sourceMapURL: string,
  inWorkspace: (fileUrl: string) => boolean,
): string | undefined {
  if (!sourceMapURL || sourceMapURL.startsWith('data:') || !scriptUrl.startsWith('file:')) return undefined;
  let mapUrl: URL;
  try {
    mapUrl = new URL(sourceMapURL, scriptUrl);
  } catch {
    return undefined;
  }
  if (mapUrl.protocol !== 'file:') return undefined;
  mapUrl.search = '';
  mapUrl.hash = '';
  if (!inWorkspace(mapUrl.href)) return undefined;

  let map: RawSourceMap;
  try {
    const path = fileURLToPath(mapUrl);
    if (statSync(path).size > MAX_MAP_BYTES) return undefined;
    map = JSON.parse(readFileSync(path, 'utf8')) as RawSourceMap;
  } catch {
    return undefined;
  }
  if (map.version !== 3 || !Array.isArray(map.sources)) return undefined;

  const root = typeof map.sourceRoot === 'string' && map.sourceRoot !== '' ? map.sourceRoot : undefined;
  const base = root ? toUrl(root.endsWith('/') || root.endsWith('\\') ? root : `${root}/`, mapUrl) : mapUrl;
  if (!base) return undefined;
  const absolute: unknown[] = map.sources.map((s: unknown) =>
    typeof s === 'string' ? (toUrl(s, base)?.href ?? s) : s,
  );
  map.sources = webpackSourcesToFiles(absolute, dirname(fileURLToPath(mapUrl)), inWorkspace);
  delete map.sourceRoot;
  return `data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}`;
}

/**
 * Resolves a path or URL against `base`. Windows paths like `C:\a\b.ts` become file URLs first.
 *
 * A Windows absolute path is rewritten to a `file:` URL by hand rather than with `pathToFileURL`,
 * because that function reads the HOST OS: on a non-Windows runner it treats `C:\a\b.ts` as a
 * relative POSIX name, resolving it against the CWD and percent-encoding the backslashes. The map
 * carries the app author's machine paths regardless of where the daemon runs, so the mapping must
 * not depend on the OS running the test or the agent (CI runs this on Linux and macOS too).
 */
function toUrl(value: string, base: URL): URL | undefined {
  try {
    if (WINDOWS_ABSOLUTE.test(value)) {
      const [drive, ...rest] = value.split(/[\\/]/);
      const path = rest.map((segment) => encodeURIComponent(segment)).join('/');
      return new URL(`file:///${drive}/${path}`);
    }
    return new URL(value, base);
  } catch {
    return undefined;
  }
}

/**
 * The module path in a webpack URL, `webpack://<name>/./src/a.ts?hash` or `webpack-internal:///./src/a.ts`,
 * or undefined for any other URL, a `node_modules` module or webpack's runtime. Same rule as
 * `webpackModulePath` in packages/core/src/resolve.ts (D-087); copied because the agent has no
 * runtime dependencies.
 */
export function webpackModule(url: string): string | undefined {
  const match = /^webpack(?:-internal)?:\/\/[^/]*\/(.*)$/.exec(url);
  if (!match) return undefined;
  const request = (match[1] ?? '').split('!').pop()?.split(/[?#]/)[0] ?? '';
  if (request === '' || /(^|[/\\])node_modules[/\\]/.test(request)) return undefined;
  if (/^(webpack\/|\(webpack\)|external )/.test(request)) return undefined;
  return request;
}

/**
 * D-172: webpack writes sources relative to its `context` folder, which the map doesn't name. Each
 * `webpack://` source with a relative module path becomes the file URL of the nearest folder, from
 * `startDir` up to the workspace root, that has that file. Sources no folder has are left as they
 * are. Returns `sources` itself when nothing changed.
 */
export function webpackSourcesToFiles(
  sources: unknown[],
  startDir: string,
  inWorkspace: (fileUrl: string) => boolean,
): unknown[] {
  let changed = false;
  const out = sources.map((s) => {
    const rel = typeof s === 'string' ? webpackModule(s) : undefined;
    if (rel === undefined || isAbsolute(rel) || WINDOWS_ABSOLUTE.test(rel)) return s;
    for (let dir = startDir; inWorkspace(pathToFileURL(dir).href); dir = dirname(dir)) {
      const file = join(dir, rel);
      if (inWorkspace(pathToFileURL(file).href) && isFile(file)) {
        changed = true;
        return pathToFileURL(file).href;
      }
      if (dirname(dir) === dir) break;
    }
    return s;
  });
  return changed ? out : sources;
}

function isFile(path: string): boolean {
  try {
    return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
  } catch {
    return false;
  }
}

/**
 * An inline `data:` map with its webpack sources found on disk from `startDir` (D-172), or the same
 * URL when it has none, nothing changed, or it can't be read.
 */
export function withWebpackFiles(
  dataUrl: string,
  startDir: string | undefined,
  inWorkspace: (fileUrl: string) => boolean,
): string {
  const comma = dataUrl.indexOf(',');
  if (startDir === undefined || comma < 0) return dataUrl;
  try {
    const body = dataUrl.slice(comma + 1);
    const json = dataUrl.slice(0, comma).endsWith(';base64')
      ? Buffer.from(body, 'base64').toString('utf8')
      : decodeURIComponent(body);
    if (!json.includes('webpack')) return dataUrl;
    const map = JSON.parse(json) as RawSourceMap;
    if (!Array.isArray(map.sources)) return dataUrl;
    const sources = webpackSourcesToFiles(map.sources, startDir, inWorkspace);
    if (sources === map.sources) return dataUrl;
    map.sources = sources;
    return `data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}`;
  } catch {
    return dataUrl;
  }
}
