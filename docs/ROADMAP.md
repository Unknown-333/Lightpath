# Lightpath roadmap

**Status (December 25, 2026):** 0.1.6 is the latest release, on [npm](https://www.npmjs.com/package/@lightpath-dev/cli) and [GitHub](https://github.com/Unknown-333/Lightpath/releases/tag/v0.1.6). 0.1.8 is prepared and not published yet. Full list of changes: [CHANGELOG.md](../CHANGELOG.md).

## Shipped in 0.1.8

- `lightpath try`: one command runs a small demo app with a planted bug and shows the trace an agent would read ([try](try.md)).
- `@lightpath-dev/api-test`: in `node --test` or Vitest API tests, each test shows the server code its requests ran, one request at a time ([API tests](api-test.md)).
- Bundled Node backends: webpack bundles run from a parent folder, and webpack's `eval` modules, show your files; esbuild and webpack bundles are tested in CI ([bundled backends](bundled-backends.md)).
- Sign-in targets: a plain-text `fill` target such as `password` finds the field by its label or placeholder, and an `ambiguous` answer on a sign-in page gets the sign-in hint.
- Benchmark trials that can start signed in (`run.mjs --suite v2 --signed-in`), with the same database state for runs with and without Lightpath.

## Shipped in 0.1.5 and 0.1.6

- 0.1.5: `"profile": true` keeps the browser's sign-ins between `lightpath dev` runs.
- 0.1.5: Playwright MCP can drive Lightpath's browser through `"cdpPort"`, and its clicks are traced.
- 0.1.5: when a click's trace closes with requests still running, the answer names them.
- 0.1.5: listed in the Official MCP Registry as `io.github.Unknown-333/lightpath`.
- 0.1.6: `lightpath login` lets a person sign in once with a test account ([sign-in](sign-in.md)).
- 0.1.6: `run_action` `follow` keeps later requests to one path, such as job polls, in the click's trace ([follow](follow-requests.md)).
- 0.1.6: `lightpath open` writes one trace as a self-contained HTML page ([html trace](html-trace.md)).
- 0.1.6: `@lightpath-dev/playwright`, a Playwright Test fixture that adds each test's traces to its report ([Playwright Test](playwright-test.md)).
- 0.1.6: a Node request's trace says when other timer callbacks ran during it ([shared isolate](shared-isolate.md)).

## Being built now

Not released yet. It lands as its own pull request.

- Next.js support: `lightpath dev` with `next dev`, with traces that name your own files and say which Next.js code isn't traced ([pull request #102](https://github.com/Unknown-333/Lightpath/pull/102)).

## Does it help an agent?

Not shown so far. Our agent benchmark measured no gain from Lightpath: in [Step 4](../bench/agent-suite-v2/results/2026-11-05-step4.md) (72 runs, 10 bugs) wins minus losses was 0 (1 win, 1 loss, 8 no difference), and [Step 5](../bench/agent-suite-v2/results/2026-12-24-step5.md) (18 runs, 3 bugs) showed no gain either. In Step 5, no `run_action` call traced a step past the test app's sign-in page, so 0.1.8 adds sign-in targets and trials that start signed in. In [Step 6](../bench/agent-suite-v2/results/2026-12-25-step6.md) (18 runs, the same 3 bugs, signed in), every run with Lightpath still began by trying to sign in, and none called `run_action` on the step the bug is on. Fix counts (6 of 9 with, 4 of 9 without) can't be traced to what Lightpath showed. Getting the agent to trace the bug's step is the open problem.

## Later

Not started. Python backends in the same trace as the frontend (the Python agent is a preview today) and WebSocket messages stay locked until the benchmark phases pass. Also later: Web Workers and worker threads, SQL capture (from `diagnostics_channel` database events where drivers publish them), a research note on what AsyncLocalStorage can and cannot do for overlapping requests, and a VS Code extension update for current traces.

## Milestones M1 to M5 (October 2026)

How the first version was built. Each milestone ended with something you can run.

## M1 (done, October 29, 2026)

`pnpm --filter @lightpath-dev/core test` maps five real V8 captures through `mapScript()` and compares each against lines checked by hand: plain JS, type-stripped TS, TS compiled by `tsx`, non-ASCII text, and the shop's `Cart.tsx` as Vite served it to Chrome. The capture script is `packages/core/scripts/capture-fixtures.mjs` (see [flow.md](../flow.md)); decisions D-067 to D-070.

What M1 found:

- tsx on Windows writes source map `sources` as `C:\...` paths, which trace-mapping resolved to a path that doesn't exist. Every tsx-loaded file was lost. Fixed in `mapToOriginal` (D-068), and confirmed end to end in M2 with a real Express app under `tsx` (D-073).
- Vite's React transform puts the absolute file path into the served code, so the capture redacts it with a same-length placeholder.
- Line granularity has two visible effects, both now pinned by the fixture: a line like `} catch (err) {` is lit when the `try` block ran, and `onChange={(e) => …}` is lit when the element rendered even if the handler never ran.

## M2 (done, October 29, 2026)

The original M2 steps (agent startup, daemon ingest, `lightpath dev`, the agent integration test) were done in the skeleton. M2 is now about real Node setups.

| Step                                                                                        | Status                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exit check: `lightpath dev -- <api>`, POST an order, see `routes/orders.ts` in the terminal | **Done.** `pnpm e2e:api` runs it through the real CLI with `--no-browser`, in CI on Linux, macOS, and Windows with Node 22 and 24                                                                                                                                                                                                                                                                   |
| `tsx` and `tsx watch`                                                                       | **Done.** Same e2e: the shop's Express API under `tsx` and `tsx watch` lights exactly the lines type stripping does, in every file. Without the D-068 fix, no `tsx` trace had any file. tsx's CLI process is skipped                                                                                                                                                                                |
| External `.map` files                                                                       | **Done** for `tsc` output: the agent reads the `.map` next to the script (inside the workspace only) and forwards it inline. `pnpm e2e:api` runs the API built by `tsc` and gets the same lines as type stripping. That run found tsc's end-of-block mappings lighting untaken `}` lines; fixed in core (D-075). Bundled backends (esbuild, webpack) are untested                                   |
| Fastify and Nest apps                                                                       | **Done.** `examples/backends` has the same checkout on Fastify 5 (type stripping) and NestJS 12 (decorators, built by tsc, ESM). `pnpm e2e:api` checks route, service, and shared files, dark and lit lines, and that Nest's shared checkout lines equal Fastify's. Nothing in Lightpath needed to change: both run on `node:http`, which publishes the `diagnostics_channel` events the agent uses |
| Coverage read cost on a large app                                                           | **Done.** `bench/node-requests.mjs`, results in [bench/README.md](../bench/README.md): about 0.45 ms per 1,000 compiled functions per read, two reads per request. Express, Fastify, and Nest examples pay 4 to 6 ms per request; a 50,000-function app about 50 ms                                                                                                                                 |

## M3 (done, October 29, 2026)

The exit check (click Checkout, see `Cart.tsx` and the backend in one trace) passed in the skeleton. M3 hardened the browser side:

| Step                  | Result                                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keyboard boundary     | Enter and Space that activate something open a trace, labelled with the key; typing never does (D-079). Real-browser tests                                                    |
| Full-page navigations | A `beforeunload` pause keeps the leaving page's code in the trace; the new page's startup joins it, and the page request is tagged (D-080)                                    |
| Pause benchmark       | `bench/browser-pause.mjs`: under 12 ms p99 up to 3,000 React components. Above the 20 ms budget the boundary moves to the mouse release, where nothing is lost (D-081, D-082) |
| Noise rules           | Files touched only by timers or polling are marked `background` and toned down in every client (D-083)                                                                        |
| CSS-in-JS             | styled-components and Emotion interpolations map correctly; no change needed                                                                                                  |

## M4 (done, October 29, 2026)

The exit check is the demo video: [docs/media/demo.gif](media/demo.gif), recorded on the example shop by `pnpm --filter lightpath-vscode demo` (D-092).

| Step             | Result                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Heat decorations | 8 levels by hit count, whole-line, fading after `lightpath.fadeSeconds`. The in-editor test checks every lit line and its level against the trace            |
| Gutter counts    | `× N` after lines that ran more than once                                                                                                                    |
| Trace list       | The Actions view lists recent clicks and requests, each with its files; background files are marked                                                          |
| Replay           | Walks a trace's files in the order the collectors saw them. Tested: every file opens in order and the last is lit (D-093)                                    |
| Real VS Code     | `pnpm test:vscode` passes on VS Code 1.144 (Windows), and runs in CI on Ubuntu under `xvfb-run` (D-093). 1.101 is the oldest supported (Node 22 in the host) |

## M5 (done, October 29, 2026)

The exit check, "an agent answers 'which code handles Checkout?' from a real trace", runs at the end of `pnpm e2e`: it starts `lightpath mcp` like a coding agent would and checks the answer against the trace the click made (D-096).

| Step        | Result                                                                                                                                                                                                                                                                                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP tools   | `find_code_for_action`, `list_traces`, `get_trace`, `diff_traces`. Setup for Claude Code, Cursor, VS Code, and Kiro in the README                                                                                                                                                                                                                                    |
| Doctor      | `lightpath doctor` checks Node, the browser, the agent file, the config file, and the daemon                                                                                                                                                                                                                                                                         |
| Config file | `lightpath.config.json` with a JSON Schema; strict, flags win (D-094). `ignore` globs leave files out of traces (D-095)                                                                                                                                                                                                                                              |
| Benchmarks  | [bench/README.md](../bench/README.md): Node per-request cost (`node-requests.mjs`), browser click pause (`browser-pause.mjs`), and Actual Budget (`actual.mjs`): sync server 7.1 ms per read, 16.2 ms per request p50; press pause 15.9 / 19.8 ms p50 / p99 at about 35,000 page functions, at the edge of the 20 ms budget (D-097). Web Worker code isn't collected |
| README      | Quick start, config, MCP, how it works, limits                                                                                                                                                                                                                                                                                                                       |

## Open questions to answer during the build

| Question                                                                                                  | Answer in                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~Does `takePreciseCoverage` work while the page is paused at the boundary?~~                             | **Answered: yes.** Paused 4.7 to 7.1 ms per click; see ADR 0003                                                                                                                                                                    |
| ~~How long is the boundary pause on a large React app, and does it ever exceed a human press?~~           | **Answered:** under 12 ms p99 up to 3,000 components; above the 20 ms budget the boundary moves to the release. On Actual Budget (about 35,000 page functions) 19.8 ms p99, at the edge. See [bench/README.md](../bench/README.md) |
| ~~Does Vite 8 serve inline source maps for every transformed module, including CSS-in-JS and JSX?~~       | **Answered: yes.** JSX/TSX in the golden test; styled-components 6.6 and Emotion 11.14 (no Babel plugins) map interpolation functions and their branches to the right lines (M3 check)                                             |
| ~~How many compiled functions does a real Express or Fastify app have, and what does a take cost there?~~ | **Answered:** 4,400 (Express), 6,000 (Fastify), 8,500 (Nest); about 2 to 3 ms per read. See [bench/README.md](../bench/README.md)                                                                                                  |
| ~~Do non-ASCII sources map correctly (UTF-16 offsets)?~~                                                  | **Answered: yes** (core fixture with emoji and CJK text)                                                                                                                                                                           |
| How much does `sys.monitoring` with `DISABLE` slow a real Django request?                                 | Later (Python backends)                                                                                                                                                                                                            |
