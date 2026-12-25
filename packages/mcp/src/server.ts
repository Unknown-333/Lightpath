import { readFileSync } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import {
  type ActionRequest,
  type ActionResult,
  DaemonClient,
  DaemonDiscovery,
  DISCOVERY_FILE,
  PROTOCOL_VERSION,
  postAction,
  type Trace,
} from '@lightpath-dev/protocol';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  AUTO_START_WAIT_MS,
  AutoStarter,
  type AutoStartOptions,
  DEV_LOG,
  START_COMMAND,
} from './autostart.js';
import { fitText, MAX_CHARS } from './budget.js';
import { withCode } from './code.js';
import { diffFunctions, hasFunctions } from './diff.js';
import {
  describeActionResult,
  describeRequestResult,
  describeSummaries,
  diffTraces,
  noRecordedAction,
  redirectNote,
} from './format.js';
import { mergeTraces } from './merge.js';
import { redact, redactFillValues } from './redact.js';
import {
  hasBackend,
  loopbackLocation,
  newRequestTraceId,
  pathOnly,
  REQUEST_METHODS,
  REQUEST_TRACE_WAIT_MS,
  type Resolver,
  type RunRequestInput,
  resolveTarget as resolveRequestTarget,
  sendRequest,
} from './request.js';
import { type ReadSource, sliceTrace } from './slices.js';
import { summarizeTrace } from './summary.js';
import { DESCRIPTIONS, INSTRUCTIONS } from './texts.js';

/**
 * The run_action description (docs/design/agent-loop.md section 3, D-119; bug-report trigger and
 * one step per call, D-134; shorter, D-140; the user's own words as the trigger, and every step
 * through the one that shows the bug, D-160): under 300 characters.
 */
export const RUN_ACTION_DESCRIPTION =
  "Do one step in the user's running app: click, or press Enter or Space, after filling fields. " +
  'Returns the code it ran, browser and server. Page, sign-in and data stay between calls. ' +
  "For 'I click X and Y happens', call it first, once per step through X. Again after a fix.";

// No length bounds in the schema the agent loads (D-140): the daemon checks them and answers 400
// (`ActionRequest` in @lightpath-dev/protocol), the same as D-129 did for `fill` items.
const targetSchema = z.string().describe('button "Save", text, or css=<selector>');
const withinSchema = z.string().describe('Row or section text');

export interface McpOptions {
  workspaceRoot: string;
  /** Resolves `localhost` for run_request's loopback check (tests pass a fake). */
  resolver?: Resolver;
  /** How long run_request waits for the backend trace after the response (default 1,500 ms). */
  requestTraceWaitMs?: number;
  /** Starting Lightpath when it isn't running (D-122): set by `lightpath mcp` from the config. */
  autoStart?: AutoStartOptions;
  /** How long to wait for an auto-started daemon and its browser (default 60 s). */
  autoStartWaitMs?: number;
}

/**
 * The app URL that run_request resolves a path against: `url` in `lightpath.config.json`, in the
 * folder that holds the daemon's discovery file, or else in the workspace root.
 */
async function appUrl(dirs: readonly string[]): Promise<string | undefined> {
  for (const dir of dirs) {
    try {
      const raw = await readFile(join(dir, 'lightpath.config.json'), 'utf8');
      const url = (JSON.parse(raw.replace(/^\uFEFF/, '')) as { url?: unknown }).url;
      if (typeof url === 'string') return url;
    } catch {
      // No config here, or not JSON.
    }
  }
  return undefined;
}

/** A trace to answer with, its workspace roots, and its text within a given cap (D-145). */
interface TraceAnswer {
  trace: Trace;
  roots: readonly string[];
  render: (max: number) => string;
}

/**
 * run_request (design section 4A, D-125): one request on loopback, then its backend trace. A
 * string when there is no trace to show.
 */
async function runRequest(
  options: McpOptions,
  found: Live,
  input: RunRequestInput,
): Promise<string | TraceAnswer> {
  const method = input.method ?? 'GET';
  const target = await resolveRequestTarget(
    input.url,
    await appUrl([found.root, options.workspaceRoot]),
    options.resolver,
  );
  if (!target.ok) return `run_request did not send anything: ${target.code}. ${target.message}`;
  const path = pathOnly(target.url.pathname);
  const traceId = newRequestTraceId();
  const client = await DaemonClient.connect(found.info.port, found.info.token);
  try {
    // Listen before sending: the backend delta can arrive before the response does.
    let latest: Trace | undefined;
    let wake: () => void = () => {};
    const off = client.onTrace((t) => {
      if (t.id !== traceId) return;
      latest = t;
      if (hasBackend(t)) wake();
    });
    try {
      const sent = await sendRequest(target, input, traceId);
      if (!sent.ok) {
        return `run_request got no response: no_response. ${method} ${target.url.origin}${path} failed (${sent.message}). Is your server running under lightpath dev?`;
      }
      if (!hasBackend(latest)) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, options.requestTraceWaitMs ?? REQUEST_TRACE_WAIT_MS);
          wake = () => {
            clearTimeout(timer);
            resolve();
          };
        });
      }
      const trace = hasBackend(latest) ? latest : await client.getTrace(traceId);
      if (!trace || !hasBackend(trace)) {
        const note = redirectNote(sent.status, loopbackLocation(sent.location, target.url));
        return (
          `run_request got ${method} ${path} → ${sent.status} (${sent.bytes.toLocaleString('en-US')} bytes, ${Math.round(sent.durationMs)} ms), but no trace: no_trace. ` +
          "No backend lines arrived: the server isn't running under lightpath dev, or Lightpath skips this process." +
          (note ? `\n${note}` : '')
        );
      }
      const shown = { ...sent, redirect: loopbackLocation(sent.location, target.url) };
      return {
        trace,
        roots: client.workspaceRoots,
        render: (max) => describeRequestResult(method, path, shown, trace, max),
      };
    } finally {
      off();
    }
  } finally {
    client.close();
  }
}

/** This package's version, read from package.json next to dist/ so it can't drift. */
const VERSION = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
).version;

/**
 * Every tool result goes out through here: redaction rules 2 to 5 (D-123), then the 16,000-character
 * cap again, since a `[redacted]` can be longer than what it hides.
 */
const text = (t: string) => ({ content: [{ type: 'text' as const, text: fitText(redact(t)) }] });
/** Source slices and trace answers with code: their source lines are redacted by `redactSource` (D-145). */
const sourceText = (t: string) => ({ content: [{ type: 'text' as const, text: fitText(t) }] });
const traceIdSchema = z.string().regex(/^t_[a-z0-9]{12}$/);
/** Opt-in (D-146): the trace answer adds the executed source lines (D-145). */
const includeCodeSchema = z.boolean().optional().describe('Add the code that ran');
/**
 * Trace ids and `page` are checked in the handlers, not in the schema (D-146, as D-140 did for
 * run_action): the id pattern and zod's safe-integer bound cost 115 characters of tools/list.
 */
const idSchema = z.string();
const badIds = (...ids: (string | undefined)[]) =>
  ids.filter((id): id is string => id !== undefined && id !== 'last' && !traceIdSchema.safeParse(id).success);
const badIdText = (tool: string, ids: string[]) =>
  `${tool} did nothing: ${ids.map((id) => JSON.stringify(id)).join(', ')} is not a trace id like "t_abc123def456", or "last". list_traces shows them.`;
const noTraceText = (id: string) =>
  id === 'last' ? 'No traces yet, so there is no "last" one.' : `No trace ${id}; it may have been evicted.`;
/** A trace id, with "last" read as the newest trace, as compareTo and `lightpath open` take it (QA p3). */
const traceIdOf = async (c: DaemonClient, id: string): Promise<string | undefined> =>
  id === 'last' ? (await c.listTraces({ limit: 1 }))[0]?.id : id;

/**
 * Builds the MCP server (docs/ARCHITECTURE.md section 9.3). Every call reads the discovery file
 * and connects fresh, so the server works whether `lightpath dev` started before or after it.
 */
export function createMcpServer(options: McpOptions): McpServer {
  const server = new McpServer({ name: 'lightpath', version: VERSION }, { instructions: INSTRUCTIONS });

  const starter = new AutoStarter(resolve(options.workspaceRoot), options.autoStart);
  /** The auto-start line, printed at the start of the next tool result (D-122). */
  let note: string | undefined;
  /**
   * Until when a daemon this server started may still be opening its browser: any tool may have
   * started it, and the first run_action after that waits for the browser as if it had (QA M1).
   * run_action clears it once it has waited.
   */
  let browserDue = 0;
  const ensure = async (): Promise<Live> => {
    const live = await liveDaemon(options.workspaceRoot);
    if (live) return Date.now() < browserDue ? { ...live, started: true } : live;
    if (!starter.enabled) throw new Error(redact(starter.notRunning()));
    note = starter.start();
    const deadline = Date.now() + (options.autoStartWaitMs ?? AUTO_START_WAIT_MS);
    browserDue = deadline;
    while (Date.now() < deadline) {
      await sleep(250);
      const up = await liveDaemon(options.workspaceRoot);
      if (up) return { ...up, started: true };
      if (starter.pid === undefined) break;
    }
    throw new Error(redact(`${note}, but it didn't start within 60 s, or it exited. See ${DEV_LOG}.`));
  };
  /** Every tool result: the auto-start line first, when this call started Lightpath. */
  const reply = (t: string) => {
    const n = note;
    note = undefined;
    return text(n ? `${n}\n${t}` : t);
  };
  /** A source slice: the start line, redacted like any other, then the slice (redacted by sliceTrace). */
  const sourceReply = (t: string) => {
    const n = note;
    note = undefined;
    return sourceText(n ? `${redact(n)}\n${t}` : t);
  };
  /**
   * A trace answer: the trace text, then `tail` (a compareTo diff), within 16,000. With `code`
   * (`includeCode`, D-145, D-146) the auto-start line, the trace text redacted like any runtime
   * text, the code that ran (redacted as source), then the diff. Without it, the 0.1.0 answer.
   */
  const traceReply = async (
    answer: TraceAnswer,
    { code = false, fill = [], tail }: { code?: boolean; fill?: readonly string[]; tail?: string } = {},
  ) => {
    if (!code)
      return reply(
        tail ? `${answer.render(MAX_CHARS - tail.length - 2)}\n\n${tail}` : answer.render(MAX_CHARS),
      );
    const n = note;
    note = undefined;
    const head = n ? `${redact(n)}\n` : '';
    const end = tail ? `\n\n${fitText(redact(tail), MAX_DIFF_CHARS)}` : '';
    const body = await withCode(
      answer.trace,
      workspaceReader(answer.roots),
      (m) => fitText(redact(answer.render(m)), m, answer.trace.id),
      MAX_CHARS - head.length - end.length,
      fill,
    );
    return sourceText(`${head}${body}${end}`);
  };
  /** The daemon's workspace roots, or none when they can't be read (the answer then has no code). */
  const rootsNow = () => withClient(async (c) => c.workspaceRoots).catch(() => [] as readonly string[]);

  const withClient = async <T>(fn: (c: DaemonClient) => Promise<T>): Promise<T> => {
    const { info } = await ensure();
    const client = await DaemonClient.connect(info.port, info.token);
    try {
      return await fn(client);
    } finally {
      client.close();
    }
  };

  server.registerTool(
    'run_action',
    {
      description: RUN_ACTION_DESCRIPTION,
      inputSchema: {
        target: targetSchema,
        within: withinSchema.optional(),
        // One key instead of `action` plus `key` (D-140); the daemon still takes both.
        press: z.enum(['Enter', 'Space']).optional().describe('Key to press, not a click'),
        // An integer from 500 to 30,000 (the settle cap, default 5,000), checked by the daemon
        // (D-140). Not `.int()` here: zod writes the whole safe-integer range into the schema for it,
        // 60 characters for nothing. No description, to make room for includeCode (D-146).
        timeoutMs: z.number().optional(),
        fill: z
          .array(
            // Same forms as target and within. Bounds and descriptions aren't repeated here, to keep
            // tools/list under 4,000 characters (D-129); the daemon checks them and the 20-item cap (400).
            z.object({ target: z.string(), within: z.string().optional(), value: z.string() }),
          )
          .optional()
          .describe('Filled first; values never shown'),
        // 1 to 5 runs, checked below, with no bounds or description (D-164 made room for follow): the
        // answer's `repeated:` line says the counts are added up.
        times: z.number().optional(),
        // A trace id or "last", checked below (a union would double the schema text, D-144).
        compareTo: z.string().optional().describe('Trace id or "last": adds a diff'),
        includeCode: includeCodeSchema,
        // D-164: one plain string, and the window is timeoutMs (no second number), to fit tools/list.
        follow: z.string().optional().describe('Path text: trace later requests to it until timeoutMs'),
      },
    },
    async ({ press, times, compareTo, includeCode, ...rest }) => {
      const input = { ...rest, ...(press ? { action: 'press' as const, key: press } : {}) };
      const request: ActionRequest = { protocolVersion: PROTOCOL_VERSION, ...input };
      const values = (input.fill ?? []).map((f) => f.value);
      if (times !== undefined && !(Number.isInteger(times) && times >= 1 && times <= MAX_TIMES)) {
        return {
          ...reply(`run_action did nothing: times must be a whole number from 1 to ${MAX_TIMES}.`),
          isError: true,
        };
      }
      if (compareTo !== undefined && compareTo !== 'last' && !traceIdSchema.safeParse(compareTo).success) {
        return {
          ...reply('run_action did nothing: compareTo must be a trace id like "t_abc123def456", or "last".'),
          isError: true,
        };
      }
      // The daemon checks this too, but its 400 is raw JSON (QA m5); the range is ActionRequest's.
      const t = input.timeoutMs;
      if (t !== undefined && !(Number.isInteger(t) && t >= MIN_TIMEOUT_MS && t <= MAX_TIMEOUT_MS)) {
        return {
          ...reply(
            `run_action did nothing: timeoutMs must be a whole number of milliseconds from ${MIN_TIMEOUT_MS} to ${MAX_TIMEOUT_MS} (default 5000).`,
          ),
          isError: true,
        };
      }
      try {
        const { info, started } = await ensure();
        const due = browserDue;
        // The daemon answers after the settle cap, the backend wait (1.5 s) and the press wait (2 s).
        const send = () => postAction(info.port, info.token, request, (input.timeoutMs ?? 5000) + 30_000);
        let result = await send();
        // A daemon this server just started opens its browser a little later (design section 11),
        // and the app may still be rendering its first data then (seen in CI: the shop's product
        // rows weren't there yet). So right after a start, `no_browser` is retried up to the
        // start wait, and `not_found` and `not_actionable` for up to 10 s more.
        // `not_actionable` presses nothing. Right after a cold start on a busy machine one browser
        // round trip took up to 2.3 s, so the 1 s and 2 s actionability checks ran out on a
        // button that was there and enabled (D-186, macOS CI).
        // That start may have been another tool's call; the wait ends with the start wait (QA M1).
        const deadline = started ? due : 0;
        browserDue = 0;
        let renderDeadline = Number.POSITIVE_INFINITY;
        while (started && !result.ok && Date.now() < deadline) {
          if (result.error.code === 'not_found' || result.error.code === 'not_actionable') {
            if (renderDeadline === Number.POSITIVE_INFINITY)
              renderDeadline = Date.now() + STARTED_RENDER_WAIT_MS;
            if (Date.now() >= renderDeadline) break;
          } else if (result.error.code !== 'no_browser') break;
          await sleep(500);
          result = await send();
        }
        if (!result.ok) return { ...reply(describeActionResult(input, result)), isError: true };
        const runs = times ?? 1;
        // `times` (D-142): the same action again, one call at a time, stopping at the first miss.
        const done: OkAction[] = [result];
        const notes: string[] = [];
        for (let k = 2; k <= runs; k++) {
          const next = await send();
          if (!next.ok) {
            notes.push(
              `warning (repeat_stopped): run ${k} of ${runs} did not record a trace: ${next.error.code}. ${next.error.message.split('\n')[0]}`,
            );
            break;
          }
          done.push(next);
        }
        if (runs > 1) notes.unshift(repeatedLine(done, runs));
        const shown = runs > 1 ? repeated(done) : result;
        const answer: TraceAnswer = {
          trace: shown.trace,
          roots: includeCode ? await rootsNow() : [],
          render: (max) => describeActionResult(input, shown, notes, max),
        };
        const code = includeCode === true;
        if (compareTo === undefined) return await traceReply(answer, { code, fill: values });
        // `compareTo` (D-144): the last run against an earlier trace, as diff_traces would compare them.
        const last = (done.at(-1) as OkAction).trace;
        const ids = new Set(done.map((r) => r.trace.id));
        const before = await withClient(async (c) => {
          if (compareTo !== 'last') return { trace: await c.getTrace(compareTo), id: compareTo };
          const earlier = (await c.listTraces({ label: last.label, limit: 50 })).find(
            (t) => t.label === last.label && !ids.has(t.id) && t.startedAt <= result.trace.startedAt,
          );
          return { trace: earlier ? await c.getTrace(earlier.id) : null, id: undefined };
        });
        if (!before.trace) {
          notes.push(
            before.id
              ? `compareTo: no trace ${before.id}; it may have been evicted. Nothing to compare.`
              : `compareTo: no earlier trace of "${last.label}" to compare with; this is the first.`,
          );
          return await traceReply(answer, { code, fill: values });
        }
        const diff = fitText(
          hasFunctions(before.trace) && hasFunctions(last)
            ? diffFunctions(before.trace, last)
            : diffTraces(before.trace, last),
          MAX_DIFF_CHARS,
        );
        notes.push(`compareTo: ${before.trace.id}; what changed against it is at the end.`);
        // The trace, its code, then the diff (D-144, D-145).
        return await traceReply(answer, { code, fill: values, tail: diff });
      } catch (err) {
        return { ...reply(redactFillValues((err as Error).message, values)), isError: true };
      }
    },
  );

  server.registerTool(
    'run_request',
    {
      description: DESCRIPTIONS.run_request,
      inputSchema: {
        method: z.enum(REQUEST_METHODS).optional().describe('Default GET'),
        url: z.string().min(1).max(2000).describe('Path or loopback URL'),
        body: z.string().max(100_000).optional().describe('Never shown back'),
        contentType: z.string().min(1).optional(),
        timeoutMs: z.number().int().min(500).max(30_000).optional(),
      },
    },
    async (input) => {
      let live: Live;
      try {
        live = await ensure();
      } catch (err) {
        return reply(`${(err as Error).message} Nothing was sent.`);
      }
      const sent = await runRequest(options, live, input);
      return typeof sent === 'string' ? reply(sent) : await traceReply(sent);
    },
  );

  server.registerTool(
    'find_code_for_action',
    {
      description: DESCRIPTIONS.find_code_for_action,
      inputSchema: { action: z.string().min(1).describe('Words from the button or link label') },
    },
    async ({ action }) => {
      const found = await withClient(async (c) => {
        const [match] = await c.listTraces({ label: action, limit: 1 });
        return { trace: match ? await c.getTrace(match.id) : null, roots: c.workspaceRoots };
      });
      const { trace, roots } = found;
      if (!trace) return reply(noRecordedAction(action));
      return await traceReply({ trace, roots, render: (max) => summarizeTrace(trace, [], max) });
    },
  );

  server.registerTool(
    'get_trace',
    {
      description: DESCRIPTIONS.get_trace,
      inputSchema: {
        traceId: idSchema,
        file: z.string().min(1).optional(),
        function: z.string().min(1).optional(),
        page: z.number().min(1).optional(),
        includeCode: includeCodeSchema,
      },
    },
    async ({ traceId, file, function: fn, page, includeCode }) => {
      const bad = badIds(traceId);
      if (bad.length) return { ...reply(badIdText('get_trace', bad)), isError: true };
      if (page !== undefined && !Number.isInteger(page))
        return { ...reply('get_trace did nothing: page must be a whole number, 1 or more.'), isError: true };
      const found = await withClient(async (c) => {
        const id = await traceIdOf(c, traceId);
        return { trace: id ? await c.getTrace(id) : null, roots: c.workspaceRoots };
      });
      const { trace, roots } = found;
      if (!trace) return { ...reply(noTraceText(traceId)), isError: true };
      if (file === undefined && fn === undefined)
        return await traceReply(
          { trace, roots, render: (max) => summarizeTrace(trace, [], max) },
          { code: includeCode === true },
        );
      return sourceReply(await sliceTrace(trace, { file, function: fn, page }, workspaceReader(roots)));
    },
  );

  server.registerTool(
    'list_traces',
    {
      description: DESCRIPTIONS.list_traces,
      inputSchema: {
        label: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async ({ label, limit }) =>
      reply(
        fitText(
          describeSummaries(
            await withClient((c) => c.listTraces({ limit: limit ?? 20, ...(label ? { label } : {}) })),
          ),
        ),
      ),
  );

  server.registerTool(
    'diff_traces',
    {
      description: DESCRIPTIONS.diff_traces,
      inputSchema: { a: idSchema, b: idSchema },
    },
    async ({ a, b }) => {
      const bad = badIds(a, b);
      if (bad.length) return { ...reply(badIdText('diff_traces', bad)), isError: true };
      const [ta, tb] = await withClient(async (c) => {
        const get = async (id: string) => {
          const found = await traceIdOf(c, id);
          return found ? c.getTrace(found) : null;
        };
        return Promise.all([get(a), get(b)]);
      });
      if (!ta || !tb)
        return {
          ...reply(`Trace not found: ${[!ta && a, !tb && b].filter(Boolean).join(', ')}`),
          isError: true,
        };
      // Traces from a daemon before build 2 have no function list: compare lines.
      return reply(
        hasFunctions(ta) && hasFunctions(tb)
          ? diffFunctions(ta, tb)
          : fitText(diffTraces(ta as Trace, tb as Trace)),
      );
    },
  );

  return server;
}

/** Runs the MCP server over stdio. stdout belongs to the protocol, so nothing else may print to it. */
/** A daemon that answers `GET /v1/health`, with the folder its discovery file is in. */
export interface Live {
  info: DaemonDiscovery;
  root: string;
  started?: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** After an auto-start, how long run_action retries a target that isn't on the page or can't take the press yet. */
const STARTED_RENDER_WAIT_MS = 10_000;

/** Most runs one run_action call may do with `times` (D-142). */
export const MAX_TIMES = 5;

/** run_action's `timeoutMs` range, as `ActionRequest` in @lightpath-dev/protocol checks it. */
const MIN_TIMEOUT_MS = 500;
const MAX_TIMEOUT_MS = 30_000;

/** The most a `compareTo` diff takes of run_action's 16,000 characters; the trace gets the rest (D-144). */
const MAX_DIFF_CHARS = 6000;

type OkAction = Extract<ActionResult, { ok: true }>;

/** The runs of one `times` call as one result: the last run's details, one merged trace (D-142). */
function repeated(runs: readonly OkAction[]): OkAction {
  const last = runs.at(-1) as OkAction;
  const warnings = new Map<string, OkAction['warnings'][number]>();
  for (const r of runs) for (const w of r.warnings) warnings.set(`${w.code}|${w.message}`, w);
  return {
    ...last,
    trace: mergeTraces(runs.map((r) => r.trace)),
    settled: runs.some((r) => r.settled === 'timeout') ? 'timeout' : last.settled,
    backend: runs.some((r) => r.backend === 'partial') ? 'partial' : 'complete',
    warnings: [...warnings.values()],
  };
}

/** `repeated: 3 of 3 runs (t_a, t_b, t_c); …`, the line that says the counts are added up. */
function repeatedLine(runs: readonly OkAction[], asked: number): string {
  const ids = runs.map((r) => r.trace.id);
  return `repeated: ${runs.length} of ${asked} runs (${ids.join(', ')}); line and call counts below are added up over them. get_trace on ${ids.at(-1)} shows the last run alone.`;
}

/**
 * The discovery file's daemon, at or above `workspaceRoot`, if it is up: a stale file (a
 * hard-killed daemon) counts as none. `lightpath open` finds the daemon the same way.
 */
export async function liveDaemon(workspaceRoot: string): Promise<Live | undefined> {
  let found: Live;
  try {
    found = await findDaemonWithRoot(workspaceRoot);
  } catch {
    return undefined;
  }
  try {
    const res = await fetch(`http://127.0.0.1:${found.info.port}/v1/health`, {
      signal: AbortSignal.timeout(1500),
    });
    return res.ok ? found : undefined;
  } catch {
    return undefined;
  }
}

export async function runMcpServer(options: McpOptions): Promise<void> {
  await createMcpServer(options).connect(new StdioServerTransport());
}

/**
 * Reads trace files for slices (D-117): only a workspace-relative path whose real path is inside
 * one of the daemon's workspace roots. The daemon never reads files for clients (ARCHITECTURE 7.2).
 */
export function workspaceReader(roots: readonly string[]): ReadSource {
  return async (path) => {
    if (isAbsolute(path) || path.split(/[\\/]/).includes('..')) return undefined;
    for (const root of roots) {
      try {
        const realRoot = await realpath(root);
        const real = await realpath(join(root, path));
        const rel = relative(realRoot, real);
        if (!rel || rel.startsWith('..') || isAbsolute(rel)) continue;
        const [text, info] = await Promise.all([readFile(real, 'utf8'), stat(real)]);
        return { text, mtimeMs: info.mtimeMs };
      } catch {
        // Not in this root.
      }
    }
    return undefined;
  };
}

async function findDaemonWithRoot(workspaceRoot: string): Promise<{ info: DaemonDiscovery; root: string }> {
  // The nearest folder at or above the root with a discovery file: editors don't always start
  // MCP servers in the project folder itself.
  let raw: string | undefined;
  let dir = resolve(workspaceRoot);
  for (;;) {
    raw = await readFile(join(dir, DISCOVERY_FILE), 'utf8').catch(() => undefined);
    const parent = dirname(dir);
    if (raw !== undefined || parent === dir) break;
    dir = parent;
  }
  if (raw === undefined) {
    throw new Error(
      `Lightpath isn't running in ${workspaceRoot}. Start it with: ${START_COMMAND} -- <your dev command>`,
    );
  }
  return { info: DaemonDiscovery.parse(JSON.parse(raw)), root: dir };
}
