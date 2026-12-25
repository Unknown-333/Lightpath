import { chmod, lstat, mkdir, readFile, readlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { type Browser, type BrowserContext, chromium } from 'playwright-core';

/** Installed browsers first, so users don't download one; Playwright's own Chromium last. */
const CHANNELS: readonly (string | undefined)[] = ['chrome', 'msedge', undefined];

/**
 * The command that installs the Chromium this playwright-core looks for. Each Playwright version
 * wants its own Chromium build, so a bare `npx playwright install chromium` (today's Playwright)
 * downloads one this version doesn't find.
 */
export const INSTALL_CHROMIUM = `npx playwright@${
  (createRequire(import.meta.url)('playwright-core/package.json') as { version: string }).version
} install chromium`;
/** The fix line when no Chromium-based browser starts. */
const NO_BROWSER_FIX = `Install Google Chrome or Microsoft Edge, or run: ${INSTALL_CHROMIUM}`;
/** The fix for a saved profile that can't be used (D-158). */
const CLEAR_PROFILE = 'npx @lightpath-dev/cli profile clear';

export interface LaunchOptions {
  headless?: boolean;
  /** Force one channel, for example 'chrome-beta'. */
  channel?: string;
  /** Extra browser flags (launchPersistent only), like the debugging port (D-161). */
  args?: string[];
}

export async function launchBrowser(options: LaunchOptions = {}): Promise<Browser> {
  const tried: string[] = [];
  for (const channel of options.channel ? [options.channel] : CHANNELS) {
    try {
      return await chromium.launch({ headless: options.headless ?? false, ...(channel ? { channel } : {}) });
    } catch (err) {
      tried.push(`${channel ?? 'Playwright Chromium'}: ${firstLine(err)}`);
    }
  }
  throw new Error(
    `Lightpath couldn't start a Chromium-based browser. Tried:\n  ${tried.join('\n  ')}\n${NO_BROWSER_FIX}`,
  );
}

/** In the profile folder: the browser that made it, so later runs use only that one (D-158). */
export const PROFILE_META = 'lightpath-profile.json';
/** Chromium's profile lock: a symlink on macOS and Linux, a file held open on Windows. */
const LOCK_FILES = ['SingletonLock', 'lockfile'];
/** The channel name kept in PROFILE_META for Playwright's own Chromium (no channel). */
const PLAYWRIGHT_CHROMIUM = 'chromium';

export type PersistentLauncher = (
  userDataDir: string,
  options: { headless: boolean; viewport: null; serviceWorkers: 'block'; channel?: string; args?: string[] },
) => Promise<BrowserContext>;

/**
 * A browser whose profile (cookies, local storage, a sign-in) stays in `userDataDir` between runs
 * (D-158). Service workers stay blocked, as in the default context (D-089). The folder is made
 * user-only on macOS and Linux. The first run records which browser started; later runs start only
 * that one, because another browser can't read its cookies. A held profile lock gets the commands
 * that remove it.
 */
export async function launchPersistent(
  userDataDir: string,
  options: LaunchOptions = {},
  launch: PersistentLauncher = (dir, o) => chromium.launchPersistentContext(dir, o),
): Promise<BrowserContext> {
  await mkdir(userDataDir, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') await chmod(userDataDir, 0o700);
  const pinned = await readPinned(userDataDir);
  if (pinned && options.channel && channelName(options.channel) !== pinned) {
    throw new Error(
      `The saved browser profile in ${userDataDir} was made with ${pinned}, not ${options.channel}. ` +
        `Start over with a new profile: ${CLEAR_PROFILE}`,
    );
  }
  const channels = pinned
    ? [pinned === PLAYWRIGHT_CHROMIUM ? undefined : pinned]
    : options.channel
      ? [options.channel]
      : CHANNELS;
  const tried: string[] = [];
  for (const channel of channels) {
    try {
      const context = await launch(userDataDir, {
        headless: options.headless ?? false,
        viewport: null,
        serviceWorkers: 'block',
        ...(channel ? { channel } : {}),
        ...(options.args?.length ? { args: options.args } : {}),
      });
      if (!pinned) {
        await writeFile(
          join(userDataDir, PROFILE_META),
          `${JSON.stringify({ channel: channelName(channel) })}\n`,
        );
      }
      return context;
    } catch (err) {
      tried.push(`${channel ?? 'Playwright Chromium'}: ${firstLine(err)}`);
    }
  }
  const lock = await heldLock(userDataDir);
  if (lock) throw new Error(lockMessage(lock, tried));
  if (pinned) {
    throw new Error(
      `The saved browser profile in ${userDataDir} was made with ${pinned}, and it didn't start:\n  ${tried.join('\n  ')}\n` +
        `Lightpath doesn't switch to another browser, because it can't read this one's cookies. Install ${pinned === PLAYWRIGHT_CHROMIUM ? `it again (${INSTALL_CHROMIUM})` : `${pinned} again`}, or start over with a new profile: ${CLEAR_PROFILE}`,
    );
  }
  throw new Error(
    `Lightpath couldn't start a Chromium-based browser. Tried:\n  ${tried.join('\n  ')}\n${NO_BROWSER_FIX}`,
  );
}

/**
 * The lock file in a profile folder, if there is one (a dangling symlink counts). Except a stale
 * `SingletonLock` (D-163): Chrome's symlink names `<host>-<pid>`, and on this host with that
 * process gone, Chrome itself takes the profile over, so it isn't held. Seen in CI on Linux:
 * `lightpath login` found a `SingletonLock` right after `lightpath dev` stopped.
 */
export async function heldLock(userDataDir: string): Promise<string | undefined> {
  for (const name of LOCK_FILES) {
    const path = join(userDataDir, name);
    if (
      !(await lstat(path).then(
        () => true,
        () => false,
      ))
    )
      continue;
    if (name === 'SingletonLock' && (await staleSingleton(path))) continue;
    return path;
  }
  return undefined;
}

async function staleSingleton(path: string): Promise<boolean> {
  const target = await readlink(path).catch(() => undefined);
  const m = target ? /^(.+)-(\d+)$/.exec(target) : null;
  if (!m || m[1] !== hostname()) return false;
  try {
    process.kill(Number(m[2]), 0);
    return false;
  } catch (err) {
    // EPERM: the process is there, run by another user.
    return (err as NodeJS.ErrnoException).code === 'ESRCH';
  }
}

/** The held-lock error, with the command that removes the lock in cmd and in a POSIX shell. */
export function lockMessage(lock: string, tried: readonly string[] = []): string {
  return [
    'The saved browser profile is in use: another lightpath dev has it open, or a browser that crashed left its lock.',
    ...(tried.length ? [`Tried:\n  ${tried.join('\n  ')}`] : []),
    'Stop the other lightpath dev. If none is running, remove the lock, then try again:',
    `  cmd:   del "${lock.replace(/\//g, '\\')}"`,
    `  POSIX: rm -f "${lock.replace(/\\/g, '/')}"`,
  ].join('\n');
}

async function readPinned(userDataDir: string): Promise<string | undefined> {
  try {
    const meta = JSON.parse(await readFile(join(userDataDir, PROFILE_META), 'utf8')) as { channel?: unknown };
    return typeof meta.channel === 'string' && meta.channel ? meta.channel : undefined;
  } catch {
    return undefined;
  }
}

const channelName = (channel: string | undefined) => channel ?? PLAYWRIGHT_CHROMIUM;
const firstLine = (err: unknown) => String((err as Error)?.message ?? err).split('\n')[0];
