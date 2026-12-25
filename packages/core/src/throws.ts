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
 * any `try` with a `catch` of its own is a thrower; in a function that ran, code after an executed
 * call to a thrower that no `catch` covers becomes unknown, for each range around the call up to the
 * function's own (in a `try`/`finally`, up to the `try` block's end: the `finally` ran); that caller
 * then throws too (its caller is found the same way), also when nothing follows the call in it.
 *
 * A thrower is keyed `name` (a plain function, called `name(`) or `.name` (a method or an object's
 * property, called `x.name(`); an `async ` entry beside a key says its throw is a rejection. A plain function is
 * called bare or through a module: the bundler's `(0, mod.name)(` or `(0, mod["name"])(`, or
 * `ns.name(` where `ns` is an import in this script (so `JSON.parse` is no call to a user `parse`).
 * A rejection caught at the call site (`f().catch(h)`, `f().then(a, h)`) counts as caught, by the
 * count of an inline `h`.
 * shortcut: by name and by an explicit `throw`, so a throw from the runtime or a library
 * (`JSON.parse`, a `null` read), an anonymous thrower or callback (`forEach((x) => must(x))`) isn't
 * followed, and the lines after such a call keep the caller's count. Same-named throwers share a key
 * (lost counts, never a wrong line). Use the error's stack if a report needs more.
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
  /**
   * `.name` when V8's range starts at the name, as for a method (`async name(`, `*name(`), or the
   * function is an object's property (`{ name: () => {} }`).
   */
  const keyOf = (f: (typeof ranges)[number]) => {
    if (!f.name) return undefined;
    const start = f.top.startOffset;
    const head = /^(?:async\s+)?(?:\*\s*)?([\w$]+)\s*\(/.exec(source.slice(start, start + 200));
    if (head?.[1] === f.name) return `.${f.name}`;
    const before = source.slice(Math.max(0, start - f.name.length - 16), start).trimEnd();
    const key = before.endsWith(':') ? before.slice(0, -1).trimEnd().replace(/["']$/, '') : '';
    return key.endsWith(f.name) ? `.${f.name}` : f.name;
  };
  const isAsync = (f: (typeof ranges)[number]) =>
    /^async\b/.test(source.slice(f.top.startOffset, f.top.startOffset + 6));
  const rejects = new Set<string>();
  for (const k of throwers) if (k.startsWith(ASYNC)) rejects.add(k.slice(ASYNC.length));
  let bindings: Set<string> | undefined;
  const imports = () => (bindings ??= importBindings(source));
  /** The innermost function range around `at`. */
  const owner = (at: number) => {
    let best: (typeof ranges)[number] | undefined;
    for (const f of ranges)
      if (f.top.startOffset <= at && at < f.top.endOffset)
        if (!best || f.top.endOffset - f.top.startOffset < best.top.endOffset - best.top.startOffset)
          best = f;
    return best;
  };
  /** Whether a `try` with a `catch` in this function covers `at`; `try`/`finally` lets a throw out. */
  const caughtIn = (at: number, fnStart: number) =>
    tries.some((t) => t.caught && t.open > fnStart && t.open < at && at < t.end);
  /** Where the lines a throw at `at` skips end: its innermost `try` block, else the function. */
  const skipEnd = (at: number, fnStart: number, fnEnd: number) =>
    tries.reduce(
      (end, t) => (t.open > fnStart && t.open < at && at < t.end && t.end < end ? t.end : end),
      fnEnd,
    );
  // How many times each function's own throw ran outside a try of its own. Names from other
  // scripts of the delta have no count here: they stay throwers.
  const left = new Map<string, number>();
  for (let i = source.indexOf('throw'); i >= 0; i = source.indexOf('throw', i + 5)) {
    const count = isWordAt(source, mask, i, 'throw') ? (countAt(segments, i) ?? 0) : 0;
    if (count <= 0) continue;
    const f = owner(i);
    const key = f && keyOf(f);
    if (!f || !key || caughtIn(i, f.top.startOffset)) continue;
    left.set(key, (left.get(key) ?? 0) + count);
    if (isAsync(f)) rejects.add(key);
  }
  for (const key of throwers)
    if (!key.startsWith(ASYNC) && !left.has(key)) left.set(key, Number.POSITIVE_INFINITY);
  const calls = (key: string) => {
    const method = key.startsWith('.');
    const name = method ? key.slice(1) : key;
    const out: { at: number; end: number }[] = [];
    for (let i = source.indexOf(name); i >= 0; i = source.indexOf(name, i + name.length)) {
      const end = callAt(source, mask, i, name, method, imports);
      if (end !== undefined && (countAt(segments, i) ?? 0) > 0) out.push({ at: i, end });
    }
    return out;
  };
  /** How often an inline handler at `h` ran: the function that starts there, else 0. */
  const handled = (h: number) => {
    if (!/^(?:async\b|function\b|\(|[\w$]+\s*=>)/.test(source.slice(h, h + 40))) return 0;
    let best: (typeof ranges)[number] | undefined;
    for (const f of ranges)
      if (f.top.startOffset >= h && (!best || f.top.startOffset < best.top.startOffset)) best = f;
    return best && best.top.startOffset - h <= 6 ? best.top.count : 0;
  };
  const done = new Set<number>();
  const uncaught = new Set<string>();
  for (let changed = true; changed; ) {
    changed = false;
    for (const [key, thrown] of left) {
      const sites = calls(key);
      // Throws caught by a try around a call whose catch ran are D-153's: they didn't leave.
      let rest = thrown;
      for (const t of tries)
        if (t.catchCount > 0 && sites.some((s) => t.open < s.at && s.at < t.end)) rest -= t.catchCount;
      // A rejection the call site catches never leaves it (a sync throw would: async only).
      const open: number[] = [];
      for (const s of sites) {
        const h = rejects.has(key) ? promiseHandler(source, mask, s.end) : undefined;
        if (h === undefined) open.push(s.at);
        else rest -= handled(h);
      }
      if (rest <= 0) continue;
      uncaught.add(key);
      for (const i of open) {
        const f = owner(i);
        if (done.has(i) || !f || f.top.count <= 0 || f.top.startOffset === i) continue;
        if (caughtIn(i, f.top.startOffset)) continue;
        done.add(i);
        // Every range of this function around the call loses its count after the call's line.
        const newline = source.indexOf('\n', i);
        const stop = skipEnd(i, f.top.startOffset, f.top.endOffset);
        if (newline >= 0 && newline < stop)
          for (const r of f.ranges)
            if (r.startOffset <= i && i < r.endOffset && r.count > 0) {
              const to = Math.min(r.endOffset, stop);
              regions.push({ open: i, from: newline, to, count: r.count, first: i });
            }
        // The caller throws too, also when the call is its last line (`(n) => check(n)`).
        const k = keyOf(f);
        if (k && !left.has(k)) {
          left.set(k, Math.min(rest, countAt(segments, i) ?? 0));
          // It hands a rejection on to its own caller.
          if (isAsync(f) || rejects.has(key)) rejects.add(k);
          changed = true;
        }
      }
    }
  }
  for (const key of uncaught) {
    names.add(key);
    if (rejects.has(key)) names.add(`${ASYNC}${key}`);
  }
  return { regions, throwers: names };
}

/** The prefix of a `callerThrowRegions` thrower entry that marks its key's throw as a rejection. */
const ASYNC = 'async ';

/**
 * D-179: the throwers of one delta across its scripts, so a call in one module to a function that
 * threw in another is found (a route handler calling a lib function). Passes repeat until no new
 * thrower shows up, so a chain through any number of files is followed (the set only grows).
 */
export function deltaThrowers(scripts: readonly { coverage: ScriptCoverage; source: string }[]): Set<string> {
  let names = new Set<string>();
  const prepared = scripts.map((s) => ({
    s,
    segments: flattenRanges(s.coverage.functions),
    mask: codeMask(s.source),
  }));
  for (let size = -1; names.size !== size; ) {
    size = names.size;
    for (const p of prepared)
      names = callerThrowRegions(p.s.coverage.functions, p.segments, p.s.source, p.mask, names).throwers;
  }
  return names;
}

/**
 * A call to `name` at `i`, as its closing `)`, or undefined. `name` is a whole word and the next code
 * is `(`. A method key (`method`) needs `x.name(`. A plain function is called bare (`name(`), as the
 * bundler calls an import (`(0, mod.name)(n)` webpack, `(0, mod["name"])(n)` Turbopack), or as
 * `ns.name(` / `ns["name"](` where `ns` is one of `imports()`.
 */
function callAt(
  source: string,
  mask: Uint8Array,
  i: number,
  name: string,
  method: boolean,
  imports: () => Set<string>,
): number | undefined {
  if (mask[i] !== CODE || source.slice(i, i + name.length) !== name) return undefined;
  const before = i > 0 ? (source[i - 1] as string) : ' ';
  if (/[\w$]/.test(before) || /[\w$]/.test(source[i + name.length] ?? ' ')) return undefined;
  if (/\bfunction\s*\*?\s*$/.test(source.slice(Math.max(0, i - 12), i))) return undefined;
  let next = nextCode(mask, i + name.length);
  let p = prevCode(mask, i - 1);
  const quoted = /["']/.test(before);
  if (quoted) {
    p = p === undefined ? undefined : prevCode(mask, p - 1);
    if (p === undefined || source[p] !== '[') return undefined;
    next = next === undefined ? undefined : nextCode(mask, next + 1);
    if (next === undefined || source[next] !== ']') return undefined;
    next = nextCode(mask, next + 1);
  }
  const member = p !== undefined && (source[p] === '.' || source[p] === '[');
  if (method !== member) {
    if (method) return undefined;
    // `x.name(` calls a user `name` only when `x` is a module object.
    const objEnd = prevCode(mask, (p as number) - (source[(p as number) - 1] === '?' ? 2 : 1));
    let objStart = objEnd ?? 0;
    while (objStart > 0 && /[\w$]/.test(source[objStart - 1] ?? '')) objStart--;
    const obj = objEnd === undefined ? '' : source.slice(objStart, objEnd + 1);
    if (!/^[\w$]+$/.test(obj)) return undefined;
    const comma = prevCode(mask, objStart - 1);
    const zero = comma === undefined ? undefined : prevCode(mask, comma - 1);
    const open = zero === undefined ? undefined : prevCode(mask, zero - 1);
    const wrapped = source[comma ?? -1] === ',' && source[zero ?? -1] === '0' && source[open ?? -1] === '(';
    if (wrapped && next !== undefined && source[next] === ')') next = nextCode(mask, next + 1);
    else if (!imports().has(obj)) return undefined;
  }
  if (next === undefined || source[next] !== '(') return undefined;
  // `name(a) {` is a method being defined, not a call.
  const paren = matchParen(source, mask, next);
  const after = paren === undefined ? undefined : nextCode(mask, paren + 1);
  if (paren === undefined || (after !== undefined && source[after] === '{')) return undefined;
  return paren;
}

/** Names bound to a module in this script: `import * as x`, `import x from`, `x = require(`. */
function importBindings(source: string): Set<string> {
  const out = new Set<string>();
  const re =
    /\bimport\s*\*\s*as\s+([\w$]+)|\bimport\s+([\w$]+)\s*(?:,|from\b)|([\w$]+)\s*=\s*(?:await\s+import|(?:[\w$.]+\()?\s*require)\s*\(/g;
  for (const m of source.matchAll(re)) out.add((m[1] ?? m[2] ?? m[3]) as string);
  return out;
}

/**
 * The handler offset when the promise of the call that closes at `end` is caught right there:
 * `.catch(h)` or `.then(a, h)`, after any `.then(a)` / `.finally(f)` (a rejection skips those).
 */
function promiseHandler(source: string, mask: Uint8Array, end: number): number | undefined {
  for (let at = end; ; ) {
    let dot = nextCode(mask, at + 1);
    if (dot !== undefined && source[dot] === '?') dot++;
    const m = dot === undefined ? null : /^\.\s*(then|catch|finally)\s*\(/.exec(source.slice(dot, dot + 24));
    if (!m || dot === undefined) return undefined;
    const open = dot + m[0].length - 1;
    const close = matchParen(source, mask, open);
    if (close === undefined) return undefined;
    const args = argStarts(source, mask, open, close);
    if (m[1] === 'catch') return args[0];
    if (m[1] === 'then' && args[1] !== undefined) return args[1];
    at = close;
  }
}

/** Where each top-level argument between `open` and `close` starts. */
function argStarts(source: string, mask: Uint8Array, open: number, close: number): number[] {
  const out: number[] = [];
  const first = nextCode(mask, open + 1);
  if (first !== undefined && first < close) out.push(first);
  let depth = 0;
  for (let i = open + 1; i < close; i++) {
    if (mask[i] !== PUNCT) continue;
    const c = source[i] as string;
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      const n = nextCode(mask, i + 1);
      if (n !== undefined && n < close) out.push(n);
    }
  }
  return out;
}

function prevCode(mask: Uint8Array, from: number): number | undefined {
  for (let i = from; i >= 0; i--) if (mask[i] !== 0) return i;
  return undefined;
}

/** Every `try { ... }` block, whether it has a `catch`, and how many times that `catch` ran. */
function tryBlocks(
  source: string,
  mask: Uint8Array,
  close: Map<number, number>,
  segments: readonly Segment[],
): { open: number; end: number; caught: boolean; catchCount: number }[] {
  const out: { open: number; end: number; caught: boolean; catchCount: number }[] = [];
  for (let i = source.indexOf('try'); i >= 0; i = source.indexOf('try', i + 3)) {
    if (!isWordAt(source, mask, i, 'try')) continue;
    const open = nextCode(mask, i + 3);
    if (open === undefined || source[open] !== '{') continue;
    const end = close.get(open);
    if (end === undefined) continue;
    let catchCount = 0;
    const afterTry = nextCode(mask, end + 1);
    const caught = afterTry !== undefined && isWordAt(source, mask, afterTry, 'catch');
    if (afterTry !== undefined && caught) {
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
    out.push({ open, end, caught, catchCount });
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
