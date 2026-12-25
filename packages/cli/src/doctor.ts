import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { heldLock, launchBrowser, PROFILE_META } from '@lightpath-dev/browser';
import { findDiscovery } from '@lightpath-dev/daemon';
import { registerUrl } from '@lightpath-dev/node-agent';
import { DISCOVERY_FILE } from '@lightpath-dev/protocol';
import pc from 'picocolors';
import { CONFIG_FILE, ConfigError, loadConfig } from './config.js';
import { nodeVersionProblem } from './env.js';
import {
  AGENT_SETUP,
  AGENTS,
  agentsBlock,
  CLI,
  devCommand,
  findBlock,
  INIT_AGENTS,
  mcpCommand,
  PACKAGE,
  parseJson,
  SERVER_NAME,
} from './init.js';
import { parseJsonc } from './jsonc.js';
import { VERSION } from './main.js';
import {
  brokenNpxDir,
  npxVersionArgs,
  type ProbeResult,
  probeMcpCommand,
  removeDirCommand,
  serverToolNames,
  type WarmResult,
  warmNpx,
} from './mcp-probe.js';
import { startCommand } from './open.js';
import { profileDir, projectDirOf } from './profile.js';

export interface Check {
  name: string;
  /** `warn`: passes, with a risk the person should know about (printed with "!"). */
  run: () => Promise<{ ok: boolean; detail: string; warn?: boolean }>;
}

/** `lightpath doctor`: checks the environment and explains what to fix. */
export async function doctor(cwd: string, configFile?: string): Promise<number> {
  const checks: Check[] = [
    {
      name: 'Node.js version',
      run: async () => {
        const problem = nodeVersionProblem(process.version);
        return { ok: !problem, detail: problem ?? process.version };
      },
    },
    {
      name: 'Chromium-based browser',
      run: async () => {
        try {
          const browser = await launchBrowser({ headless: true });
          const version = browser.version();
          await browser.close();
          return { ok: true, detail: version };
        } catch (err) {
          return { ok: false, detail: (err as Error).message };
        }
      },
    },
    {
      name: 'Node agent',
      run: async () => {
        const path = fileURLToPath(registerUrl);
        return existsSync(path)
          ? { ok: true, detail: path }
          : { ok: false, detail: `missing ${path}; reinstall @lightpath-dev/cli` };
      },
    },
    {
      name: 'Config file',
      run: async () => {
        try {
          const loaded = await loadConfig(cwd, configFile);
          if (!loaded) return { ok: true, detail: `none (optional; see ${CONFIG_FILE} in the README)` };
          const keys = Object.keys(loaded.config).filter((k) => k !== '$schema');
          return { ok: true, detail: `${loaded.path} (${keys.join(', ') || 'empty'})` };
        } catch (err) {
          if (err instanceof ConfigError) return { ok: false, detail: err.message };
          throw err;
        }
      },
    },
    profileCheck(cwd, configFile),
    {
      name: 'Daemon for this workspace',
      run: async () => {
        // Look where `lightpath mcp` looks: here, then each parent (D-102).
        const found = await findDiscovery(cwd);
        if (!found) return { ok: true, detail: `not running (start it with: ${await startCommand(cwd)})` };
        const { root, info } = found;
        const where = root === resolve(cwd) ? '' : ` (started in ${root})`;
        try {
          const res = await fetch(`http://127.0.0.1:${info.port}/v1/health`);
          return { ok: res.ok, detail: `running on port ${info.port}, pid ${info.pid}${where}` };
        } catch {
          return {
            ok: false,
            detail: `stale ${join(root, DISCOVERY_FILE)} (port ${info.port} not answering); delete it: ${deleteFileCommand(join(root, DISCOVERY_FILE))}`,
          };
        }
      },
    },
    ...(await setupChecks(cwd, configFile, { warm: warmNpx })),
    cdpPortCheck(cwd, configFile),
  ];

  let failed = 0;
  for (const check of checks) {
    const { ok, detail, warn } = await check.run();
    if (!ok) failed++;
    const mark = !ok ? pc.red('✗') : warn ? pc.yellow('!') : pc.green('✓');
    process.stdout.write(`${mark} ${check.name}: ${detail}\n`);
  }
  return failed === 0 ? 0 : 1;
}

/** The command that deletes one file: `del` works in cmd and PowerShell, `rm -f` in POSIX shells. */
export function deleteFileCommand(path: string, platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? `del "${path}"` : `rm -f "${path}"`;
}

/**
 * D-161: with `cdpPort`, whether Chrome's debugging port answers, and that it is Lightpath's: a
 * port that answers while no `lightpath dev` runs here is another program's browser, which
 * Playwright MCP would drive instead.
 */
export function cdpPortCheck(cwd: string, configFile?: string): Check {
  return {
    name: 'Debugging port (cdpPort)',
    run: async () => {
      let port: number | undefined;
      try {
        port = (await loadConfig(cwd, configFile))?.config.cdpPort;
      } catch {
        return { ok: true, detail: 'not checked (see Config file)' };
      }
      if (port === undefined)
        return { ok: true, detail: 'off (no debugging port; Playwright MCP has nothing to attach to)' };
      const where = `127.0.0.1:${port}`;
      const answers = await fetch(`http://${where}/json/version`, { signal: AbortSignal.timeout(2000) })
        .then(async (r) =>
          r.ok ? (((await r.json()) as { Browser?: string }).Browser ?? 'a browser') : undefined,
        )
        .catch(() => undefined);
      const found = await findDiscovery(cwd);
      const running =
        found !== undefined &&
        (await fetch(`http://127.0.0.1:${found.info.port}/v1/health`, {
          signal: AbortSignal.timeout(2000),
        }).then(
          (r) => r.ok,
          () => false,
        ));
      if (answers && running)
        return { ok: true, detail: `${where} answers (${answers}); Playwright MCP can attach` };
      if (answers) {
        return {
          ok: false,
          detail: `${where} answers (${answers}), but lightpath dev isn't running here, so it isn't Lightpath's browser. Stop that program, or set another "cdpPort" in ${CONFIG_FILE}`,
        };
      }
      if (running) {
        return {
          ok: false,
          detail: `lightpath dev is running, but ${where} doesn't answer. Stop it and start it again: ${await startCommand(cwd)}`,
        };
      }
      return { ok: true, detail: `${where} opens when lightpath dev starts` };
    },
  };
}

export interface SetupCheckOptions {
  platform?: NodeJS.Platform;
  version?: string;
  /** Starts an MCP command; tests pass a fake. */
  probe?: typeof probeMcpCommand;
  /** The tool names this CLI ships; tests pass a fixed list. */
  tools?: readonly string[];
  /**
   * Runs an npx entry's `--version` form to the end before the probe (D-157), so the probe's
   * time limit never stops a first install. `doctor` passes `warmNpx`; unset, nothing runs.
   */
  warm?: typeof warmNpx;
}

/**
 * Checks what `lightpath init` wrote (design section 10.2, D-120): each agent's MCP config, the
 * command's form for this OS, that the command starts offline and lists this CLI's tools, the
 * AGENTS.md and CLAUDE.md blocks, and the config file's `command` and `autoStart`.
 */
export async function setupChecks(
  cwd: string,
  configFile?: string,
  options: SetupCheckOptions = {},
): Promise<Check[]> {
  const platform = options.platform ?? process.platform;
  const version = options.version ?? VERSION;
  const probe = options.probe ?? probeMcpCommand;
  const warm = options.warm;
  const tools = options.tools ?? (await serverToolNames(version));
  const expected = mcpCommand(version, platform);
  const checks: Check[] = [];
  type Started = { warm: WarmResult | undefined; result: ProbeResult };
  const started = new Map<string, Promise<Started>>();
  let configured = 0;
  /** The agents whose config names Lightpath: their init rewrites the AGENTS.md block too. */
  const found: string[] = [];
  const initFix = () => `${CLI} init --agent ${found[0] ?? `<${INIT_AGENTS.join('|')}>`}`;

  for (const agent of AGENTS) {
    const setup = AGENT_SETUP[agent];
    const raw = await readFile(join(cwd, setup.file), 'utf8').catch(() => undefined);
    if (raw === undefined) continue;
    // Comments and trailing commas are fine (D-151): VS Code allows them in its config files.
    const json = parseJsonc(raw) as Record<string, Record<string, unknown> | undefined> | undefined;
    const name = `${setup.name} MCP config`;
    if (json === undefined || typeof json !== 'object' || json === null) {
      if (raw.includes(`"${SERVER_NAME}"`)) {
        configured++;
        found.push(agent);
        checks.push({
          name,
          run: async () => ({
            ok: false,
            detail: `${setup.file} isn't valid JSON, so it can't be checked; fix the file, then run: ${CLI} init --agent ${agent}`,
          }),
        });
      }
      continue;
    }
    const entry = json[setup.key]?.[SERVER_NAME] as
      | { type?: unknown; command?: unknown; args?: unknown }
      | undefined;
    if (entry === undefined) continue;
    configured++;
    found.push(agent);
    checks.push({
      name,
      run: async () => {
        const command = entry.command;
        const args = entry.args;
        if (
          typeof command !== 'string' ||
          !Array.isArray(args) ||
          !args.every((a) => typeof a === 'string')
        ) {
          return {
            ok: false,
            detail: `${setup.file}: "${SERVER_NAME}" needs a string "command" and string "args"`,
          };
        }
        if (setup.extra.type && entry.type !== setup.extra.type) {
          return { ok: false, detail: `${setup.file}: "${SERVER_NAME}" needs "type": "${setup.extra.type}"` };
        }
        const shown = [command, ...args].join(' ');
        if (platform === 'win32' && command === 'npx') {
          return {
            ok: false,
            detail: `${setup.file} starts a bare npx, which a client can't start on Windows without a shell. Use "command": "cmd", "args": ${JSON.stringify(expected.args)} (${CLI} init --agent ${agent} writes it)`,
          };
        }
        if (platform !== 'win32' && command === 'cmd') {
          return {
            ok: false,
            detail: `${setup.file} starts "cmd", which exists only on Windows. Use "command": "npx", "args": ${JSON.stringify(expected.args)} (${CLI} init --agent ${agent} writes it)`,
          };
        }
        const pinned = args.find((a) => a.startsWith(`${PACKAGE}@`));
        if (pinned && pinned !== `${PACKAGE}@${version}`) {
          return {
            ok: false,
            detail: `${setup.file} pins ${pinned}, but this CLI is ${version}; run: ${CLI} init --agent ${agent}`,
          };
        }
        const key = JSON.stringify([command, args]);
        const versionArgs = warm ? npxVersionArgs(command, args) : undefined;
        if (!started.has(key)) {
          // Offline, so npx can't download anything: a doctor that downloads would be a new network call.
          const env = { ...process.env, npm_config_offline: 'true' };
          started.set(
            key,
            (async (): Promise<Started> => {
              // npx installs on a first start; the 20 s probe below must never cut that off (D-157).
              const w = warm && versionArgs ? await warm(command, versionArgs, { cwd, env }) : undefined;
              if (w && !w.ok) return { warm: w, result: { ok: false, error: '', stderr: w.stderr } };
              return {
                warm: w,
                result: await probe(command, args, { cwd, env, timeoutMs: 20_000, version }),
              };
            })(),
          );
        }
        const { warm: w, result } = await (started.get(key) as Promise<Started>);
        if (w?.running) {
          return {
            ok: true,
            detail: `${shown}: npx is still installing ${pinned ?? PACKAGE} after ${Math.round(w.ms / 1000)} s (first start); not checked yet. When it's done, run: ${CLI} doctor`,
          };
        }
        const installed = w && w.ms >= 3000 ? ` (npx installed it first, ${(w.ms / 1000).toFixed(1)} s)` : '';
        if (!result.ok) {
          if (/ENOTCACHED|offline/i.test(result.stderr)) {
            return {
              ok: true,
              detail: `${shown}: npx would download ${pinned ?? PACKAGE} on first start; not checked offline`,
            };
          }
          const broken = brokenNpxDir(result.stderr);
          if (broken) {
            return {
              ok: false,
              detail: `${shown} can't start: npx's folder ${broken} has no package.json (an install that was stopped part way). Remove it, then run ${CLI} doctor again: ${removeDirCommand(broken)}`,
            };
          }
          if (w && !w.ok) {
            const tail = w.stderr.trim().split(/\r?\n/).slice(-3).join(' | ');
            return {
              ok: false,
              detail: `${[command, ...(versionArgs ?? [])].join(' ')} failed (exit ${w.exit})${tail ? `; stderr: ${tail}` : ''}`,
            };
          }
          const tail = result.stderr.trim().split(/\r?\n/).slice(-3).join(' | ');
          return {
            ok: false,
            detail: `${shown} didn't answer initialize and tools/list: ${result.error}${result.exit ? ` (exit ${result.exit})` : ''}${tail ? `; stderr: ${tail}` : ''}`,
          };
        }
        const missing = tools.filter((t) => !result.tools?.includes(t));
        if (missing.length > 0) {
          return {
            ok: false,
            detail: `${shown} answered with ${result.tools?.length ?? 0} tools, missing ${missing.join(', ')}`,
          };
        }
        return {
          ok: true,
          detail: `${shown} starts and lists ${result.tools?.length ?? 0} tools${installed}`,
        };
      },
    });
  }

  const block = agentsBlock(tools);
  for (const file of ['AGENTS.md', 'CLAUDE.md']) {
    const text = await readFile(join(cwd, file), 'utf8').catch(() => undefined);
    if (text === undefined && (file === 'CLAUDE.md' || configured === 0)) continue;
    checks.push({
      name: `${file} block`,
      run: async () => {
        if (text === undefined) return { ok: false, detail: `no ${file}; run: ${initFix()}` };
        const written = findBlock(text);
        if (written === undefined) {
          return { ok: false, detail: `${file} has no Lightpath block; run: ${initFix()}` };
        }
        if (written !== block && written !== agentsBlock(tools, { playwright: true })) {
          const named = [...written.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((m) => m[1] as string);
          const unknown = [...new Set(named)].filter((t) => !tools.includes(t));
          return {
            ok: false,
            detail: `${file} block is out of date${unknown.length ? ` (names ${unknown.join(', ')}, which this server doesn't have)` : ''}; run: ${initFix()}`,
          };
        }
        return { ok: true, detail: `names only tools the server lists (${tools.length} tools)` };
      },
    });
  }

  if (configured === 0) {
    checks.push({
      name: 'Agent setup',
      run: async () => ({
        ok: true,
        detail: `none found (optional; ${initFix()})`,
      }),
    });
    return checks;
  }

  checks.push({
    name: 'Auto-start',
    run: async () => {
      try {
        const loaded = await loadConfig(cwd, configFile);
        const config = (loaded?.config ?? {}) as { command?: string | string[]; autoStart?: boolean };
        const file = loaded?.path ?? join(cwd, CONFIG_FILE);
        if (config.command === undefined) {
          // QA 0.1.8 m4: the fix, with the dev script init would pick when package.json has one.
          const pkg = parseJson(await readFile(join(cwd, 'package.json'), 'utf8').catch(() => ''));
          const dev =
            typeof pkg === 'object' && pkg !== null
              ? devCommand(cwd, pkg as { scripts?: Record<string, string> })
              : undefined;
          return {
            ok: true,
            warn: true,
            detail: `no "command" in ${file}, so lightpath mcp can't start lightpath dev by itself. To turn it on, ${dev ? `run: ${initFix()}` : `add to ${file}: "command": "<your dev command>", "autoStart": true`}`,
          };
        }
        const command = Array.isArray(config.command) ? config.command.join(' ') : config.command;
        return {
          ok: true,
          detail: `command "${command}", autoStart ${config.autoStart === true ? 'on' : `off (to turn it on, add to ${file}: "autoStart": true)`}`,
        };
      } catch (err) {
        if (err instanceof ConfigError) return { ok: false, detail: err.message };
        throw err;
      }
    },
  });
  return checks;
}

/** D-158, D-163: where the saved profile is, whether it exists, and a warning with cdpPort (D-161). */
export function profileCheck(
  cwd: string,
  configFile?: string,
  /** Tests pass a folder of their own. */
  locate: (projectDir: string) => string = profileDir,
): Check {
  return {
    name: 'Saved browser profile',
    run: async () => {
      let loaded: Awaited<ReturnType<typeof loadConfig>>;
      try {
        loaded = await loadConfig(cwd, configFile);
      } catch {
        return { ok: true, detail: 'not checked (see Config file)' };
      }
      const dir = locate(projectDirOf(cwd, loaded?.path));
      const meta = await readFile(join(dir, PROFILE_META), 'utf8')
        .then((t) => (JSON.parse(t) as { channel?: string }).channel)
        .catch(() => undefined);
      if (!loaded?.config.profile) {
        // D-163: a profile `lightpath login` made while the key is off is still on disk.
        return {
          ok: true,
          detail: meta
            ? `off, but a saved profile exists in ${dir} (made with ${meta}); lightpath dev uses it with "profile": true (${CLI} init --profile). Delete it with: ${CLI} profile clear`
            : 'off (a fresh browser profile each run)',
        };
      }
      const lock = meta ? await heldLock(dir) : undefined;
      const state = meta
        ? `made with ${meta}${lock ? ', locked now (a browser has it open, or one crashed)' : ''}`
        : `not made yet; sign in once with: ${CLI} login`;
      const detail =
        `${dir} (${state}). It keeps the cookies of every site you sign in to there; use a test account. ` +
        `On macOS and Linux the browser encrypts them only weakly. Delete it with: ${CLI} profile clear`;
      // D-163, D-161: with the debugging port open, any local program can drive the signed-in browser.
      if (loaded.config.cdpPort !== undefined) {
        return {
          ok: true,
          warn: true,
          detail: `${detail}. "cdpPort" is on too: while lightpath dev runs, any program on this computer can drive this signed-in browser with no token. Unless the account is a test account, remove "cdpPort" from ${loaded.path} (Playwright MCP then can't attach), or set "profile": false there (lightpath dev then starts signed out)`,
        };
      }
      return { ok: true, detail };
    },
  };
}
