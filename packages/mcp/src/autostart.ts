import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { join } from 'node:path';

/** What `lightpath mcp` knows to start Lightpath by itself (D-122), from the CLI and the config. */
export interface AutoStartOptions {
  /** The CLI's `bin.js`, run with this Node as `dev --headless`. */
  bin: string;
  /** `command` from lightpath.config.json in the server's root, if any. */
  command?: string | string[] | undefined;
  /** `autoStart` from that config: only `true` starts anything. */
  autoStart?: boolean | undefined;
}

/** Longest wait for the started daemon, and for run_action, its browser (design section 11). */
export const AUTO_START_WAIT_MS = 60_000;
export const DEV_LOG = '.lightpath/dev.log';

export const commandText = (c: string | string[]) => (typeof c === 'string' ? c : c.join(' '));

/** The start command a user can always run: no global install needed. */
export const START_COMMAND = 'npx @lightpath-dev/cli dev';
/** What this server sends `lightpath dev` to stop it cleanly (D-182; cli/src/dev.ts has the same text). */
const STOP_MESSAGE = 'lightpath:stop';
/** How long the stop waits for `lightpath dev` to close its browser and discovery file before a forced kill. */
const STOP_WAIT_MS = 8_000;

/**
 * Starts `lightpath dev --headless` once, as a child of this MCP server, with its output appended
 * to `.lightpath/dev.log`. The child doesn't hold this process open, and its whole tree is stopped
 * when this process exits. A hard kill of this process leaves it running; its discovery file
 * then lets the next MCP server reuse it.
 */
export class AutoStarter {
  readonly #root: string;
  readonly #opts: AutoStartOptions | undefined;
  #child: ChildProcess | undefined;

  constructor(root: string, opts: AutoStartOptions | undefined) {
    this.#root = root;
    this.#opts = opts;
  }

  /** True when the config allows a start: `command` and `autoStart: true`. */
  get enabled(): boolean {
    return Boolean(this.#opts?.autoStart && this.#opts.command && this.#opts.bin);
  }

  get pid(): number | undefined {
    return this.#child?.exitCode === null ? this.#child.pid : undefined;
  }

  /**
   * The message for a tool when Lightpath isn't running and nothing may start it. The command is the
   * npx form, which works without a global install (the README's setup is npx only).
   */
  notRunning(): string {
    const cmd = this.#opts?.command;
    if (cmd) {
      return (
        `Lightpath isn't running in ${this.#root}. Start it with: ${START_COMMAND} (it runs "${commandText(cmd)}" from lightpath.config.json). ` +
        'To let tools start it by themselves, set "autoStart": true in lightpath.config.json.'
      );
    }
    return `Lightpath isn't running in ${this.#root}. Start it with: ${START_COMMAND} -- <your dev command>`;
  }

  /** Starts the child if it isn't running. Returns the line a tool result starts with. */
  start(): string {
    const opts = this.#opts as AutoStartOptions;
    const note = `started lightpath dev ("${commandText(opts.command as string | string[])}") in the background; log: ${DEV_LOG}`;
    if (this.pid !== undefined) return note;
    mkdirSync(join(this.#root, '.lightpath'), { recursive: true });
    const log = openSync(join(this.#root, DEV_LOG), 'a');
    try {
      this.#child = spawn(process.execPath, [opts.bin, 'dev', '--headless'], {
        cwd: this.#root,
        // The IPC channel carries the stop request (D-182).
        stdio: ['ignore', log, log, 'ipc'],
        // On POSIX a process group, so the dev command's own children stop with it.
        detached: process.platform !== 'win32',
        windowsHide: true,
      });
    } finally {
      closeSync(log);
    }
    this.#child.unref();
    this.#child.channel?.unref();
    process.once('exit', () => this.stop());
    return note;
  }

  /**
   * Stops the child and its whole tree. Synchronous, so it can run in an `exit` handler. POSIX: a
   * SIGTERM to the process group, which `lightpath dev` handles. Windows has no SIGTERM, so it asks
   * `lightpath dev` over IPC to close its app, browser and discovery file (D-182), waits up to
   * STOP_WAIT_MS, and only then kills the tree. A forced kill alone left `.lightpath/daemon.json`.
   */
  stop(): void {
    const child = this.#child;
    const pid = this.pid;
    this.#child = undefined;
    if (pid === undefined) return;
    try {
      if (process.platform !== 'win32') {
        process.kill(-pid, 'SIGTERM');
        return;
      }
      // The send is written at once, also from an `exit` handler (measured on Windows, Node 24).
      if (child?.connected) child.send(STOP_MESSAGE);
      if (!exitsWithin(pid, STOP_WAIT_MS))
        execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      // Already gone.
    }
  }
}

/** Waits, blocking, until process `pid` is gone; false if it is still there after `ms`. */
function exitsWithin(pid: number, ms: number): boolean {
  const deadline = Date.now() + ms;
  const tick = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    if (Date.now() >= deadline) return false;
    Atomics.wait(tick, 0, 0, 50);
  }
}
