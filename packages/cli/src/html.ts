import {
  errorsOf,
  failedRequestsOf,
  functionLine,
  numberRanges,
  phaseTitle,
  problemText,
  redact,
  redactSource,
  requestLine,
  type SourceFile,
  timeoutLine,
} from '@lightpath-dev/mcp';
import type { FunctionHit, Trace } from '@lightpath-dev/protocol';

/**
 * `lightpath open` (F3): one trace as one HTML file that needs nothing else. No network (a CSP
 * that allows nothing to load), no script, inline CSS, system fonts. Every runtime string goes
 * through `redact` and every source line through `redactSource`, as in MCP answers (D-123, D-145),
 * before it is HTML-escaped.
 */

/** Most source characters one page carries; files past it are shown by line number only. */
export const MAX_PAGE_SOURCE_CHARS = 4_000_000;
/** A file longer than this shows only the marked lines and a few around them. */
export const MAX_FULL_FILE_LINES = 3000;
/** Lines kept around each marked line in a long file. */
const CONTEXT_LINES = 4;
/** Longer lines are cut, with how much was cut. */
export const MAX_LINE_CHARS = 1000;
const MAX_REQUEST_ROWS = 200;
const MAX_ERROR_ROWS = 50;

export interface HtmlOptions {
  /** Lightpath's version, printed in the page. */
  version: string;
  /** Each trace path's source as read from the workspace; missing or undefined when it can't be read. */
  sources: ReadonlyMap<string, SourceFile | undefined>;
}

type Status = 'ran' | 'nr' | 'unk' | 'plain';

interface Row {
  line: number;
  text: string;
  status: Status;
  count?: number;
  note?: string;
}

interface FileView {
  path: string;
  collector: Trace['files'][number]['collector'];
  background: boolean;
  firstSeenAt: number;
  lit: Map<number, number>;
  notRun: Set<number>;
  /** Line → the line a call threw on or after (D-153). */
  unknown: Map<number, number>;
  fns: FunctionHit[];
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
/** HTML-escapes text and attribute values. */
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ENTITIES[c] as string);
/** A runtime string (label, path, message): redacted, then escaped. */
const t = (s: string) => escapeHtml(redact(s));

const fnKey = (f: FunctionHit) => `${f.name}|${f.startLine}`;

function viewOf(trace: Trace, file: Trace['files'][number]): FileView {
  const fns = (trace.functions ?? []).filter((f) => f.path === file.path);
  const lit = new Map(file.lines.map((l) => [l.line, l.count]));
  // Merged over phases, as get_trace with file does: a line another phase ran shows as run.
  const notRun = new Set(fns.flatMap((f) => f.notRun ?? []).filter((l) => !lit.has(l)));
  const unknown = new Map<number, number>();
  for (const f of fns)
    for (const u of f.unknown ?? []) for (const l of u.lines) if (!lit.has(l)) unknown.set(l, u.threwAfter);
  return {
    path: file.path,
    collector: file.collector,
    background: Boolean(file.background),
    firstSeenAt: file.firstSeenAt,
    lit,
    notRun,
    unknown,
    fns,
  };
}

/** Untaken blocks inside lines that ran, kept only when every phase that ran the function left them. */
function partNotRun(v: FileView, src: readonly string[]): Map<number, string[]> {
  const byFn = new Map<string, Map<string, NonNullable<FunctionHit['notRunSpans']>[number]>[]>();
  for (const f of v.fns) {
    const list = byFn.get(fnKey(f)) ?? [];
    list.push(new Map((f.notRunSpans ?? []).map((s) => [`${s.line}:${s.startColumn}`, s])));
    byFn.set(fnKey(f), list);
  }
  const out = new Map<number, string[]>();
  for (const [first, ...others] of byFn.values()) {
    for (const [key, s] of first ?? []) {
      if (!others.every((m) => m.has(key)) || !v.lit.has(s.line)) continue;
      const line = src[s.line - 1] ?? '';
      const tail = /^[\w$'"`.\])]+/.exec(line.slice(s.endColumn - 1))?.[0].length ?? 1;
      const text =
        line
          .slice(s.startColumn, s.endColumn - 1 + tail)
          .trim()
          .slice(0, 40) || redactSource(s.text);
      if (text) out.set(s.line, [...new Set([...(out.get(s.line) ?? []), text])]);
    }
  }
  return out;
}

function statusOf(v: FileView, line: number): Status {
  if (v.lit.has(line)) return 'ran';
  if (v.notRun.has(line)) return 'nr';
  if (v.unknown.has(line)) return 'unk';
  return 'plain';
}

const cut = (s: string) =>
  s.length > MAX_LINE_CHARS
    ? `${s.slice(0, MAX_LINE_CHARS)} … (${(s.length - MAX_LINE_CHARS).toLocaleString('en-US')} more characters)`
    : s;

/** The rows of one file, with `null` where lines are skipped. Without source, the marked lines only. */
function rowsOf(v: FileView, src: readonly string[] | undefined): (Row | null)[] {
  const marked = [...new Set([...v.lit.keys(), ...v.notRun, ...v.unknown.keys()])].sort((a, b) => a - b);
  const spans = src ? partNotRun(v, src) : new Map<number, string[]>();
  const row = (line: number): Row => {
    const status = statusOf(v, line);
    const notes: string[] = [];
    const part = spans.get(line);
    if (part?.length) notes.push(`part not run: ${part.join(', ')}`);
    if (status === 'unk') notes.push(`a call threw on or after line ${v.unknown.get(line)}`);
    return {
      line,
      text: src ? cut(src[line - 1] ?? '') : '',
      status,
      ...(status === 'ran' ? { count: v.lit.get(line) as number } : {}),
      ...(notes.length ? { note: notes.join('; ') } : {}),
    };
  };
  let lines: number[];
  if (!src) lines = marked;
  else if (src.length <= MAX_FULL_FILE_LINES)
    lines = Array.from({ length: Math.max(src.length, marked.at(-1) ?? 0) }, (_, i) => i + 1);
  else {
    const keep = new Set<number>();
    for (const l of marked)
      for (let k = Math.max(1, l - CONTEXT_LINES); k <= Math.min(src.length, l + CONTEXT_LINES); k++)
        keep.add(k);
    lines = [...keep].sort((a, b) => a - b);
  }
  const out: (Row | null)[] = [];
  let prev = 0;
  for (const l of lines) {
    if (l > prev + 1 && (src || prev > 0)) out.push(null);
    out.push(row(l));
    prev = l;
  }
  if (src && prev < src.length && src.length > MAX_FULL_FILE_LINES) out.push(null);
  return out;
}

const STATUS_TEXT: Record<Status, (r: Row) => string> = {
  ran: (r) => `<span aria-hidden="true">●</span> ran ×${r.count}`,
  nr: () => '<span aria-hidden="true">○</span> not run',
  unk: () => '<span aria-hidden="true">?</span> unknown',
  plain: () => '',
};

function rowHtml(r: Row | null, id: string): string {
  if (!r) return '<tr class="skip"><td colspan="3">… lines not shown</td></tr>';
  const note = r.note ? ` <span class="note">// ${escapeHtml(r.note)}</span>` : '';
  return `<tr class="s-${r.status}" id="${id}-L${r.line}" data-line="${r.line}"><td class="n">${r.line}</td><td class="st">${STATUS_TEXT[r.status](r)}</td><td class="code"><code>${escapeHtml(r.text)}</code>${note}</td></tr>`;
}

/** Most-used first, as the MCP code section ranks them (D-145): foreground, then hits. */
const hitsOf = (v: FileView) => [...v.lit.values()].reduce((n, c) => n + c, 0);

/** Renders `trace` as one self-contained HTML page. */
export function renderTraceHtml(trace: Trace, options: HtmlOptions): string {
  const views = trace.files.map((f) => viewOf(trace, f));
  const anchor = new Map(views.map((v, i) => [v.path, `f${i + 1}`]));

  // Which files carry their source: most-used first, until the page budget is spent.
  const ranked = [...views].sort(
    (a, b) =>
      Number(a.background) - Number(b.background) || hitsOf(b) - hitsOf(a) || a.path.localeCompare(b.path),
  );
  const srcOf = new Map<string, string[]>();
  const unreadable: string[] = [];
  const changed: string[] = [];
  const leftOut: string[] = [];
  let used = 0;
  for (const v of ranked) {
    const source = options.sources.get(v.path);
    if (!source) {
      unreadable.push(v.path);
      continue;
    }
    if (used + source.text.length > MAX_PAGE_SOURCE_CHARS) {
      leftOut.push(v.path);
      continue;
    }
    used += source.text.length;
    // Hard-coded keys and tokens never come back (D-145); line numbers stay the same.
    srcOf.set(v.path, redactSource(source.text).split(/\r?\n/));
    if (source.mtimeMs > trace.startedAt) changed.push(v.path);
  }

  const order = (a: FileView, b: FileView) =>
    Number(a.background) - Number(b.background) ||
    a.firstSeenAt - b.firstSeenAt ||
    a.path.localeCompare(b.path);
  const groups = [
    { title: 'Browser', files: views.filter((v) => v.collector === 'browser').sort(order) },
    { title: 'Server', files: views.filter((v) => v.collector !== 'browser').sort(order) },
  ].filter((g) => g.files.length > 0);

  const fileLink = (path: string) => `<a href="#${anchor.get(path)}"><code>${t(path)}</code></a>`;
  const fileList = (paths: readonly string[]) => {
    const shown = paths.slice(0, 20).map(fileLink).join(', ');
    return paths.length > 20 ? `${shown} and ${paths.length - 20} more` : shown;
  };

  // Notes: what this page or the trace leaves out.
  const notes: string[] = [];
  const hidden = trace.dropped.filter((d) => d.count > 0);
  if (hidden.length)
    notes.push(
      `Scripts Lightpath left out of this trace: ${t(hidden.map((d) => `${d.count} ${d.reason}`).join(', '))}.`,
    );
  if (trace.problemsDropped)
    notes.push(`${trace.problemsDropped} more problems happened than the trace keeps (it keeps 50).`);
  if (leftOut.length)
    notes.push(
      `Source left out of this page for ${leftOut.length} file${leftOut.length === 1 ? '' : 's'}, to keep it under ${(MAX_PAGE_SOURCE_CHARS / 1_000_000).toLocaleString('en-US')} MB of code: ${fileList(leftOut)}. Their line numbers are still marked. <code>get_trace</code> with traceId "${t(trace.id)}" and a file shows one.`,
    );
  if (unreadable.length)
    notes.push(
      `No source for ${fileList(unreadable)}: the file could not be read from the workspace, so only its line numbers are shown.`,
    );
  if (changed.length)
    notes.push(
      `Changed after this trace: ${fileList(changed)}. Line numbers may not match; rerun the action for a fresh trace.`,
    );
  if (groups.length > 0 && views.every((v) => v.fns.length === 0 && v.collector === 'browser'))
    notes.push(
      'This trace has no function list (a daemon from before 0.0.2); lines are marked from line counts only.',
    );

  const errors = errorsOf(trace);
  const failed = failedRequestsOf(trace);
  const timeout = timeoutLine(trace);
  const problems: string[] = [];
  if (errors.total > 0) {
    problems.push(
      `<h3>Errors (${errors.total})</h3><ul>${errors.list
        .slice(0, MAX_ERROR_ROWS)
        .map((p) => `<li><span class="tag">${t(p.kind)}</span> ${t(problemText(p, 500))}</li>`)
        .join(
          '',
        )}${errors.total > MAX_ERROR_ROWS ? `<li>${errors.total - MAX_ERROR_ROWS} more</li>` : ''}</ul>`,
    );
  }
  if (failed.length)
    problems.push(
      `<h3>Failed requests (${failed.length})</h3><ul>${failed.map((f) => `<li>${t(f)}</li>`).join('')}</ul>`,
    );
  if (timeout)
    problems.push(`<p class="warn"><strong>Timeout.</strong> ${t(timeout.replace(/^timeout: /, ''))}</p>`);

  const requests = trace.requests.length
    ? `<table class="req"><caption>Requests (${trace.requests.length})</caption><thead><tr><th scope="col">#</th><th scope="col">Request</th></tr></thead><tbody>${trace.requests
        .slice(0, MAX_REQUEST_ROWS)
        .map((r, i) => `<tr><td>${i + 1}</td><td><code>${t(requestLine(r))}</code></td></tr>`)
        .join(
          '',
        )}</tbody></table>${trace.requests.length > MAX_REQUEST_ROWS ? `<p>${trace.requests.length - MAX_REQUEST_ROWS} more requests not listed.</p>` : ''}`
    : '<p>No requests.</p>';

  // What ran, in order: each phase, its files and functions (as get_trace prints them).
  const phases = trace.phases ?? [];
  const inPhase = new Map<number, Map<string, FunctionHit[]>>();
  for (const f of trace.functions ?? []) {
    const m = inPhase.get(f.phase) ?? new Map<string, FunctionHit[]>();
    m.set(f.path, [...(m.get(f.path) ?? []), f]);
    inPhase.set(f.phase, m);
  }
  const placed = new Set<string>();
  const steps = phases.map((p, i) => {
    const files = [...(inPhase.get(i) ?? new Map<string, FunctionHit[]>()).entries()];
    const items = files.map(([path, fns]) => {
      placed.add(path);
      const sorted = [...fns].sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine);
      return `<li>${fileLink(path)}<ul>${sorted.map((f) => `<li><code>${t(functionLine(f))}</code></li>`).join('')}</ul></li>`;
    });
    return `<li><strong>${t(phaseTitle(trace, p))}</strong>${items.length ? `<ul>${items.join('')}</ul>` : ''}</li>`;
  });
  const rest = views.filter((v) => !placed.has(v.path));
  if (rest.length)
    steps.push(
      `<li><strong>${phases.length ? 'Other files' : 'Files'}</strong><ul>${rest
        .map(
          (v) =>
            `<li>${fileLink(v.path)} <code>[${t(v.collector)}] lines ${numberRanges([...v.lit.keys()])}</code></li>`,
        )
        .join('')}</ul></li>`,
    );

  const fileSection = (v: FileView) => {
    const id = anchor.get(v.path) as string;
    const src = srcOf.get(v.path);
    const ran = v.lit.size;
    const why = src
      ? ''
      : `<p class="warn">${leftOut.includes(v.path) ? 'Source left out of this page to keep it small.' : 'No source: this file could not be read from the workspace.'} Only line numbers are shown.</p>`;
    const summary = `${ran} line${ran === 1 ? '' : 's'} ran${v.notRun.size ? `, ${v.notRun.size} not run` : ''}${v.unknown.size ? `, ${v.unknown.size} unknown` : ''}`;
    const rows = rowsOf(v, src)
      .map((r) => rowHtml(r, id))
      .join('');
    return `<section class="file" id="${id}" data-path="${t(v.path)}" aria-labelledby="${id}-h"><details open><summary><h3 id="${id}-h"><code>${t(v.path)}</code></h3> <span class="meta">${t(v.collector)}${v.background ? ', background' : ''} · ${summary}</span></summary>${why}<div class="scroll"><table class="src"><thead><tr><th scope="col">Line</th><th scope="col">Status</th><th scope="col">Code</th></tr></thead><tbody>${rows}</tbody></table></div></details></section>`;
  };

  const duration =
    trace.endedAt !== undefined ? `${Math.max(0, trace.endedAt - trace.startedAt)} ms` : 'still open';
  const title = `Lightpath trace: ${redact(trace.label)}`;
  const nav = groups
    .map((g) => `<li>${g.title}<ul>${g.files.map((v) => `<li>${fileLink(v.path)}</li>`).join('')}</ul></li>`)
    .join('');
  const code = groups
    .map(
      (g) =>
        `<section class="group" aria-labelledby="g-${g.title}"><h2 id="g-${g.title}">${g.title} code</h2>${g.files.map(fileSection).join('')}</section>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light dark">
<meta name="generator" content="Lightpath ${escapeHtml(options.version)} (lightpath open)">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(MARK_SVG)}">
<style>${CSS}</style>
</head>
<body>
<a class="skip-link" href="#code">Skip to the code</a>
<header class="top">
<span class="mark" aria-hidden="true">${MARK_SVG}</span>
<p class="brand">lightpath <span>trace</span></p>
</header>
<main>
<h1>${t(trace.label)}</h1>
<dl class="facts">
<div><dt>Trace</dt><dd><code>${t(trace.id)}</code></dd></div>
<div><dt>Kind</dt><dd>${trace.origin === 'browser' ? 'browser action' : 'backend request'}</dd></div>
<div><dt>Started</dt><dd><time datetime="${new Date(trace.startedAt).toISOString()}">${new Date(
    trace.startedAt,
  )
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d+Z$/, ' UTC')}</time></dd></div>
<div><dt>Took</dt><dd>${duration}</dd></div>
<div><dt>Files</dt><dd>${views.length}</dd></div>
</dl>
${problems.length ? `<section class="problems" aria-label="Problems">${problems.join('')}</section>` : ''}
${notes.length ? `<section class="notes" aria-labelledby="notes-h"><h2 id="notes-h">Left out</h2><ul>${notes.map((n) => `<li>${n}</li>`).join('')}</ul></section>` : ''}
<section aria-labelledby="legend-h" class="legend"><h2 id="legend-h">How to read this</h2>
<ul>
<li class="s-ran"><span class="st"><span aria-hidden="true">●</span> ran ×N</span> the line ran N times in this action.</li>
<li class="s-nr"><span class="st"><span aria-hidden="true">○</span> not run</span> the line is in a function that ran, and it did not run.</li>
<li class="s-unk"><span class="st"><span aria-hidden="true">?</span> unknown</span> no count: a call threw before it, and its catch ran.</li>
<li class="s-plain"><span class="st">no mark</span> no data for this action: blank, comments, types, or code outside the functions that ran.</li>
</ul>
<p>Secrets are hidden as <code>[redacted]</code>, by the same rules as Lightpath's MCP answers. Values typed with <code>fill</code> are not stored in the trace, so they cannot be hidden here by value.</p>
</section>
<section aria-labelledby="req-h"><h2 id="req-h">Requests</h2>${requests}</section>
<section aria-labelledby="order-h"><h2 id="order-h">What ran, in order</h2>${steps.length ? `<ol class="steps">${steps.join('')}</ol>` : '<p>No workspace code ran.</p>'}</section>
${groups.length ? `<nav aria-labelledby="nav-h"><h2 id="nav-h">Files</h2><ul>${nav}</ul></nav>` : ''}
<div id="code" tabindex="-1">
<p class="toggle"><label><input type="checkbox" id="only-marked"> Hide lines with no mark</label></p>
${code || '<p>No workspace code ran.</p>'}
</div>
</main>
<footer><p>Made by <code>lightpath open</code> (Lightpath ${escapeHtml(options.version)}). This file loads nothing from the network.</p></footer>
</body>
</html>
`;
}

/** The Lightpath mark (brand/logo/svg/favicon.svg), for the header and the tab icon. */
const MARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="28" height="28"><style>.i{fill:#2b2684}.p{fill:#ff4f9f}@media (prefers-color-scheme:dark){.i{fill:#fcf5ec}}</style><path class="i" d="M2 7.9L4 7.9L4 11L2 11ZM5 14A3 3 0 0 1 2 11L4 11A1 1 0 0 0 5 12ZM5 12L11.1 12L11.1 14L5 14ZM11 11L15 11L15 15L11 15Z"/><path class="p" d="M5 3A2 2 0 0 1 3 5A2 2 0 0 1 1 3A2 2 0 0 1 3 1A2 2 0 0 1 5 3ZM2 3L4 3L4 8L2 8Z"/></svg>';

// Brand palette (brand/src/palette.mjs): indigo #2b2684, pink #ff4f9f, marshmallow #fcf5ec.
// Pink marks lit things only, and never carries text: every mark is also a word.
const CSS = `
:root{--paper:#fcf5ec;--ink:#1f1b5c;--indigo:#2b2684;--muted:#57538f;--line:#dcd6e8;--ran-bg:#ffe1ee;--ran-edge:#ff4f9f;--nr-bg:#ecebf8;--nr-edge:#2b2684;--unk-bg:#fff3d6;--unk-edge:#8a5a00;--card:#fffaf4;--warn:#7a3e00;--focus:#ff4f9f}
@media (prefers-color-scheme:dark){:root{--paper:#15132e;--ink:#f3eee6;--indigo:#c9c6f2;--muted:#b4b0dc;--line:#35315f;--ran-bg:#4a1d3a;--ran-edge:#ff4f9f;--nr-bg:#24214a;--nr-edge:#a19dd9;--unk-bg:#3d3215;--unk-edge:#f0c060;--card:#1c1a3a;--warn:#f0c060;--focus:#ff8fc0}}
*{box-sizing:border-box}
html{background:var(--paper);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Ubuntu,sans-serif}
body{margin:0 auto;max-width:1200px;padding:0 20px 40px}
code,.code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:13.5px}
a{color:var(--indigo)}a:focus-visible,summary:focus-visible,input:focus-visible,#code:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.skip-link{position:absolute;left:-9999px}.skip-link:focus{left:12px;top:12px;background:var(--card);padding:6px 10px;z-index:9}
.top{display:flex;align-items:center;gap:10px;padding:18px 0 6px;border-bottom:2px solid var(--indigo)}
.brand{margin:0;font-weight:700;font-size:20px;color:var(--indigo);letter-spacing:.01em}.brand span{font-weight:400;color:var(--muted)}
h1{font-size:26px;margin:20px 0 8px;color:var(--indigo);overflow-wrap:anywhere}
h2{font-size:19px;margin:28px 0 8px;color:var(--indigo)}h3{font-size:15px;margin:0;display:inline}
.facts{display:flex;flex-wrap:wrap;gap:6px 28px;margin:0}.facts div{display:flex;gap:6px}.facts dt{color:var(--muted)}.facts dd{margin:0}
.problems,.notes,.legend{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:4px 16px 8px;margin-top:20px}
.problems h3{display:block;margin-top:12px}.warn{color:var(--warn)}.tag{font-size:12px;border:1px solid var(--line);border-radius:3px;padding:0 4px}
.legend ul{list-style:none;padding:0;display:grid;gap:4px}.legend li{padding:2px 8px;border-left:4px solid transparent}
.legend .st{display:inline-block;min-width:7.5em;font-weight:600}
ul,ol{padding-left:22px}.steps>li{margin:6px 0}.steps ul{margin:2px 0}
table{border-collapse:collapse;width:100%}caption{text-align:left;color:var(--muted);padding:4px 0}
.req td,.req th{text-align:left;padding:3px 8px;border-bottom:1px solid var(--line)}
.file{margin:14px 0;border:1px solid var(--line);border-radius:6px;background:var(--card)}
.file summary{cursor:pointer;padding:8px 12px;list-style-position:inside}.file .meta{color:var(--muted);font-size:14px}
.scroll{overflow-x:auto}
.src th{position:sticky;top:0;background:var(--card);text-align:left;font-size:12px;color:var(--muted);font-weight:600;padding:2px 8px;border-bottom:1px solid var(--line)}
.src td{padding:0 8px;vertical-align:top}
.src .n{text-align:right;color:var(--muted);user-select:none;width:4em;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px}
.src .st{white-space:nowrap;width:7.5em;font-size:13px}
.src .code{white-space:pre-wrap;overflow-wrap:anywhere;width:auto}
.src .note{color:var(--muted);font-style:italic}
.s-ran{background:var(--ran-bg)}.s-ran>td:first-child,.legend .s-ran{border-left:4px solid var(--ran-edge)}.legend .s-ran{background:var(--ran-bg)}
.s-nr{background:var(--nr-bg)}.s-nr>td:first-child,.legend .s-nr{border-left:4px dashed var(--nr-edge)}.legend .s-nr{background:var(--nr-bg)}
.s-unk{background:var(--unk-bg)}.s-unk>td:first-child,.legend .s-unk{border-left:4px dotted var(--unk-edge)}.legend .s-unk{background:var(--unk-bg)}
.s-plain>td:first-child{border-left:4px solid transparent}.s-plain .code{color:var(--muted)}
.skip td{color:var(--muted);font-style:italic;padding:2px 8px;border-left:4px solid transparent}
.toggle{margin:20px 0 0}
body:has(#only-marked:checked) .src tr.s-plain{display:none}
footer{margin-top:40px;color:var(--muted);font-size:14px;border-top:1px solid var(--line)}
@media print{.toggle,.skip-link{display:none}details>summary{list-style:none}}
`;
