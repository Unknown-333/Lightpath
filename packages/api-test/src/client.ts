import { randomBytes } from 'node:crypto';
import { TRACE_HEADER, type Trace } from '@lightpath-dev/protocol';
import { type RequestRecord, report, requestText, type TestLike, testText } from './report.js';

/** Longest wait after the response for its backend trace, as run_request (D-125). */
export const TRACE_WAIT_MS = 1500;

/** Where a request's trace comes from: the daemon's client feed. */
export interface TraceSource {
  /** Starts listening for one trace id; call before the request is sent. */
  listen(id: string): { wait(ms: number): Promise<Trace | undefined>; off(): void };
}

/** What a client needs from its app. */
export interface ClientApp {
  url: string;
  /** Undefined: requests go straight to the app, with no header and no queue. */
  source: TraceSource | undefined;
  /** Why requests aren't traced, said once per test; undefined when traced or turned off. */
  note: string | undefined;
  traceDir: string | undefined;
  traceWaitMs: number;
}

/** `fetch`'s options, plus `json`: sent as JSON with `content-type: application/json`. */
export interface RequestOptions extends RequestInit {
  json?: unknown;
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs `fn` after every earlier call has finished, across all clients in this process (D-180): one
 * request in flight at a time, so no trace is `overlapped` by another of this process's requests.
 */
export function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

/** `t_` + 12 random base36 characters, the TraceId format (packages/protocol/src/model.ts). */
export function newTraceId(): string {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  let id = 't_';
  for (const b of randomBytes(12)) id += alphabet[b % 36];
  return id;
}

/** Statuses whose response can't have a body (the Fetch standard's null body status). */
const NULL_BODY = new Set([101, 103, 204, 205, 304]);

/**
 * A client bound to one test. Each request waits for the ones before it, carries a fresh trace id,
 * and after the response waits for its trace, which goes to the test's output (D-180).
 */
export class ApiClient {
  readonly #app: ClientApp;
  readonly #test: TestLike;
  readonly #records: RequestRecord[] = [];
  #noted = false;

  constructor(app: ClientApp, test: TestLike) {
    this.#app = app;
    this.#test = test;
  }

  /** The requests this test sent, each with its trace when one came back. */
  get requests(): readonly RequestRecord[] {
    return this.#records;
  }

  /** The traces that came back, in the order the requests were sent. */
  get traces(): Trace[] {
    return this.#records.flatMap((r) => (r.trace ? [r.trace] : []));
  }

  /** The test's whole text: what goes into `traceDir`. */
  text(): string {
    return testText(this.#records);
  }

  get(path: string, options?: RequestOptions) {
    return this.fetch(path, { ...options, method: 'GET' });
  }
  post(path: string, options?: RequestOptions) {
    return this.fetch(path, { ...options, method: 'POST' });
  }
  put(path: string, options?: RequestOptions) {
    return this.fetch(path, { ...options, method: 'PUT' });
  }
  patch(path: string, options?: RequestOptions) {
    return this.fetch(path, { ...options, method: 'PATCH' });
  }
  delete(path: string, options?: RequestOptions) {
    return this.fetch(path, { ...options, method: 'DELETE' });
  }

  /**
   * `fetch`, with `input` resolved against the app's URL. Redirects are not followed unless
   * `redirect` says so (as supertest), so one request is one trace.
   */
  async fetch(input: string | URL, options: RequestOptions = {}): Promise<Response> {
    const { json, ...init } = options;
    const url = new URL(input, this.#app.url);
    const headers = new Headers(init.headers);
    if (json !== undefined) {
      init.body = JSON.stringify(json);
      if (!headers.has('content-type')) headers.set('content-type', 'application/json');
    }
    const request: RequestInit = { redirect: 'manual', ...init, headers };
    const source = this.#app.source;
    if (!source) {
      if (this.#app.note === undefined || this.#noted) return fetch(url, request);
      const res = await fetch(url, request);
      this.#noted = true;
      await report(this.#test, this.#records, this.#app.note, undefined);
      return res;
    }
    return serial(async () => {
      const id = newTraceId();
      headers.set(TRACE_HEADER, id);
      const watch = source.listen(id);
      let res: Response;
      let body: ArrayBuffer;
      try {
        res = await fetch(url, request);
        // Read it all first: a server that waits for the client to read never finishes its response.
        body = await res.arrayBuffer();
      } catch (err) {
        watch.off();
        throw err;
      }
      const trace = await watch.wait(this.#app.traceWaitMs);
      const record: RequestRecord = {
        method: request.method ?? 'GET',
        path: url.pathname,
        status: res.status,
        trace,
      };
      this.#records.push(record);
      await report(this.#test, this.#records, requestText(record), this.#app.traceDir);
      return new Response(NULL_BODY.has(res.status) ? null : body, {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers,
      });
    });
  }
}
