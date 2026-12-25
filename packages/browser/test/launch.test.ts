import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext } from 'playwright-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  heldLock,
  INSTALL_CHROMIUM,
  launchPersistent,
  lockMessage,
  type PersistentLauncher,
  PROFILE_META,
} from '../src/launch.js';

// The saved profile's launch rules (D-158), with a fake launcher: no browser starts.
let dir: string;
beforeEach(() => {
  dir = join(mkdtempSync(join(tmpdir(), 'lightpath-profile-')), 'profile');
});
afterEach(() => rmSync(join(dir, '..'), { recursive: true, force: true }));

const context = {} as BrowserContext;
/** A launcher that starts only the listed channels ('chromium' = Playwright's own), and records calls. */
function fake(works: string[]) {
  const calls: { channel: string; serviceWorkers: string; viewport: null }[] = [];
  const launch: PersistentLauncher = async (_dir, o) => {
    const channel = o.channel ?? 'chromium';
    calls.push({ channel, serviceWorkers: o.serviceWorkers, viewport: o.viewport });
    if (!works.includes(channel)) throw new Error(`${channel} is not installed\nmore detail`);
    return context;
  };
  return { launch, calls };
}

describe('launchPersistent (D-158)', () => {
  it('records the browser that started, with service workers blocked, and starts only that one later', async () => {
    const first = fake(['msedge', 'chromium']);
    expect(await launchPersistent(dir, {}, first.launch)).toBe(context);
    expect(first.calls.map((c) => c.channel)).toEqual(['chrome', 'msedge']);
    expect(first.calls.every((c) => c.serviceWorkers === 'block' && c.viewport === null)).toBe(true);
    expect(JSON.parse(readFileSync(join(dir, PROFILE_META), 'utf8'))).toEqual({ channel: 'msedge' });

    const second = fake(['chrome', 'msedge']);
    await launchPersistent(dir, {}, second.launch);
    expect(second.calls.map((c) => c.channel)).toEqual(['msedge']);
  });

  it('fails clearly, without falling back, when the pinned browser does not start', async () => {
    await launchPersistent(dir, {}, fake(['chrome']).launch);
    const later = fake(['msedge', 'chromium']);
    await expect(launchPersistent(dir, {}, later.launch)).rejects.toThrow(
      /made with chrome, and it didn't start[\s\S]*Install chrome again, or start over with a new profile: npx @lightpath-dev\/cli profile clear/,
    );
    expect(later.calls.map((c) => c.channel)).toEqual(['chrome']);
    await expect(launchPersistent(dir, { channel: 'msedge' }, later.launch)).rejects.toThrow(
      /made with chrome, not msedge/,
    );
  });

  // QA 0.1.8 M3: a bare `npx playwright install chromium` runs today's Playwright, whose Chromium
  // build this playwright-core doesn't look for.
  it('names the install command for the pinned playwright-core when no browser starts', async () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(INSTALL_CHROMIUM).toBe(`npx playwright@${pkg.dependencies['playwright-core']} install chromium`);
    await expect(launchPersistent(dir, {}, fake([]).launch)).rejects.toThrow(
      `Install Google Chrome or Microsoft Edge, or run: ${INSTALL_CHROMIUM}`,
    );
    await launchPersistent(dir, {}, fake(['chromium']).launch);
    await expect(launchPersistent(dir, {}, fake([]).launch)).rejects.toThrow(
      `Install it again (${INSTALL_CHROMIUM}), or start over with a new profile: npx @lightpath-dev/cli profile clear`,
    );
  });

  it('names a held lock and the commands that remove it, in cmd and POSIX forms', async () => {
    await launchPersistent(dir, {}, fake(['chrome']).launch);
    writeFileSync(join(dir, 'SingletonLock'), '');
    const err = await launchPersistent(dir, {}, fake([]).launch).catch((e: Error) => e);
    const lock = join(dir, 'SingletonLock');
    expect((err as Error).message).toBe(lockMessage(lock, ['chrome: chrome is not installed']));
    expect((err as Error).message).toContain(`cmd:   del "${lock.replace(/\//g, '\\')}"`);
    expect((err as Error).message).toContain(`POSIX: rm -f "${lock.replace(/\\/g, '/')}"`);
  });

  // Symlinks need admin rights on Windows, and Chrome's Windows lock is a plain file.
  it.skipIf(process.platform === 'win32')(
    "doesn't count a SingletonLock whose process is gone on this host (D-163)",
    async () => {
      mkdirSync(dir, { recursive: true });
      const lock = join(dir, 'SingletonLock');
      symlinkSync(`${hostname()}-${process.pid}`, lock);
      expect(await heldLock(dir)).toBe(lock);
      rmSync(lock);
      // A pid above Linux's and macOS's limits is never running.
      symlinkSync(`${hostname()}-99999999`, lock);
      expect(await heldLock(dir)).toBeUndefined();
      rmSync(lock);
      // Another host's lock (a shared folder) counts: its process can't be checked from here.
      symlinkSync('another-host-99999999', lock);
      expect(await heldLock(dir)).toBe(lock);
    },
  );

  it.skipIf(process.platform === 'win32')('makes the folder user-only on macOS and Linux', async () => {
    await launchPersistent(dir, {}, fake(['chrome']).launch);
    expect(statSync(dir).mode & 0o777).toBe(0o700);
  });
});
