import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  detectNext,
  findEdgeFiles,
  NEXT_CONFIG_FILES,
  nextBundler,
  nextDevArgs,
  type PackageJson,
} from '../src/detect.js';
import { envCommand, nextChecks, nodeOptionsResult, scriptNodeOptions } from '../src/doctor.js';
import { AGENT_SETUP, BLOCK_START, devCommand, type InitAgent, init } from '../src/init.js';
import { parseJsonc } from '../src/jsonc.js';

// D-178: Next.js in init and doctor. Each app below is laid out the way create-next-app 16 and
// real projects lay them out: next.config in each form Next reads, App Router and Pages Router,
// the src/ folder, and MCP configs that already list other servers.

const TOOLS = ['run_action', 'list_traces', 'get_trace', 'find_code_for_action', 'diff_traces'];
const V = '9.9.9';
const OWN_AGENT =
  'C:\\Program Files\\nodejs\\node_modules\\@lightpath-dev\\cli\\node_modules\\@lightpath-dev\\node-agent\\dist\\register.js';

let dir: string;
let lines: string[];

beforeEach(async () => {
  // A space in the path, like "C:\Users\Jane Doe\my app".
  dir = await mkdtemp(join(tmpdir(), 'lightpath next '));
  lines = [];
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function write(file: string, text: string) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text);
}
const read = (file: string) => readFileSync(join(dir, file), 'utf8');

/** A create-next-app 16 package.json, with `scripts` and the `next` range overridable. */
function nextPkg(
  scripts: Record<string, string> = { dev: 'next dev', build: 'next build', start: 'next start' },
  next = '16.5.3',
  where: 'dependencies' | 'devDependencies' = 'dependencies',
): PackageJson {
  const pkg = {
    name: 'harbor',
    private: true,
    scripts,
    [where]: { next, react: '19.3.1', 'react-dom': '19.3.1' },
  };
  write('package.json', JSON.stringify(pkg, null, 2));
  return pkg;
}
const install = (version: string) =>
  write('node_modules/next/package.json', JSON.stringify({ name: 'next', version }));
const nextConfigTs = `import type { NextConfig } from 'next';\n\nconst nextConfig: NextConfig = {\n  reactStrictMode: true,\n};\n\nexport default nextConfig;\n`;

describe('detectNext', () => {
  for (const file of NEXT_CONFIG_FILES) {
    it(`finds a Next.js app by next in dependencies plus ${file}`, () => {
      const pkg = nextPkg({ build: 'next build' });
      write(file, file.endsWith('ts') ? nextConfigTs : 'export default { reactStrictMode: true };\n');
      expect(detectNext(dir, pkg)).toMatchObject({
        declared: '16.5.3',
        configFile: file,
        devScript: undefined,
      });
    });
  }

  it('finds one by next in devDependencies plus a next dev script, with no config file', () => {
    const pkg = nextPkg({ dev: 'next dev -p 7830' }, '^16.5.0', 'devDependencies');
    expect(detectNext(dir, pkg)).toMatchObject({
      declared: '^16.5.0',
      configFile: undefined,
      devScript: 'dev',
    });
  });

  it('reads the installed version, and lists the router folders that exist', () => {
    const pkg = nextPkg();
    install('16.5.3');
    write('src/app/page.tsx', 'export default function Page() { return null; }\n');
    write('pages/api/legacy.ts', 'export default function handler() {}\n');
    expect(detectNext(dir, pkg)).toMatchObject({ installed: '16.5.3', routers: ['src/app', 'pages'] });
  });

  it('is undefined for nearby inputs that are not a Next.js app', () => {
    // next.config.cjs isn't a name next 16.5.3 reads, and next start/build aren't next dev.
    write('next.config.cjs', 'module.exports = {};\n');
    expect(detectNext(dir, nextPkg({ start: 'next start', build: 'next build' }))).toBeUndefined();
    // A next.config without next in package.json.
    write('next.config.mjs', 'export default {};\n');
    expect(detectNext(dir, { scripts: { dev: 'vite' }, dependencies: { vite: '7.0.0' } })).toBeUndefined();
    // A tool whose name only starts with "next", with no next.config.
    rmSync(join(dir, 'next.config.mjs'));
    expect(detectNext(dir, nextPkg({ dev: 'nextjs-helper dev' }))).toBeUndefined();
  });

  it('prefers the dev script, else the first script that runs next dev', () => {
    write('next.config.mjs', 'export default {};\n');
    expect(
      detectNext(dir, nextPkg({ dev: 'node dev.mjs', 'dev:next': 'next dev --webpack' }))?.devScript,
    ).toBe('dev:next');
    expect(
      detectNext(dir, nextPkg({ 'dev:a': 'next dev', dev: 'cross-env FOO=1 next dev' }))?.devScript,
    ).toBe('dev');
    expect(detectNext(dir, nextPkg({ dev: 'node dev.mjs' }))?.devScript).toBeUndefined();
  });
});

describe('nextDevArgs and nextBundler', () => {
  it('reads the flags after next dev, up to the next command', () => {
    expect(nextDevArgs('next dev')).toEqual([]);
    expect(nextDevArgs('npx next dev --turbopack -p 7830 && echo done')).toEqual([
      '--turbopack',
      '-p',
      '7830',
    ]);
    expect(nextDevArgs('cross-env NODE_OPTIONS=--inspect next dev --webpack')).toEqual(['--webpack']);
    expect(nextDevArgs('next build && next start')).toBeUndefined();
    expect(nextDevArgs('next development')).toBeUndefined();
  });

  it('picks the bundler the way each next major does', () => {
    expect(nextBundler(16, [])).toBe('turbopack');
    expect(nextBundler(16, ['--turbo'])).toBe('turbopack');
    expect(nextBundler(16, ['--webpack'])).toBe('webpack');
    expect(nextBundler(16, ['--custom-webpack'])).toBe('webpack');
    expect(nextBundler(15, [])).toBe('webpack');
    expect(nextBundler(15, ['--turbopack'])).toBe('turbopack');
    expect(nextBundler(14, ['--turbo'])).toBe('turbopack');
  });
});

describe('findEdgeFiles', () => {
  it('lists edge routes and edge middleware, and leaves Node.js code out', () => {
    write('middleware.ts', "export function middleware() {}\nexport const config = { matcher: '/lab' };\n");
    write(
      'src/middleware.ts',
      "export const config = { runtime: 'nodejs' };\nexport function middleware() {}\n",
    );
    write('proxy.ts', 'export function proxy() {}\n');
    write('app/api/edge/route.ts', "export const runtime = 'edge';\nexport function GET() {}\n");
    write('app/api/node/route.ts', "export const runtime = 'nodejs';\nexport function GET() {}\n");
    write('src/app/x/page.tsx', 'export const runtime = "experimental-edge";\nexport default () => null;\n');
    write(
      'pages/api/e.ts',
      "export const config = { runtime: 'edge' };\nexport default () => new Response('');\n",
    );
    write('pages/api/n.ts', 'export default function handler() {}\n');
    write('app/node_modules/x/route.ts', "export const runtime = 'edge';\n");
    write('app/.cache/route.ts', "export const runtime = 'edge';\n");
    expect(findEdgeFiles(dir)).toEqual({
      files: ['middleware.ts', 'app/api/edge/route.ts', 'src/app/x/page.tsx', 'pages/api/e.ts'],
      truncated: false,
    });
  });
});

describe('lightpath init on a Next.js app', () => {
  const run = (agent: InitAgent, platform: NodeJS.Platform = 'linux') =>
    init({ cwd: dir, agent, version: V, tools: TOOLS, platform, out: (l) => lines.push(l) });

  // An MCP config that already lists another server, in each agent's shape.
  const existing = {
    'claude-code':
      '{\n  "mcpServers": {\n    "github": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-github"] }\n  }\n}\n',
    cursor:
      '{\n\t"mcpServers": {\n\t\t"postgres": {\n\t\t\t"command": "npx",\n\t\t\t"args": ["-y", "@modelcontextprotocol/server-postgres", "postgres://localhost/db"]\n\t\t}\n\t}\n}\n',
    vscode:
      '{\n  // Added by the team\n  "servers": {\n    "playwright": { "type": "stdio", "command": "npx", "args": ["@playwright/mcp@0.0.88"] },\n  },\n}\n',
  } as const;

  for (const agent of ['claude-code', 'cursor', 'vscode'] as const) {
    for (const platform of ['linux', 'win32'] as const) {
      it(`${agent} on ${platform}: keeps the other server and Next's AGENTS.md block, then changes nothing`, async () => {
        nextPkg();
        install('16.5.3');
        write('next.config.ts', nextConfigTs);
        write('app/page.tsx', 'export default function Page() { return null; }\n');
        const setup = AGENT_SETUP[agent];
        write(setup.file, existing[agent]);
        // next dev 16.5.3 writes this block into AGENTS.md (generate-agent-files.js).
        const nextBlock =
          '<!-- BEGIN:nextjs-agent-rules -->\n\n## This is NOT the Next.js you know\n\n<!-- END:nextjs-agent-rules -->\n';
        write('AGENTS.md', nextBlock);

        expect(await run(agent, platform)).toBe(0);
        const config = parseJsonc(read(setup.file)) as Record<
          string,
          Record<string, { command: string; args: string[] }>
        >;
        const servers = config[setup.key] as Record<string, { command: string; args: string[] }>;
        expect(Object.keys(servers)).toHaveLength(2);
        expect(servers.lightpath?.command).toBe(platform === 'win32' ? 'cmd' : 'npx');
        expect(servers.lightpath?.args.slice(0, platform === 'win32' ? 2 : 0)).toEqual(
          platform === 'win32' ? ['/c', 'npx'] : [],
        );
        expect(read(setup.file)).toContain(existing[agent].split('\n')[2]?.trim() ?? '');
        expect(JSON.parse(read('lightpath.config.json')).command).toBe('npm run dev');
        expect(read('AGENTS.md').startsWith(nextBlock)).toBe(true);
        expect(read('AGENTS.md')).toContain(BLOCK_START);
        expect(lines).toContain(
          'note      Next.js app (next 16.5.3; "dev" runs next dev with Turbopack). Check it with: lightpath doctor',
        );

        const before = [setup.file, 'lightpath.config.json', 'AGENTS.md'].map(read);
        lines = [];
        expect(await run(agent, platform)).toBe(0);
        expect([setup.file, 'lightpath.config.json', 'AGENTS.md'].map(read)).toEqual(before);
        expect(lines.filter((l) => /^(created|updated)/.test(l))).toEqual([]);
      });
    }
  }

  it('names webpack when the dev script picks it, and the declared range when next is not installed', async () => {
    nextPkg({ dev: 'next dev --webpack -p 7831' }, '^16.5.0');
    expect(await run('claude-code')).toBe(0);
    expect(lines).toContain(
      'note      Next.js app (next ^16.5.0, not installed; "dev" runs next dev with webpack). Check it with: lightpath doctor',
    );
  });

  it('prints no Next.js line for an app that is not one', async () => {
    write('package.json', JSON.stringify({ scripts: { dev: 'vite' } }));
    await run('claude-code');
    expect(lines.some((l) => l.includes('Next.js'))).toBe(false);
  });
});

describe('devCommand on a Next.js app', () => {
  it('runs the dev script with the lockfile package manager, as for any app', () => {
    const pkg = nextPkg({ dev: 'next dev' });
    write('pnpm-lock.yaml', '');
    expect(devCommand(dir, pkg)).toBe('pnpm run dev');
  });
  it('with no dev script, runs the script that runs next dev', () => {
    const pkg = nextPkg({ 'dev:web': 'next dev --webpack', build: 'next build' });
    expect(devCommand(dir, pkg)).toBe('npm run dev:web');
    write('yarn.lock', '');
    expect(devCommand(dir, pkg)).toBe('yarn dev:web');
  });
  it('with no script that runs next dev, runs next dev through the package manager', () => {
    const pkg = nextPkg({ build: 'next build' });
    write('next.config.mjs', 'export default {};\n');
    expect(devCommand(dir, pkg)).toBe('npx next dev');
    write('bun.lock', '');
    expect(devCommand(dir, pkg)).toBe('bunx next dev');
  });
});

describe('lightpath doctor on a Next.js app (nextChecks)', () => {
  const results = async (env: NodeJS.ProcessEnv = {}, platform: NodeJS.Platform = 'linux') => {
    const checks = await nextChecks(dir, undefined, { env, platform, agentPath: OWN_AGENT });
    return Object.fromEntries(await Promise.all(checks.map(async (c) => [c.name, await c.run()] as const)));
  };

  it('has no checks for an app that is not Next.js', async () => {
    write('package.json', JSON.stringify({ scripts: { dev: 'vite' } }));
    expect(await nextChecks(dir)).toEqual([]);
  });

  it('passes a create-next-app 16.5.3 app', async () => {
    nextPkg();
    install('16.5.3');
    write('next.config.ts', nextConfigTs);
    write('app/page.tsx', 'export default function Page() { return null; }\n');
    expect(await results()).toEqual({
      'Next.js version': { ok: true, detail: 'next 16.5.3 (tested: 16.5.x); app' },
      'Next.js dev command': { ok: true, detail: '"dev" is next dev (Turbopack)' },
      NODE_OPTIONS: { ok: true, detail: 'not set' },
      'Edge runtime': { ok: true, detail: 'none found (middleware, app)' },
    });
  });

  it('fails when next is not installed, with the install command', async () => {
    nextPkg();
    write('pnpm-lock.yaml', '');
    expect((await results())['Next.js version']).toEqual({
      ok: false,
      detail: "next 16.5.3 is in package.json but isn't installed here. Run: pnpm install",
    });
  });

  it('warns on an untested version, with the command for the tested one', async () => {
    nextPkg({ dev: 'next dev' }, '15.5.4');
    install('15.5.4');
    expect((await results())['Next.js version']).toEqual({
      ok: true,
      warn: true,
      detail:
        "next 15.5.4 isn't tested: Lightpath's Next.js tests run on 16.5.x only. To use the tested version: npm install next@16.5.3",
    });
    install('16.6.0');
    write('yarn.lock', '');
    expect((await results())['Next.js version']?.detail).toMatch(
      /next 16\.6\.0 isn't tested.*yarn add next@16\.5\.3$/,
    );
  });

  const devCheck = async (
    script: string,
    version: string,
    env: NodeJS.ProcessEnv = {},
    platform: NodeJS.Platform = 'linux',
  ) => {
    nextPkg({ dev: script }, version);
    install(version);
    return (await results(env, platform))['Next.js dev command'];
  };

  it('fails on two bundler flags, with a fix for each bundler', async () => {
    expect(await devCheck('next dev --turbopack --webpack -p 7832', '16.5.3')).toEqual({
      ok: false,
      detail:
        '"dev" is next dev --turbopack --webpack -p 7832. next dev exits with "Multiple bundler flags set". For Turbopack: npm pkg set "scripts.dev=next dev --turbopack -p 7832". For webpack: npm pkg set "scripts.dev=next dev --webpack -p 7832"',
    });
  });

  it('fails on --webpack with TURBOPACK set in the shell, with the unset command for the OS', async () => {
    expect((await devCheck('next dev --webpack', '16.5.3', { TURBOPACK: '1' }, 'win32'))?.detail).toBe(
      '"dev" is next dev --webpack. TURBOPACK=1 is set in this shell, so next dev --webpack exits with "Multiple bundler flags set". Run: Remove-Item Env:TURBOPACK (PowerShell) or set TURBOPACK= (cmd)',
    );
    expect((await devCheck('next dev --webpack', '16.5.3', { TURBOPACK: '1' }, 'linux'))?.detail).toMatch(
      /Run: unset TURBOPACK$/,
    );
    expect(await devCheck('next dev --webpack', '16.5.3')).toEqual({
      ok: true,
      detail: '"dev" is next dev --webpack (webpack)',
    });
  });

  it('fails on flags the installed version lacks', async () => {
    expect((await devCheck('next dev --webpack', '15.5.4'))?.detail).toBe(
      '"dev" is next dev --webpack. next 15.5.4 has no --webpack flag (webpack is its default before 16). Fix: npm pkg set "scripts.dev=next dev"',
    );
    expect((await devCheck('next dev --turbopack', '15.0.0'))?.detail).toBe(
      '"dev" is next dev --turbopack. next 15.0.0 has no --turbopack flag; it has --turbo. Fix: npm pkg set "scripts.dev=next dev --turbo"',
    );
    // --turbopack came in 15.0.1; --turbo works in every version.
    expect(await devCheck('next dev --turbopack', '15.0.1')).toEqual({
      ok: true,
      detail: '"dev" is next dev --turbopack (Turbopack)',
    });
    expect(await devCheck('next dev --turbo', '14.2.30')).toEqual({
      ok: true,
      detail: '"dev" is next dev --turbo (Turbopack)',
    });
    expect(await devCheck('next dev', '15.5.4')).toEqual({ ok: true, detail: '"dev" is next dev (webpack)' });
  });

  it('fails when the script sets its own NODE_OPTIONS, and says how to move it to the shell', async () => {
    expect(
      (await devCheck("cross-env NODE_OPTIONS='--inspect' next dev", '16.5.3', {}, 'win32'))?.detail,
    ).toBe(
      `"dev" is cross-env NODE_OPTIONS='--inspect' next dev. "dev" sets NODE_OPTIONS=--inspect, which replaces the --require that loads Lightpath's agent, so no server code is traced. Fix: npm pkg set "scripts.dev=next dev", then before lightpath dev run: $env:NODE_OPTIONS = '--inspect' (PowerShell) or set "NODE_OPTIONS=--inspect" (cmd)`,
    );
    expect((await devCheck('NODE_OPTIONS=--max-old-space-size=4096 next dev', '16.5.3'))?.detail).toMatch(
      /Fix: npm pkg set "scripts\.dev=next dev", then before lightpath dev run: export NODE_OPTIONS='--max-old-space-size=4096'$/,
    );
    // Keeping the inherited value keeps Lightpath's --require.
    expect((await devCheck('NODE_OPTIONS="$NODE_OPTIONS --inspect" next dev', '16.5.3'))?.ok).toBe(true);
    expect((await devCheck('cross-env NODE_OPTIONS="%NODE_OPTIONS% --inspect" next dev', '16.5.3'))?.ok).toBe(
      true,
    );
  });

  it('checks the config command, and its script when it names one', async () => {
    nextPkg({ dev: 'node dev.mjs', 'dev:web': 'next dev --webpack' }, '15.5.4');
    install('15.5.4');
    write('lightpath.config.json', JSON.stringify({ command: 'pnpm run dev:web' }));
    expect((await results())['Next.js dev command']?.detail).toMatch(
      /^"dev:web" is next dev --webpack\..*npm pkg set "scripts\.dev:web=next dev"$/,
    );
    write('lightpath.config.json', JSON.stringify({ command: 'npx next dev --webpack' }));
    expect((await results())['Next.js dev command']?.detail).toMatch(
      /Fix: set "command" in lightpath\.config\.json to: npx next dev$/,
    );
    write('lightpath.config.json', JSON.stringify({ command: 'node server.js' }));
    expect((await results())['Next.js dev command']).toEqual({
      ok: true,
      detail:
        '"command" in lightpath.config.json is node server.js, which doesn\'t run next dev directly; not checked',
    });
  });

  it("doesn't check a dev script that wraps next dev in its own file", async () => {
    write('next.config.mjs', 'export default {};\n');
    expect(await devCheck('node dev.mjs', '16.5.3')).toEqual({
      ok: true,
      detail: '"dev" is node dev.mjs, which doesn\'t run next dev directly; not checked',
    });
  });

  it('warns about edge routes and edge middleware, naming the files', async () => {
    nextPkg();
    install('16.5.3');
    write('src/middleware.ts', 'export function middleware() {}\n');
    write('src/app/api/edge/route.ts', "export const runtime = 'edge';\n");
    expect((await results())['Edge runtime']).toEqual({
      ok: true,
      warn: true,
      detail:
        "Edge runtime code isn't traced: src/middleware.ts, src/app/api/edge/route.ts. A route runs on Node.js without its runtime = 'edge' setting. middleware runs on the Edge runtime unless its config sets runtime: 'nodejs'",
    });
  });
});

describe('NODE_OPTIONS in the shell (nodeOptionsResult)', () => {
  it('fails on --inspect-brk and --inspect-wait, with the command that drops them', () => {
    expect(nodeOptionsResult('--inspect-brk', OWN_AGENT, 'win32')).toEqual({
      ok: false,
      detail:
        "--inspect-brk: --inspect-brk makes every Node process it reaches (npm, next dev, its server) wait for a debugger before it runs, so the app doesn't start until one attaches. Fix: Remove-Item Env:NODE_OPTIONS (PowerShell) or set NODE_OPTIONS= (cmd)",
    });
    expect(
      nodeOptionsResult('--max-old-space-size=4096 --inspect-wait=9230', OWN_AGENT, 'linux').detail,
    ).toMatch(/Fix: export NODE_OPTIONS='--max-old-space-size=4096'$/);
  });

  it("fails on another Lightpath agent's --require, in each spelling, and keeps the rest", () => {
    const old = 'C:/old app/node_modules/@lightpath-dev/node-agent/dist/register.js';
    for (const value of [
      `--require="${old}" --no-warnings`,
      `-r "${old}" --no-warnings`,
      `--import=file:///C:/old%20app/node_modules/@lightpath-dev/node-agent/dist/register.js --no-warnings`,
    ]) {
      const r = nodeOptionsResult(value, OWN_AGENT, 'win32');
      expect(r.ok, value).toBe(false);
      expect(r.detail).toContain('two agents would run in every Node process');
      expect(r.detail).toMatch(
        /Fix: \$env:NODE_OPTIONS = '--no-warnings' \(PowerShell\) or set "NODE_OPTIONS=--no-warnings" \(cmd\)$/,
      );
    }
  });

  it("passes this CLI's own agent, --inspect and other options", () => {
    const own = `--require="${OWN_AGENT.replace(/\\/g, '/').toLowerCase()}"`;
    expect(nodeOptionsResult(own, OWN_AGENT, 'win32')).toEqual({
      ok: true,
      detail: `${own} (lightpath dev adds its --require to it; it already loads this CLI's agent, which lightpath dev doesn't add twice)`,
    });
    expect(nodeOptionsResult('--inspect -r dotenv/config', OWN_AGENT, 'linux')).toEqual({
      ok: true,
      detail:
        "--inspect -r dotenv/config (lightpath dev adds its --require to it; --inspect is fine: next dev moves its server's inspector to the next port)",
    });
    expect(nodeOptionsResult('  ', OWN_AGENT, 'linux')).toEqual({ ok: true, detail: 'not set' });
  });
});

describe('scriptNodeOptions and envCommand', () => {
  it('finds the NODE_OPTIONS a script sets in the forms people write', () => {
    expect(scriptNodeOptions("cross-env NODE_OPTIONS='--inspect' next dev")).toEqual({
      value: '--inspect',
      rest: 'next dev',
    });
    expect(scriptNodeOptions('cross-env NODE_OPTIONS=--inspect NEXT_TELEMETRY_DISABLED=1 next dev')).toEqual({
      value: '--inspect',
      rest: 'cross-env NEXT_TELEMETRY_DISABLED=1 next dev',
    });
    expect(scriptNodeOptions('set NODE_OPTIONS=--inspect&& next dev')).toEqual({
      value: '--inspect',
      rest: 'next dev',
    });
    expect(scriptNodeOptions('NODE_OPTIONS="--inspect --trace-warnings" next dev -p 7833')).toEqual({
      value: '--inspect --trace-warnings',
      rest: 'next dev -p 7833',
    });
    expect(scriptNodeOptions('next dev')).toBeUndefined();
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a shell variable, not a template.
    expect(scriptNodeOptions('NODE_OPTIONS="${NODE_OPTIONS} --inspect" next dev')).toBeUndefined();
  });

  it('quotes values for PowerShell, cmd and POSIX shells', () => {
    expect(envCommand('NODE_OPTIONS', "--title=it's", 'win32')).toBe(
      `$env:NODE_OPTIONS = '--title=it''s' (PowerShell) or set "NODE_OPTIONS=--title=it's" (cmd)`,
    );
    expect(envCommand('NODE_OPTIONS', "--title=it's", 'darwin')).toBe(
      `export NODE_OPTIONS='--title=it'\\''s'`,
    );
    expect(envCommand('NODE_OPTIONS', '', 'linux')).toBe('unset NODE_OPTIONS');
  });
});
