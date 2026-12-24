import { DaemonClient, type Trace } from '@lightpath-dev/protocol';

/** After the test, the wait ends once no trace of it has changed for this long (D-166). */
export const QUIET_MS = 1000;
/** The longest wait after the test: a 5 s settle cap, then 1.5 s for backend lines, and some slack. */
export const MAX_WAIT_MS = 8000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Collects the click traces that start on Lightpath's page while one test runs. The daemon's feed
 * sends a trace when it ends and again for each late backend delta, so the last copy seen is the
 * fullest. Only browser-started traces count: a request another worker's page sent has no trace
 * header and makes a backend-only trace, which isn't this test's.
 */
export class TestRecorder {
  readonly #client: DaemonClient;
  readonly #seen = new Map<string, Trace>();
  #lastUpdate = 0;

  private constructor(client: DaemonClient, since: number) {
    this.#client = client;
    client.onTrace((trace) => {
      if (trace.origin !== 'browser' || trace.startedAt < since) return;
      this.#seen.set(trace.id, trace);
      this.#lastUpdate = Date.now();
    });
  }

  static async start(port: number, token: string): Promise<TestRecorder> {
    const client = await DaemonClient.connect(port, token);
    return new TestRecorder(client, Date.now());
  }

  /**
   * Waits until the test's traces stop changing (QUIET_MS), at most MAX_WAIT_MS, then returns them
   * oldest first, each as the daemon stores it now.
   */
  async finish(quietMs = QUIET_MS, maxWaitMs = MAX_WAIT_MS): Promise<Trace[]> {
    const end = Date.now();
    for (;;) {
      const now = Date.now();
      if (now - Math.max(end, this.#lastUpdate) >= quietMs || now - end >= maxWaitMs) break;
      await sleep(50);
    }
    const traces: Trace[] = [];
    for (const [id, last] of this.#seen) {
      if (last.startedAt > end) continue; // began after the test, not its own
      const stored = await this.#client.getTrace(id).catch(() => null);
      traces.push(stored ?? last);
    }
    this.#client.close();
    return traces.sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
  }

  /** For a test that never reaches finish (setup failed): drops the daemon connection. */
  close(): void {
    this.#client.close();
  }
}
