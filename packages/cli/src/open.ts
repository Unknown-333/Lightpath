import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { liveDaemon, type SourceFile, workspaceReader } from '@lightpath-dev/mcp';
import { DaemonClient, type Trace } from '@lightpath-dev/protocol';
import { loadConfig } from './config.js';
import { renderTraceHtml } from './html.js';
import { CLI } from './init.js';

export interface OpenOptions {
  /** Where to look for `.lightpath/daemon.json`, then in each parent. */
  cwd: string;
  /** A trace id, or "last" (the default). */
  trace?: string | undefined;
  /** Open the file in the default browser (default true). */
  open?: boolean;
  version: string;
  /** Opens a file in the default browser; tests pass a fake. */
  openFile?: (file: string) => void;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

const TRACE_ID = /^t_[a-z0-9]{12}$/;

/** Opens a file with the OS's default app, with arguments and no shell, so no path is parsed as a command. */
export function openInBrowser(file: string): void {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['explorer.exe', [file]]
      : process.platform === 'darwin'
        ? ['open', [file]]
        : ['xdg-open', [file]];
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

/** The fix line when no daemon answers: the dev command from the config, if it has one. */
export async function startCommand(cwd: string): Promise<string> {
  const loaded = await loadConfig(cwd).catch(() => undefined);
  return loaded?.config.command?.length ? `${CLI} dev` : `${CLI} dev -- <your dev command>`;
}

/** How many of the newest traces `last` looks through for a click or key press. */
const LAST_SCAN = 50;

/**
 * "last" (D-184): the newest browser trace (a click or key press), so a background poll that ran
 * after the click isn't the one opened. With none among the newest LAST_SCAN, the newest trace.
 */
async function lastAction(client: DaemonClient): Promise<Trace | null> {
  const newest = await client.listTraces({ limit: LAST_SCAN });
  for (const summary of newest) {
    const trace = await client.getTrace(summary.id);
    if (trace?.origin === 'browser') return trace;
  }
  return newest[0] ? client.getTrace(newest[0].id) : null;
}

/**
 * `lightpath open [traceId|last]` (F3, D-165): one trace from the running daemon as one HTML file
 * under `.lightpath/html/`, then opens it. Returns the exit code.
 */
export async function openTrace(options: OpenOptions): Promise<number> {
  const out = options.out ?? ((l: string) => process.stdout.write(`${l}\n`));
  const err = options.err ?? ((l: string) => process.stderr.write(`${l}\n`));
  const wanted = options.trace ?? 'last';
  if (wanted !== 'last' && !TRACE_ID.test(wanted)) {
    err(`lightpath open: "${wanted}" is not a trace id like "t_abc123def456" or "last".`);
    return 1;
  }
  const live = await liveDaemon(options.cwd);
  if (!live) {
    err(
      `lightpath open: Lightpath isn't running in ${resolve(options.cwd)}. Traces live in lightpath dev's memory (the last 200) and are gone when it stops.\n` +
        `Fix: start it, do the action again, then run ${CLI} open last:\n  ${await startCommand(options.cwd)}`,
    );
    return 1;
  }
  const client = await DaemonClient.connect(live.info.port, live.info.token);
  let trace: Trace | null;
  const sources = new Map<string, SourceFile | undefined>();
  try {
    if (wanted === 'last') {
      const latest = await lastAction(client);
      if (!latest) {
        err(
          `lightpath open: no traces yet. Click something in the app (or call run_action), then:\n  ${CLI} open last`,
        );
        return 1;
      }
      trace = latest;
    } else trace = await client.getTrace(wanted);
    if (!trace) {
      err(
        `lightpath open: no trace ${wanted}. lightpath dev keeps the last 200 and loses them when it stops. For the newest one:\n  ${CLI} open last`,
      );
      return 1;
    }
    const read = workspaceReader(client.workspaceRoots);
    for (const f of trace.files) sources.set(f.path, await read(f.path));
  } finally {
    client.close();
  }
  const dir = join(live.root, '.lightpath', 'html');
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${trace.id}.html`);
  await writeFile(file, renderTraceHtml(trace, { version: options.version, sources }));
  out(file);
  if (options.open !== false) (options.openFile ?? openInBrowser)(file);
  return 0;
}
