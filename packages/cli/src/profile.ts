import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, posix, resolve, win32 } from 'node:path';
import { heldLock, lockMessage } from '@lightpath-dev/browser';
import pc from 'picocolors';
import { ConfigError, loadConfig } from './config.js';
import { CLI } from './init.js';

/**
 * The saved browser profile's folder for one project (D-158): in the user's cache folder, outside
 * the project, so no sync tool, archive, build context or coding agent reading the workspace sees
 * it. Keyed by a hash of the project's path; the folder name starts with the project's name so a
 * person can tell them apart.
 */
export function profileDir(
  projectDir: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): string {
  const path = platform === 'win32' ? win32 : posix;
  const project = path.resolve(projectDir);
  // Windows paths are case-insensitive: C:\App and c:\app are one project.
  const key = createHash('sha256')
    .update(platform === 'win32' ? project.toLowerCase() : project)
    .digest('hex')
    .slice(0, 16);
  const name = path
    .basename(project)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return path.join(cacheRoot(env, platform, home), 'lightpath', 'profiles', name ? `${name}-${key}` : key);
}

function cacheRoot(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, home: string): string {
  if (platform === 'win32') return env.LOCALAPPDATA || win32.join(home, 'AppData', 'Local');
  if (platform === 'darwin') return posix.join(home, 'Library', 'Caches');
  const xdg = env.XDG_CACHE_HOME;
  return xdg && posix.isAbsolute(xdg) ? xdg : posix.join(home, '.cache');
}

/** The project a config belongs to: the config file's folder, else `cwd`. */
export function projectDirOf(cwd: string, configPath: string | undefined): string {
  return configPath ? dirname(configPath) : resolve(cwd);
}

const say = (msg: string) => process.stderr.write(`${pc.magenta('lightpath')} ${msg}\n`);

/**
 * `lightpath profile clear`: deletes this project's saved browser profile, and with it every
 * cookie and sign-in in it. Refuses while the profile's lock is there, with the commands to clear
 * a lock a crash left.
 */
export async function profileCommand(
  cwd: string,
  action: string | undefined,
  configFile?: string,
  /** Tests pass a folder of their own. */
  locate: (projectDir: string) => string = profileDir,
): Promise<number> {
  if (action !== 'clear') {
    say(pc.red(`unknown profile action${action ? ` "${action}"` : ''}. Usage: ${CLI} profile clear`));
    return 1;
  }
  let configPath: string | undefined;
  try {
    configPath = (await loadConfig(cwd, configFile))?.path;
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    say(pc.red(err.message));
    return 1;
  }
  const dir = locate(projectDirOf(cwd, configPath));
  if (!existsSync(dir)) {
    say(`no saved browser profile for this project (${dir})`);
    return 0;
  }
  const lock = await heldLock(dir);
  if (lock) {
    say(pc.red(lockMessage(lock)));
    return 1;
  }
  try {
    await rm(dir, { recursive: true, force: true });
  } catch (err) {
    say(pc.red(`could not delete ${dir}: ${(err as Error).message}. Stop lightpath dev, then try again.`));
    return 1;
  }
  say(`deleted the saved browser profile ${dir}`);
  return 0;
}
