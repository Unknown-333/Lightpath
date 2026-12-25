# Trace accuracy audit

> Scope in this round (credit freeze, 2026-11-04): `pnpm accuracy` runs the Node scenarios in the
> `strip`, `tsx` and `tsc` variants. The web fixtures (Vite, webpack), the `tsc-no-map` variant, the
> ground-truth runs and the limit scenarios below are written and committed but not run yet.
> Mismatches this round doesn't fix are listed in `run.mjs` (`KNOWN`) with their reason and don't
> fail the run; any other mismatch does.

`pnpm accuracy` runs small apps through Lightpath and compares every trace with an expected result
written by hand. The expected results were committed before the comparison code existed, so they
were not fitted to Lightpath's output. Fixtures live in `fixtures/`; line numbers are part of the
test, so the fixture files are excluded from formatting.

## 1. How expected results are written

A fixture file is split into scenario blocks. A block starts at a `// @scenario <id>` line and ends
at the next `// @scenario` line or the end of the file. A scenario is one action: one HTTP request
(Node fixtures, `fixtures/node/server.ts` fixes the arguments) or one click (web fixtures, the
button named by `// @click <text>`). A scenario can have blocks in several files.

Every code line inside a block ends with a mark, as a `//!` comment:

| Mark            | Meaning for the trace of that scenario's action                                                                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `N` (1, 2, ...) | The line ran exactly N times.                                                                                                                                                      |
| `0`             | The line did not run: it must not be shown as run. When a function the trace lists encloses the line, the function must list it as not run.                                        |
| `+`             | The line ran; its count is not checked (a loop header holds code that runs once and code that runs every pass).                                                                    |
| `?`             | No claim (a line of only braces and keywords, like `} else {`).                                                                                                                    |
| `u`             | The line did not run, after a call that threw out of the function: the trace must show it as unknown (D-179), never as run.                                                        |
| `span:<text>`   | After the mark: a part of this line did not run, and the trace must name it as not run (text containing `<text>`). A line marked `N` without `span:` must not have a not-run part. |

`// @fn <name> <count>` lines list every function of the block that runs in the action and how often
it is called (`(anonymous)` for unnamed ones). The trace's functions in that file, inside the
scenario's blocks, must be exactly this list.

Lines in a block of another scenario must not be shown as run in this scenario's trace.

Rules used when writing the marks:

- A line's count is the highest count of the code on it. `words.map((w) => w.toUpperCase())` called
  once on a list of 4 is `4`: the arrow on that line ran 4 times. This is Lightpath's documented line
  rule (`packages/core/src/lines.ts`), stated here before any comparison.
- A branch line (`if`, `else if`, `case`, `default`, `catch`, `finally`) counts as run only when its
  branch was taken or its test ran. A `case` line counts with its body: an untaken `case` is `0`.
- A statement after a call that threw did not run, even though no `throw` is written in that function.
- A line of a ternary or `&&`/`||` chain on its own line is `0` when that operand was not evaluated,
  even when a `;` or `)` of the whole statement sits at its end.
- React: a component's body runs on render, its handlers on events. The first render happens at page
  load, before any click, so it is in no click's trace.

## 2. Variants (bundlers and source maps)

Every Node scenario runs in each of these, against the same marks in `fixtures/node/src/*.ts`:

| Variant      | How it runs                                                                        | Expected                                                                                                                                             |
| ------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `strip`      | `node server.ts` (type stripping)                                                  | the marks                                                                                                                                            |
| `tsx`        | `node --import tsx server.ts`                                                      | the marks                                                                                                                                            |
| `tsc`        | `tsc -p fixtures/node`, then `node dist/server.js`, `.map` files next to each file | the marks, and no `dist/` path in any trace                                                                                                          |
| `tsc-no-map` | as `tsc`, with `dist/src/branches.js.map` deleted                                  | branches scenarios: no `src/branches.ts` lines, and the answer says `[unmapped source]` for `dist/src/branches.js`; the other files keep their marks |

Every web scenario runs in each of these, against the same marks in `fixtures/web/src/*`:

| Variant                     | How it runs                                                         | Expected                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vite`                      | the Vite dev server with `@vitejs/plugin-react`                     | the marks                                                                                                                                                       |
| `webpack-eval-cheap-module` | webpack 5, `devtool: 'eval-cheap-module-source-map'`, Babel for JSX | the marks. Cheap maps have no columns, so `span:` checks pass when the not-run part is named correctly or not named at all; a named part must be the right text |
| `webpack-source-map`        | webpack 5, `devtool: 'source-map'` (external `.map` files)          | the marks, or no `src/` lines with `[unmapped source]` for the bundle. Never bundle lines under another path                                                    |
| `webpack-eval`              | webpack 5, `devtool: 'eval'` (no maps)                              | no `src/` lines, and the answer says `[unmapped source]`                                                                                                        |

A line range Lightpath can't map must never be guessed: it is either right, or left out and named
as unmapped.

## 3. Ground truth

The same flows also run with no Lightpath at all:

- Node: the `strip` app under `NODE_V8_COVERAGE`, the same requests one at a time, then exit. Node
  writes V8's precise block coverage for the whole process. Lines are counted from it with the same
  line rule. For lines inside scenario blocks, these counts must equal the Lightpath trace's counts.
  The whole-process file also holds start-up code (module top level), which no request trace holds.
- Chrome: the `vite` app in a separate Chrome, through the Chrome DevTools Protocol method the
  DevTools Coverage panel uses (`Profiler.startPreciseCoverage`, then `Profiler.takePreciseCoverage`),
  with call counts and block detail on. Read once after load (discarded), then once after each click:
  these per-click counts must equal Lightpath's. Without the read after load, the whole-session
  totals add the first render, which no click trace holds.

Ground truth shows that Lightpath reports what V8 measured. It doesn't show that V8 measured what
ran: the marks do. Where V8 itself counts a line that didn't run, the marks and V8 disagree, and the
report says so.

## 4. Limits stated in the trace

Some things Lightpath can't trace. Scenarios marked `// @limit <code>` hold the truth anyway. When
the trace differs from it, the action's answer (`run_action` or `run_request` text) must contain a
line starting `limit (<code>):` that says what is missing; then the difference is "stated", not a
mismatch. The line must be there whenever the limit applies, whether or not this run happened to
show a difference.

| Code               | Scenario                                                                                                           | What the line must say                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `worker`           | `web-worker`: the click posts to a Web Worker                                                                      | code inside Web Workers is not traced                                                 |
| `websocket`        | `websocket`: the click sends a WebSocket message; the server answers                                               | code run by WebSocket messages, on the server or by late replies, is not in the trace |
| `overlap`          | `overlap-a`: two requests run at once                                                                              | the trace can hold code from the other request                                        |
| `release-boundary` | `press-release`: the press read is over budget (forced with a 0 ms budget; a 3,000-function page measured locally) | press-time handlers (`pointerdown`, `mousedown`) are not in the trace                 |

## 5. Next.js

`pnpm accuracy:nextjs` (`node scripts/accuracy/run-next.mjs [turbopack|webpack]`) runs the app in
`fixtures/nextjs` under `next dev` 16.5.3, once with Turbopack (Next 16's default) and once with
`next dev --webpack`. It is a separate command from `pnpm accuracy`, so the Node suite stays green
until the Next.js engine work lands. Lightpath's Node agent loads through `NODE_OPTIONS`, as
`lightpath dev` does it. The app listens on `ACCURACY_NEXT_PORT` (default 7805) and the browser's
debugging port is `ACCURACY_CDP_PORT` (default 7890). Every route but `/api/cold` is loaded once
before the first scenario, and one click on "Warm up" calls a server action, so on-demand compiles
and module loading are inside no scenario except `next-cold-module`. `ACCURACY_HEADED=1` shows the
browser.

The marks follow section 1. The fixture turns off React StrictMode (`next.config.mjs`), because it
renders every component twice in development on purpose and the marks count one render.

Two more rules used when writing the marks:

- A module's first evaluation runs its top level, and V8's top-level range covers the `export ` in
  front of each function. So in the request that loads a module, every `export function` line counts
  1, even for a function that is not called (`next-cold-module`, `lib/cold.ts`).
- An `@fn` name is the name V8 reports. An unnamed arrow passed to a plain call (`rows.map((r) => …)`)
  has none and is `(anonymous)`. An unnamed arrow passed to `new` (`new Promise((done) => …)`) is
  named by V8's name inference from the names that come next in the same function: the function's
  own name, then the next variable or property path. `Slow`'s executor is `Slow.when` (from
  `const when`), and `GET`'s in `app/api/slow/route.ts` is `GET.Response.json.warmed` (from
  `return Response.json({ warmed: true })`). With no name after it (`slowAction`), it stays
  `(anonymous)`.

Rules on top of the marks, for every Next.js scenario:

- No file under `.next/`, `_next/` (Next's client chunk URLs) or `node_modules/` is shown as code. Such a
  file is either mapped to the user's file or named `[unmapped source]` with no lines.
- `next-unmapped` calls `vendor/legacy.cjs`, whose `//# sourceMappingURL` names a map that doesn't
  exist (as `tsc-no-map` in section 2). The answer must name `vendor/legacy.cjs` with
  `[unmapped source]` and show no lines for it.
- `next-overlap` fetches `GET /api/slow` and calls a server action at the same time. Both requests
  must be in the trace, and the answer must say `overlapped with another request` (the wording
  `run_action` uses today).
- `next-edge` and `next-middleware` check their marks: on next 16.5.3, middleware and `runtime = 'edge'` routes run in the Node process Lightpath traces, and their lines are right (D-179).

| Scenario                 | Action                              | Fixture file (marks)                                                      | Expected, in short                                                                                      |
| ------------------------ | ----------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `next-else-if`           | `GET /api/s/next-else-if`           | `lib/branches.ts` 5-16                                                    | `grade` ×1; `if`/`else if 'b'` ran, `return 2` ran, the `'a'` and `'c'` returns 0                       |
| `next-early-return`      | `GET /api/s/next-early-return`      | `lib/branches.ts` 18-25                                                   | `totals` ×1; `if (cache) return cache` ran; the 3 lines after it 0                                      |
| `next-loop`              | `GET /api/s/next-loop`              | `lib/branches.ts` 27-37                                                   | loop body ×3, `.map` arrow ×4, `sumTo` ×1                                                               |
| `next-try-catch-finally` | `GET /api/s/next-try-catch-finally` | `lib/branches.ts` 39-54                                                   | throw ran, line after it 0, `catch` and `finally` ran                                                   |
| `next-route-handler`     | `GET /api/handler?kind=json`        | `app/api/handler/route.ts` 5-16                                           | `GET` ×1, the `csv` branch 0, `POST` 0                                                                  |
| `next-pages-api`         | `GET /api/legacy?n=21`              | `pages/api/legacy.ts` 5-14                                                | `handler` ×1, the 405 branch 0, `?? 0` named as not run                                                 |
| `next-server-component`  | `GET /server-page`                  | `app/server-page/page.tsx` 5-15                                           | `ServerPage` ×1, the empty branch 0, the `.map` arrow ×3                                                |
| `next-suspense`          | `GET /suspense-page`                | `app/suspense-page/Slow.tsx` 4-11                                         | `Slow` ×1, `Slow.when` ×1, every line ran, also after `await`                                           |
| `next-edge`              | `GET /api/edge`                     | `app/api/edge/route.ts` 6-11                                              | the lines ran, checked against the marks                                                                |
| `next-middleware`        | `GET /api/mw/hello`                 | `middleware.ts` 7-12                                                      | the lines ran, checked against the marks                                                                |
| `next-unmapped`          | `GET /api/vendor`                   | none                                                                      | `vendor/legacy.cjs [unmapped source]`, no lines for it                                                  |
| `next-cold-module`       | `GET /api/cold` (never warmed)      | `lib/cold.ts` 8-16                                                        | top level ran x1, both `export function` lines x1, `neverCalled`'s body 0                               |
| `next-client-handler`    | click `Add one` on `/lab`           | `app/lab/Lab.tsx` 8-22                                                    | `Counter` ×1 (re-render), `increment` ×1, `reset`'s body 0, `'even'` named as not run                   |
| `next-server-action`     | click `Save note` on `/lab`         | `app/lab/Lab.tsx` 24-35, `app/lab/actions.ts` 5-13                        | `save` ×1 and `saveNote` ×1 in one trace, the `too long` branch 0                                       |
| `next-overlap`           | click `Warm and save` on `/lab`     | `app/lab/Lab.tsx` 37-48, `actions.ts` 15-21, `app/api/slow/route.ts` 5-11 | both handlers ×1, `GET.Response.json.warmed` ×1, both requests named, `overlapped with another request` |

The marks in the files are the test; this table only sums them up.

### Ground truth

`pnpm accuracy:nextjs:v8` (`node scripts/accuracy/next-v8.mjs`) runs the same server requests under
`NODE_V8_COVERAGE` with no Lightpath. `lib/v8-take.cjs`, loaded into every Node process `next dev`
starts, calls `v8.takeCoverage()` when a trigger file changes, before and after each request, so each
coverage file holds that request only. Each script V8 reports (files under `.next/`,
`webpack-internal://` modules, eval'd code) is mapped at the generated-range level: each source-map
mapping point gets the count of the V8 block at its generated offset (line lengths from Node's
`source-map-cache`), and an original line gets the highest count of its points. No Lightpath code
maps anything there. A script with no map in Node's cache is listed by URL as such.

### Not covered yet

| Input                                                          | Covered | Where                                                                             |
| -------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------- |
| App in `src/app` instead of `app`                              | no      |                                                                                   |
| `basePath` in `next.config`                                    | no      |                                                                                   |
| A second click after a fix and a hot reload                    | yes     | `scripts/e2e-nextjs.mjs` (Oakline Coffee)                                         |
| A cold route that compiles inside the click                    | yes     | `scripts/e2e-nextjs.mjs` (the first click on a fresh `.next`), `next-cold-module` |
| Route groups (`app/(shop)/`)                                   | yes     | `examples/nextjs`, `scripts/e2e-nextjs.mjs`                                       |
| `proxy.ts` (Next 16's Node-runtime replacement for middleware) | no      | only one of `middleware.ts` and `proxy.ts` can exist                              |
| Production (`next build && next start`)                        | no      | out of scope (docs/design/nextjs.md)                                              |
| Client navigation with `<Link>` prefetch                       | no      | `next dev` doesn't prefetch                                                       |
