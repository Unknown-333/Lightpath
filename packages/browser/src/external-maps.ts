/**
 * External source maps of page scripts (D-176): Turbopack serves every client chunk with a
 * `//# sourceMappingURL=<chunk>.js.map` next to it, where Vite inlines a `data:` URL.
 *
 * The URL comes from the page, so it's treated as untrusted:
 * - only `http:`/`https:` maps of `http:`/`https:` scripts, on the script's own origin, and only
 *   when that origin is one the collector serves the app from (never another host);
 * - no redirects, a time limit, at most MAX_MAP_BYTES, and it must parse as a version 3 map;
 * - Next.js's `/__nextjs_source-map` endpoint is never asked: it maps server files, and its
 *   scripts (`about://React/Server/...`) are stand-ins for server stack frames, not browser code.
 *
 * `sources` are made absolute against the map's own URL (and its `sourceRoot`), so the daemon
 * resolves them right when the map is not next to the script. The map goes out as a `data:` URL,
 * the only form the protocol carries (ScriptInfo.sourceMapURL). Any failure gives no map: the
 * daemon then drops the script instead of showing generated lines, and a map over the cap says so
 * (`unmapped`, D-174: the daemon names the script and shows none of its code).
 */

/**
 * Largest map fetched. Above the Node agent's 3 MiB because the collector hands maps to the daemon
 * in the same process (no ingest body limit), and Next 16.5.3's own dev-tools chunk has a 3.04 MiB
 * map (measured): under a 3 MiB cap it would show as `map-over-cap` in every trace it ran in.
 */
export const MAX_MAP_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 5000;
const WINDOWS_ABSOLUTE = /^[a-zA-Z]:[\\/]/;

export type FetchLike = (url: string, init: { redirect: 'error'; signal: AbortSignal }) => Promise<Response>;

/** The ScriptInfo fields for a script's map. Empty when it has none the collector may send. */
export interface MapAnswer {
  sourceMapURL?: string;
  unmapped?: 'map-over-cap';
}

/** The map's URL when the collector may fetch it, else undefined (see the rules above). */
export function externalMapUrl(
  scriptUrl: string,
  sourceMapURL: string,
  allowedOrigins: readonly string[],
): URL | undefined {
  if (!sourceMapURL || sourceMapURL.startsWith('data:')) return undefined;
  let script: URL;
  let map: URL;
  try {
    script = new URL(scriptUrl);
    map = new URL(sourceMapURL, script);
  } catch {
    return undefined;
  }
  const web = (u: URL) => u.protocol === 'http:' || u.protocol === 'https:';
  if (!web(script) || !web(map)) return undefined;
  if (map.origin !== script.origin || !allowedOrigins.includes(map.origin)) return undefined;
  if (map.pathname.includes('/__nextjs_source-map')) return undefined;
  map.hash = '';
  return map;
}

/**
 * One fetch per script (hash, URL and map URL), started when the script is parsed so a click's
 * delta does not wait for it. A reload parses the same scripts again and reuses the answer.
 */
export class ExternalMaps {
  readonly #origins: readonly string[];
  readonly #fetch: FetchLike;
  readonly #maps = new Map<string, Promise<MapAnswer>>();

  constructor(allowedOrigins: readonly string[], fetchImpl: FetchLike = fetch) {
    this.#origins = allowedOrigins;
    this.#fetch = fetchImpl;
  }

  /** The script's map: an inline `data:` URL as it is, an external one fetched and inlined. */
  get(script: { url: string; hash: string; sourceMapURL: string }): Promise<MapAnswer> {
    const { url: scriptUrl, sourceMapURL } = script;
    if (sourceMapURL.startsWith('data:')) return Promise.resolve({ sourceMapURL });
    if (!externalMapUrl(scriptUrl, sourceMapURL, this.#origins)) return Promise.resolve({});
    // The script's hash is part of the key: an edited file is served again under the same URL,
    // and its old map would put the counts on the wrong lines.
    const key = `${script.hash}\n${scriptUrl}\n${sourceMapURL}`;
    let map = this.#maps.get(key);
    if (!map) {
      map = fetchExternalMap(scriptUrl, sourceMapURL, this.#origins, this.#fetch);
      this.#maps.set(key, map);
    }
    return map;
  }
}

/** Fetches and checks a script's external map (see the rules above). Never throws. */
export async function fetchExternalMap(
  scriptUrl: string,
  sourceMapURL: string,
  allowedOrigins: readonly string[],
  fetchImpl: FetchLike = fetch,
): Promise<MapAnswer> {
  const url = externalMapUrl(scriptUrl, sourceMapURL, allowedOrigins);
  if (!url) return {};
  let text: string;
  try {
    const res = await fetchImpl(url.href, {
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return {};
    const body = await readCapped(res);
    if (body === undefined) return { unmapped: 'map-over-cap' };
    text = body;
  } catch {
    return {};
  }
  let map: unknown;
  try {
    // A map may start with `)]}'` to stop it being run as a script (source map spec).
    map = JSON.parse(text.startsWith(")]}'") ? text.slice(text.indexOf('\n') + 1) : text);
  } catch {
    return {};
  }
  const absolute = withAbsoluteSources(map, url);
  if (!absolute) return {};
  return {
    sourceMapURL: `data:application/json;base64,${Buffer.from(JSON.stringify(absolute)).toString('base64')}`,
  };
}

/** The body as text, or undefined once it passes MAX_MAP_BYTES (read no further than that). */
async function readCapped(res: Response): Promise<string | undefined> {
  if (Number(res.headers.get('content-length') ?? '0') > MAX_MAP_BYTES) {
    await res.body?.cancel().catch(() => {});
    return undefined;
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_MAP_BYTES) {
      await reader.cancel().catch(() => {});
      return undefined;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

interface RawMap {
  version?: unknown;
  sources?: unknown;
  sourceRoot?: unknown;
  sections?: unknown;
  [key: string]: unknown;
}

/** A version 3 map (or index map) with every `sources` entry absolute; undefined when not a map. */
function withAbsoluteSources(value: unknown, mapUrl: URL, depth = 0): RawMap | undefined {
  if (typeof value !== 'object' || value === null || depth > 4) return undefined;
  const map = { ...(value as RawMap) };
  if (map.version !== 3) return undefined;
  if (Array.isArray(map.sections)) {
    const sections: unknown[] = [];
    for (const s of map.sections as unknown[]) {
      if (typeof s !== 'object' || s === null) return undefined;
      // A section that points at another URL (`url` instead of `map`) is not followed.
      const inner = withAbsoluteSources((s as { map?: unknown }).map, mapUrl, depth + 1);
      if (!inner) return undefined;
      sections.push({ ...(s as object), map: inner });
    }
    map.sections = sections;
    return map;
  }
  if (!Array.isArray(map.sources)) return undefined;
  const root = typeof map.sourceRoot === 'string' && map.sourceRoot !== '' ? map.sourceRoot : undefined;
  const windowsRoot = root !== undefined && WINDOWS_ABSOLUTE.test(root);
  let base = mapUrl;
  if (root && !windowsRoot) {
    try {
      base = new URL(root.endsWith('/') ? root : `${root}/`, mapUrl);
    } catch {
      return undefined;
    }
  }
  map.sources = (map.sources as unknown[]).map((s) => {
    if (typeof s !== 'string') return s;
    // Windows paths stay as they are: the daemon turns them into file URLs (sourcemap.ts).
    if (WINDOWS_ABSOLUTE.test(s)) return s;
    if (windowsRoot) return `${root.replace(/[\\/]+$/, '')}\\${s.replace(/\//g, '\\')}`;
    try {
      return new URL(s, base).href;
    } catch {
      return s;
    }
  });
  delete map.sourceRoot;
  return map;
}
