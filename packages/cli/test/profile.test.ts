import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { profileCommand, profileDir, projectDirOf } from '../src/profile.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lightpath-profile-cli-'));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('profileDir (D-158)', () => {
  it('is in the OS cache folder, outside the project, keyed by the project path', () => {
    const win = profileDir(
      'C:\\Users\\me\\My App',
      { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' },
      'win32',
    );
    expect(win).toMatch(/^C:\\Users\\me\\AppData\\Local[\\/]lightpath[\\/]profiles[\\/]my-app-[0-9a-f]{16}$/);
    // Windows paths are case-insensitive: one project, one profile.
    expect(
      profileDir('c:\\users\\me\\my app', { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' }, 'win32'),
    ).toBe(win);

    const mac = profileDir('/Users/me/shop', {}, 'darwin', '/Users/me');
    expect(mac).toMatch(
      /^\/Users\/me[\\/]Library[\\/]Caches[\\/]lightpath[\\/]profiles[\\/]shop-[0-9a-f]{16}$/,
    );
    const linux = profileDir('/home/me/shop', {}, 'linux', '/home/me');
    expect(linux).toMatch(/^\/home\/me[\\/]\.cache[\\/]lightpath[\\/]profiles[\\/]shop-[0-9a-f]{16}$/);
    expect(profileDir('/home/me/shop', { XDG_CACHE_HOME: '/tmp/xdg' }, 'linux', '/home/me')).toMatch(
      /^\/tmp\/xdg[\\/]lightpath/,
    );
    // Two projects with the same folder name get different profiles.
    expect(profileDir('/home/me/a/shop', {}, 'linux', '/home/me')).not.toBe(linux);
  });

  it('belongs to the config file folder when there is one', () => {
    expect(projectDirOf('/x/sub', '/x/lightpath.config.json')).toBe('/x');
  });
});

describe('"profile" in lightpath.config.json', () => {
  it('is a boolean, off when absent', async () => {
    writeFileSync(join(dir, 'lightpath.config.json'), JSON.stringify({ profile: true }));
    expect((await loadConfig(dir))?.config).toEqual({ profile: true });
    writeFileSync(join(dir, 'lightpath.config.json'), JSON.stringify({ profile: './p' }));
    await expect(loadConfig(dir)).rejects.toThrow(/profile/);
  });
});

describe('lightpath profile clear', () => {
  it('deletes this project profile, refuses while its lock is there, and is fine when there is none', async () => {
    const project = join(dir, 'app');
    mkdirSync(project);
    const cache = join(dir, 'cache');
    const locate = (p: string) =>
      profileDir(p, { LOCALAPPDATA: cache, XDG_CACHE_HOME: cache }, process.platform, join(dir, 'home'));
    const saved = locate(project);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    expect(await profileCommand(project, 'clear', undefined, locate)).toBe(0);
    mkdirSync(saved, { recursive: true });
    writeFileSync(join(saved, 'Cookies'), 'x');
    writeFileSync(join(saved, 'SingletonLock'), '');
    expect(await profileCommand(project, 'clear', undefined, locate)).toBe(1);
    expect(existsSync(join(saved, 'Cookies'))).toBe(true);
    rmSync(join(saved, 'SingletonLock'));
    expect(await profileCommand(project, 'clear', undefined, locate)).toBe(0);
    expect(existsSync(saved)).toBe(false);
    expect(await profileCommand(project, 'wipe', undefined, locate)).toBe(1);
  });
});
