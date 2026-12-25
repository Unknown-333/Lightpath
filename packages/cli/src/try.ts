import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INSTALL_CHROMIUM } from '@lightpath-dev/browser';
import { AutoStarter, DEV_LOG, describeActionResult, liveDaemon } from '@lightpath-dev/mcp';
import { type ActionResult, PROTOCOL_VERSION, postAction } from '@lightpath-dev/protocol';
import pc from 'picocolors';
import { nodeVersionProblem } from './env.js';
import { CLI, INIT_AGENTS } from './init.js';
import { openInBrowser, openTrace } from './open.js';

export interface TryOptions {
  /** Open the trace page in the default browser (default true). */
  open?: boolean;
  version: string;
  /** The built demo (default: this package's `demo/invoices`); tests pass another. */
  demoDir?: string;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

/** The click, as an agent would ask for it (the README demo). */
const ACTION = { target: 'button "Mark as paid"', within: 'Kestrel Labs' };
/** Longest wait for the daemon, then for the browser and the page (as the MCP auto-start, D-122). */
const START_WAIT_MS = 60_000;
const BROWSER_FAILED = "Lightpath couldn't start";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * `lightpath try` (D-171): copies the prebuilt invoices demo, with the README demo bug planted, to a
 * temp folder, runs it under `lightpath dev --headless`, clicks "Mark as paid" in the Kestrel Labs
 * row, prints the trace an agent would get, and opens it as a `lightpath open` page. Everything it
 * started is stopped, and the copy deleted, on the way out (also on Ctrl+C). Returns the exit code.
 */
export async function tryDemo(options: TryOptions): Promise<number> {
  const out = options.out ?? ((l: string) => process.stdout.write(`${l}\n`));
  const err = options.err ?? ((l: string) => process.stderr.write(`${l}\n`));
  const say = (l: string) => err(`${pc.magenta('lightpath try')} ${l}`);
  const problem = nodeVersionProblem(process.version);
  if (problem) {
    say(pc.red(problem));
    return 1;
  }
  const demo = options.demoDir ?? fileURLToPath(new URL('../demo/invoices', import.meta.url));
  if (!existsSync(join(demo, 'try-server.js'))) {
    say(
      pc.red(
        `the demo app is missing from ${demo}. In a clone of the repo, build it:\n  node scripts/build-try-demo.mjs`,
      ),
    );
    return 1;
  }

  // A fresh copy each run: two runs don't share state, and the package folder may be read-only.
  const app = mkdtempSync(join(tmpdir(), 'lightpath-try-'));
  const starter = new AutoStarter(app, {
    bin: fileURLToPath(new URL('./bin.js', import.meta.url)),
    command: 'demo',
    autoStart: true,
  });
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    starter.stop();
    // Chrome may hold its files for a moment after it is stopped.
    rmSync(app, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  const onSignal = () => {
    stop();
    process.exit(130);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  process.once('exit', stop);
  const devLog = () => {
    try {
      return readFileSync(join(app, DEV_LOG), 'utf8');
    } catch {
      return '';
    }
  };
  const fail = (message: string) => {
    say(pc.red(message));
    const log = devLog().trim().split('\n').slice(-15).join('\n');
    if (log) err(`${pc.dim(`${DEV_LOG}, last lines:`)}\n${log}`);
    return 1;
  };

  try {
    cpSync(demo, app, { recursive: true });
    // try-server.js listens on a free port and prints its URL, which lightpath dev opens.
    writeFileSync(
      join(app, 'lightpath.config.json'),
      `${JSON.stringify({ command: [process.execPath, 'try-server.js'] }, null, 2)}\n`,
    );
    say(
      `starting the demo app (invoices, prebuilt) in ${pc.dim(app)} with Lightpath, in a browser with no window`,
    );
    // A free port, even when the shell has PORT set for another app; the child inherits this.
    process.env.PORT = '0';
    starter.start();

    const deadline = Date.now() + START_WAIT_MS;
    let live = await liveDaemon(app);
    while (!live) {
      if (starter.pid === undefined) return fail('lightpath dev exited before it started.');
      if (Date.now() > deadline) return fail(`lightpath dev did not start within ${START_WAIT_MS / 1000} s.`);
      await sleep(250);
      live = await liveDaemon(app);
    }

    say(`clicking ${pc.cyan(ACTION.target)} in the ${pc.cyan(ACTION.within)} row`);
    const request = { protocolVersion: PROTOCOL_VERSION, ...ACTION };
    let result: ActionResult = await postAction(live.info.port, live.info.token, request, 60_000);
    // The browser opens a little after the daemon, and the rows render after the first fetch.
    while (!result.ok && ['no_browser', 'not_found'].includes(result.error.code) && Date.now() < deadline) {
      if (devLog().includes(BROWSER_FAILED))
        return fail(
          `no Chromium-based browser could start. Install Google Chrome or Microsoft Edge, or run:\n  ${INSTALL_CHROMIUM}\nthen run ${CLI} try again.`,
        );
      await sleep(500);
      result = await postAction(live.info.port, live.info.token, request, 60_000);
    }
    if (!result.ok) return fail(describeActionResult(ACTION, result));

    out('');
    out(describeActionResult(ACTION, result));
    out('');
    out(
      `${pc.yellow('This bug is planted for the demo.')} In server/services/ledger.ts, markPaid() no longer ` +
        'clears the summary cache, so getSummary() returns the old totals early: its lines 16-27 did not ' +
        'run, and Outstanding does not drop. The trace above is what your coding agent reads.',
    );

    // The page outlives the copy: it is kept in <temp>/lightpath-try/.
    let page: string | undefined;
    const code = await openTrace({
      cwd: app,
      trace: result.trace.id,
      open: false,
      version: options.version,
      out: (file) => {
        page = file;
      },
      err,
    });
    if (code === 0 && page) {
      const keep = join(tmpdir(), 'lightpath-try');
      mkdirSync(keep, { recursive: true });
      const kept = join(keep, basename(page));
      copyFileSync(page, kept);
      out(`\nThe same trace as a page, with the code: ${kept}`);
      if (options.open !== false) openInBrowser(kept);
    }
    out(
      `\nNext, on your own app: ${pc.bold(`${CLI} init --agent <yours>`)} ` +
        `(${INIT_AGENTS.join(', ')}), then ask your agent about a bug you can click.`,
    );
    return code;
  } catch (e) {
    return fail((e as Error).message);
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    process.off('exit', stop);
    stop();
  }
}
