import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  IngestMessage,
  RequestInfo,
  ScriptCoverage,
  ScriptInfo,
  SharedWork,
  UnmappedReason,
} from '@lightpath-dev/protocol';
import type { AgentConfig } from './config.js';
import { normalizeRoot } from './config.js';
import type { InspectorSession } from './inspector.js';
import { mapSources, readExternalSourceMap, webpackModule, withWebpackFiles } from './sourcemap-file.js';

const TRACE_HEADER = 'x-lightpath-trace';
const TRACE_ID = /^t_[a-z0-9]{12}$/;
/** Distinct timer callbacks kept per request (D-167); more are counted without a lookup. */
const MAX_CALLBACKS = 20;
const OTHER = Symbol('other callbacks');

interface InFlight {
  traceId: string | undefined;
  startedAt: number;
  request: RequestInfo;
  overlapped: Set<string>;
  /** D-179: requests with no trace header that ended while this one ran; their lines are in its read. */
  untagged?: number;
  /** D-167: every async id below this one was made before the request started. */
  watermark: number;
  /** Timer callbacks made before the request that ran inside it, by function. */
  timers?: Map<unknown, number>;
}

/** Minimal shape of the objects published on the http.server.* diagnostics channels. */
export interface ServerRequestLike {
  method?: string | undefined;
  url?: string | undefined;
  headers: Record<string, string | string[] | undefined>;
}
export interface ServerResponseLike {
  statusCode: number;
}

/**
 * Turns HTTP request boundaries into coverage deltas (docs/ARCHITECTURE.md section 5.2).
 * All methods are synchronous apart from the transport, and none of them may throw into the app.
 */
export class Agent {
  readonly #inFlight = new Map<ServerRequestLike, InFlight>();
  /** Script ids already handled, sent or not. */
  readonly #sentIds = new Set<string>();
  /** By hash: the script info sent for that code, or undefined when it was not sent. */
  readonly #sentInfo = new Map<string, Omit<ScriptInfo, 'scriptId'> | undefined>();
  readonly #session: InspectorSession;
  readonly #config: AgentConfig;
  readonly #send: (m: IngestMessage) => void;
  readonly #ownUrlPrefix: string;
  readonly #watermark: () => number;
  readonly #nodeOwn = new WeakMap<object, boolean>();
  /** Folder of the script Node was started with: where webpack's `eval` modules look for files (D-172). */
  readonly #entryDir = process.argv[1] ? dirname(resolve(process.argv[1])) : undefined;

  constructor(
    session: InspectorSession,
    config: AgentConfig,
    send: (m: IngestMessage) => void,
    ownUrl: string,
    /** A fresh async id (D-167); the default 0 turns timer counting off. */
    watermark: () => number = () => 0,
  ) {
    this.#session = session;
    this.#config = config;
    this.#send = send;
    this.#watermark = watermark;
    // Everything under the agent's own dist directory is excluded from deltas.
    this.#ownUrlPrefix = ownUrl.slice(0, ownUrl.lastIndexOf('/') + 1);
  }

  /**
   * The trace an uncaught error belongs to (D-121): only when exactly one tagged request is in
   * flight. With none or several, it can't be told apart, so it is dropped.
   */
  soleTraceId(): string | undefined {
    const tagged = [...this.#inFlight.values()].filter((e) => e.traceId);
    return tagged.length === 1 ? tagged[0]?.traceId : undefined;
  }

  onRequestStart(req: ServerRequestLike): void {
    if (this.#inFlight.size === 0) this.#emit('background', this.#session.take(), Date.now());
    const now = Date.now();
    const header = req.headers[TRACE_HEADER];
    const traceId = typeof header === 'string' && TRACE_ID.test(header) ? header : undefined;
    const entry: InFlight = {
      traceId,
      startedAt: now,
      request: { method: req.method ?? 'GET', path: (req.url ?? '/').split('?')[0] ?? '/' },
      overlapped: new Set(),
      watermark: this.#watermark(),
    };
    for (const other of this.#inFlight.values()) {
      if (other.traceId) entry.overlapped.add(other.traceId);
      if (traceId) other.overlapped.add(traceId);
    }
    this.#inFlight.set(req, entry);
  }

  onResponseFinish(req: ServerRequestLike, res: ServerResponseLike): void {
    const entry = this.#inFlight.get(req);
    if (!entry) return;
    this.#inFlight.delete(req);
    // D-179 (R2): a request with no trace header (next dev's HMR files, a poll) that ends while a
    // traced one runs takes no coverage: a read here would move the traced request's lines so far,
    // such as the code before its first await, into this one, and the traced request would show
    // them as not run. They stay for the traced request's own read, which says it overlapped.
    if (!entry.traceId) {
      const traced = [...this.#inFlight.values()].filter((e) => e.traceId);
      if (traced.length > 0) {
        for (const e of traced) e.untagged = (e.untagged ?? 0) + 1;
        return;
      }
    }
    const coverage = this.#session.take();
    entry.request.status = res.statusCode;
    this.#emit('action', coverage, entry.startedAt, entry);
  }

  /** True while a request is in flight; the async hook does nothing otherwise. */
  get busy(): boolean {
    return this.#inFlight.size > 0;
  }

  /**
   * D-167: a Timeout or Immediate callback is about to run. It counts for each request in flight
   * that started after the timer was made (its async id is below the request's watermark), so a
   * timer the request made itself never counts.
   */
  onTimer(asyncId: number, callback: unknown): void {
    for (const entry of this.#inFlight.values()) {
      if (asyncId >= entry.watermark) continue;
      entry.timers ??= new Map();
      const key = entry.timers.has(callback) || entry.timers.size < MAX_CALLBACKS ? callback : OTHER;
      entry.timers.set(key, (entry.timers.get(key) ?? 0) + 1);
    }
  }

  /** The request's other timer callbacks, without Node's or the agent's own (no workspace lines). */
  #shared(entry: InFlight): SharedWork | undefined {
    let timers = 0;
    for (const [callback, n] of entry.timers ?? []) if (!this.#isNodeOwn(callback)) timers += n;
    return timers > 0 ? { timers } : undefined;
  }

  /**
   * A function defined in Node's own code, like the http Date header cache, or in the agent's.
   * `node:timers/promises`
   * resumes the caller's code, so it is not Node's own here; neither is a function V8 can't place.
   */
  #isNodeOwn(callback: unknown): boolean {
    if (typeof callback !== 'function') return false;
    let own = this.#nodeOwn.get(callback);
    if (own === undefined) {
      let url: string | undefined;
      try {
        url = this.#session.functionUrl(callback);
      } catch {
        url = undefined;
      }
      // The agent's own timers (the transport's batching) are left out the same way.
      own =
        url !== undefined &&
        ((url.startsWith('node:') && !url.startsWith('node:timers/promises')) ||
          url.startsWith(this.#ownUrlPrefix));
      this.#nodeOwn.set(callback, own);
    }
    return own;
  }

  #emit(phase: 'background' | 'action', raw: ScriptCoverage[], startedAt: number, entry?: InFlight): void {
    const coverage = raw.filter((s) => this.#keep(s.url));
    if (coverage.length === 0 && phase === 'background') return;
    this.#pushSources(coverage);
    const overlapped = entry && entry.overlapped.size > 0 ? [...entry.overlapped] : undefined;
    // D-179: workspace scripts V8 first parsed during this request (a route compiled, a module
    // loaded on first use). Their top-level code ran inside the request, so it is in its lines.
    const loaded = entry
      ? coverage
          .filter((s) => {
            const script = this.#session.scripts.get(s.scriptId);
            const info = script && this.#sentInfo.get(script.hash);
            return (
              script !== undefined && script.parsedAt >= startedAt && info !== undefined && !info.unmapped
            );
          })
          .map((s) => s.scriptId)
      : [];
    const shared = entry ? this.#shared(entry) : undefined;
    this.#send({
      type: 'delta',
      phase,
      startedAt,
      endedAt: Date.now(),
      coverage,
      ...(entry?.traceId ? { traceId: entry.traceId } : {}),
      ...(entry ? { request: entry.request } : {}),
      ...(overlapped ? { overlapped } : {}),
      ...(entry?.untagged ? { overlappedUntagged: entry.untagged } : {}),
      ...(shared ? { shared } : {}),
      ...(loaded.length ? { loaded } : {}),
    });
  }

  /** Drops Node internals, dependencies, and the agent itself before anything leaves the process. */
  #keep(url: string): boolean {
    if (!url || url.startsWith('node:') || url.startsWith(this.#ownUrlPrefix)) return false;
    return !/[\\/]node_modules[\\/]/.test(url);
  }

  /** Sends script info and source the first time a workspace script shows up (ADR 0006). */
  #pushSources(coverage: ScriptCoverage[]): void {
    for (const { scriptId } of coverage) {
      if (this.#sentIds.has(scriptId)) continue;
      const script = this.#session.scripts.get(scriptId);
      if (!script) continue;
      this.#sentIds.add(scriptId);
      // D-173: the same code run again as a new script (Next re-runs a route's webpack modules
      // on later requests) needs only its script info; the daemon keeps sources by hash.
      if (this.#sentInfo.has(script.hash)) {
        const known = this.#sentInfo.get(script.hash);
        if (known) this.#send({ type: 'scripts', scripts: [{ ...known, scriptId }] });
        continue;
      }
      // A module webpack's `eval` devtools ran is the bundle's own code (D-172); #keep already
      // dropped `node_modules` ones.
      const evalModule = webpackModule(script.url) !== undefined;
      if (!evalModule && !this.#inWorkspace(script.url)) continue;
      this.#sentInfo.set(script.hash, undefined);
      const inWorkspace = (u: string) => this.#inWorkspace(u);
      const map = script.sourceMapURL.startsWith('data:')
        ? withWebpackFiles(
            script.sourceMapURL,
            evalModule ? this.#entryDir : folderOf(script.url),
            inWorkspace,
          )
        : readExternalSourceMap(script.url, script.sourceMapURL, inWorkspace);
      const sourceMapURL = typeof map === 'string' ? map : undefined;
      // D-174: a script whose lines can't be mapped is named; its generated code is never sent.
      let unmapped: UnmappedReason | undefined = typeof map === 'object' ? map.unmapped : undefined;
      if (!unmapped && this.#generated(script.url)) {
        // D-173: build output (Next's `.next/`) counts only through a map back to the user's
        // files. The framework's own runtime and bundled packages are left out, like node_modules.
        const kind = this.#mapKind(script.url, sourceMapURL);
        if (kind === 'none') continue;
        if (kind === 'outside') unmapped = 'map-sources-outside-roots';
      }
      const base = { url: script.url, hash: script.hash, length: script.length };
      if (unmapped) {
        this.#sentInfo.set(script.hash, { ...base, unmapped });
        this.#send({ type: 'scripts', scripts: [{ ...base, scriptId, unmapped }] });
        continue;
      }
      let source: string;
      try {
        source = this.#session.source(scriptId);
      } catch {
        continue;
      }
      // Inline maps as V8 reported them (webpack sources found on disk, D-172); external .map
      // files read once, as data: URLs.
      const info = { ...base, ...(sourceMapURL ? { sourceMapURL } : {}) };
      this.#sentInfo.set(script.hash, info);
      this.#send({ type: 'scripts', scripts: [{ ...info, scriptId }] });
      this.#send({ type: 'source', scriptId, hash: script.hash, url: script.url, source });
    }
  }

  #inWorkspace(url: string): boolean {
    const p = normalizedPath(url);
    return p !== undefined && this.#config.roots.some((root) => p === root || p.startsWith(`${root}/`));
  }

  /** D-173: a file in a root's `.next/` folder, Next's build output. */
  #generated(url: string): boolean {
    const p = normalizedPath(url);
    return p !== undefined && this.#config.roots.some((root) => p.startsWith(`${root}/.next/`));
  }

  /**
   * What a build-output script's map points at (D-173): `user` when a source is a workspace file
   * outside build output and `node_modules`; else `outside` when a source is some other file; else
   * `none` (no map, or only the framework's runtime and packages).
   */
  #mapKind(scriptUrl: string, sourceMapURL: string | undefined): 'user' | 'outside' | 'none' {
    const sources = sourceMapURL ? mapSources(sourceMapURL) : undefined;
    let outside = false;
    for (const s of sources ?? []) {
      // Only files count: webpack:// and turbopack:// runtime entries are the bundler's own code.
      const url = sourceUrl(s, scriptUrl);
      if (!url || /[\\/]node_modules[\\/]/.test(url)) continue;
      if (!this.#inWorkspace(url)) outside = true;
      else if (!this.#generated(url)) return 'user';
    }
    return outside ? 'outside' : 'none';
  }
}

/** The folder of a `file:` script, or undefined when the URL isn't a local path. */
function normalizedPath(url: string): string | undefined {
  if (!url.startsWith('file://')) return undefined;
  let path = decodeURIComponent(url.slice('file://'.length));
  if (/^\/[a-zA-Z]:/.test(path)) path = path.slice(1);
  return normalizeRoot(path);
}

/**
 * A map source as a `file:` URL: Windows (`C:\a.ts`, webpack writes these) and POSIX absolute
 * paths, `file:` URLs, and paths relative to the script. Anything else (`webpack://`,
 * `turbopack://`) gives undefined.
 */
function sourceUrl(source: string, scriptUrl: string): string | undefined {
  if (/^[a-zA-Z]:[\\/]/.test(source)) return `file:///${source.replace(/\\/g, '/')}`;
  if (source.startsWith('/')) return `file://${source}`;
  try {
    const url = new URL(source, scriptUrl);
    return url.protocol === 'file:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function folderOf(fileUrl: string): string | undefined {
  try {
    return dirname(fileURLToPath(fileUrl));
  } catch {
    return undefined;
  }
}
