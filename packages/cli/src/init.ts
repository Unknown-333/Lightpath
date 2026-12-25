import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CONFIG_FILE, LightpathConfig } from './config.js';
import {
  detectNext,
  type NextApp,
  nextBasePath,
  nextBundler,
  nextDevArgs,
  nextUrl,
  type PackageJson,
  parseVersion,
} from './detect.js';
import { parseJsonc, sameValue, setMemberChecked } from './jsonc.js';
import { brokenNpxDir, npxVersionArgs, removeDirCommand, type warmNpx } from './mcp-probe.js';

/** The agents `lightpath init --agent` knows (design section 10.1, D-120). */
export const AGENTS = ['claude-code', 'cursor', 'vscode', 'kiro'] as const;
export type Agent = (typeof AGENTS)[number];
/** `--agent other` (D-155): any other MCP client. init writes no client config, it prints the entry. */
export const INIT_AGENTS = [...AGENTS, 'other'] as const;
export type InitAgent = (typeof INIT_AGENTS)[number];

interface AgentSetup {
  /** Project MCP config file, relative to the project folder. */
  file: string;
  /** Top-level key that holds the servers. */
  key: 'mcpServers' | 'servers';
  /** Extra fields each server entry needs. */
  extra: Record<string, string>;
  name: string;
}

/** Per-agent files and shapes, from docs/research/agent-mcp-behavior.md (from docs). */
export const AGENT_SETUP: Record<Agent, AgentSetup> = {
  'claude-code': { file: '.mcp.json', key: 'mcpServers', extra: {}, name: 'Claude Code' },
  cursor: { file: '.cursor/mcp.json', key: 'mcpServers', extra: {}, name: 'Cursor' },
  vscode: { file: '.vscode/mcp.json', key: 'servers', extra: { type: 'stdio' }, name: 'VS Code' },
  kiro: { file: '.kiro/settings/mcp.json', key: 'mcpServers', extra: {}, name: 'Kiro' },
};

export const SERVER_NAME = 'lightpath';
export const PACKAGE = '@lightpath-dev/cli';
/** How fix lines name this CLI: the README's npx form works without a global install (QA 0.1.8 m4). */
export const CLI = `npx ${PACKAGE}`;

export interface McpEntry {
  type?: string;
  command: string;
  args: string[];
}

/**
 * The command a client runs to start `lightpath mcp`, pinned to this CLI's version so `lightpath
 * mcp` and `lightpath dev` speak the same protocol. Windows wraps it in `cmd /c`, because `npx` is
 * a `.cmd` shim that a client starting it without a shell can't run.
 */
export function mcpCommand(version: string, platform: NodeJS.Platform): { command: string; args: string[] } {
  const npx = ['-y', `${PACKAGE}@${version}`, 'mcp'];
  return platform === 'win32'
    ? { command: 'cmd', args: ['/c', 'npx', ...npx] }
    : { command: 'npx', args: npx };
}

export function mcpEntry(agent: Agent, version: string, platform: NodeJS.Platform): McpEntry {
  return { ...AGENT_SETUP[agent].extra, ...mcpCommand(version, platform) };
}

/** The entry `init --agent other` prints (D-155): the "mcpServers" shape most clients read. */
export function genericSnippet(version: string, platform: NodeJS.Platform, cdpPort?: number): string {
  return JSON.stringify(
    {
      mcpServers: {
        [SERVER_NAME]: mcpCommand(version, platform),
        ...(cdpPort !== undefined ? { [PLAYWRIGHT_SERVER]: playwrightCommand(cdpPort, platform) } : {}),
      },
    },
    null,
    2,
  );
}

/** `init --with-playwright` (D-161): the Playwright MCP entry, attached to Lightpath's browser. */
export const PLAYWRIGHT_SERVER = 'playwright';
/** Pinned: the version the duo e2e tests (`scripts/e2e-playwright-mcp.mjs`). */
export const PLAYWRIGHT_MCP = '@playwright/mcp@0.0.88';
/** `cdpPort` that `init --with-playwright` writes when the config has none. */
export const DEFAULT_CDP_PORT = 9333;

/** Playwright MCP on Lightpath's debugging port; `cmd /c` on Windows, as for `mcpCommand`. */
export function playwrightCommand(
  port: number,
  platform: NodeJS.Platform,
): { command: string; args: string[] } {
  const npx = ['-y', PLAYWRIGHT_MCP, '--cdp-endpoint', `http://127.0.0.1:${port}`];
  return platform === 'win32'
    ? { command: 'cmd', args: ['/c', 'npx', ...npx] }
    : { command: 'npx', args: npx };
}

export const BLOCK_START = '<!-- lightpath:start -->';
export const BLOCK_END = '<!-- lightpath:end -->';

/**
 * The marked block for AGENTS.md and CLAUDE.md (design section 10.1). Every tool it names comes
 * from `tools`, the server's own `tools/list`, so it can't name a tool the server lacks. Before
 * run_action ships, the first and third lines name the tools that exist.
 */
export function agentsBlock(tools: readonly string[], options: { playwright?: boolean } = {}): string {
  const has = (t: string) => tools.includes(t);
  const lines = [
    BLOCK_START,
    '## Lightpath: what code actually ran',
    '',
    'This app runs under `lightpath dev`, which records the source files, functions and lines that ran, frontend and backend, for each click, key press or request.',
    '',
  ];
  if (has('run_action')) {
    lines.push(
      // D-134: a user's bug report comes first, and a flow is replayed one call per step. D-160: in
      // Step 4 agents signed in, or not even that, then searched files, saying the replay would
      // take several steps or need database changes. So every step through the bug, and the setup
      // the app can't do is the agent's own.
      '- When the user reports a bug they see after a click or key press ("I click X and Y happens"), your first call is the Lightpath MCP tool `run_action`, before you search or read files. Do the report\'s steps one call each, like `button "Save"`: sign in with `fill`, do the setup steps, then X, and read X\'s trace. The page, sign-in and data stay between calls, and each call returns the code its step ran. If a step can\'t be done in the app, like changing a row in the database, do it yourself, then go on with `run_action`.',
      '- Asked which code handles a button, page or request? Call `run_action` on it.' +
        (has('find_code_for_action')
          ? ' To read the last recorded action instead, call `find_code_for_action`.'
          : ''),
      "- Don't use Lightpath for type errors, CSS or layout, or build errors: a trace of what ran doesn't show them.",
    );
  } else if (has('find_code_for_action')) {
    lines.push(
      '- When the user reports a bug they see in the app, or asks which code handles a button, page or request, do that action in the app, then call the Lightpath MCP tool `find_code_for_action` with words from the button or link label, like `Save`, before searching files.',
    );
  }
  lines.push('- Output is capped. To see more, follow its "not shown" line.');
  if (options.playwright && has('find_code_for_action')) {
    // D-161: Playwright MCP is attached to Lightpath's own browser through its debugging port.
    lines.push(
      `- Playwright MCP drives the same browser: use it to see the page and to click through it, and Lightpath to see the code each click ran: \`find_code_for_action\` with words from the label${has('list_traces') ? ', or `list_traces`' : ''}.`,
    );
  }
  if (has('run_action')) {
    // D-144: the fix check is one call; diff_traces stays for any two traces.
    lines.push(
      '- After a fix, call `run_action` again with the same target and `compareTo: "last"`: it returns the new trace and what changed, function by function.',
    );
  } else if (has('diff_traces')) {
    lines.push('- After a fix, do the action again and compare the two traces with `diff_traces`.');
  }
  lines.push(
    "- If Lightpath says it isn't running, start `lightpath dev` in the project folder, or ask the user to.",
    BLOCK_END,
  );
  return lines.join('\n');
}

/** Puts `block` between its markers in `text`, or appends it. Keeps the file's line endings. */
export function upsertBlock(text: string | undefined, block: string): string {
  const eol = text?.includes('\r\n') ? '\r\n' : '\n';
  const b = block.replace(/\n/g, eol);
  if (text === undefined || text.trim() === '') return `${b}${eol}`;
  const start = text.indexOf(BLOCK_START);
  const end = text.indexOf(BLOCK_END, start);
  if (start >= 0 && end > start) return text.slice(0, start) + b + text.slice(end + BLOCK_END.length);
  const sep = text.endsWith(`${eol}${eol}`) ? '' : text.endsWith(eol) ? eol : `${eol}${eol}`;
  return `${text}${sep}${b}${eol}`;
}

/** The block between the markers in `text`, markers included, or undefined. */
export function findBlock(text: string): string | undefined {
  const start = text.indexOf(BLOCK_START);
  const end = text.indexOf(BLOCK_END, start);
  return start >= 0 && end > start
    ? text.slice(start, end + BLOCK_END.length).replace(/\r\n/g, '\n')
    : undefined;
}

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

/** The package manager the folder's lockfile names; npm when there is none. */
export function packageManager(dir: string): PackageManager {
  if (existsSync(join(dir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(join(dir, 'yarn.lock'))) return 'yarn';
  if (existsSync(join(dir, 'bun.lock')) || existsSync(join(dir, 'bun.lockb'))) return 'bun';
  return 'npm';
}

/** The command that runs package.json script `name` with `pm`. */
export function runScript(pm: PackageManager, name: string): string {
  return pm === 'yarn' ? `yarn ${name}` : `${pm} run ${name}`;
}

/**
 * The dev command: package.json's `dev` script, run with the lockfile's package manager. A Next.js
 * app with no `dev` script (D-178) gets the script that runs `next dev`, or `next dev` itself
 * through the package manager when no script runs it.
 */
export function devCommand(dir: string, pkg: PackageJson): string | undefined {
  const pm = packageManager(dir);
  if (typeof pkg.scripts?.dev === 'string' && pkg.scripts.dev) return runScript(pm, 'dev');
  const next = detectNext(dir, pkg);
  if (!next) return undefined;
  if (next.devScript) return runScript(pm, next.devScript);
  return { npm: 'npx next dev', pnpm: 'pnpm exec next dev', yarn: 'yarn next dev', bun: 'bunx next dev' }[pm];
}

/** The major version of the app's next: the installed one, else the range's lowest. */
export function nextMajor(next: NextApp): number | undefined {
  return parseVersion(next.installed ?? next.declared.replace(/^[^\d]*/, ''))?.[0];
}

/** The init line for a Next.js app (D-178): the version and the bundler its dev script picks. */
export function nextNote(next: NextApp, pkg: PackageJson): string {
  const major = nextMajor(next);
  const line = next.devScript ? pkg.scripts?.[next.devScript] : undefined;
  const args = typeof line === 'string' ? nextDevArgs(line) : undefined;
  const bundler =
    major !== undefined && args
      ? `; "${next.devScript}" runs next dev with ${nextBundler(major, args) === 'turbopack' ? 'Turbopack' : 'webpack'}`
      : '';
  return `note      Next.js app (next ${next.installed ?? `${next.declared}, not installed`}${bundler}). Check it with: lightpath doctor`;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Parses a JSON file that may start with a byte order mark. Undefined when it isn't plain JSON. */
export function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
}

/** Same path as the README's config example. */
const SCHEMA_URL = './node_modules/@lightpath-dev/cli/lightpath.config.schema.json';

export interface InitOptions {
  cwd: string;
  agent: InitAgent;
  version: string;
  /** The server's tool names (from `serverToolNames`). */
  tools: readonly string[];
  platform?: NodeJS.Platform;
  out?: (line: string) => void;
  /** Installs the pinned CLI through npx before the client's first start (D-157). Unset: skipped. */
  warm?: typeof warmNpx;
  /** `--with-playwright` (D-161): also a Playwright MCP entry on Lightpath's debugging port. */
  withPlaywright?: boolean;
  /** `--profile` (D-163): also `"profile": true`. */
  profile?: boolean;
}

/** What `--profile` prints after writing the key (D-163). */
export const PROFILE_NOTE = `note      "profile": true keeps cookies and sign-ins between runs, in a folder outside the project. Use a test account. Sign in once with: ${CLI} login. Delete it with: ${CLI} profile clear`;

/**
 * `lightpath init --profile` with no `--agent` (D-163): sets `"profile": true` in
 * lightpath.config.json and touches nothing else. The file is plain JSON (`loadConfig` reads it
 * with JSON.parse), so one that doesn't parse is left as is, with the line to add by hand.
 */
export async function enableProfile(cwd: string, out: (line: string) => void = console.log): Promise<number> {
  const path = join(cwd, CONFIG_FILE);
  const raw = await readFile(path, 'utf8').catch(() => undefined);
  const lp = raw === undefined ? {} : parseJson(raw);
  if (!isPlainObject(lp)) {
    out(`skipped   ${CONFIG_FILE} (isn't valid JSON; left as is)`);
    out(`Add this to ${CONFIG_FILE} by hand: "profile": true`);
    return 1;
  }
  const next = lp.profile === true ? raw : `${JSON.stringify({ ...lp, profile: true }, null, 2)}\n`;
  out(`${(await writeIfChanged(path, raw, next as string)).padEnd(9)} ${CONFIG_FILE}`);
  out(PROFILE_NOTE);
  return 0;
}

type Outcome = 'created' | 'updated' | 'unchanged' | 'skipped';

/** How long npx may take before init says it is installing: a spec npx already has starts in less. */
export const INSTALL_NOTICE_MS = 1000;

/** `lightpath init --agent <agent>`. Returns the exit code. Running it twice changes nothing. */
export async function init(options: InitOptions): Promise<number> {
  const { cwd, agent, version, tools } = options;
  const platform = options.platform ?? process.platform;
  const out = options.out ?? ((l: string) => process.stdout.write(`${l}\n`));
  const setup = agent === 'other' ? undefined : AGENT_SETUP[agent];

  const pkgRaw = await readFile(join(cwd, 'package.json'), 'utf8').catch(() => undefined);
  const pkg = pkgRaw === undefined ? undefined : parseJson(pkgRaw);
  if (!isPlainObject(pkg)) {
    out(
      pkgRaw === undefined
        ? `lightpath init: no package.json in ${cwd}. Run it in your project folder.`
        : `lightpath init: ${join(cwd, 'package.json')} isn't valid JSON.`,
    );
    return 1;
  }

  let failed = false;
  const report = (outcome: Outcome, file: string, note = '') => out(`${outcome.padEnd(9)} ${file}${note}`);

  const lpPath = join(cwd, CONFIG_FILE);
  const lpRaw = await readFile(lpPath, 'utf8').catch(() => undefined);
  const lp = lpRaw === undefined ? {} : parseJson(lpRaw);
  // D-161: Playwright MCP attaches on the config's cdpPort, which init adds when it's missing.
  const cdpPort = options.withPlaywright
    ? isPlainObject(lp) && typeof lp.cdpPort === 'number'
      ? lp.cdpPort
      : DEFAULT_CDP_PORT
    : undefined;

  // 1. The agent's MCP config: only the "lightpath" entry is written, as a text edit, so other
  // servers, comments and formatting stay byte for byte (D-151). `--agent other` writes none (D-155).
  // With --with-playwright, a "playwright" entry too, never over one that is already there.
  if (setup && agent !== 'other') {
    const entry = mcpEntry(agent, version, platform);
    const configPath = join(cwd, setup.file);
    const raw = await readFile(configPath, 'utf8').catch(() => undefined);
    let next = configWithEntry(raw, setup.key, entry);
    let kept: unknown;
    if (next !== undefined && cdpPort !== undefined) {
      const pw = { ...setup.extra, ...playwrightCommand(cdpPort, platform) };
      const servers = (parseJsonc(next) as Record<string, Record<string, unknown> | undefined>)[setup.key];
      kept = servers?.[PLAYWRIGHT_SERVER];
      if (kept === undefined) next = configWithEntry(next, setup.key, pw, PLAYWRIGHT_SERVER);
      else if (sameValue(kept, pw)) kept = undefined;
      if (kept !== undefined) {
        out(
          `note      ${setup.file} already has a "${PLAYWRIGHT_SERVER}" server; left as is. To drive Lightpath's browser, its args need: --cdp-endpoint http://127.0.0.1:${cdpPort}`,
        );
      }
    }
    if (next === undefined) {
      failed = true;
      report('skipped', setup.file, " (not JSON, or its servers aren't an object; left as is)");
      out(`Add this under "${setup.key}" in ${setup.file} by hand:`);
      out(
        JSON.stringify(
          {
            [SERVER_NAME]: entry,
            ...(cdpPort !== undefined
              ? { [PLAYWRIGHT_SERVER]: { ...setup.extra, ...playwrightCommand(cdpPort, platform) } }
              : {}),
          },
          null,
          2,
        ),
      );
    } else {
      report(await writeIfChanged(configPath, raw, next), setup.file);
    }
  }

  // 2. lightpath.config.json: only the keys it lacks.
  const command = devCommand(cwd, pkg as PackageJson);
  const nextApp = detectNext(cwd, pkg as PackageJson);
  if (!isPlainObject(lp)) {
    failed = true;
    report('skipped', CONFIG_FILE, " (isn't valid JSON; left as is)");
  } else {
    const add: Record<string, unknown> = {};
    if (lp.$schema === undefined) add.$schema = SCHEMA_URL;
    if (lp.command === undefined && command) add.command = command;
    // autoStart (D-122) is written only once the config schema knows the key, so this CLI never
    // writes a file its own `lightpath dev` would reject.
    if (
      lp.autoStart === undefined &&
      (lp.command !== undefined || command) &&
      'autoStart' in LightpathConfig.shape
    ) {
      add.autoStart = true;
    }
    if (cdpPort !== undefined && lp.cdpPort === undefined) add.cdpPort = cdpPort;
    if (options.profile && lp.profile !== true) add.profile = true;
    // D-178: next dev prints the bare origin, which is a 404 page under a basePath.
    const basePath = nextApp ? nextBasePath(cwd, nextApp) : undefined;
    if (nextApp && basePath && lp.url === undefined) add.url = nextUrl(nextApp, pkg as PackageJson, basePath);
    const next = { ...lp, ...add };
    report(await writeIfChanged(lpPath, lpRaw, `${JSON.stringify(next, null, 2)}\n`), CONFIG_FILE);
    if (options.profile) out(PROFILE_NOTE);
    if (nextApp) out(nextNote(nextApp, pkg as PackageJson));
    if (lp.command === undefined && !command) {
      out(
        'note      package.json has no "dev" script, so no "command" was written and auto-start stays off.',
      );
    }
  }

  // 3. The marked block in AGENTS.md, and in CLAUDE.md when it exists.
  const block = agentsBlock(tools, { playwright: cdpPort !== undefined });
  for (const name of ['AGENTS.md', 'CLAUDE.md']) {
    const path = join(cwd, name);
    const text = await readFile(path, 'utf8').catch(() => undefined);
    if (name === 'CLAUDE.md' && text === undefined) continue;
    report(await writeIfChanged(path, text, upsertBlock(text, block)), name);
  }

  if (agent === 'kiro') {
    out(
      'note      Kiro custom agents see AGENTS.md only with "resources": ["file://AGENTS.md"] in the agent file.',
    );
  }
  if (!setup) {
    out("Add this to your MCP client's config (no client config was written):");
    out(genericSnippet(version, platform, cdpPort));
    out('note      VS Code reads "servers" instead of "mcpServers", and each entry needs "type": "stdio".');
    out("note      doctor can't see this client's config; it checks lightpath.config.json and AGENTS.md.");
  }

  // 4. npx installs the pinned CLI now, with no time limit, so the client's first start of the
  // server doesn't have to (D-157): a client or check that gives up on a slow first start cuts the
  // install off, and npx can't start that version again until its folder is removed.
  let broken: string | undefined;
  if (options.warm) {
    const { command, args } = mcpCommand(version, platform);
    const spec = `${PACKAGE}@${version}`;
    // QA 0.1.8 p2: the install line only while npx is still busy, not when it already has the spec.
    const notice = setTimeout(
      () => out(`npx       installing ${spec} for the server's first start...`),
      INSTALL_NOTICE_MS,
    );
    const w = await options
      .warm(command, npxVersionArgs(command, args) as string[], {
        cwd,
        env: { ...process.env, npm_config_prefer_offline: 'true' },
      })
      .finally(() => clearTimeout(notice));
    broken = brokenNpxDir(w.stderr);
    const s = (w.ms / 1000).toFixed(1);
    if (w.ok) out(`ready     npx has ${spec} (${s} s)`);
    else if (w.running)
      out(`note      npx is still installing ${spec} after ${s} s and keeps going in the background.`);
    else if (broken) {
      out(`failed    npx's folder ${broken} has no package.json (an install that was stopped part way).`);
      out(`Remove it, then run ${CLI} init --agent ${agent} again: ${removeDirCommand(broken)}`);
    } else {
      const tail = w.stderr.trim().split(/\r?\n/).slice(-2).join(' | ');
      out(
        `note      npx couldn't install ${spec} now (exit ${w.exit}${tail ? `: ${tail}` : ''}); the first start will try again.`,
      );
    }
  }
  out(
    failed
      ? 'Some files need a hand edit (above).'
      : broken
        ? 'Remove the npx folder (above) before you restart your agent.'
        : `Done. Restart ${setup?.name ?? 'your MCP client'} so it loads the server, then run: ${CLI} doctor`,
  );
  return failed || broken ? 1 : 0;
}

/**
 * The agent config text with the "lightpath" entry set (D-151), `raw` itself when the entry is
 * already there (in any key order or formatting), or undefined when the file can't be edited
 * safely: not JSON even with comments allowed, servers not an object, or an edit that wouldn't
 * keep everything else equal.
 */
export function configWithEntry(
  raw: string | undefined,
  key: string,
  entry: McpEntry,
  name: string = SERVER_NAME,
): string | undefined {
  if (raw === undefined || raw.trim() === '') {
    return `${JSON.stringify({ [key]: { [name]: entry } }, null, 2)}\n`;
  }
  const parsed = parseJsonc(raw);
  if (!isPlainObject(parsed)) return undefined;
  const servers = parsed[key];
  if (servers !== undefined && !isPlainObject(servers)) return undefined;
  if (servers !== undefined && sameValue(servers[name], entry)) return raw;
  return setMemberChecked(raw, key, name, entry);
}

async function writeIfChanged(path: string, before: string | undefined, after: string): Promise<Outcome> {
  if (before === after) return 'unchanged';
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, after);
  return before === undefined ? 'created' : 'updated';
}
