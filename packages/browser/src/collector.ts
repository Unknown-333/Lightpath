import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newTraceId, webpackModulePath } from '@lightpath-dev/core';
import {
  type ActionError,
  type ActionRequest,
  type ActionRunOutcome,
  type ActionWarning,
  type IngestMessage,
  MAX_IN_FLIGHT,
  type ScriptCoverage,
  TRACE_HEADER,
  type TraceId,
} from '@lightpath-dev/protocol';
import type {
  Browser,
  BrowserContext,
  CDPSession,
  Locator,
  Page,
  Request,
  Response,
  Route,
} from 'playwright-core';
import { ExternalMaps } from './external-maps.js';
import { launchBrowser, launchPersistent } from './launch.js';
import { countsTowardSettle, isNoiseScript, labelFor, shouldTag, type TargetInfo } from './rules.js';
import { type SettleReason, SettleTracker } from './settle.js';
import { actionabilityProblem, describeTarget, resolveTarget } from './target.js';

export interface CollectorOptions {
  /** App URL to open, e.g. http://localhost:5173 */
  url: string;
  /** Origins whose fetch/XHR requests get the trace header. Defaults to the app origin. */
  backendOrigins?: string[];
  settleMs?: number;
  maxSettleMs?: number;
  headless?: boolean;
  channel?: string;
  /**
   * Keep the browser profile (cookies, local storage) in this folder between runs (D-158).
   * Unset: a fresh profile each run.
   */
  profileDir?: string;
  /**
   * Open Chrome's debugging port on 127.0.0.1 at this port, so a CDP client such as Playwright MCP
   * can drive Lightpath's page, and its clicks are traced (D-161). Unset: no port.
   */
  cdpPort?: number;
  /** D-164: run_action's `follow` for calls that pass none (`follow` in lightpath.config.json). */
  follow?: string;
  /**
   * Coverage reads slower than this move the click boundary from pointer press to release
   * (default 20 ms). Tests set 0 to force the release boundary.
   */
  pressBudgetMs?: number;
  /** Where ingest messages go; the CLI wires this to the daemon. */
  send: (message: IngestMessage) => void;
  log?: (msg: string) => void;
  /** Messages the user should see even without --debug, like a boundary change. */
  notice?: (msg: string) => void;
}

/** What run_action learns when the collector has taken its boundary and resumed the page. */
interface BoundaryTaken {
  traceId: TraceId;
  boundary: 'press' | 'release' | 'key';
  /** Resolves with the settle reason once the trace's traceEnd has been sent. */
  done: Promise<SettleReason>;
}

/** run_action's open follow window (D-164). */
interface Following {
  traceId: TraceId;
  /** Plain text a request path must contain. */
  match: string;
  startedAt: number;
  forMs: number;
  /** Matching requests tagged in the window that haven't ended. */
  open: Map<Request, { method: string; path: string }>;
  matched: number;
  /** Closes the window now; `early` when the next run_action did it. */
  close: (early: boolean) => void;
  /** Resolves when the window closes: true when it closed early. */
  closed: Promise<boolean>;
}

interface ScriptMeta {
  url: string;
  hash: string;
  length: number;
  sourceMapURL: string;
}

/** Script URL of the init script, so pauses inside it can be told apart from app pauses. */
export const HOOK_URL = 'lightpath://hook.js';
/**
 * D-179: a before-request read that held its request this long is named in the trace. Reads
 * measured 6 to 8 ms; on a Next.js Turbopack page, one that waited for the click's other request
 * took about 560 ms, and the two then ran one after the other.
 */
const HELD_NOTE_MS = 50;
const LAST = '__lightpathLast';
/** Function names of the hook's listeners, so the collector can tell which one paused. */
const HOOK_ACTION = 'lightpathAction';
const HOOK_LEAVE = 'lightpathLeave';
/** Set on window when the boundary moves to pointer release; read by the hook at event time. */
const RELEASE = '__lightpathRelease';
const PRESSED = '__lightpathPressed';
/** Holds the element run_action presses; the hook's `click` listener looks for it (click_lost). */
const EXPECT = '__lightpathExpect';
/** True once a `click` event reached the element marked with EXPECT. */
const CLICK_HIT = '__lightpathClickHit';
/** How long run_action waits for the boundary after its input, before answering `no_trace`. */
const BOUNDARY_WAIT_MS = 2000;
/**
 * Longest coverage read the press boundary may cost. Chrome drops a mouse release that arrives
 * while the page is paused at the press, so above this the boundary moves to the release, where a
 * pause loses nothing (measured up to 200 ms). See bench/README.md.
 */
const PRESS_BUDGET_MS = 20;
/** Reloads of the first page when its own scripts failed, and the wait before each (D-135). */
const FIRST_LOAD_RELOADS = 3;
const FIRST_LOAD_RETRY_MS = 1000;
/** run_action's one reload when the page's data requests failed as it loaded (D-156): wait, idle cap. */
const FAILED_LOAD_RETRY_MS = 1000;
const FAILED_LOAD_IDLE_MS = 5000;

/**
 * Runs in every page before any app script (an init script):
 * - registers the first capture `pointerdown` and `keydown` listeners on window, so they run before
 *   app handlers;
 * - records a description of the target, then pauses with `debugger;` so the collector can take
 *   coverage before any app code for this action runs (ADR 0003).
 *
 * Keys: Enter on anything but a multi-line text field, and Space on buttons, links, checkboxes,
 * radios, and ARIA widgets, which is what activates them. Space or Enter while typing is text, not
 * an action. Held keys (`repeat`) and IME composition are ignored.
 *
 * One pause per action, in our own frame only. The pause must stay short: Chrome drops the
 * pointerup, mouseup, and click events that arrive while the page is paused (measured). Key events
 * aren't dropped: Enter and Space still activate every element after a 70 ms pause (measured).
 */
const HOOK_SOURCE = `(() => {
  const describe = (el) => {
    // The nearest control names the click; a data-testid only when no control encloses it. A
    // test id inside a link (a balance span in Actual's sidebar) must not win over the link (D-098).
    const hit = el && el.closest &&
      (el.closest('button, a, [role], input, select, textarea, label, summary') || el.closest('[data-testid]'));
    const t = hit || el;
    if (!t || !t.tagName) return {};
    // Outside any control, only a leaf element's own text is a fair label: a container's
    // textContent includes every descendant, inline scripts too (seen on a real app, D-090).
    const leaf = hit || (t.childElementCount === 0 && !/^(HTML|BODY|SCRIPT|STYLE)$/.test(t.tagName));
    const text = leaf ? (t.textContent || '').trim().slice(0, 80) : '';
    return {
      tag: t.tagName.toLowerCase(),
      role: t.getAttribute('role') || undefined,
      name: t.getAttribute('aria-label') || t.getAttribute('name') || t.getAttribute('placeholder') || undefined,
      testId: t.getAttribute('data-testid') || undefined,
      text: text || undefined,
    };
  };
  const TEXT_INPUTS = /^(text|search|email|url|tel|password|number|date|datetime-local|month|week|time|)$/;
  const isTyping = (el) =>
    !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TEXT_INPUTS.test(el.type)));
  const isAction = (event) => {
    if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return false;
    const el = event.target;
    if (event.key === 'Enter') return !(el && (el.isContentEditable || el.tagName === 'TEXTAREA'));
    if (event.key === ' ') return !isTyping(el) && !!(el && el.closest && el.closest('button, a, input, summary, [role]'));
    return false;
  };
  window.addEventListener('pointerdown', function ${HOOK_ACTION}(event) {
    if (!event.isPrimary) return;
    window.${LAST} = describe(event.target);
    // Release boundary (large apps): note the press, pause at pointerup instead.
    if (window.${RELEASE}) { window.${PRESSED} = true; return; }
    debugger;
  }, { capture: true });
  window.addEventListener('pointerup', function ${HOOK_ACTION}(event) {
    if (!event.isPrimary || !window.${RELEASE} || !window.${PRESSED}) return;
    window.${PRESSED} = false;
    debugger;
  }, { capture: true });
  window.addEventListener('keydown', function ${HOOK_ACTION}(event) {
    if (!isAction(event)) return;
    window.${LAST} = { ...describe(event.target), key: event.key === ' ' ? 'Space' : event.key };
    debugger;
  }, { capture: true });
  // run_action's check that its press became a click on the element it aimed at (click_lost).
  // Never pauses, and does nothing unless run_action marked an element.
  window.addEventListener('click', function lightpathClick(event) {
    const want = window.${EXPECT};
    if (want && event.composedPath().includes(want)) window.${CLICK_HIT} = true;
  }, { capture: true });
  // A full page load is about to replace this document: pause once more so its coverage can be
  // read while it still exists. Never sets returnValue, so no "leave site?" prompt appears.
  window.addEventListener('beforeunload', function ${HOOK_LEAVE}() {
    debugger;
  }, { capture: true });
})();
//# sourceURL=${HOOK_URL}`;

/**
 * Collects per-click frontend coverage from one Chromium page (docs/ARCHITECTURE.md section 5.1).
 *
 * While the page is paused in the hook: take coverage (background), open the trace, resume.
 * After the settle window: take again; that delta is the click's frontend code.
 */
export class BrowserCollector {
  readonly #opts: CollectorOptions;
  readonly #log: (msg: string) => void;
  readonly #settle: SettleTracker;
  readonly #scripts = new Map<string, ScriptMeta>();
  readonly #sentHashes = new Set<string>();
  /** Script ids the daemon has been told about (one per parse; a reload makes new ones). */
  readonly #sentScripts = new Set<string>();
  readonly #backendOrigins: string[];
  #browser: Browser | undefined;
  #context: BrowserContext | undefined;
  #page: Page | undefined;
  /** The fresh profile folder a debugging port's run made (D-161), removed on stop. */
  #tempProfile: string | undefined;
  #cdp: CDPSession | undefined;
  #active: TraceId | undefined;
  #warnedNoWebpackMaps = false;
  /** Source maps as data: URLs, external ones fetched from the app's own origin (D-176). */
  readonly #maps: ExternalMaps;
  /** True from a `beforeunload` during an action until the next document's `load` (D-091). */
  #navigating = false;

  /** Logs a message and shows it to the user once (the CLI prints notices in yellow). */
  #notify(message: string): void {
    this.#log(message);
    this.#opts.notice?.(this.#scrub(message));
  }

  /** Replaces the current run_action's fill values with `[redacted]`. */
  #scrub(text: string): string {
    let out = text;
    for (const s of this.#secrets) out = out.split(s).join('[redacted]');
    return out;
  }

  /** Each fill value, and its percent-encoded form for URLs, longest first. */
  static #secretForms(values: readonly string[]): string[] {
    const forms = values.filter((v) => v.length >= 4).flatMap((v) => [v, encodeURIComponent(v)]);
    return [...new Set(forms)].sort((a, b) => b.length - a.length);
  }
  #clickChain: Promise<void> = Promise.resolve();
  /** True once the boundary has moved to pointer release (see PRESS_BUDGET_MS). */
  #release = false;

  /** run_action calls, one at a time (design section 4.2). */
  #actionChain: Promise<unknown> = Promise.resolve();
  /** Set while run_action waits for the boundary of its own input. */
  #armed:
    | { maxSettleMs: number; follow?: string | undefined; resolve: (b: BoundaryTaken) => void }
    | undefined;
  /** run_action's follow window, open from the click's settle until `timeoutMs` after its press (D-164). */
  #following: Following | undefined;
  /** run_action calls waiting behind the current one. */
  #queued = 0;
  /** Resolves when the open trace (#active) has sent its traceEnd. */
  #activeDone: Promise<void> = Promise.resolve();
  /** Requests tagged with each open trace's header, for the daemon's backend wait. */
  readonly #tagged = new Map<TraceId, { method: string; path: string }[]>();
  /** Traces whose first tagged request has had its read (D-128); cleared when the trace ends. */
  readonly #readBefore = new Set<TraceId>();
  /** The send of each action's before-request read, still running after the request went on. */
  readonly #beforeSends = new Map<TraceId, Promise<void>>();
  /** The current run_action's `fill` values (4+ characters): scrubbed from labels and logs (D-123 rule 6). */
  #secrets: string[] = [];
  /**
   * The page's fetch and XHR requests that failed (no connection, or a 5xx) since its document
   * loaded and before any trace on it, as `GET /api/x → 500` (D-156).
   */
  #loadFailures: string[] = [];
  /** Requests that count toward the settle window and haven't ended, for a timeout's names (D-159). */
  readonly #inFlight = new Map<Request, { method: string; path: string }>();
  constructor(opts: CollectorOptions) {
    this.#opts = opts;
    const log = opts.log ?? (() => {});
    this.#log = (msg) => log(this.#scrub(msg));
    this.#settle = new SettleTracker({
      settleMs: opts.settleMs ?? 300,
      maxSettleMs: opts.maxSettleMs ?? 5000,
    });
    this.#backendOrigins = opts.backendOrigins ?? [new URL(opts.url).origin];
    this.#maps = new ExternalMaps([new URL(opts.url).origin]);
  }

  get page(): Page | undefined {
    return this.#page;
  }

  async start(): Promise<void> {
    const launch = {
      ...(this.#opts.headless !== undefined ? { headless: this.#opts.headless } : {}),
      ...(this.#opts.channel ? { channel: this.#opts.channel } : {}),
    };
    // Service workers are blocked (D-089): a worker that answers the app's fetches sends them from
    // its own context, where page.route never sees them, so no API call would join the click.
    // A saved profile (D-158) is one persistent context, set the same way in launchPersistent.
    // With a debugging port (D-161) the context is persistent too, on a fresh folder when there is
    // no saved profile: a CDP client such as Playwright MCP drives `browser.contexts()[0]`, the
    // browser's default context, and a persistent context is that one, so its first page is ours.
    const cdpPort = this.#opts.cdpPort;
    if (cdpPort !== undefined) await assertPortFree(cdpPort);
    if (this.#opts.profileDir || cdpPort !== undefined) {
      const dir = this.#opts.profileDir ?? (await mkdtemp(join(tmpdir(), 'lightpath-cdp-')));
      if (!this.#opts.profileDir) this.#tempProfile = dir;
      this.#context = await launchPersistent(dir, {
        ...launch,
        ...(cdpPort !== undefined
          ? { args: [`--remote-debugging-port=${cdpPort}`, '--remote-debugging-address=127.0.0.1'] }
          : {}),
      });
    } else {
      this.#browser = await launchBrowser(launch);
      this.#context = await this.#browser.newContext({ viewport: null, serviceWorkers: 'block' });
    }
    const page = this.#context.pages()[0] ?? (await this.#context.newPage());
    this.#page = page;

    const cdp = await this.#context.newCDPSession(page);
    this.#cdp = cdp;
    cdp.on('Debugger.scriptParsed', (s) => {
      this.#scripts.set(s.scriptId, {
        url: s.url,
        hash: s.hash,
        length: s.length ?? 0,
        sourceMapURL: s.sourceMapURL ?? '',
      });
      // External maps (Turbopack, D-176) are fetched now, so a click's delta doesn't wait.
      if (s.sourceMapURL && !isNoiseScript(s.url))
        void this.#maps.get({ ...s, sourceMapURL: s.sourceMapURL });
      if (
        !this.#warnedNoWebpackMaps &&
        !s.sourceMapURL &&
        !isNoiseScript(s.url) &&
        webpackModulePath(s.url)
      ) {
        this.#warnedNoWebpackMaps = true;
        this.#notify(
          "webpack is serving your code without source maps (devtool 'eval'), so browser files can't be shown. " +
            "Set devtool: 'eval-cheap-module-source-map' in your webpack config for development.",
        );
      }
    });
    cdp.on('Debugger.paused', (e) => {
      // CallFrame.url is empty for init scripts (measured); resolve the URL via scriptParsed.
      const frame = e.callFrames[0];
      const url = frame ? (this.#scripts.get(frame.location.scriptId)?.url ?? frame.url) : undefined;
      this.#onPaused(url, frame?.functionName);
    });
    await cdp.send('Debugger.enable');
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });

    this.#opts.send({
      type: 'hello',
      protocolVersion: 1,
      kind: 'browser',
      pid: process.pid,
      processTitle: `browser ${this.#opts.url}`,
      cwd: process.cwd(),
      runtime: { name: 'chromium', version: await this.#version(cdp) },
    });

    await page.addInitScript({ content: HOOK_SOURCE });
    await page.route('**/*', (route, request) => this.#onRoute(route, request));
    page.on('request', (r) => {
      if (!countsTowardSettle(r.resourceType())) return;
      this.#inFlight.set(r, requestKey(r));
      this.#settle.requestStarted();
    });
    const ended = (r: Request) => {
      if (!countsTowardSettle(r.resourceType())) return;
      this.#inFlight.delete(r);
      this.#following?.open.delete(r);
      this.#settle.requestEnded();
    };
    page.on('requestfinished', ended);
    page.on('requestfailed', ended);
    // Errors and failed requests during an action join its trace (D-121); outside one, dropped.
    page.on('pageerror', (err) => {
      const text = `${err.name && !err.message.startsWith(err.name) ? `${err.name}: ` : ''}${err.message}`;
      this.#problem('exception', text, appFrame(err.stack));
    });
    page.on('console', (msg) => {
      // Chrome's own "Failed to load resource" lines repeat a failed request, which is reported once.
      if (msg.type() !== 'error' || msg.text().startsWith('Failed to load resource')) return;
      const loc = msg.location();
      this.#problem(
        'console-error',
        msg.text(),
        loc.url && !isNoiseScript(loc.url)
          ? { url: loc.url, line: loc.lineNumber + 1, column: loc.columnNumber }
          : undefined,
      );
    });
    page.on('response', (res) => {
      const req = res.request();
      if (res.status() < 400 || !['fetch', 'xhr', 'document'].includes(req.resourceType())) return;
      const { method, path } = requestKey(req);
      if (res.status() >= 500 && req.resourceType() !== 'document' && !this.#active)
        this.#loadFailures.push(`${method} ${path} → ${res.status()}`);
      this.#problem('request-failed', `${method} ${path} → ${res.status()}`, undefined, {
        method,
        path,
        status: res.status(),
      });
    });
    page.on('requestfailed', (req) => {
      const failure = req.failure()?.errorText ?? 'failed';
      // The page leaving cancels its own pending loads; that's a navigation, not an error.
      if (failure.includes('ERR_ABORTED') && (req.isNavigationRequest() || req.resourceType() === 'document'))
        return;
      if (!['fetch', 'xhr', 'document'].includes(req.resourceType())) return;
      const { method, path } = requestKey(req);
      if (!failure.includes('ERR_ABORTED') && req.resourceType() !== 'document' && !this.#active)
        this.#loadFailures.push(`${method} ${path} failed: ${failure}`);
      this.#problem('request-failed', `${method} ${path} failed: ${failure}`, undefined, {
        method,
        path,
        failure,
      });
    });
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) this.#loadFailures = [];
    });
    // Page load compiles and runs most of the app. Reading that now keeps the first action's
    // pause as short as later ones (bench/README.md: 40 ms vs 8 ms at 12,000 functions).
    page.on('load', () => {
      if (this.#navigating) {
        this.#navigating = false;
        this.#settle.requestEnded();
      }
      this.#afterLoad();
    });

    if (cdpPort !== undefined) await this.#openDebugPort(cdpPort);
    await this.#openFirstPage(page);
    this.#log(`browser open at ${this.#opts.url}`);
  }

  /**
   * D-161: clicks start at the mouse release from the first page on. Another CDP client's click
   * (Playwright MCP's `browser_click`) sends its release without waiting for the press pause, and
   * Chrome drops a release that lands in it (ADR 0003, 0 of 20 right at the press boundary,
   * ADR 0007); a pause at the release loses nothing. Then checks that the port answers.
   */
  async #openDebugPort(port: number): Promise<void> {
    this.#release = true;
    await this.#setReleaseFlag();
    const answers = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(3000),
    })
      .then((r) => r.ok)
      .catch(() => false);
    this.#notify(
      answers
        ? `Chrome's debugging port is open on 127.0.0.1:${port} (cdpPort): any program on this computer can drive this browser while lightpath dev runs. ` +
            "Clicks are traced from the mouse release, so pointerdown and mousedown handlers aren't in click traces."
        : `Chrome didn't open its debugging port on 127.0.0.1:${port} (cdpPort), so Playwright MCP can't attach. Check that nothing else uses the port, then restart Lightpath: npx @lightpath-dev/cli dev -- <your dev command>`,
    );
  }

  /**
   * Opens the app's page. When a script from the page's own origin failed during that load, waits
   * and reloads, at most FIRST_LOAD_RELOADS times (D-135): a dev server that rebuilds right after it
   * starts answering can serve a page whose bundle is gone a moment later, and nothing else would
   * ever reload it. Only this first load is checked.
   */
  async #openFirstPage(page: Page): Promise<void> {
    const origin = new URL(this.#opts.url).origin;
    const failed: string[] = [];
    const own = (req: Request) => req.resourceType() === 'script' && new URL(req.url()).origin === origin;
    const onResponse = (res: Response) => {
      if (res.status() >= 400 && own(res.request()))
        failed.push(`${requestKey(res.request()).path} → ${res.status()}`);
    };
    const onFailed = (req: Request) => {
      const why = req.failure()?.errorText ?? 'failed';
      // A reload cancels the old page's pending loads; that isn't the script failing.
      if (own(req) && !why.includes('ERR_ABORTED')) failed.push(`${requestKey(req).path} failed: ${why}`);
    };
    page.on('response', onResponse);
    page.on('requestfailed', onFailed);
    try {
      await page.goto(this.#opts.url);
      for (let reloads = 0; failed.length > 0; reloads++) {
        const what = failed.join(', ');
        if (reloads === FIRST_LOAD_RELOADS) {
          this.#notify(
            `The app's page loaded, but its own scripts failed (${what}), also after ${reloads} reloads. ` +
              'Check the dev server, then reload the page or restart Lightpath: npx @lightpath-dev/cli dev -- <your dev command>',
          );
          break;
        }
        this.#log(`first page load: ${what}; reloading (${reloads + 1} of ${FIRST_LOAD_RELOADS})`);
        failed.length = 0;
        await new Promise((r) => setTimeout(r, FIRST_LOAD_RETRY_MS));
        await page.reload();
      }
    } finally {
      page.off('response', onResponse);
      page.off('requestfailed', onFailed);
    }
  }

  async stop(): Promise<void> {
    this.#settle.cancel();
    this.#following?.close(true);
    await this.#clickChain;
    // A persistent context has no Browser object; closing it closes its browser.
    await (this.#browser ?? this.#context)?.close();
    // The debugging port's fresh profile (D-161) is this run's only.
    if (this.#tempProfile) await rm(this.#tempProfile, { recursive: true, force: true }).catch(() => {});
  }

  /** The browser's version; a persistent context has no Browser to ask, so CDP does. */
  async #version(cdp: CDPSession): Promise<string> {
    if (this.#browser) return this.#browser.version();
    try {
      const { product } = await cdp.send('Browser.getVersion');
      return product.split('/')[1] ?? product;
    } catch {
      return 'unknown';
    }
  }

  /**
   * Runs one run_action call on this page (design section 4, D-114): fills fields, then a synced
   * press or a key press on the target, and resolves once the action's trace has ended. Calls
   * queue, and each waits for a person's open trace to end first, so one trace never holds another
   * action's requests. The daemon does the backend wait.
   */
  runAction(request: ActionRequest): Promise<ActionRunOutcome> {
    // D-164: the next action ends an open follow window now, so it never waits the window out; a
    // window that opens while this call waits in the queue closes at once.
    this.#following?.close(true);
    this.#queued++;
    const run = this.#actionChain.then(() => {
      this.#queued--;
      return this.#runAction(request);
    });
    this.#actionChain = run.catch(() => {});
    return run;
  }

  async #runAction(request: ActionRequest): Promise<ActionRunOutcome> {
    const page = this.#page;
    const closed: ActionRunOutcome = {
      ok: false,
      error: {
        code: 'no_browser',
        message:
          'The browser Lightpath opened is closed. Restart Lightpath: npx @lightpath-dev/cli dev -- <your dev command>',
      },
    };
    if (!page || page.isClosed()) return closed;
    await this.#activeDone;
    this.#secrets = BrowserCollector.#secretForms((request.fill ?? []).map((f) => f.value));
    try {
      let outcome = await this.#act(page, request);
      if (!outcome.ok && outcome.error.code === 'not_found' && this.#loadFailures.length > 0)
        outcome = await this.#retryAfterFailedLoad(page, request, outcome);
      if (outcome.ok) return { ...outcome, pageUrl: this.#scrub(outcome.pageUrl) };
      const { error } = outcome;
      return {
        ok: false,
        error: {
          ...error,
          message: this.#scrub(error.message),
          ...(error.candidates ? { candidates: error.candidates.map((c) => this.#scrub(c)) } : {}),
        },
      };
    } catch (err) {
      if (page.isClosed()) return closed;
      throw new Error(this.#scrub(String((err as Error)?.message ?? err)));
    } finally {
      this.#armed = undefined;
      this.#secrets = [];
    }
  }

  /**
   * A target that isn't there, on a page whose own data requests failed as it loaded (D-156): a
   * frontend dev server often answers before its backend listens, and the page then shows no data
   * and never asks again. Waits, reloads once and tries again. If the requests fail again, the
   * answer says which ones, and that the backend may still be starting.
   */
  async #retryAfterFailedLoad(
    page: Page,
    request: ActionRequest,
    first: ActionRunOutcome,
  ): Promise<ActionRunOutcome> {
    const list = () => [...new Set(this.#loadFailures)].slice(0, 3).join(', ');
    this.#log(`target not found after the page's requests failed as it loaded (${list()}); reloading once`);
    await new Promise((r) => setTimeout(r, FAILED_LOAD_RETRY_MS));
    let outcome = first;
    try {
      await page.reload({ timeout: 10_000 });
      await page.waitForLoadState('networkidle', { timeout: FAILED_LOAD_IDLE_MS }).catch(() => {});
      outcome = await this.#act(page, request);
    } catch (err) {
      if (page.isClosed()) throw err;
      this.#log(`reload failed: ${String((err as Error)?.message ?? err).split('\n')[0]}`);
    }
    if (outcome.ok || outcome.error.code !== 'not_found' || this.#loadFailures.length === 0) return outcome;
    const hint =
      `The page's own requests failed as it loaded, also after a reload: ${list()}. ` +
      'The backend may still be starting; try again in a few seconds.';
    return { ok: false, error: { ...outcome.error, message: `${outcome.error.message}\n${hint}` } };
  }

  async #act(page: Page, request: ActionRequest): Promise<ActionRunOutcome> {
    const fail = (error: ActionError): ActionRunOutcome => ({ ok: false, error });
    // Fill first, outside any trace: locator.fill fires input events but no key events (D-079).
    for (const [i, entry] of (request.fill ?? []).entries()) {
      const field = await resolveTarget(page, entry.target, entry.within, 'fill');
      if (!field.ok)
        return fail({ ...field.error, fillIndex: i, message: `fill[${i}]: ${field.error.message}` });
      const where = `fill[${i}]: ${describeTarget(entry.target, entry.within)}`;
      if (!(await isEditable(field.locator))) {
        return fail({ code: 'not_actionable', fillIndex: i, message: `${where} is not an editable field.` });
      }
      try {
        await field.locator.fill(entry.value, { timeout: 2000 });
      } catch (err) {
        const why = actionabilityProblem(String((err as Error)?.message)) ?? 'not editable';
        return fail({
          code: 'not_actionable',
          fillIndex: i,
          message: `${where} could not be filled: ${why}.`,
        });
      }
    }

    const found = await resolveTarget(page, request.target, request.within);
    if (!found.ok) return fail(found.error);
    const action = request.action ?? 'click';
    const what = describeTarget(request.target, request.within);
    const problem = await checkActionable(found.locator, action);
    if (problem)
      return fail({ code: 'not_actionable', message: `${what} is ${problem}; nothing was pressed.` });

    const maxSettleMs = request.timeoutMs ?? this.#opts.maxSettleMs ?? 5000;
    const follow = request.follow ?? this.#opts.follow;
    const warnings: ActionWarning[] = [];
    let taken: BoundaryTaken | undefined;
    if (action === 'press') {
      const boundary = this.#armBoundary(maxSettleMs, follow);
      try {
        await found.locator.press(request.key ?? 'Enter', { timeout: 2000 });
      } catch (err) {
        const why = actionabilityProblem(String((err as Error)?.message)) ?? 'not focusable';
        return fail({ code: 'not_actionable', message: `${what} could not take a key press: ${why}.` });
      }
      taken = await boundary;
    } else {
      const pressed = await this.#syncedPress(page, found.locator, maxSettleMs, follow);
      if ('error' in pressed)
        return fail({ code: 'not_actionable', message: `${what} is ${pressed.error}.` });
      taken = pressed.taken;
      if (pressed.lost) {
        warnings.push({
          code: 'click_lost',
          message: `The press opened a trace, but ${what} got no click event (the page moved or re-rendered under the mouse).`,
        });
      }
    }
    if (!taken) {
      return fail({
        code: 'no_trace',
        message: `No trace opened within ${BOUNDARY_WAIT_MS} ms of the ${action === 'press' ? `${request.key ?? 'Enter'} key` : 'press'} on ${what}. This usually means the element doesn't handle pointer or key input.`,
      });
    }
    const settled = await taken.done;
    if (this.#following?.traceId === taken.traceId) await this.#closeFollow(this.#following);
    if (settled === 'timeout') {
      warnings.push({
        code: 'timeout',
        message: `timed out after ${maxSettleMs} ms: requests were still running, so the trace may be partial.`,
      });
    }
    const tagged = this.#tagged.get(taken.traceId) ?? [];
    this.#tagged.delete(taken.traceId);
    return {
      ok: true,
      traceId: taken.traceId,
      boundary: taken.boundary,
      settled,
      pageUrl: page.url(),
      tagged,
      warnings,
    };
  }

  /**
   * Waits for the next boundary this collector takes, for at most BOUNDARY_WAIT_MS after the call
   * starts waiting. Resolves undefined when none came.
   */
  #armBoundary(maxSettleMs: number, follow?: string): Promise<BoundaryTaken | undefined> {
    let resolve: (b: BoundaryTaken | undefined) => void = () => {};
    const promise = new Promise<BoundaryTaken | undefined>((r) => {
      resolve = r;
    });
    const armed = { maxSettleMs, follow, resolve: (b: BoundaryTaken) => resolve(b) };
    this.#armed = armed;
    const timer = setTimeout(() => {
      if (this.#armed === armed) this.#armed = undefined;
      resolve(undefined);
    }, BOUNDARY_WAIT_MS);
    return promise.finally(() => clearTimeout(timer));
  }

  /**
   * The synced press (D-114): mouse to the target's center, down, wait until the collector has
   * taken the boundary and resumed the page, up. Chrome drops a release that lands inside the
   * pause (ADR 0003); this one can't. On the release boundary (D-082) the press doesn't pause, so
   * the mouse goes up at once and the boundary comes at pointerup.
   */
  async #syncedPress(
    page: Page,
    locator: Locator,
    maxSettleMs: number,
    follow: string | undefined,
  ): Promise<{ taken: BoundaryTaken | undefined; lost: boolean } | { error: string }> {
    await locator.scrollIntoViewIfNeeded({ timeout: 2000 });
    const box = await locator.boundingBox({ timeout: 2000 });
    if (!box) return { error: 'hidden' };
    // Mark the element so the hook can tell whether the click event reached it (click_lost).
    const origin = await locator.evaluate(
      (el, [expect, hit]) => {
        const w = window as unknown as Record<string, unknown>;
        w[expect] = el;
        w[hit] = false;
        return performance.timeOrigin;
      },
      [EXPECT, CLICK_HIT] as const,
    );
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const boundary = this.#armBoundary(maxSettleMs, follow);
    let taken: BoundaryTaken | undefined;
    if (this.#release) {
      await page.mouse.down();
      await page.mouse.up();
      taken = await boundary;
    } else {
      await page.mouse.down();
      taken = await boundary;
      await page.mouse.up();
    }
    const after = await page
      .evaluate(
        ([expect, hit]) => {
          const w = window as unknown as Record<string, unknown>;
          const clicked = w[hit] === true;
          w[expect] = undefined;
          return { origin: performance.timeOrigin, clicked };
        },
        [EXPECT, CLICK_HIT] as const,
      )
      .catch(() => undefined);
    // A new document (the click navigated) can't say; only a click missing on the same page counts.
    const lost = Boolean(taken && after && after.origin === origin && !after.clicked);
    return { taken, lost };
  }

  #onPaused(url: string | undefined, functionName: string | undefined): void {
    if (url !== HOOK_URL) {
      // A `debugger;` statement in app code. Lightpath isn't a debugger; keep the app running.
      void this.#resume();
      return;
    }
    if (functionName === HOOK_LEAVE) {
      void this.#onLeave();
      return;
    }
    // A new click ends the previous window early. The previous click's closing take still runs
    // before this click's code, because the page stays paused until #click resumes it.
    if (this.#active) this.#settle.cancel();
    this.#clickChain = this.#clickChain
      .then(() => this.#click())
      .catch(async (err: unknown) => {
        this.#log(`click handling failed: ${(err as Error).stack ?? err}`);
        await this.#resume();
      });
  }

  /** Runs while the page is paused in the hook. Does as little as possible before resuming. */
  async #click(): Promise<void> {
    const pausedAt = performance.now();
    let readMs = 0;
    const [before, raw] = await Promise.all([
      this.#take().then((r) => {
        readMs = performance.now() - pausedAt;
        return r;
      }),
      this.#lastTarget(),
    ]);
    // A label or name can echo a value run_action just filled; it never leaves the collector.
    const target: TargetInfo = Object.fromEntries(
      Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? this.#scrub(v) : v]),
    );
    const traceId = newTraceId();
    const at = Date.now();
    let endTrace: (reason: SettleReason) => void = () => {};
    const done = new Promise<SettleReason>((resolve) => {
      endTrace = resolve;
    });
    this.#loadFailures = []; // the page is in use now, and a reload would lose its state
    this.#active = traceId; // before resuming, so the click's own requests are tagged
    this.#activeDone = done.then(() => {});
    this.#tagged.set(traceId, []);
    const armed = this.#armed;
    this.#armed = undefined;
    let reason: SettleReason = 'quiet';
    try {
      const settled = this.#settle.begin(armed?.maxSettleMs);
      await this.#resume();
      const boundary = this.#release ? 'release' : 'press';
      armed?.resolve({ traceId, boundary: target.key ? 'key' : boundary, done });
      this.#log(
        `click on ${labelFor(target)}: paused ${(performance.now() - pausedAt).toFixed(1)}ms, boundary ${boundary}, trace ${traceId}`,
      );
      // Key presses never lose events to a pause, so only pointer presses count toward the budget.
      if (!target.key && boundary === 'press') await this.#checkBudget(readMs);

      void this.#emit('background', before, at);
      this.#opts.send({
        type: 'traceStart',
        traceId,
        label: labelFor(target),
        target: {
          ...(target.role ? { role: target.role } : {}),
          ...(target.name ? { name: target.name } : {}),
          ...(target.testId ? { testId: target.testId } : {}),
          ...(target.text ? { text: target.text } : {}),
        },
        at,
      });

      reason = await settled;
      // Named now, before the reads below give a slow request time to end (D-159). requestKey
      // dropped each query; fill values are scrubbed here, the MCP answer redacts the rest.
      const running = [...this.#inFlight.values()];
      const settleTimeout =
        reason === 'timeout'
          ? {
              afterMs: armed?.maxSettleMs ?? this.#opts.maxSettleMs ?? 5000,
              inFlight: running
                .slice(0, MAX_IN_FLIGHT)
                .map((r) => ({ method: r.method, path: this.#scrub(r.path) })),
              total: running.length,
            }
          : undefined;
      // D-164: from now until `timeoutMs` after the press, matching requests keep this trace's header.
      // Opened before traceEnd, so the trace never looks finished while it is open.
      if (armed?.follow) this.#openFollow(traceId, armed.follow, at + armed.maxSettleMs);
      // A navigation that never loaded (a download, a cancelled leave) mustn't hold later windows open.
      if (this.#navigating) {
        this.#navigating = false;
        this.#settle.requestEnded();
      }
      const coverage = await this.#take();
      // The before-request read goes out first, so the daemon gets the phases in order.
      await this.#beforeSends.get(traceId);
      await this.#emit('action', coverage, at, traceId);
      this.#opts.send({
        type: 'traceEnd',
        traceId,
        at: Date.now(),
        settled: reason,
        ...(settleTimeout ? { settleTimeout } : {}),
      });
    } finally {
      if (this.#active === traceId) this.#active = undefined;
      // Only run_action reads the tagged list (and then drops it); a person's click doesn't need it.
      if (!armed) this.#tagged.delete(traceId);
      this.#readBefore.delete(traceId);
      this.#beforeSends.delete(traceId);
      endTrace(reason);
    }
  }

  async #lastTarget(): Promise<TargetInfo> {
    if (!this.#cdp) return {};
    const { result } = await this.#cdp.send('Runtime.evaluate', {
      expression: `window.${LAST}`,
      returnByValue: true,
      silent: true,
    });
    return (result.value as TargetInfo | undefined) ?? {};
  }

  async #resume(): Promise<void> {
    try {
      await this.#cdp?.send('Debugger.resume');
    } catch {
      // Not paused (already resumed, or the page navigated).
    }
  }

  async #onRoute(route: Route, request: Request): Promise<void> {
    // A main-frame page load started by this action (a link, a form post) is backend work for it.
    const type =
      request.isNavigationRequest() && request.frame() === this.#page?.mainFrame()
        ? 'navigation'
        : request.resourceType();
    // D-164: outside an open trace, a fetch or XHR whose path contains the follow text keeps the
    // followed trace's header. Plain `includes`, never a pattern from the agent.
    const following = this.#following;
    const matches =
      following !== undefined &&
      (type === 'fetch' || type === 'xhr') &&
      requestKey(request).path.includes(following.match);
    const traceId = this.#active ?? (matches ? following.traceId : undefined);
    if (traceId && shouldTag(request.url(), type, this.#backendOrigins)) {
      const leaving = { method: request.method(), path: new URL(request.url()).pathname };
      this.#tagged.get(traceId)?.push(leaving);
      const followUp = matches && traceId === following.traceId;
      if (followUp) {
        following.matched++;
        following.open.set(request, requestKey(request));
      }
      // The browser code up to this request leaving the page is its "before" phase (D-116). Not for
      // a navigation: a read inside a held navigation deadlocks (ADR 0003); beforeunload covers it.
      // Only the action's first tagged request is read (D-128): later ones never wait for a read.
      // A follow-up is never read: its window is after the click's code (D-164).
      let send: (() => void) | undefined;
      if (type !== 'navigation' && !followUp && !this.#readBefore.has(traceId)) {
        this.#readBefore.add(traceId);
        send = await this.#readBeforeRequest(traceId, leaving);
      }
      try {
        await route.continue({ headers: { ...request.headers(), [TRACE_HEADER]: traceId } });
      } finally {
        // D-179: the read goes to the daemon only after the request went on.
        send?.();
      }
      return;
    }
    await route.continue();
  }

  /**
   * Opens run_action's follow window (D-164) as the click settles, until `until` (the press plus
   * `timeoutMs`), and tells the daemon, whose backend requests from now on are follow-ups.
   */
  #openFollow(traceId: TraceId, match: string, until: number): void {
    const startedAt = Date.now();
    const forMs = Math.max(0, until - startedAt);
    let resolve: (early: boolean) => void = () => {};
    const closed = new Promise<boolean>((r) => {
      resolve = r;
    });
    const timer = setTimeout(() => resolve(false), forMs);
    this.#following = {
      traceId,
      match,
      startedAt,
      forMs,
      open: new Map(),
      matched: 0,
      close: (early) => {
        clearTimeout(timer);
        resolve(early);
      },
      closed,
    };
    if (this.#queued > 0) this.#following.close(true);
    this.#opts.send({
      type: 'follow',
      traceId,
      follow: { match: this.#scrub(match), startedAt, forMs, matched: 0, inFlight: [], total: 0 },
    });
  }

  /**
   * Waits for the follow window to close, then tells the daemon what it saw. Matching requests still
   * running leave the backend wait's list: their lines may come later, and the answer says so.
   */
  async #closeFollow(f: Following): Promise<void> {
    const early = await f.closed;
    if (this.#following === f) this.#following = undefined;
    const running = [...f.open.values()];
    const tagged = this.#tagged.get(f.traceId);
    for (const r of running) {
      const i = tagged?.findLastIndex((t) => t.method === r.method && t.path === r.path) ?? -1;
      if (i >= 0) tagged?.splice(i, 1);
    }
    this.#opts.send({
      type: 'follow',
      traceId: f.traceId,
      follow: {
        match: this.#scrub(f.match),
        startedAt: f.startedAt,
        forMs: f.forMs,
        endedAt: Date.now(),
        ...(early ? { endedEarly: true } : {}),
        matched: f.matched,
        inFlight: running
          .slice(0, MAX_IN_FLIGHT)
          .map((r) => ({ method: r.method, path: this.#scrub(r.path) })),
        total: running.length,
      },
    });
    this.#log(
      `follow "${f.match}" on ${f.traceId}: ${f.matched} matched, ${running.length} still running${early ? ', closed by the next action' : ''}`,
    );
  }

  /** Sends one problem for the open trace (D-121). Fill values never leave the collector. */
  #problem(
    kind: 'exception' | 'console-error' | 'request-failed',
    message: string,
    location?: { url: string; line: number; column: number },
    request?: { method: string; path: string; status?: number; failure?: string },
  ): void {
    const traceId = this.#active;
    if (!traceId) return;
    this.#opts.send({
      type: 'problem',
      traceId,
      at: Date.now(),
      kind,
      message: this.#scrub(message).slice(0, 1000),
      ...(location ? { location } : {}),
      ...(request ? { request: { ...request, path: this.#scrub(request.path) } } : {}),
    });
  }

  /** One coverage read as the action's first tagged fetch or XHR leaves the page; its delta names it. */
  /**
   * Takes the "before" read and returns once it is taken, so the request goes on at once. Sending
   * it (sources and maps first) runs after; the action's last read waits for it (#beforeSends).
   * Sending inside the hold kept the request back 165 to 246 ms on a Next.js Turbopack page
   * (measured, take 6 to 8 ms), long enough that two requests of one click no longer overlapped.
   */
  async #readBeforeRequest(
    traceId: TraceId,
    leaving: { method: string; path: string },
  ): Promise<(() => void) | undefined> {
    const startedAt = performance.now();
    let coverage: ScriptCoverage[];
    try {
      coverage = await this.#take();
    } catch (err) {
      this.#log(
        `could not read coverage before ${leaving.method} ${leaving.path}: ${(err as Error).message}`,
      );
      return;
    }
    const readMs = performance.now() - startedAt;
    const at = Date.now();
    // D-179: a long hold can keep this request from running alongside the action's others.
    const before = readMs >= HELD_NOTE_MS ? { ...leaving, heldMs: Math.round(readMs) } : leaving;
    // The send starts only once the request went on (`go`, called by #onRoute after
    // route.continue): #emit's first part runs at once when called (it reads sources and maps
    // before its first await), and inside the hold it kept the request back 450 ms (measured).
    let go: () => void = () => {};
    const released = new Promise<void>((resolve) => {
      go = resolve;
    });
    const sent = released.then(() => this.#emit('action', coverage, at, traceId, before));
    const logged = sent.then(
      () =>
        this.#log(
          `request read for ${leaving.method} ${leaving.path}: ${readMs.toFixed(2)} ms, trace ${traceId}`,
        ),
      (err: unknown) =>
        this.#log(
          `could not send the read before ${leaving.method} ${leaving.path}: ${(err as Error).message}`,
        ),
    );
    this.#beforeSends.set(traceId, logged);
    return go;
  }

  /**
   * Files everything since the page started loading as background. Queued on the click chain so it
   * never runs during an action's reads; skipped if an action is open (a navigation's new page
   * belongs to that action's trace).
   */
  #afterLoad(): void {
    this.#clickChain = this.#clickChain
      .then(async () => {
        if (this.#active) return;
        await this.#emit('background', await this.#take(), Date.now());
        // A second read files what the page ran right after load, background too. It isn't timed
        // against the press budget: the page can still be busy here, so this read can cost more than
        // any click's (Actual: 20.8 ms, while 103 press reads stayed under 18.9 ms). Only a read at a
        // pointer press moves the boundary (D-082, D-105).
        await this.#emit('background', await this.#take(), Date.now());
      })
      .catch((err: unknown) => this.#log(`load-time coverage read failed: ${(err as Error).message}`));
  }

  /** Called only with the read taken while the page is paused at a pointer press (D-105). */
  async #checkBudget(readMs: number): Promise<void> {
    const budget = this.#opts.pressBudgetMs ?? PRESS_BUDGET_MS;
    if (this.#release || readMs <= budget) return;
    this.#release = true;
    await this.#setReleaseFlag();
    const message =
      `a coverage read took ${readMs.toFixed(1)} ms (budget ${budget} ms), so clicks now start at the mouse ` +
      'release instead of the press: Chrome drops a release that arrives during a long pause. ' +
      "Code that runs on press (pointerdown and mousedown handlers) won't appear in click traces.";
    this.#log(message);
    this.#opts.notice?.(message);
  }

  /** Turns on the release boundary now, and from the first moment of every later document. */
  async #setReleaseFlag(): Promise<void> {
    const expression = `window.${RELEASE} = true`;
    await this.#cdp?.send('Runtime.evaluate', { expression, silent: true });
    await this.#page?.addInitScript({ content: expression });
  }

  /**
   * Runs while the page is paused in the hook's `beforeunload` listener: the current document is
   * about to go, and its coverage and sources go with it. Taking coverage from a route handler
   * instead deadlocks, because the renderer waits for the request the handler holds (measured).
   */
  async #onLeave(): Promise<void> {
    const traceId = this.#active;
    // The page is leaving during an action: count the navigation as in flight until the next
    // document's `load`, so a slow read here can't end the window before the new page runs (D-091).
    if (traceId && !this.#navigating) {
      this.#navigating = true;
      this.#settle.requestStarted();
    }
    try {
      const coverage = await this.#take();
      if (traceId) {
        await this.#emit('action', coverage, Date.now(), traceId);
        this.#log(`page unloading during ${traceId}: kept its coverage`);
      } else {
        await this.#emit('background', coverage, Date.now());
      }
    } catch (err) {
      this.#log(`could not read coverage before unload: ${(err as Error).message}`);
    } finally {
      await this.#resume();
    }
  }

  async #take(): Promise<ScriptCoverage[]> {
    if (!this.#cdp) return [];
    const { result } = await this.#cdp.send('Profiler.takePreciseCoverage');
    return result as ScriptCoverage[];
  }

  async #emit(
    phase: 'background' | 'action',
    raw: ScriptCoverage[],
    startedAt: number,
    traceId?: TraceId,
    beforeRequest?: { method: string; path: string; heldMs?: number },
  ): Promise<void> {
    const coverage = raw.filter((s) => !isNoiseScript(s.url));
    if (coverage.length === 0 && phase === 'background') return;
    // Sources go first: the daemon can't map a delta for a script it has no source for.
    await this.#pushSources(coverage);
    this.#opts.send({
      type: 'delta',
      phase,
      startedAt,
      endedAt: Date.now(),
      coverage,
      ...(traceId ? { traceId } : {}),
      ...(beforeRequest ? { beforeRequest } : {}),
    });
  }

  /**
   * Sends script info once per script id and the source once per hash, before the delta that needs
   * them. A reload parses the same files again under new ids with the same hash; the daemon looks a
   * delta up by id, so each new id must be announced even when its source was sent before (D-101).
   */
  async #pushSources(coverage: ScriptCoverage[]): Promise<void> {
    for (const { scriptId } of coverage) {
      const meta = this.#scripts.get(scriptId);
      if (!meta || this.#sentScripts.has(scriptId) || !this.#cdp) continue;
      this.#sentScripts.add(scriptId);
      const needSource = !this.#sentHashes.has(meta.hash);
      try {
        const scriptSource = needSource
          ? (await this.#cdp.send('Debugger.getScriptSource', { scriptId })).scriptSource
          : undefined;
        const map = await this.#maps.get(meta);
        this.#opts.send({
          type: 'scripts',
          scripts: [
            {
              scriptId,
              url: meta.url,
              hash: meta.hash,
              length: meta.length,
              // Vite and webpack's eval devtools inline data: URLs; Turbopack's are fetched (D-176).
              ...map,
            },
          ],
        });
        if (scriptSource !== undefined) {
          this.#sentHashes.add(meta.hash);
          this.#opts.send({ type: 'source', scriptId, hash: meta.hash, url: meta.url, source: scriptSource });
        }
      } catch (err) {
        this.#log(`could not read source of ${meta.url}: ${(err as Error).message}`);
      }
    }
  }
}

/**
 * Why a target can't take the action, or undefined: hidden, disabled, and for a click also still
 * moving or covered by another element at its center.
 *
 * Not `locator.click({ trial: true })`: Playwright 1.64's trial run still sends a real mouse click
 * and only stops it with its own window listener, which runs after the hook's, so it opens a trace
 * (measured, build1-raw/debug-double.mjs). These checks send no input at all.
 */
async function checkActionable(locator: Locator, action: 'click' | 'press'): Promise<string | undefined> {
  try {
    if (!(await locator.isVisible())) return 'hidden';
    if (!(await locator.isEnabled({ timeout: 1000 }))) return 'disabled';
    if (action !== 'click') return undefined;
    await locator.scrollIntoViewIfNeeded({ timeout: 2000 });
    const problem = await locator.evaluate(
      async (el) => {
        // Two animation frames apart, the box must not move (a frame may not come in a hidden tab).
        const frame = () =>
          Promise.race([
            new Promise<void>((r) => requestAnimationFrame(() => r())),
            new Promise<void>((r) => setTimeout(r, 100)),
          ]);
        const a = el.getBoundingClientRect();
        await frame();
        await frame();
        const b = el.getBoundingClientRect();
        if (a.x !== b.x || a.y !== b.y || a.width !== b.width || a.height !== b.height) return 'still moving';
        const x = b.x + b.width / 2;
        const y = b.y + b.height / 2;
        let top = document.elementFromPoint(x, y);
        while (top?.shadowRoot) {
          const inner = top.shadowRoot.elementFromPoint(x, y);
          if (!inner || inner === top) break;
          top = inner;
        }
        if (!top) return 'outside the page';
        const host = (top.getRootNode() as ShadowRoot).host;
        if (el === top || el.contains(top) || (host && el.contains(host))) return '';
        return 'covered by another element';
      },
      undefined,
      { timeout: 2000 },
    );
    return problem || undefined;
  } catch (err) {
    const message = String((err as Error)?.message ?? err);
    return actionabilityProblem(message) ?? `not actionable (${message.split('\n')[0]})`;
  }
}

async function isEditable(locator: Locator): Promise<boolean> {
  try {
    return (await locator.isVisible()) && (await locator.isEditable({ timeout: 1000 }));
  } catch {
    return false; // not an input, textarea, select or contenteditable element
  }
}

/** A request's method and path, no query (queries can hold secrets, and trace paths have none). */
function requestKey(req: Request): { method: string; path: string } {
  let path = req.url();
  try {
    path = new URL(req.url()).pathname;
  } catch {
    path = path.split('?')[0] ?? path;
  }
  return { method: req.method(), path };
}

/** The first stack frame in the app's own code: `at fn (http://…/src/Cart.tsx:26:11)`. */
export function appFrame(
  stack: string | undefined,
): { url: string; line: number; column: number } | undefined {
  for (const m of (stack ?? '').matchAll(/(https?:\/\/[^\s()]+):(\d+):(\d+)/g)) {
    const [, url, line, column] = m;
    if (url && !isNoiseScript(url))
      return { url, line: Number(line), column: Math.max(0, Number(column) - 1) };
  }
  return undefined;
}

/**
 * Throws when something already listens on 127.0.0.1:`port` (D-161). Chrome doesn't fail when its
 * debugging port is taken; it starts without one, and a client would then reach that other program.
 */
export async function assertPortFree(port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const server = createServer();
    server.once('error', (err: NodeJS.ErrnoException) =>
      reject(
        err.code === 'EADDRINUSE'
          ? new Error(
              `Port ${port} on 127.0.0.1 is in use, so Chrome can't open its debugging port there (cdpPort). Stop the program that uses it, or set another "cdpPort" in lightpath.config.json.`,
            )
          : err,
      ),
    );
    server.listen(port, '127.0.0.1', () => server.close(() => resolve()));
  });
}
