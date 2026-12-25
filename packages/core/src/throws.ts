import type { FunctionCoverage, ScriptCoverage } from '@lightpath-dev/protocol';
import { CODE, codeMask, PUNCT } from './code-mask.js';
import { countAt, flattenRanges, type Segment } from './flatten.js';

/** A segment count meaning "unknown": the line shows neither as run nor as not run (D-153). */
export const UNKNOWN = -1;

/**
 * Marks code after a call that threw as unknown (D-153).
 *
 * V8 keeps no counter after a call that throws: the rest of the block keeps the block's count, so
 * `const doubled = qty * 2` after a `mustBePositive(n)` that threw reads as run. When the `catch` of
 * a `try` ran, the try block was left early that many times, at a point coverage can't show. So in
 * that try block, after the line of its first statement, code that only has the block's own count
 * becomes unknown. Code with its own counter (an inner block or function with another count) keeps
 * it: those counts are exact.
 *
 * Found with a lexer over the script V8 ran (code-mask.ts). A try block written on one line (minified
 * code) has no line after its first statement, so nothing changes there. A throw that leaves a
 * function with no `catch` of its own leaves no trace in that function's coverage; it is not handled.
 */
/** A try block whose catch ran: `[from, to)` loses the count `count`; `first` is its first statement. */
export interface ThrowRegion {
  /** The try block's `{`: a range that starts after it has its own counter. */
  open: number;
  from: number;
  to: number;
  count: number;
  first: number;
}

export function findThrowRegions(
  segments: readonly Segment[],
  source: string,
  mask = codeMask(source),
): ThrowRegion[] {
  if (segments.length === 0 || !source.includes('try')) return [];
  const close = matchBraces(source, mask);
  const regions: ThrowRegion[] = [];
  for (let i = source.indexOf('try'); i >= 0; i = source.indexOf('try', i + 3)) {
    if (!isWordAt(source, mask, i, 'try')) continue;
    const open = nextCode(mask, i + 3);
    if (open === undefined || source[open] !== '{' || mask[open] !== PUNCT) continue;
    const end = close.get(open);
    if (end === undefined) continue;
    const afterTry = nextCode(mask, end + 1);
    if (afterTry === undefined || !isWordAt(source, mask, afterTry, 'catch')) continue;
    let body = nextCode(mask, afterTry + 5);
    if (body !== undefined && source[body] === '(') {
      const paren = matchParen(source, mask, body);
      body = paren === undefined ? undefined : nextCode(mask, paren + 1);
    }
    if (body === undefined || source[body] !== '{') continue;
    const bodyEnd = close.get(body) ?? body;
    const first = nextCode(mask, open + 1);
    if (first === undefined || first >= end) continue;
    const firstInCatch = nextCode(mask, body + 1);
    const catchAt = firstInCatch !== undefined && firstInCatch < bodyEnd ? firstInCatch : body;
    const tryCount = countAt(segments, first);
    const catchCount = countAt(segments, catchAt);
    if (tryCount === undefined || catchCount === undefined || tryCount <= 0 || catchCount <= 0) continue;
    const newline = source.indexOf('\n', first);
    if (newline < 0 || newline >= end) continue;
    regions.push({ open, from: newline, to: end, count: tryCount, first });
  }
  return regions;
}

/**
 * D-179 (R1): a throw that leaves a function with no `catch` of its own. V8 gives the code after a
 * call no counter, so in the caller, the lines after a call that threw keep the caller's count and
 * read as run (measured on Next.js route handlers and plain Node: `return Response.json(...)` after
 * a throwing call showed as run, with a 500). Found by name: a function whose own `throw` ran outside
 * any `try` of its own is a thrower; in a function that ran, code after an executed call to a thrower
 * that isn't inside a `try` becomes unknown, for each range around the call up to the function's
 * own; that caller then throws too (its caller is found the same way).
 * shortcut: by name, so an anonymous thrower isn't found, and a same-named function that didn't
 * throw makes its callers' later lines unknown too (lost counts, never a wrong line). Use the
 * error's stack if a report needs more.
 */
export function callerThrowRegions(
  functions: readonly FunctionCoverage[],
  segments: readonly Segment[],
  source: string,
  mask: Uint8Array,
  throwers: ReadonlySet<string> = new Set(),
): { regions: ThrowRegion[]; throwers: Set<string> } {
  const names = new Set(throwers);
  const regions: ThrowRegion[] = [];
  if (segments.length === 0) return { regions, throwers: names };
  const close = matchBraces(source, mask);
  const tries = tryBlocks(source, mask, close, segments);
  const ranges = functions
    .map((f) => ({ name: f.functionName, ranges: f.ranges, top: f.ranges[0] }))
    .filter((f): f is typeof f & { top: NonNullable<typeof f.top> } => f.top !== undefined);
  /** The innermost function range around `at`. */
  const owner = (at: number) => {
    let best: (typeof ranges)[number] | undefined;
    for (const f of ranges)
      if (f.top.startOffset <= at && at < f.top.endOffset)
        if (!best || f.top.endOffset - f.top.startOffset < best.top.endOffset - best.top.startOffset)
          best = f;
    return best;
  };
  const inTryOf = (at: number, fnStart: number) =>
    tries.some((t) => t.open > fnStart && t.open < at && at < t.end);
  // How many times each function's own throw ran outside a try of its own. Names from other
  // scripts of the delta have no count here: they stay throwers.
  const left = new Map<string, number>();
  for (let i = source.indexOf('throw'); i >= 0; i = source.indexOf('throw', i + 5)) {
    const count = isWordAt(source, mask, i, 'throw') ? (countAt(segments, i) ?? 0) : 0;
    if (count <= 0) continue;
    const f = owner(i);
    if (f?.name && !inTryOf(i, f.top.startOffset)) left.set(f.name, (left.get(f.name) ?? 0) + count);
  }
  for (const name of throwers) if (!left.has(name)) left.set(name, Number.POSITIVE_INFINITY);
  const calls = (name: string) => {
    const out: number[] = [];
    for (let i = source.indexOf(name); i >= 0; i = source.indexOf(name, i + name.length))
      if (isCallAt(source, mask, i, name) && (countAt(segments, i) ?? 0) > 0) out.push(i);
    return out;
  };
  const done = new Set<number>();
  const uncaught = new Set<string>();
  for (let changed = true; changed; ) {
    changed = false;
    for (const [name, thrown] of left) {
      const sites = calls(name);
      // Throws caught by a try around a call whose catch ran are D-153's: they didn't leave.
      let rest = thrown;
      for (const t of tries)
        if (t.catchCount > 0 && sites.some((i) => t.open < i && i < t.end)) rest -= t.catchCount;
      if (rest <= 0) continue;
      uncaught.add(name);
      for (const i of sites) {
        const f = owner(i);
        if (done.has(i) || !f || f.top.count <= 0 || f.top.startOffset === i) continue;
        if (inTryOf(i, f.top.startOffset)) continue;
        const newline = source.indexOf('\n', i);
        if (newline < 0 || newline >= f.top.endOffset) continue;
        done.add(i);
        // Every range of this function around the call loses its count after the call.
        for (const r of f.ranges)
          if (r.startOffset <= i && i < r.endOffset && r.count > 0)
            regions.push({ open: i, from: newline, to: r.endOffset, count: r.count, first: i });
        if (f.name && !left.has(f.name)) {
          left.set(f.name, Math.min(rest, countAt(segments, i) ?? 0));
          changed = true;
        }
      }
    }
  }
  for (const name of uncaught) names.add(name);
  return { regions, throwers: names };
}

/**
 * D-179: the throwers of one delta across its scripts, so a call in one module to a function that
 * threw in another is found (a route handler calling a lib function). Two passes reach a chain of
 * two files; deeper chains across files keep their counts (shortcut: loop to a fixed point if one
 * shows up in a report).
 */
export function deltaThrowers(scripts: readonly { coverage: ScriptCoverage; source: string }[]): Set<string> {
  let names = new Set<string>();
  const prepared = scripts.map((s) => ({
    s,
    segments: flattenRanges(s.coverage.functions),
    mask: codeMask(s.source),
  }));
  for (let pass = 0; pass < 2; pass++)
    for (const p of prepared)
      names = callerThrowRegions(p.s.coverage.functions, p.segments, p.s.source, p.mask, names).throwers;
  return names;
}

/** `name(` as a call: `name` is a whole word (`obj.name(` counts), the next code is `(`. */
function isCallAt(source: string, mask: Uint8Array, i: number, name: string): boolean {
  if (mask[i] !== CODE || source.slice(i, i + name.length) !== name) return false;
  const before = i > 0 ? (source[i - 1] as string) : ' ';
  if (/[\w$]/.test(before) || /[\w$]/.test(source[i + name.length] ?? ' ')) return false;
  if (/\bfunction\s*\*?\s*$/.test(source.slice(Math.max(0, i - 12), i))) return false;
  // Bundlers call imports as `(0, mod.name)(n)` (webpack) or `(0, mod["name"])(n)` (Turbopack).
  let next = nextCode(mask, i + name.length);
  if (next !== undefined && /["']/.test(source[next] ?? '')) next = nextCode(mask, next + 1);
  if (next !== undefined && source[next] === ']') next = nextCode(mask, next + 1);
  if (next !== undefined && source[next] === ')') next = nextCode(mask, next + 1);
  if (next === undefined || source[next] !== '(') return false;
  // `name(a) {` is a method being defined, not a call.
  const paren = matchParen(source, mask, next);
  const after = paren === undefined ? undefined : nextCode(mask, paren + 1);
  return after === undefined || source[after] !== '{';
}

/** Every `try { ... }` block, with how many times its `catch` ran (0 with no catch). */
function tryBlocks(
  source: string,
  mask: Uint8Array,
  close: Map<number, number>,
  segments: readonly Segment[],
): { open: number; end: number; catchCount: number }[] {
  const out: { open: number; end: number; catchCount: number }[] = [];
  for (let i = source.indexOf('try'); i >= 0; i = source.indexOf('try', i + 3)) {
    if (!isWordAt(source, mask, i, 'try')) continue;
    const open = nextCode(mask, i + 3);
    if (open === undefined || source[open] !== '{') continue;
    const end = close.get(open);
    if (end === undefined) continue;
    let catchCount = 0;
    const afterTry = nextCode(mask, end + 1);
    if (afterTry !== undefined && isWordAt(source, mask, afterTry, 'catch')) {
      let body = nextCode(mask, afterTry + 5);
      if (body !== undefined && source[body] === '(') {
        const paren = matchParen(source, mask, body);
        body = paren === undefined ? undefined : nextCode(mask, paren + 1);
      }
      if (body !== undefined && source[body] === '{') {
        const bodyEnd = close.get(body) ?? body;
        const first = nextCode(mask, body + 1);
        catchCount = countAt(segments, first !== undefined && first < bodyEnd ? first : body) ?? 0;
      }
    }
    out.push({ open, end, catchCount });
  }
  return out;
}

/**
 * The segments with each region's inherited code marked UNKNOWN. `starts` is `flattenRanges` over
 * the same ranges with each count replaced by the range's start: at every offset, where the innermost
 * range starts. Code whose innermost range starts before the try block inherited the outer count;
 * code in a range that starts inside it (an `if` block, a callback) has its own exact counter.
 */
export function applyUnknown(
  segments: readonly Segment[],
  regions: readonly ThrowRegion[],
  starts: readonly Segment[],
): Segment[] {
  let out = [...segments];
  for (const r of regions) {
    for (const s of starts) {
      if (s.end <= r.from || s.start >= r.to || s.count > r.open) continue;
      out = unknownIn(out, Math.max(s.start, r.from), Math.min(s.end, r.to), r.count);
    }
  }
  return out;
}

/** `flattenRanges` input with each range's count replaced by its start offset. */
export function rangeStarts(functions: readonly FunctionCoverage[]): FunctionCoverage[] {
  return functions.map((f) => ({ ...f, ranges: f.ranges.map((r) => ({ ...r, count: r.startOffset })) }));
}

/** Segments with `count` inside `[from, to)` become UNKNOWN; others are split at the edges only. */
function unknownIn(segments: readonly Segment[], from: number, to: number, count: number): Segment[] {
  const out: Segment[] = [];
  for (const s of segments) {
    if (s.end <= from || s.start >= to || s.count !== count) {
      out.push(s);
      continue;
    }
    if (s.start < from) out.push({ start: s.start, end: from, count: s.count });
    out.push({ start: Math.max(s.start, from), end: Math.min(s.end, to), count: UNKNOWN });
    if (s.end > to) out.push({ start: to, end: s.end, count: s.count });
  }
  return out;
}

function isWordAt(source: string, mask: Uint8Array, i: number, word: string): boolean {
  if (mask[i] !== CODE || source.slice(i, i + word.length) !== word) return false;
  const before = i > 0 ? source[i - 1] : ' ';
  const after = source[i + word.length] ?? ' ';
  return !/[\w$.]/.test(before as string) && !/[\w$]/.test(after);
}

function nextCode(mask: Uint8Array, from: number): number | undefined {
  for (let i = from; i < mask.length; i++) if (mask[i] !== 0) return i;
  return undefined;
}

/** Open brace offset → its closing brace, for braces that are punctuation (not in strings). */
function matchBraces(source: string, mask: Uint8Array): Map<number, number> {
  const out = new Map<number, number>();
  const stack: number[] = [];
  for (let i = 0; i < source.length; i++) {
    if (mask[i] !== PUNCT) continue;
    if (source[i] === '{') stack.push(i);
    else if (source[i] === '}') {
      const open = stack.pop();
      if (open !== undefined) out.set(open, i);
    }
  }
  return out;
}

function matchParen(source: string, mask: Uint8Array, open: number): number | undefined {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (mask[i] !== PUNCT) continue;
    if (source[i] === '(') depth++;
    else if (source[i] === ')' && --depth === 0) return i;
  }
  return undefined;
}
