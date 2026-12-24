import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findDiscovery } from '@lightpath-dev/daemon';
import { PROTOCOL_VERSION } from '@lightpath-dev/protocol';

/**
 * Whether this test can be traced (D-166):
 * - `off`: no `lightpath dev` runs here; the fixture does nothing at all.
 * - `skip`: one runs, but this test can't use its page; the test runs on its own page, and
 *   `reason` goes into the report so the user knows why there is no trace.
 * - `on`: the test runs on Lightpath's page, reached over its debugging port (D-161).
 */
export type Detected =
  | { state: 'off' }
  | { state: 'skip'; reason: string }
  | { state: 'on'; root: string; port: number; token: string; cdpEndpoint: string };

export interface DetectInput {
  /** Where to start looking for `.lightpath/daemon.json`, walking up (the Playwright config's folder). */
  from: string;
  browserName: string;
  /** Playwright's `testInfo.parallelIndex`: 0 to workers - 1, kept when a worker restarts. */
  parallelIndex: number;
}

const ANSWER_MS = 1000;

async function getJson(url: string): Promise<unknown> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ANSWER_MS) });
    return res.ok ? await res.json() : undefined;
  } catch {
    return undefined;
  }
}

/** `cdpPort` from the `lightpath.config.json` next to the daemon's discovery file, if it is set. */
export async function readCdpPort(root: string): Promise<number | undefined> {
  try {
    const raw = await readFile(join(root, 'lightpath.config.json'), 'utf8');
    const port = (JSON.parse(raw.replace(/^\uFEFF/, '')) as { cdpPort?: unknown }).cdpPort;
    return typeof port === 'number' && Number.isInteger(port) ? port : undefined;
  } catch {
    return undefined;
  }
}

export async function detect(input: DetectInput): Promise<Detected> {
  const found = await findDiscovery(input.from);
  if (!found) return { state: 'off' };
  const { port, token } = found.info;
  // A discovery file can outlive a lightpath dev that was killed: only a daemon that answers counts.
  const health = (await getJson(`http://127.0.0.1:${port}/v1/health`)) as
    | { ok?: boolean; protocolVersion?: number }
    | undefined;
  if (health?.ok !== true || health.protocolVersion !== PROTOCOL_VERSION) return { state: 'off' };
  const skip = (reason: string): Detected => ({
    state: 'skip',
    reason: `Not traced by Lightpath: ${reason}`,
  });

  if (input.browserName !== 'chromium')
    return skip(`Lightpath traces Chromium pages only, and this test ran in ${input.browserName}.`);
  const cdpPort = await readCdpPort(found.root);
  if (cdpPort === undefined) {
    return skip(
      `lightpath dev runs in ${found.root}, but its lightpath.config.json has no "cdpPort", so this test ran on its own page. ` +
        'Add "cdpPort": 9333 to lightpath.config.json and restart lightpath dev.',
    );
  }
  if (input.parallelIndex !== 0) {
    return skip(
      `Lightpath has one browser page, which worker 0 uses; this test ran in worker ${input.parallelIndex}, on its own page. ` +
        'Run with --workers=1 to trace every test.',
    );
  }
  const cdpEndpoint = `http://127.0.0.1:${cdpPort}`;
  if ((await getJson(`${cdpEndpoint}/json/version`)) === undefined) {
    return skip(
      `lightpath dev runs, but its debugging port 127.0.0.1:${cdpPort} (cdpPort) doesn't answer. Restart lightpath dev.`,
    );
  }
  return { state: 'on', root: found.root, port, token, cdpEndpoint };
}
