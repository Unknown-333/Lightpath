import { type ChildProcess, spawn } from 'node:child_process';
import { readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BrowserCollector } from '@lightpath-dev/browser';
import { type RunningDaemon, startDaemon } from '@lightpath-dev/daemon';
import { registerUrl } from '@lightpath-dev/node-agent';
import { DISCOVERY_FILE, type IngestMessage } from '@lightpath-dev/protocol';
import pc from 'picocolors';
import { UrlWatcher } from './detect.js';
import { agentEnv, nodeVersionProblem, toShellCommand } from './env.js';
import { formatTrace } from './format.js';
import { waitForUrl } from './ready.js';

/** How long `--url` waits for the dev server to answer before giving up (D-126). */
const URL_WAIT_MS = 60_000;
/** How long a stop waits for the browser to close before the daemon closes anyway (D-182). */
const BROWSER_STOP_MS = 5_000;
/** What an auto-starting MCP server sends to stop this process cleanly (D-182; mcp/src/autostart.ts). */
const STOP_MESSAGE = 'lightpath:stop';

export interface DevOptions {
  /**
   * The user's dev command and its arguments, e.g. ['npm', 'run', 'dev'], or one string that runs in
   * a shell (the `command` key in lightpath.config.json).
   */
  command: string[] | string;
  /** App URL; detected from the command's output when omitted. */
  url?: string | undefined;
  /** Directory Vite (or another dev server) serves from. Defaults to cwd. */
  webRoot?: string | undefined;
  /** Extra origins to tag with the trace header, besides the app's own. */
  backend?: string[] | undefined;
  roots?: string[] | undefined;
  /** Globs for workspace files to leave out of traces. */
  ignore?: string[] | undefined;
  settleMs?: number | undefined;
  maxSettleMs?: number | undefined;
  browser?: boolean | undefined;
  headless?: boolean | undefined;
  /** Saved browser profile folder ("profile": true, D-158); unset: a fresh profile each run. */
  profileDir?: string | undefined;
  /** Chrome's local debugging port ("cdpPort", D-161); unset: none. */
  cdpPort?: number | undefined;
  /** run_action's default `follow` (D-164); unset: none. */
  follow?: string | undefined;
  debug?: boolean | undefined;
  cwd?: string | undefined;
}

const say = (msg: string) => process.stderr.write(`${pc.magenta('lightpath')} ${msg}\n`);

/** `lightpath dev -- <command>` (docs/ARCHITECTURE.md section 9.2). */
export async function dev(options: DevOptions): Promise<number> {
  const problem = nodeVersionProblem(process.version);
  if (problem) {
    say(pc.red(problem));
    return 1;
  }
  const shellLine = typeof options.command === 'string' ? options.command.trim() : undefined;
  const [cmd, ...args] = typeof options.command === 'string' ? [] : options.command;
  if (!cmd && !shellLine) {
    say(
      pc.red(
        'missing command. Usage: lightpath dev -- npm run dev (or set "command" in lightpath.config.json)',
      ),
    );
    return 1;
  }
  if (options.url !== undefined && !isHttpUrl(options.url)) {
    say(
      pc.red(
        `--url "${options.url}" is not an app address. Give the full URL, like --url http://localhost:5173`,
      ),
    );
    return 1;
  }

  const cwd = resolve(options.cwd ?? process.cwd());
  const roots = (options.roots?.length ? options.roots : [cwd]).map((r) => resolve(cwd, r));
  const daemon = await startDaemon({
    workspaceRoots: roots,
    // A source map or dev server URL that names a file not on disk is never shown (D-177).
    exists: (path) => statSync(path, { throwIfNoEntry: false })?.isFile() === true,
    ...(options.ignore?.length ? { ignore: options.ignore } : {}),
    ...(options.debug ? { log: say } : {}),
  });
  // D-182: the discovery file goes on every exit this process sees, also a process.exit() from a
  // signal handler (Playwright's own SIGINT, SIGTERM and SIGHUP handlers exit at once) or a crash.
  const discovery = join(roots[0] as string, DISCOVERY_FILE);
  const dropDiscovery = () => {
    try {
      if ((JSON.parse(readFileSync(discovery, 'utf8')) as { pid?: unknown }).pid === process.pid)
        rmSync(discovery, { force: true });
    } catch {
      // Already gone, or another daemon's file.
    }
  };
  process.once('exit', dropDiscovery);
  say(`daemon on ${pc.dim(daemon.url)}`);
  const unsubscribe = daemon.store.subscribe((trace) => {
    // A trace with an open follow window (D-164) prints once, when the window closes.
    if (trace.endedAt !== undefined && !(trace.follow && trace.follow.endedAt === undefined))
      process.stdout.write(`\n${formatTrace(trace)}\n`);
  });

  const env = agentEnv(process.env, {
    daemonUrl: daemon.url,
    token: daemon.token,
    roots,
    registerUrl,
    debug: options.debug,
  });
  const spawnOptions = { cwd, env, stdio: ['inherit', 'pipe', 'pipe'] as ['inherit', 'pipe', 'pipe'] };
  // Windows needs a shell so `npm`, `pnpm`, and other `.cmd` shims resolve.
  const child = shellLine
    ? spawn(shellLine, { ...spawnOptions, shell: true })
    : process.platform === 'win32'
      ? spawn(toShellCommand([cmd as string, ...args]), { ...spawnOptions, shell: true })
      : spawn(cmd as string, args, spawnOptions);

  let collector: BrowserCollector | undefined;
  const openBrowser = async (url: string) => {
    if (options.browser === false || collector) return;
    const origin = new URL(url).origin;
    daemon.correlator.addDevServer(origin, resolve(cwd, options.webRoot ?? '.'));
    collector = new BrowserCollector({
      url,
      backendOrigins: [origin, ...(options.backend ?? [])],
      ...(options.settleMs !== undefined ? { settleMs: options.settleMs } : {}),
      ...(options.maxSettleMs !== undefined ? { maxSettleMs: options.maxSettleMs } : {}),
      ...(options.headless !== undefined ? { headless: options.headless } : {}),
      ...(options.profileDir ? { profileDir: options.profileDir } : {}),
      ...(options.cdpPort !== undefined ? { cdpPort: options.cdpPort } : {}),
      ...(options.follow ? { follow: options.follow } : {}),
      send: (m) => ingestLocal(daemon, m),
      notice: (m) => say(pc.yellow(m)),
      ...(options.debug ? { log: say } : {}),
    });
    try {
      await collector.start();
      // run_action (POST /v1/action) acts on this page from now on (D-115).
      const runner = collector;
      daemon.setActionRunner((request) => runner.runAction(request));
      if (options.profileDir)
        say(`saved browser profile: ${pc.dim(options.profileDir)} (use a test account)`);
      say(`watching ${pc.cyan(url)}. Click anything in the browser window.`);
    } catch (err) {
      say(pc.red((err as Error).message));
    }
  };

  const watcher = new UrlWatcher();
  const pipe = (stream: NodeJS.ReadableStream | null, out: NodeJS.WriteStream) => {
    stream?.on('data', (chunk: Buffer) => {
      out.write(chunk);
      // The daemon's own URL is never the app's: with --debug the Node agent prints
      // "agent started, reporting to <daemon URL>" before the dev server prints its URL.
      const url = options.url ? undefined : watcher.push(chunk.toString().split(daemon.url).join(''));
      if (url) void openBrowser(url);
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  // The command was only just spawned, so its server may not listen yet: wait until the URL
  // answers, then open it once (D-126). A detected URL is already up, so that path doesn't wait.
  const childExited = new AbortController();
  const openWhenUp = async (url: string) => {
    if (options.browser === false) return;
    if (await waitForUrl(url, { timeoutMs: URL_WAIT_MS, signal: childExited.signal })) {
      return openBrowser(url);
    }
    if (!childExited.signal.aborted) {
      say(pc.red(`${url} did not answer within ${URL_WAIT_MS / 1000} s, so no browser opened. Check --url.`));
    }
  };
  if (options.url) void openWhenUp(options.url);

  // An MCP server that started this process asks it to stop over IPC (D-182), so the browser and
  // the discovery file are closed here, not left to a forced kill. Removed again below, so the IPC
  // channel never holds this process open.
  let stopping = false;
  const onMessage = (message: unknown) => {
    if (message !== STOP_MESSAGE || stopping) return;
    stopping = true;
    // D-187: the file goes first. An MCP client kills the server 2 s after closing its input, and
    // on Windows this process dies with it, while closing Chrome can take longer than that.
    dropDiscovery();
    stopTree(child);
  };
  process.on('message', onMessage);

  let code: number;
  try {
    code = await waitForExit(child, () => {
      stopping = true;
    });
    // A command that couldn't be spawned at all (no pid) already got its line from waitForExit.
    if (code !== 0 && !stopping && child.pid !== undefined)
      say(pc.red(failedLine(shellLine ?? toShellCommand([cmd as string, ...args]), code, cwd)));
  } finally {
    process.off('message', onMessage);
    childExited.abort();
    unsubscribe();
    daemon.setActionRunner(undefined);
    try {
      await stopBrowser(collector);
    } finally {
      await daemon.close();
      process.off('exit', dropDiscovery);
    }
  }
  return code;
}

/** True for an http(s) URL with a host, which is what `--url` must be. */
function isHttpUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}

/** The one line for a dev command that ended with an error before Lightpath stopped it (m6). */
function failedLine(command: string, code: number, cwd: string): string {
  // 127: sh's "command not found". cmd exits 1 for "is not recognized", so it gets the second line.
  const missing = code === 127;
  return missing
    ? `your dev command "${command}" was not found (exit code ${code}). Check the command name, and that it is installed in ${cwd}.`
    : `your dev command "${command}" exited with code ${code}. Run it alone in ${cwd} to see why, then try again.`;
}

/** Closes the browser, but never longer than BROWSER_STOP_MS: a browser that is already gone can hang the close. */
async function stopBrowser(collector: BrowserCollector | undefined): Promise<void> {
  if (!collector) return;
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      collector.stop(),
      new Promise<void>((done) => {
        timer = setTimeout(done, BROWSER_STOP_MS);
      }),
    ]);
  } catch (err) {
    say(pc.yellow(`the browser did not close cleanly: ${(err as Error).message.split('\n')[0]}`));
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Stops the dev command and everything it started. On Windows `child.kill` ends only the shell,
 * so the dev server under it would keep running: taskkill ends the whole tree.
 */
function stopTree(child: ChildProcess): void {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on(
      'error',
      () => child.kill(),
    );
  } else child.kill('SIGTERM');
}

/** The collector runs in this process, so its messages skip HTTP and go straight to the correlator. */
function ingestLocal(daemon: RunningDaemon, message: IngestMessage): void {
  daemon.correlator.ingest('browser', message);
}

/** Waits for the dev command to end, passing on Ctrl+C, SIGTERM and a closed terminal (SIGHUP). */
function waitForExit(child: ChildProcess, onSignal: () => void): Promise<number> {
  return new Promise((resolveExit) => {
    const forward = (signal: NodeJS.Signals) => () => {
      onSignal();
      child.kill(signal);
    };
    const onInt = forward('SIGINT');
    const onTerm = forward('SIGTERM');
    // Windows can't send SIGHUP to a child, so a closed terminal stops the command with SIGTERM.
    const onHup = forward('SIGTERM');
    process.on('SIGINT', onInt);
    process.on('SIGTERM', onTerm);
    process.on('SIGHUP', onHup);
    child.on('exit', (code, signal) => {
      process.off('SIGINT', onInt);
      process.off('SIGTERM', onTerm);
      process.off('SIGHUP', onHup);
      resolveExit(code ?? (signal ? 130 : 0));
    });
    child.on('error', (err) => {
      say(pc.red(`could not start command: ${err.message}`));
      resolveExit(127);
    });
  });
}
