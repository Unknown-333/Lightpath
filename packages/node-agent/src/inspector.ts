import inspector from 'node:inspector';
import type { ScriptCoverage } from '@lightpath-dev/protocol';

export interface ParsedScript {
  scriptId: string;
  url: string;
  hash: string;
  length: number;
  sourceMapURL: string;
  /** When V8 parsed it (ms since epoch); scripts already parsed at start get the start time. */
  parsedAt: number;
}

const FN_KEY = Symbol.for('lightpath.functionUrl');

/** Called after each coverage read with its duration and how many functions it returned. */
export type TakeObserver = (ms: number, functions: number) => void;

/**
 * Wraps an in-process inspector session. `post` callbacks run synchronously when the session
 * is connected to the same thread (measured on Node 24.13), so every call here returns directly.
 */
export class InspectorSession {
  readonly #session = new inspector.Session();
  readonly #onTake: TakeObserver | undefined;
  readonly scripts = new Map<string, ParsedScript>();

  constructor(onTake?: TakeObserver) {
    this.#onTake = onTake;
    this.#session.connect();
    this.#session.on('Debugger.scriptParsed', ({ params }) => {
      this.scripts.set(params.scriptId, {
        scriptId: params.scriptId,
        url: params.url,
        hash: params.hash,
        length: params.length ?? 0,
        sourceMapURL: params.sourceMapURL ?? '',
        parsedAt: Date.now(),
      });
    });
  }

  post<T>(method: string, params?: object): T {
    let result: unknown;
    let error: Error | null = null;
    let called = false;
    this.#session.post(method, params, (err, res) => {
      called = true;
      error = err;
      result = res;
    });
    if (!called) throw new Error(`inspector call ${method} did not complete synchronously`);
    if (error) throw error;
    return result as T;
  }

  /** Starts script tracking and precise block coverage. Replays already-parsed scripts. */
  start(): void {
    this.post('Debugger.enable');
    // Never let `debugger;` statements or exceptions pause the user's process.
    this.post('Debugger.setSkipAllPauses', { skip: true });
    this.post('Profiler.enable');
    this.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  }

  /** Returns everything that ran since the previous take and resets V8's counters. */
  take(): ScriptCoverage[] {
    if (!this.#onTake) return this.post<{ result: ScriptCoverage[] }>('Profiler.takePreciseCoverage').result;
    const started = performance.now();
    const { result } = this.post<{ result: ScriptCoverage[] }>('Profiler.takePreciseCoverage');
    let functions = 0;
    for (const script of result) functions += script.functions.length;
    this.#onTake(performance.now() - started, functions);
    return result;
  }

  /**
   * The URL of the script that defines `fn` (D-167), through bound functions; undefined when V8
   * gives no location (a promise's resolve function, a builtin).
   */
  functionUrl(fn: unknown): string | undefined {
    const g = globalThis as Record<symbol, unknown>;
    g[FN_KEY] = fn;
    const release: string[] = [];
    try {
      let { result } = this.post<{ result: { objectId?: string } }>('Runtime.evaluate', {
        expression: `globalThis[Symbol.for('${FN_KEY.description}')]`,
      });
      for (let i = 0; i < 4 && result.objectId; i++) {
        release.push(result.objectId);
        const { internalProperties = [] } = this.post<{
          internalProperties?: {
            name: string;
            value?: { objectId?: string; value?: { scriptId?: string } };
          }[];
        }>('Runtime.getProperties', { objectId: result.objectId, ownProperties: true });
        const at = internalProperties.find((p) => p.name === '[[FunctionLocation]]')?.value?.value?.scriptId;
        if (at !== undefined) return this.scripts.get(at)?.url;
        const target = internalProperties.find((p) => p.name === '[[TargetFunction]]')?.value;
        if (!target) return undefined;
        result = target;
      }
      return undefined;
    } finally {
      delete g[FN_KEY];
      for (const objectId of release) this.post('Runtime.releaseObject', { objectId });
    }
  }

  source(scriptId: string): string {
    return this.post<{ scriptSource: string }>('Debugger.getScriptSource', { scriptId }).scriptSource;
  }

  stop(): void {
    try {
      this.post('Profiler.stopPreciseCoverage');
      this.post('Debugger.disable');
    } finally {
      this.#session.disconnect();
    }
  }
}
