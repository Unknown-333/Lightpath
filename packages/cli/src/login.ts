import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { heldLock, launchPersistent, lockMessage, type PersistentLauncher } from '@lightpath-dev/browser';
import { findDiscovery } from '@lightpath-dev/daemon';
import pc from 'picocolors';
import { CONFIG_FILE, ConfigError, loadConfig } from './config.js';
import { toShellCommand } from './env.js';
import { CLI } from './init.js';
import { profileDir, projectDirOf } from './profile.js';
import { waitForUrl } from './ready.js';

// Playwright's types through @lightpath-dev/browser, which owns the dependency.
type BrowserContext = Awaited<ReturnType<typeof launchPersistent>>;
type Page = ReturnType<BrowserContext['pages']>[number];

export interface LoginOptions {
  cwd: string;
  /** The page to open; default: "url" from lightpath.config.json. */
  url?: string | undefined;
  configFile?: string | undefined;
  out?: (line: string) => void;
  /** Tests only: no window. */
  headless?: boolean;
  /**
   * Tests only: a scripted sign-in instead of waiting for a person. The CLI never sets it, so
   * `lightpath login` itself never reads, types or stores a password.
   */
  signIn?: (page: Page) => Promise<void>;
  /** Tests pass a folder of their own. */
  locate?: (projectDir: string) => string;
  launch?: PersistentLauncher;
}

/**
 * `lightpath login [url]` (D-163): opens a browser window on this project's saved profile (D-158)
 * so a person signs in once, then closes it, which writes the cookies to the profile. No collector,
 * no debugging port, nothing traced. Refuses while the profile's lock is there.
 */
export async function login(options: LoginOptions): Promise<number> {
  const out = options.out ?? ((l: string) => process.stderr.write(`${pc.magenta('lightpath')} ${l}\n`));
  let loaded: Awaited<ReturnType<typeof loadConfig>>;
  try {
    loaded = await loadConfig(options.cwd, options.configFile);
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    out(pc.red(err.message));
    return 1;
  }
  const raw = options.url ?? loaded?.config.url;
  if (!raw) {
    out(
      pc.red(
        `no URL to open. Give the sign-in page: ${CLI} login http://localhost:5173/login (or set "url" in ${CONFIG_FILE})`,
      ),
    );
    return 1;
  }
  let url: URL;
  try {
    url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('not http(s)');
  } catch {
    out(pc.red(`"${raw}" is not an http(s) URL, like http://localhost:5173/login`));
    return 1;
  }

  const dir = (options.locate ?? profileDir)(projectDirOf(options.cwd, loaded?.path));
  const lock = await heldLock(dir);
  if (lock) {
    out(pc.red(lockMessage(lock)));
    return 1;
  }
  const devRunning = await runningDev(options.cwd);

  // The app must answer for the sign-in. When it doesn't, its "command" runs for the sign-in only,
  // without Lightpath (no agent, nothing traced), and stops after.
  let app: ChildProcess | undefined;
  const command = loaded?.config.command;
  if (command && !(await waitForUrl(url.href, { timeoutMs: 500 }))) {
    out(`starting "${typeof command === 'string' ? command : command.join(' ')}" for the sign-in`);
    app = startApp(command, options.cwd);
    const exited = new AbortController();
    app.once('exit', () => exited.abort());
    if (!(await waitForUrl(url.href, { timeoutMs: APP_WAIT_MS, signal: exited.signal }))) {
      stopTree(app);
      out(
        pc.red(
          `${url.origin} did not answer within ${APP_WAIT_MS / 1000} s. Check the URL, or start the app first.`,
        ),
      );
      return 1;
    }
  }
  try {
    return await signInOnce(options, url, dir, loaded?.config.profile === true, devRunning, out);
  } finally {
    if (app) stopTree(app);
  }
}

const APP_WAIT_MS = 60_000;

async function signInOnce(
  options: LoginOptions,
  url: URL,
  dir: string,
  profileOn: boolean,
  devRunning: boolean,
  out: (line: string) => void,
): Promise<number> {
  out(`opening ${url.origin}${url.pathname} on the saved browser profile ${pc.dim(dir)}`);
  out(pc.yellow('Use a test account, not your own: its cookies stay in that folder.'));
  let context: BrowserContext;
  try {
    const launchOptions = { headless: options.headless === true };
    context = options.launch
      ? await launchPersistent(dir, launchOptions, options.launch)
      : await launchPersistent(dir, launchOptions);
  } catch (err) {
    out(pc.red((err as Error).message));
    return 1;
  }
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(url.href).catch((err: Error) => out(pc.red(`couldn't open ${url.href}: ${err.message}`)));
    if (options.signIn) await options.signIn(page);
    else {
      out('Sign in, then close the browser window (or press Enter here).');
      await waitForPerson(context);
    }
  } finally {
    // Closing the context is what writes the cookies to the profile.
    await context.close().catch(() => {});
  }
  out(`saved. lightpath dev opens this sign-in when "profile" is true. Delete it with: ${CLI} profile clear`);
  if (!profileOn) {
    out(
      pc.yellow(
        `"profile" is not on in ${CONFIG_FILE}, so lightpath dev starts signed out. Turn it on: ${CLI} init --profile`,
      ),
    );
  }
  if (devRunning) out(pc.yellow('lightpath dev is running here: restart it so it opens the saved sign-in.'));
  return 0;
}

/** The config's dev command, as `lightpath dev` runs it but with no Lightpath agent in its env. */
function startApp(command: string | string[], cwd: string): ChildProcess {
  const line = typeof command === 'string' ? command : toShellCommand(command);
  const options = {
    cwd,
    stdio: 'ignore' as const,
    shell: true,
    // On POSIX a process group, so the dev server's own children stop with it.
    detached: process.platform !== 'win32',
    windowsHide: true,
  };
  return typeof command === 'string' || process.platform === 'win32'
    ? spawn(line, options)
    : spawn(command[0] as string, command.slice(1), { ...options, shell: false });
}

/** Stops a started app and its whole tree (like the MCP server's auto-start does). */
function stopTree(child: ChildProcess): void {
  if (child.exitCode !== null || child.pid === undefined) return;
  try {
    if (process.platform === 'win32')
      execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGTERM');
  } catch {
    // Already gone.
  }
}

/** True when a lightpath dev for this folder (or a parent) answers. */
async function runningDev(cwd: string): Promise<boolean> {
  const found = await findDiscovery(cwd).catch(() => undefined);
  if (!found) return false;
  return fetch(`http://127.0.0.1:${found.info.port}/v1/health`, { signal: AbortSignal.timeout(1500) }).then(
    (r) => r.ok,
    () => false,
  );
}

/**
 * Resolves when the person is done: every page closed (on macOS Chrome keeps running with no
 * window), the browser closed, Enter in a terminal, or Ctrl+C.
 */
function waitForPerson(context: BrowserContext): Promise<void> {
  return new Promise((resolve) => {
    let rl: ReturnType<typeof createInterface> | undefined;
    const done = () => {
      process.off('SIGINT', done);
      rl?.close();
      resolve();
    };
    context.on('close', done);
    const watch = (page: Page) =>
      page.on('close', () => {
        if (context.pages().length === 0) done();
      });
    context.pages().forEach(watch);
    context.on('page', watch);
    process.once('SIGINT', done);
    if (process.stdin.isTTY) {
      rl = createInterface({ input: process.stdin });
      rl.once('line', done);
    }
  });
}
