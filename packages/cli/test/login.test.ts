import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PersistentLauncher } from '@lightpath-dev/browser';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { profileCheck } from '../src/doctor.js';
import { enableProfile, init } from '../src/init.js';
import { login } from '../src/login.js';

// D-163: lightpath login, init --profile and doctor's profile check.

let dir: string;
let project: string;
let saved: string;
const locate = () => saved;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lightpath-login-'));
  project = join(dir, 'app');
  mkdirSync(project);
  saved = join(dir, 'cache', 'profile');
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** A launcher with no browser: one page that records where it went, and a close count. */
function fakeLauncher() {
  const seen = { opened: [] as string[], closed: 0, headless: undefined as boolean | undefined, args: 0 };
  const page = {
    goto: async (url: string) => {
      seen.opened.push(url);
    },
    on: () => page,
  };
  const launch: PersistentLauncher = async (_dir, o) => {
    seen.headless = o.headless;
    seen.args = o.args?.length ?? 0;
    return {
      pages: () => [page],
      newPage: async () => page,
      on: () => undefined,
      close: async () => {
        seen.closed++;
      },
    } as unknown as Awaited<ReturnType<PersistentLauncher>>;
  };
  return { seen, launch };
}

describe('lightpath login (D-163)', () => {
  it('opens the URL on the saved profile, lets the person sign in, then closes it', async () => {
    const lines: string[] = [];
    const { seen, launch } = fakeLauncher();
    let signedIn = 0;
    const code = await login({
      cwd: project,
      url: 'http://localhost:5173/login?next=/cart',
      out: (l) => lines.push(l),
      locate,
      launch,
      signIn: async () => {
        signedIn++;
      },
    });
    expect(code).toBe(0);
    expect(seen.opened).toEqual(['http://localhost:5173/login?next=/cart']);
    expect(signedIn).toBe(1);
    expect(seen.closed).toBe(1);
    // A window for a person, and no debugging port.
    expect(seen.headless).toBe(false);
    expect(seen.args).toBe(0);
    const text = lines.join('\n');
    expect(text).toContain('Use a test account');
    expect(text).toContain('opening http://localhost:5173/login on the saved browser profile');
    expect(text).not.toContain('next=');
    expect(text).toContain('Turn it on: npx @lightpath-dev/cli init --profile');
    // launchPersistent pins the browser in the profile, outside the project.
    expect(existsSync(join(saved, 'lightpath-profile.json'))).toBe(true);
    expect(existsSync(join(project, '.lightpath'))).toBe(false);
  });

  it('opens the config url by default, and says nothing about "profile" when it is on', async () => {
    writeFileSync(
      join(project, 'lightpath.config.json'),
      JSON.stringify({ url: 'http://localhost:5173', profile: true }),
    );
    const lines: string[] = [];
    const { seen, launch } = fakeLauncher();
    const code = await login({
      cwd: project,
      out: (l) => lines.push(l),
      locate,
      launch,
      signIn: async () => {},
    });
    expect(code).toBe(0);
    expect(seen.opened).toEqual(['http://localhost:5173/']);
    expect(lines.join('\n')).not.toContain('init --profile');
  });

  it('needs an http(s) URL', async () => {
    const lines: string[] = [];
    const { seen, launch } = fakeLauncher();
    expect(await login({ cwd: project, out: (l) => lines.push(l), locate, launch })).toBe(1);
    expect(lines.join('\n')).toContain('npx @lightpath-dev/cli login http://localhost:5173/login');
    expect(
      await login({ cwd: project, url: 'file:///etc/passwd', out: (l) => lines.push(l), locate, launch }),
    ).toBe(1);
    expect(lines.at(-1)).toContain('is not an http(s) URL');
    expect(seen.opened).toEqual([]);
  });

  it("refuses while the profile's lock is there, with D-158's message, and opens nothing", async () => {
    mkdirSync(saved, { recursive: true });
    writeFileSync(join(saved, 'SingletonLock'), '');
    const lines: string[] = [];
    const { seen, launch } = fakeLauncher();
    const code = await login({
      cwd: project,
      url: 'http://localhost:5173',
      out: (l) => lines.push(l),
      locate,
      launch,
      signIn: async () => {},
    });
    expect(code).toBe(1);
    expect(seen.opened).toEqual([]);
    const text = lines.join('\n');
    expect(text).toContain('The saved browser profile is in use');
    expect(text).toContain('rm -f');
  });
});

describe('lightpath init --profile (D-163)', () => {
  const config = () => join(project, 'lightpath.config.json');
  const read = () => JSON.parse(readFileSync(config(), 'utf8'));

  it('alone: sets "profile": true and keeps every other key; a second run changes nothing', async () => {
    writeFileSync(config(), JSON.stringify({ command: 'npm run dev', cdpPort: 9333 }));
    const lines: string[] = [];
    expect(await enableProfile(project, (l) => lines.push(l))).toBe(0);
    expect(read()).toEqual({ command: 'npm run dev', cdpPort: 9333, profile: true });
    expect(lines[0]).toMatch(/^updated +lightpath\.config\.json$/);
    expect(lines[1]).toContain('Use a test account');
    lines.length = 0;
    expect(await enableProfile(project, (l) => lines.push(l))).toBe(0);
    expect(lines[0]).toMatch(/^unchanged +lightpath\.config\.json$/);
  });

  it('alone: creates the file, and leaves a file that is not JSON as is', async () => {
    expect(await enableProfile(project, () => {})).toBe(0);
    expect(read()).toEqual({ profile: true });
    writeFileSync(config(), '{ // a comment\n "command": "npm run dev" }');
    const lines: string[] = [];
    expect(await enableProfile(project, (l) => lines.push(l))).toBe(1);
    expect(readFileSync(config(), 'utf8')).toBe('{ // a comment\n "command": "npm run dev" }');
    expect(lines.join('\n')).toContain('"profile": true');
  });

  it('with --agent: the agent setup and "profile": true; without --profile, no "profile" key', async () => {
    writeFileSync(join(project, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }));
    const base = {
      cwd: project,
      agent: 'claude-code' as const,
      version: '0.1.5',
      tools: ['run_action'],
      platform: 'linux' as const,
      out: () => {},
    };
    expect(await init(base)).toBe(0);
    expect(read().profile).toBeUndefined();
    expect(await init({ ...base, profile: true })).toBe(0);
    expect(read()).toMatchObject({ command: 'npm run dev', autoStart: true, profile: true });
  });
});

describe('doctor: saved browser profile (D-158, D-163)', () => {
  const run = () => profileCheck(project, undefined, locate).run();
  const config = (c: object) => writeFileSync(join(project, 'lightpath.config.json'), JSON.stringify(c));
  const made = () => {
    mkdirSync(saved, { recursive: true });
    writeFileSync(join(saved, 'lightpath-profile.json'), '{"channel":"chrome"}');
  };

  it('off: says so, and says when a saved profile exists anyway', async () => {
    expect(await run()).toEqual({ ok: true, detail: 'off (a fresh browser profile each run)' });
    made();
    const off = await run();
    expect(off.ok).toBe(true);
    expect(off.detail).toContain(`off, but a saved profile exists in ${saved} (made with chrome)`);
  });

  it('on: not made yet points at lightpath login; made says the browser', async () => {
    config({ profile: true });
    expect((await run()).detail).toContain('not made yet; sign in once with: npx @lightpath-dev/cli login');
    made();
    const on = await run();
    expect(on.detail).toContain('(made with chrome)');
    expect(on.warn).toBeUndefined();
  });

  it('warns when "cdpPort" is on too: any local program could drive the signed-in browser', async () => {
    config({ profile: true, cdpPort: 9333 });
    const both = await run();
    expect(both.ok).toBe(true);
    expect(both.warn).toBe(true);
    expect(both.detail).toContain('"cdpPort" is on too');
    // QA 0.1.8 m4: which setting to change, and where.
    expect(both.detail).toContain(
      `remove "cdpPort" from ${join(project, 'lightpath.config.json')} (Playwright MCP then can't attach), or set "profile": false there`,
    );
  });
});
