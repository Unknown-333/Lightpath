import { fitText, redact, summarizeTrace } from '@lightpath-dev/mcp';
import type { Trace } from '@lightpath-dev/protocol';

export interface Attachment {
  name: string;
  contentType: string;
  body: string;
}

/** Files listed by name in each trace's header; the trace text below names all of them. */
const MAX_LISTED = 10;

/** The files whose lines ran for the action itself, by side; files of idle-time code are left out. */
export function filesOf(trace: Trace): { browser: string[]; server: string[] } {
  const own = trace.files.filter((f) => !f.background);
  return {
    browser: own.filter((f) => f.collector === 'browser').map((f) => f.path),
    server: own.filter((f) => f.collector !== 'browser').map((f) => f.path),
  };
}

const list = (paths: readonly string[]) =>
  paths.length === 0
    ? 'none'
    : paths.slice(0, MAX_LISTED).join(', ') +
      (paths.length > MAX_LISTED ? `, +${paths.length - MAX_LISTED} more` : '');

/**
 * One text attachment per trace (its id, its files, and the text get_trace gives an agent, redacted
 * and cut to 16,000 characters the same way), plus `lightpath.json` with ids and files for scripts.
 * A test with no trace gets one note that says so.
 */
export function traceAttachments(traces: readonly Trace[]): Attachment[] {
  if (traces.length === 0) {
    return [
      note(
        'Lightpath ran, but no trace opened during this test. Lightpath traces clicks and Enter or Space presses on its page, and this test made none.',
      ),
    ];
  }
  const out: Attachment[] = traces.map((trace, i) => {
    const { browser, server } = filesOf(trace);
    const label = redact(trace.label);
    const head = [
      `Lightpath trace ${trace.id}: ${label}`,
      `browser files: ${list(browser)}`,
      `server files: ${list(server)}`,
      '',
    ].join('\n');
    return {
      name: `lightpath trace ${i + 1} (${label})`,
      contentType: 'text/plain',
      body: `${redact(head)}\n${fitText(redact(summarizeTrace(trace)), undefined, trace.id)}\n`,
    };
  });
  const index = traces.map((trace) => {
    const { browser, server } = filesOf(trace);
    return { id: trace.id, label: redact(trace.label), browserFiles: browser, serverFiles: server };
  });
  out.push({
    name: 'lightpath.json',
    contentType: 'application/json',
    body: `${JSON.stringify({ traces: index }, null, 2)}\n`,
  });
  return out;
}

/** A plain note in the report, such as why a test wasn't traced. */
export function note(text: string): Attachment {
  return { name: 'lightpath', contentType: 'text/plain', body: `${text}\n` };
}
