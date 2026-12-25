import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findDiscovery, type RunningDaemon, startDaemon } from '@lightpath-dev/daemon';
import { registerUrl } from '@lightpath-dev/node-agent';
import { AgentEnv, DaemonClient, PROTOCOL_VERSION, type Trace } from '@lightpath-dev/protocol';
import { ApiClient, type ClientApp, TRACE_WAIT_MS, type TraceSource } from './client.js';
import type { TestLike } from './report.js';

/** The environment variable that turns tracing off: `LIGHTPATH_API_TEST=0`. */
export const OFF_ENV = 'LIGHTPATH_API_TEST';

export interface StartOptions {
  /** The app's command and arguments, e.g. `[process.execPath, 'server.ts']`. */
  command: readonly string[];
  /** The app's base URL; `startApp` waits until it answers. Paths in requests resolve against it. */
  url: string;
  /** Where the command runs, and the workspace root unless `roots` is set. Default: the working folder. */
  cwd?: string | undefined;
  /** Added to this process's environment for the app. */
  env?: NodeJS.ProcessEnv | undefined;
  /** Workspace roots whose files traces show. Default: `cwd`. */
  roots?: string[] | undefined;
  /** Globs for workspace files to leave out of traces, as `ignore` in lightpath.config.json. */
  ignore?: string[] | undefined;
  /** Write each test's traces to `<traceDir>/<test name>.txt`. */
  traceDir?: string | undefined;
  /** `false`: start the app without Lightpath (as `LIGHTPATH_API_TEST=0`). */
  trace?: boolean | undefined;
  /** How long to wait for `url` to answer. Default 30 s. */
  startTimeoutMs?: number | undefined;
  /** How long to wait for a request's trace after its response. Default 1,500 ms. */
  traceWaitMs?: number | undefined;
}

export interface ConnectOptions {
  /** The app's base URL. Paths in requests resolve against it. */
  url: string;
  /** Where to start looking for `.lightpath/daemon.json`, walking up. Default: the working folder. */
  from?: string | undefined;
  traceDir?: string | undefined;
  trace?: boolean | undefined;
  traceWaitMs?: number | undefined;
}

export interface TracedApp {
  readonly url: string;
  /** True when requests get traces. */
  readonly traced: boolean;
  /** Why requests aren't traced, when Lightpath was asked for but couldn't run. */
  readonly note: string | undefined;
  /** A client for one test: pass node:test's `t`, Vitest's test context, or a name. */
  for(test?: TestLike): ApiClient;
  /** Stops the app (if `startApp` started it) and Lightpath. Call it in `after`/`afterAll`. */
  stop(): Promise<void>;
}

const OUTPUT_TAIL = 4000;

/**
 * Starts the app under Lightpath's Node agent, with its own daemon in this process (D-180). No
 * discovery file is written, so a `lightpath dev` in the same folder is left alone. When Lightpath
 * can't run, the app starts without it and tests run as they would without this package.
 */
export async function startApp(options: StartOptions): Promise<TracedApp> {
  const cwd = resolve(options.cwd ?? process.cwd());
  let env: NodeJS.ProcessEnv = { ...process.env, ...options.env };
  let daemon: RunningDaemon | undefined;
  let note: string | undefined;
  if (wanted(options.trace)) {
    const problem = nodeVersionProblem(process.version);
    if (problem) note = `Not traced by Lightpath: ${problem}`;
    else {
      try {
        const roots = (options.roots?.length ? options.roots : [cwd]).map((r) => resolve(cwd, r));
        daemon = await startDaemon({
          workspaceRoots: roots,
          port: 0,
          writeDiscoveryFile: false,
          ...(options.ignore?.length ? { ignore: options.ignore } : {}),
        });
        env = {
          ...env,
          NODE_OPTIONS: withRequire(env.NODE_OPTIONS, registerUrl),
          [AgentEnv.url]: daemon.url,
          [AgentEnv.token]: daemon.token,
          [AgentEnv.roots]: roots.join(','),
        };
      } catch (err) {
        note = `Not traced by Lightpath: its daemon didn't start (${firstLine(err)}).`;
      }
    }
  } else {
    // The app's own environment may carry these from a lightpath dev around the test run.
    for (const key of [AgentEnv.url, AgentEnv.token]) delete env[key];
  }

  const app = spawnApp(options.command, cwd, env);
  const stopChild = () => killTree(app.child);
  process.once('exit', stopChild);
  let source: FeedSource | undefined;
  try {
    await waitForUrl(options.url, app, options.startTimeoutMs ?? 30_000);
    if (daemon) {
      try {
        source = await FeedSource.connect(daemon.port, daemon.token);
      } catch (err) {
        note = `Not traced by Lightpath: couldn't reach its daemon (${firstLine(err)}).`;
      }
    }
  } catch (err) {
    process.off('exit', stopChild);
    await stopApp(app.child);
    await daemon?.close();
    throw err;
  }
  return tracedApp(
    {
      url: options.url,
      source,
      note,
      traceDir: options.traceDir,
      traceWaitMs: options.traceWaitMs ?? TRACE_WAIT_MS,
    },
    async () => {
      process.off('exit', stopChild);
      source?.close();
      await stopApp(app.child);
      await daemon?.close();
    },
  );
}

/**
 * Uses a `lightpath dev` that already runs the app (D-180): its discovery file, found upward from
 * `from`, and a daemon that answers. With none, requests go straight to the app.
 */
export async function connectApp(options: ConnectOptions): Promise<TracedApp> {
  const base = {
    url: options.url,
    traceDir: options.traceDir,
    traceWaitMs: options.traceWaitMs ?? TRACE_WAIT_MS,
  };
  if (!wanted(options.trace))
    return tracedApp({ ...base, source: undefined, note: undefined }, async () => {});
  const from = resolve(options.from ?? process.cwd());
  const found = await findDiscovery(from);
  // A discovery file can outlive a lightpath dev that was killed: only a daemon that answers counts.
  const healthy = found && (await daemonAnswers(found.info.port));
  if (!found || !healthy) {
    const note = `Not traced by Lightpath: no lightpath dev runs in ${from} or a folder above it.`;
    return tracedApp({ ...base, source: undefined, note }, async () => {});
  }
  let source: FeedSource | undefined;
  let note: string | undefined;
  try {
    source = await FeedSource.connect(found.info.port, found.info.token);
  } catch (err) {
    note = `Not traced by Lightpath: couldn't reach its daemon (${firstLine(err)}).`;
  }
  return tracedApp({ ...base, source, note }, async () => source?.close());
}

function tracedApp(app: ClientApp, stop: () => Promise<void>): TracedApp {
  let stopped: Promise<void> | undefined;
  return {
    url: app.url,
    traced: app.source !== undefined,
    note: app.note,
    for: (test) => new ApiClient(app, test),
    stop: () => {
      stopped ??= stop();
      return stopped;
    },
  };
}

const wanted = (trace: boolean | undefined) => trace !== false && process.env[OFF_ENV] !== '0';

const firstLine = (err: unknown) => String((err as Error)?.message ?? err).split('\n')[0];

/** True once the backend side of the request is in the trace (as run_request, D-125). */
const hasBackend = (t: Trace | null | undefined): t is Trace =>
  Boolean(t?.requests.some((r) => r.collector !== 'browser'));

/** The daemon's client feed, listened to per trace id. */
class FeedSource implements TraceSource {
  readonly #client: DaemonClient;

  private constructor(client: DaemonClient) {
    this.#client = client;
  }

  static async connect(port: number, token: string): Promise<FeedSource> {
    return new FeedSource(await DaemonClient.connect(port, token));
  }

  listen(id: string) {
    const client = this.#client;
    let latest: Trace | undefined;
    let wake = () => {};
    const off = client.onTrace((t) => {
      if (t.id !== id) return;
      latest = t;
      if (hasBackend(t)) wake();
    });
    return {
      off,
      async wait(ms: number): Promise<Trace | undefined> {
        if (!hasBackend(latest)) {
          await new Promise<void>((done) => {
            const timer = setTimeout(done, ms);
            wake = () => {
              clearTimeout(timer);
              done();
            };
          });
        }
        off();
        if (hasBackend(latest)) return latest;
        const stored = await client.getTrace(id as Trace['id']).catch(() => null);
        return hasBackend(stored) ? stored : undefined;
      },
    };
  }

  close(): void {
    this.#client.close();
  }
}

interface SpawnedApp {
  child: ChildProcess;
  output: () => string;
}

function spawnApp(command: readonly string[], cwd: string, env: NodeJS.ProcessEnv): SpawnedApp {
  const [cmd, ...args] = command;
  if (!cmd)
    throw new Error(
      'startApp: `command` is empty. Pass the app command, e.g. [process.execPath, "server.ts"].',
    );
  const spawnOptions = {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'] as ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    // On POSIX, a process group lets stop() end the app and anything it started.
    detached: process.platform !== 'win32',
  };
  // Windows needs a shell so `npm` and other `.cmd` shims resolve (as lightpath dev).
  const child =
    process.platform === 'win32'
      ? spawn(toShellCommand(command), { ...spawnOptions, shell: true })
      : spawn(cmd, args, spawnOptions);
  let tail = '';
  const keep = (chunk: Buffer) => {
    tail = (tail + chunk.toString()).slice(-OUTPUT_TAIL);
  };
  child.stdout?.on('data', keep);
  child.stderr?.on('data', keep);
  child.on('error', (err) => keep(Buffer.from(`could not start the command: ${err.message}\n`)));
  return { child, output: () => tail };
}

async function waitForUrl(url: string, app: SpawnedApp, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (app.child.exitCode !== null || app.child.signalCode !== null) {
      throw new Error(
        `startApp: the app exited (${app.child.exitCode ?? app.child.signalCode}) before ${url} answered. Its output:\n${app.output()}`,
      );
    }
    if (await answers(url)) return;
    if (Date.now() > deadline) {
      throw new Error(
        `startApp: ${url} did not answer within ${timeoutMs / 1000} s. The app's output:\n${app.output()}`,
      );
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** True when anything answers at `url`, whatever the status. */
async function answers(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1000), redirect: 'manual' });
    await res.body?.cancel();
    return true;
  } catch {
    return false;
  }
}

async function daemonAnswers(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/v1/health`, { signal: AbortSignal.timeout(1000) });
    const body = (await res.json()) as { ok?: boolean; protocolVersion?: number };
    return body.ok === true && body.protocolVersion === PROTOCOL_VERSION;
  } catch {
    return false;
  }
}

function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === 'win32')
      execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGTERM');
  } catch {
    // Already gone.
  }
}

async function stopApp(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>((r) => child.once('exit', () => r()));
  killTree(child);
  const timer = setTimeout(() => {
    try {
      if (process.platform !== 'win32' && child.pid !== undefined) process.kill(-child.pid, 'SIGKILL');
    } catch {}
  }, 5000);
  await exited;
  clearTimeout(timer);
}

/**
 * Adds `--require="<path>"` to NODE_OPTIONS without dropping the app's own options. Copied from
 * packages/cli/src/env.ts (D-085: `--require`, forward slashes, quoted), since the CLI package
 * would bring the browser collector with it.
 */
export function withRequire(existing: string | undefined, url: string): string {
  const path = fileURLToPath(url).replace(/\\/g, '/');
  const flag = `--require="${path}"`;
  const current = existing?.trim() ?? '';
  if (current.includes(path)) return current;
  return current ? `${current} ${flag}` : flag;
}

/** Quotes argv for `spawn(line, { shell: true })` on Windows; copied from packages/cli/src/env.ts. */
export function toShellCommand(argv: readonly string[]): string {
  return argv.map((a) => (/^[\w./:=@+-]+$/.test(a) ? a : `"${a.replace(/"/g, '""')}"`)).join(' ');
}

function nodeVersionProblem(version: string): string | undefined {
  const [major = 0, minor = 0] = version.replace(/^v/, '').split('.').map(Number);
  if (major > 22 || (major === 22 && minor >= 12)) return undefined;
  return `Lightpath needs Node.js 22.12 or newer; this is ${version}.`;
}
