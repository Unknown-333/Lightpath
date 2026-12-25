import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runMcpServer } from '@lightpath-dev/mcp';
import { cac } from 'cac';
import { CONFIG_FILE, ConfigError, loadConfig } from './config.js';
import { dev } from './dev.js';
import { doctor } from './doctor.js';
import { enableProfile, INIT_AGENTS, type InitAgent, init } from './init.js';
import { login } from './login.js';
import { serverToolNames, warmNpx } from './mcp-probe.js';
import { openTrace } from './open.js';
import { profileCommand, profileDir, projectDirOf } from './profile.js';
import { tryDemo } from './try.js';

/** This package's version, read from package.json (one folder up from both src/ and dist/). */
export const VERSION = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
).version;

const list = (v: string | string[] | undefined): string[] | undefined =>
  v === undefined
    ? undefined
    : (Array.isArray(v) ? v : [v]).flatMap((s) => String(s).split(',')).filter(Boolean);

/** Builds the CLI. Returns the process exit code. */
export async function main(argv: string[]): Promise<number> {
  const cli = cac('lightpath');
  let result: Promise<number> = Promise.resolve(0);

  cli
    .command('dev', 'Run your dev command with Lightpath, open your app, and print the code each click ran')
    .usage('dev [options] -- <command...>')
    .option('--url <url>', 'App URL (default: detected from the command output)')
    .option('--web-root <dir>', 'Directory the dev server serves from (default: current directory)')
    .option('--backend <origin>', 'Extra backend origin to tag with the trace header (repeatable)')
    .option('--root <dir>', 'Workspace root to show files from (repeatable; default: current directory)')
    .option('--ignore <glob>', 'Leave matching workspace files out of traces (repeatable)')
    .option('--config <file>', `Config file (default: ${CONFIG_FILE} in the current directory, if any)`)
    .option('--no-browser', "Don't open a browser; trace backend requests only")
    .option('--headless', 'Run the browser without a window')
    .option('--debug', 'Print Lightpath internals')
    .example('lightpath dev -- npm run dev')
    .example('lightpath dev --url http://localhost:5173 -- pnpm dev')
    .example(`lightpath dev   (runs "command" from ${CONFIG_FILE})`)
    .action((options: Record<string, unknown>) => {
      result = (async () => {
        let loaded: Awaited<ReturnType<typeof loadConfig>>;
        try {
          loaded = await loadConfig(process.cwd(), options.config as string | undefined);
        } catch (err) {
          if (!(err instanceof ConfigError)) throw err;
          process.stderr.write(`lightpath: ${err.message}\n`);
          return 1;
        }
        const config = loaded?.config ?? {};
        const flagCommand = (options['--'] as string[] | undefined) ?? [];
        // cac fills in browser: true for --no-browser's default, so read the flag from argv.
        const end = argv.indexOf('--');
        const noBrowser = (end < 0 ? argv : argv.slice(0, end)).includes('--no-browser');
        return dev({
          command: flagCommand.length > 0 ? flagCommand : (config.command ?? []),
          url: (options.url as string | undefined) ?? config.url,
          webRoot: (options.webRoot as string | undefined) ?? config.webRoot,
          backend: list(options.backend as string | string[] | undefined) ?? config.backend,
          roots: list(options.root as string | string[] | undefined) ?? config.roots,
          ignore: [
            ...(config.ignore ?? []),
            ...(list(options.ignore as string | string[] | undefined) ?? []),
          ],
          settleMs: config.settleMs,
          maxSettleMs: config.maxSettleMs,
          browser: noBrowser ? false : config.browser,
          headless: options.headless === true ? true : config.headless,
          profileDir: config.profile ? profileDir(projectDirOf(process.cwd(), loaded?.path)) : undefined,
          cdpPort: config.cdpPort,
          follow: config.follow,
          debug: options.debug as boolean | undefined,
        });
      })();
    });

  cli
    .command('mcp', 'Run the MCP server over stdio for coding agents (reads .lightpath/daemon.json)')
    .option(
      '--root <dir>',
      'Where to look for .lightpath/daemon.json, then in each parent (default: current directory)',
    )
    .action((options: Record<string, unknown>) => {
      const workspaceRoot = (options.root as string | undefined) ?? process.cwd();
      // Auto-start (D-122) reads the config only in the folder the server starts in, like `dev`.
      result = loadConfig(workspaceRoot)
        .catch(() => undefined)
        .then((loaded) =>
          runMcpServer({
            workspaceRoot,
            autoStart: {
              bin: fileURLToPath(new URL('./bin.js', import.meta.url)),
              command: loaded?.config.command,
              autoStart: loaded?.config.autoStart,
            },
          }),
        )
        .then(
          () => new Promise<number>(() => {}), // stays alive until the client closes stdin
        );
    });

  cli
    .command('init', 'Set up your coding agent: its MCP config and the AGENTS.md block')
    .option('--agent <agent>', `One of: ${INIT_AGENTS.join(', ')} (other: any MCP client; prints the entry)`)
    .option('--with-playwright', 'Also add Playwright MCP, attached to Lightpath\'s browser ("cdpPort")')
    .option('--profile', 'Also set "profile": true (keep sign-ins between runs); alone, only that')
    .example('lightpath init --agent claude-code')
    .example('lightpath init --agent claude-code --with-playwright')
    .example('lightpath init --agent kiro')
    .example('lightpath init --agent other')
    .example('lightpath init --profile')
    .action((options: Record<string, unknown>) => {
      result = (async () => {
        const agent = options.agent as string | undefined;
        const profile = options.profile === true;
        if (!agent && profile) return enableProfile(process.cwd());
        if (!agent || !(INIT_AGENTS as readonly string[]).includes(agent)) {
          process.stderr.write(
            `lightpath init: --agent must be one of ${INIT_AGENTS.join(', ')}${agent ? ` (got "${agent}")` : ''}\n`,
          );
          return 1;
        }
        return init({
          cwd: process.cwd(),
          agent: agent as InitAgent,
          version: VERSION,
          tools: await serverToolNames(VERSION),
          warm: warmNpx,
          withPlaywright: options.withPlaywright === true,
          profile,
        });
      })();
    });

  cli
    .command('doctor', 'Check that Lightpath can run here')
    .option('--config <file>', `Config file to check (default: ${CONFIG_FILE})`)
    .action((options: Record<string, unknown>) => {
      result = doctor(process.cwd(), options.config as string | undefined);
    });

  cli
    .command('login [url]', 'Open the browser on the saved profile so you sign in once (use a test account)')
    .option('--config <file>', `Config file (default: ${CONFIG_FILE})`)
    .example('lightpath login')
    .example('lightpath login http://localhost:5173/login')
    .action((url: string | undefined, options: Record<string, unknown>) => {
      result = login({ cwd: process.cwd(), url, configFile: options.config as string | undefined });
    });

  cli
    .command('profile [action]', 'clear: delete the browser profile saved with "profile": true')
    .option('--config <file>', `Config file (default: ${CONFIG_FILE})`)
    .example('lightpath profile clear')
    .action((action: string | undefined, options: Record<string, unknown>) => {
      result = profileCommand(process.cwd(), action, options.config as string | undefined);
    });

  cli
    .command('open [trace]', 'Write one trace as a self-contained HTML file and open it (trace id or "last")')
    .option('--no-open', 'Only print the file path')
    .option('--root <dir>', 'Where to look for .lightpath/daemon.json, then in each parent')
    .example('lightpath open last')
    .action((trace: string | undefined, options: Record<string, unknown>) => {
      const root = (options.root as string | undefined) ?? process.cwd();
      result = openTrace({ cwd: root, trace, open: !argv.includes('--no-open'), version: VERSION });
    });

  cli
    .command('try', 'Trace a click in a bundled demo app with a planted bug (nothing to install)')
    .option('--no-open', "Don't open the trace page; only print its path")
    .example('lightpath try')
    .action(() => {
      result = tryDemo({ open: !argv.includes('--no-open'), version: VERSION });
    });

  // cac prints "(default: true)" after each --no-<x> flag, which reads as if the flag were on by
  // default (QA 0.1.8 p1). Those flags are off unless given; the actions read them from argv.
  cli.help((sections) =>
    sections.map((s) => ({
      ...s,
      body: s.body.replace(/^(\s*--no-\S+.*?) \(default: true\)$/gm, '$1'),
    })),
  );
  cli.version(VERSION);
  cli.parse(argv, { run: false });
  if (!cli.matchedCommand && !cli.options.help && !cli.options.version) {
    cli.outputHelp();
    return cli.args.length > 0 ? 1 : 0;
  }
  await cli.runMatchedCommand();
  return result;
}
