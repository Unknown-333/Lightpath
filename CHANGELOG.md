# Changelog

All notable changes to Lightpath are listed here. Versions follow [Semantic Versioning](https://semver.org/); before 1.0, any minor version can break things. Decision numbers (D-xxx) point into [decisions.md](decisions.md).

## [0.1.8] - TBD (not published yet)

Needs Node.js 22.12 or newer, as before.

### Packages

Only packages whose published files changed get 0.1.8 (D-107, D-181). This time that is all of them: `protocol`, `core` (from 0.1.2), `node-agent`, `daemon`, `mcp`, `playwright`, `browser` and `cli`, plus the new `@lightpath-dev/api-test` (D-180). Publish in this order: `protocol`, `core`, `node-agent`, `daemon`, `mcp`, `playwright`, `api-test`, `browser`, then `cli`. There is no 0.1.7: this release follows 0.1.6.

### Added

- Next.js (16.5.x, `next dev`, Turbopack or `--webpack`): `run_action` traces the browser lines a click ran and the server lines of its requests (route handlers, server actions, Pages API routes, middleware and `runtime = 'edge'` routes), mapped to your own `.ts` and `.tsx` files. `init` and `doctor` know a Next.js app ([docs/nextjs.md](docs/nextjs.md), D-173 to D-178).
- A file that ran but can't be mapped to your files is named `[unmapped source] <path> (<reason>)`, never shown as your code (D-174).
- A trace says which limits apply to it: modules a request loaded for the first time, and a request Lightpath held while it read the page (D-179).
- `lightpath try` runs a small invoices app that ships inside the CLI, with one bug planted on purpose, clicks **Mark as paid** the way an agent would, and prints the trace an agent would read (`getSummary 14-28 ×1 not run: 16-27`). Then it opens the same trace as a `lightpath open` page. Nothing to install or set up besides Node.js and Chrome or Edge; everything stays on 127.0.0.1, and the temporary copy is deleted afterwards ([docs/try.md](docs/try.md), D-171).
- New package `@lightpath-dev/api-test`: in `node --test` or Vitest API tests, each test gets the trace of the requests it sent (route, status, server files, lines that ran and lines that did not). Requests are sent one at a time so each trace is that request's own, which makes a suite slower; `LIGHTPATH_API_TEST=0` turns it off. `vitest` 3.2 or newer is an optional peer dependency ([docs/api-test.md](docs/api-test.md), D-180).
- Bundled Node backends: when a webpack bundle runs from a parent folder (a monorepo), traces now name your real files instead of paths that don't exist, and webpack's `eval` devtools (such as `eval-cheap-module-source-map`) show lines instead of "no workspace code ran". esbuild and webpack bundles are now tested in CI. Limits, such as one line per mapping with cheap maps: [docs/bundled-backends.md](docs/bundled-backends.md) (D-172).

### Changed

- `run_action`: a plain-text `fill` target, such as `password`, now finds the field by its label or placeholder, among fields you can type in. Before, it could also match the label text and a "Forgot your password?" link and answer `ambiguous`. Click targets and `css=` or `<role> "<name>"` targets are unchanged (D-169).
- On a sign-in page, an `ambiguous` answer now ends with the same sign-in hint a `not_found` answer has. A plain-text target that looks like CSS, such as `input[type=email]`, gets `Did you mean css=input[type=email]?` when that selector matches one element (D-169).
- A function that resumed after an `await` now reads `checkout 21-25 resumed after await, not run after resuming: 21-22`, and adds `(only part of a line ran)` when every line is listed. It used to read `resumed not run: ...`, as if it never ran. The lines reported are the same (D-183).
- A browser phase with no file to list, such as one whose code is all in an inline `<script>` or a dependency, is left out of the trace summary instead of printing an empty title. Backend phases keep their titles (D-183).

### Fixed

- Windows: daemon.json no longer stays after a Next.js agent session when the browser is slow to close. (D-187)
- Windows: starting Lightpath no longer fails with EPERM while another program reads daemon.json. (D-187)
- Lines after a call that threw out of its caller could show as run. They are now `unknown` when the throw is a `throw` statement in your code, in Node and browser code alike. Known limit: a runtime or library error in a call that isn't awaited, a `throw` inside a callback, or a function called under another name can still show the lines after the call as run; an awaited call that rejects is exact (D-179, [docs/nextjs.md](docs/nextjs.md#limits)).
- `.lightpath/daemon.json` is written whole and then renamed into place, so a reader never sees half a file. Right after an auto-start, `run_action` tries again for up to 10 s when the button is not yet ready to press (D-186).
- The sign-in hint's ready-made call for a form with no submit button now presses Enter. It used to click the last field instead (D-169).
- `run_action` right after another tool had auto-started `lightpath dev` (for example `list_traces` first) answered `no_browser` with advice to restart. It now waits for the browser and the first render, as the call that started it does, up to the 60 s start wait (D-182).
- On Windows, `.lightpath/daemon.json` was left behind after every agent session, so the next `doctor` said "stale". The auto-start now asks `lightpath dev` to stop and waits up to 8 s before it ends the process tree, and `lightpath dev` deletes its discovery file on every exit, also on Ctrl+C or a closed terminal (D-182).
- `lightpath dev --url notaurl` crashed with a stack trace; it now prints one line and exits 1. A dev command that fails to start or exits with an error now gets one Lightpath line with the command, its exit code and what to check (D-182).
- `lightpath dev --debug` watched the daemon's own URL instead of the app's (D-182).
- `run_action` with a `timeoutMs` outside 500 to 30,000 now gets a plain sentence with the allowed range instead of the daemon's raw error (D-182).
- `get_trace` and `diff_traces` take `"last"`, as `compareTo` and `lightpath open` do, and an unknown trace id is now an error answer (D-182).
- The "Lightpath isn't running" message names `npx @lightpath-dev/cli dev -- <your dev command>`, which works without a global install (D-182).
- The fix for "no Chromium-based browser" is now `npx playwright@1.64.1 install chromium`, built from the installed playwright-core version. The old `npx playwright install chromium` ran the newest Playwright, which downloads a Chromium build Lightpath doesn't look for (D-184).
- Fix lines in `doctor`, `init`, `open`, `login`, `profile` and `try` are exact commands in the `npx @lightpath-dev/cli ...` form, which works without a global install. doctor names your agent, gives the delete command for a stale `daemon.json`, names the config key to change for the profile + `cdpPort` warning, and warns with a fix when auto-start has no `"command"` (D-184).
- `lightpath --help` no longer reads as if `--no-browser` and `--no-open` were on by default (D-184).
- `lightpath init` prints its `npx installing ...` line only when npx is really installing (D-184).
- `lightpath open last` opens the last click or key press, not a background poll that ran after it (D-184).
- `run_action` with `within` no longer counts matches in other rows. Before, `button "Mark as paid"` within an already paid row answered `3 elements match`, all in other rows, and with only one other unpaid row it clicked that row's button. Now a row with no such element answers `not_found`, says the row has none and how many are outside it, and lists the targets that are in that row (D-185).
- `ambiguous` answers show each match's row text with spaces between cells (`OC Oakline Coffee billing@oakline.co INV-2042 ...`), cut at a word at 80 characters (D-185).
- Every sign-in hint and restart line names an `npx @lightpath-dev/cli` command: `npx @lightpath-dev/cli login <page>`, `npx @lightpath-dev/cli init --profile` and `restart Lightpath: npx @lightpath-dev/cli dev -- <your dev command>` (D-185).
- A trace whose id happened to contain a word like `key` could hide part of its header: `Trace t_58547skeyyax: [redacted] Mark as paid`. Trace ids now never hold a word redaction treats as secret, and redaction never reads a `Trace t_<id>:` header as a secret's name (D-183).

### Benchmark

- `bench/agent-suite/run.mjs --suite v2 --signed-in`: an opt-in start where the Lightpath arm's browser begins signed in to tududi, with the same database state for every arm. The default path is unchanged (D-170).
- Step 6 retest with that start ([results](bench/agent-suite-v2/results/2026-12-25-step6.md)): 3 bugs (v01, v04, v08), 3 runs per bug per arm, 18 runs, 0 void, 18.08 of 20 test credits, under a rule the owner approved before any run.
- Starting signed in did not change the agent's first move: all 9 `with` runs first tried to sign in, and those calls found no sign-in form. No `with` run called `run_action` on the bug's step (0 of 9, as in Steps 4 and 5).
- Fixed: `with` 6 of 9, `without` 4 of 9. Mean steps: `with` 10.89, `without` 11.00. Since no run traced the bug's step, these counts do not show what Lightpath's trace adds; with 3 runs per bug they are counts, not a finding.

### Docs

- README and the npm page: a `lightpath try` line near the top, an "API tests" section and a line on bundled backends. [docs/ROADMAP.md](docs/ROADMAP.md) lists what shipped, what is being built now and what comes later.

## [0.1.6] - 2026-12-24

Needs Node.js 22.12 or newer, as before.

### Packages

Only packages whose published files changed get 0.1.6 (D-107, D-168): `protocol`, `node-agent`, `daemon`, `mcp`, `browser` and `cli`, plus the new `@lightpath-dev/playwright` at 0.1.6 (D-166). Publish in this order: `protocol`, `node-agent`, `daemon`, `mcp`, `playwright`, `browser`, then `cli`. `core` stays at 0.1.2: no file under it changed since `v0.1.5`. `node-agent` moves from 0.1.0 to 0.1.6 (D-167).

### Added

- `lightpath login [url]` opens a browser window on the project's saved profile, so a person signs in once with a test account and `lightpath dev` starts signed in from then on. It never reads, types or stores a password. `lightpath init --profile` sets `"profile": true`. When `run_action` lands on a sign-in page, the hint now names the `lightpath login` command, and `doctor` points to it when no profile was made yet ([docs/sign-in.md](docs/sign-in.md), D-163).
- `run_action` takes `follow`, a piece of a request path. After the click settles, fetch and XHR requests whose path contains it keep joining the click's trace until `timeoutMs` after the press, marked `follow-up`, so a job's progress polls are in the same trace. `"follow"` in `lightpath.config.json` sets a default. The answer says how many requests joined and names any still running when the window closed ([docs/follow-requests.md](docs/follow-requests.md), D-164).
- `lightpath open [traceId|last]` writes one trace as one self-contained HTML page in `.lightpath/html/` and opens it: the requests, what ran in each phase, and each file's code with every line marked "ran ×N", "not run" or "unknown". The page is redacted, loads nothing from the network and runs no script ([docs/html-trace.md](docs/html-trace.md), D-165).
- New package `@lightpath-dev/playwright`: a Playwright Test fixture. While `lightpath dev` runs with `"cdpPort"`, each test's report gets the trace of every click and Enter or Space press the test made. Without `lightpath dev`, the tests run as before. `@playwright/test` 1.40 or newer is an optional peer dependency. Traces come from Playwright worker 0 only ([docs/playwright-test.md](docs/playwright-test.md), D-166).
- A Node request's trace now says `other async work ran during this request (N timer callbacks); its lines may be in this trace` when a timer the request did not create fired while it ran. Lines are never removed. Promise callbacks, `process.nextTick` and other work's I/O callbacks are not counted ([docs/shared-isolate.md](docs/shared-isolate.md), D-167).

### Changed

- `lightpath dev` prints the settle-timeout line (D-159) in the terminal too, and the `follow:` line (D-164).
- A Chrome `SingletonLock` left by a process that is gone on this host no longer counts as a held profile lock (amends D-158, D-163).

### Docs

- README and the npm page: short sections for sign-in, `follow`, `lightpath open`, the Playwright Test fixture and the shared-isolate line.

## [0.1.5] - 2026-12-24

Needs Node.js 22.12 or newer, as before.

### Packages

Only packages whose published files changed get 0.1.5 (D-107, D-162). Publish in this order: `@lightpath-dev/protocol`, `daemon`, `mcp`, `browser`, then `cli`. `core` stays at 0.1.2 and `node-agent` at 0.1.0: no file under them changed since `v0.1.4`.

### Added

- `"profile": true` in `lightpath.config.json` keeps the browser's cookies and sign-ins between `lightpath dev` runs, in a per-project folder in your user cache, outside the project. Off by default; use a test account. The folder stays with the browser that made it, a held lock gets the commands that clear it, and `lightpath profile clear` deletes it (D-158).
- Lightpath + Playwright MCP: `"cdpPort"` opens Chrome's debugging port on 127.0.0.1 (off by default), Playwright MCP attaches with `--cdp-endpoint`, and every click it makes in Lightpath's page is traced. With the port on, clicks are traced from the mouse release, so `pointerdown` and `mousedown` handlers are not in click traces. While `lightpath dev` runs with the port on, any program on your computer can drive that browser; `lightpath dev` says so when the port opens. `init --with-playwright` adds the Playwright MCP entry and `cdpPort`; `doctor` checks that the port is Lightpath's (D-161).
- `server.json` for the Official MCP Registry, as `io.github.Unknown-333/lightpath` (D-162).

### Changed

- When a click's trace closes at `maxSettleMs` (or `run_action`'s `timeoutMs`) with requests still running, the answer names up to 5 of them (method and path, no query, redacted) and says lines marked "not run" may only be not run yet (D-159).
- Agent texts: the AGENTS.md block, the server instructions and the `run_action` description make `run_action` the first call when the user says "I click X and Y happens", one call per step through X, and say not to use Lightpath for type errors, CSS or layout, or build errors (D-160).

### Benchmark

- Step 5 retest of the D-160 wording ([results](bench/agent-suite-v2/results/2026-12-24-step5.md)): 3 bugs (v01, v04, v08), 3 runs per bug per arm, 18 runs, 0 void, 17.76 of 20 test credits, under a rule the owner approved before any run.
- The D-160 wording made the agent call `run_action` first in 9 of 9 runs, up from 4 of 9.
- It did not get any agent past sign-in, in 0 of 9 runs, as in Step 4.
- The extra calls cost steps: `with` took 11.78 steps on average, against 10.56 `without` and 9.4 in Step 4's `with`.
- Fixed: `with` 3 of 9, `without` 4 of 9 (Step 4's `with`: 6 of 9). With 3 runs per bug this is a count, not a finding.
- The result is descriptive only. Limits: one model (`claude-sonnet-5.5`), one agent (kiro-cli), Windows only, and v01's fix is public, so the model may have seen it.
- Step 4 ([results](bench/agent-suite-v2/results/2026-11-05-step4.md)), 72 runs on 0.1.2: wins minus losses over the 10 headline bugs 0 (1 win, 1 loss, 8 no difference), no measured gain from Lightpath on that suite.

### Docs

- README top: Glama badge, Blog link, pitch line and star line. A root `Dockerfile`, `.dockerignore` and `glama.json` let Glama build the published `@lightpath-dev/cli` (0.1.5 from this release) and check that `lightpath mcp` answers `initialize` and `tools/list` over stdio, with no Chrome and no app.
- README: a 29-second promo film (16:9, 1:1, 9:16 and GIF in `docs/media/promo/`), drawn in code around real runs. `pnpm promo:capture` records the runs and `pnpm promo:build` renders it ([how it is made](brand/promo/README.md)).

## [0.1.4] - 2026-11-05

### Packages

Only `@lightpath-dev/cli` gets 0.1.4 (D-107, D-148). `browser` stays at 0.1.3, `protocol`, `core`, `daemon` and `mcp` at 0.1.2, `node-agent` at 0.1.0.

### Fixed

- Windows, cold npm cache: `lightpath doctor` stopped npx's first install of the pinned CLI after 20 s, and npx could then never start that version again (npm `ENOENT` on `_npx\<hash>\package.json`). `init` and `doctor` now let that install run to its end: `init` installs the pinned version right after it writes the config, and `doctor` installs it offline before its 20 s check. If npx is still installing after 180 s, they say so and leave it running. If the folder is already broken, they name it and print the command that removes it (D-157).

### CI

- The shop end-to-end test passes a release boundary only when the collector said a press read went over the 20 ms budget, and prints that notice (D-157).

## [0.1.3] - 2026-11-05

### Packages

Only packages whose published files changed get 0.1.3 (D-107, D-148). Publish in this order: `@lightpath-dev/browser`, then `@lightpath-dev/cli`. `protocol`, `core`, `daemon` and `mcp` stay at 0.1.2, `node-agent` at 0.1.0.

### Fixed

- `run_action` on a page that loaded before its backend listened: the page's data requests failed (connection refused, or a 5xx from the dev server's proxy), it showed no rows, and `run_action` answered `not_found`. Now, when the target is missing and the page's own requests failed as it loaded, `run_action` waits 1 s, reloads the page once and tries again. If the requests fail again, the `not_found` answer names them and says the backend may still be starting (D-156). Seen on Windows in CI with `examples/invoices`.
- `lightpath init` edits only its own entry in an existing `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json` or Kiro config, as text, and accepts comments and trailing commas (D-151).
- Paths in `lightpath.config.json` take `\` or `/` on every OS, and a single `\` that breaks the JSON gets a fix (D-152).

### Added

- `lightpath init --agent other`: for any MCP client. Writes `lightpath.config.json` and the `AGENTS.md` block, writes no client config, and prints the server entry for this OS (D-155).
- README: "Any MCP client", "One-click install" (VS Code), "Troubleshooting" and "Uninstall" sections. Site: an "Other" tab, and "Add to Cursor" and "Install in VS Code" buttons (D-155).

### CI

- The first-run job tests a pull request's own packages, packed and installed in the app, and a push to main tests `@lightpath-dev/cli@latest` (it tested 0.1.1 before) (D-156).

## [0.1.2] - 2026-11-04

- Fix: resolve false-positive line attribution in un-taken else-if/switch branches and post-throw statements.
- Decisions: D-149 (the line rule), D-153 (lines after a call that threw are "unknown"), D-154 (which packages move to 0.1.2).

## [0.1.1] - 2026-11-04

Six fixes from the steps audit of the 2026-11-03 benchmark ([where the extra steps went](https://github.com/Unknown-333/Lightpath/pull/59)), the code that ran on request (`includeCode`), a security fix: `get_trace` showed secrets written in your source code, and the new logo. Needs Node.js 22.12 or newer, as before.

Whether these changes help an agent fix bugs, or fix them with fewer steps or credits, is not measured yet. The next benchmark tests it, under a rule set before any run. The sizes below are characters of tool output, measured without a model.

### Packages

Only packages whose published files changed get 0.1.1 (D-107, D-148). `npx @lightpath-dev/cli@0.1.1` installs browser and mcp 0.1.1 with the four 0.1.0 packages.

| Package                                                   | Version     | Why                                                                                                  |
| --------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| `@lightpath-dev/mcp`                                      | 0.1.1       | Fixes 2 to 6, `includeCode`, the redaction fix                                                       |
| `@lightpath-dev/browser`                                  | 0.1.1       | Fix 1 (sign-in pages) and the `press` key of fix 2                                                   |
| `@lightpath-dev/cli`                                      | 0.1.1       | The `lightpath init` block's fix-check line (fix 6), the npm page README with the logo, the new deps |
| `@lightpath-dev/protocol`, `core`, `node-agent`, `daemon` | stay 0.1.0  | Their tarballs are byte for byte the same as 0.1.0's                                                 |
| VS Code extension `lightpath-dev.lightpath-vscode`        | stays 0.0.1 | Not republished (D-137). Its icon changed in the repo only; the Marketplace copy keeps the old look  |
| `lightpath-agent` (PyPI)                                  | stays 0.0.1 | Nothing in `agents/python` changed                                                                   |

### Security

- **Fixed: `get_trace` returned secrets written in your source code.** In 0.1.0, `get_trace` with a `file` or `function` showed source lines exactly as written. A hard-coded API key, token or password in a traced file went to the agent as is (D-123 redacted runtime text only). In 0.1.1 every piece of source code a tool returns is redacted, in `get_trace` slices and in the `includeCode` section, whether `includeCode` is set or not. Bearer tokens, JWT-like strings, well-known key formats (Stripe, AWS, GitHub, Slack, Google), PEM private keys, secret query values, and string literals named with a secret word (`apiKey = "…"`) become `[redacted]`. Values that `run_action` filled are hidden in the code as well (D-145, D-146). If you used 0.1.0's `get_trace` on code with hard-coded secrets, treat those secrets as seen by your agent and its model provider.

### Changed

- Fix 1: a `run_action` miss on a page with a password field says the page is a sign-in form and gives a ready `run_action` call built from its own fields, with `<placeholder>` values (D-139).
- Fix 2: `run_action`'s schema is shorter. Kiro's `tool_load` text for it goes from 2,409 to 2,091 characters. The daemon checks the bounds the schema no longer repeats. `press: "Enter" | "Space"` replaces `action: "press"` plus `key`. This breaks calls that use the old keys: they now click instead of pressing (D-140).
- Fix 3: a trace with 3 or more backend requests shows each backend file that ran in 3 or more of them once, with request counts, instead of under every request. On a tududi Login trace (13 requests) that is 14,810 → 11,441 characters, with the same files left out (D-141).
- Fix 5: `find_code_for_action` with nothing recorded answers with the `run_action` call that records it, such as `run_action {"target":"Set in progress"}` (D-143).
- The `@lightpath-dev/cli` npm page shows the new logo and the tududi demo GIF.

### Added

- Fix 4: `run_action` takes `times` (1 to 5). It does the same action that many times and returns one trace with the counts added up. Pressing "Add to cart" twice on the shop goes from 2 calls and 888 characters to 1 call and 633 (D-142).
- Fix 6: `run_action` takes `compareTo` (a trace id, or `"last"` for the newest earlier trace of the same action). The answer adds the function-level diff, so checking a fix is one call. The server instructions and the `lightpath init` block now point to it instead of `diff_traces` (D-144).
- `run_action` and `get_trace` take `includeCode` (opt-in, off by default). With `includeCode: true`, the trace answer ends with the code of the lines that ran: each file's executed lines with their numbers, not-run lines folded as `// not run: lines A-B`, most-used files first, inside the same 16,000-character cap. A last line names what was left out and the `get_trace` call for it. With it, the shop's Checkout answer goes from 1,114 to 6,619 characters, and `examples/invoices`' "Mark as paid" from 1,549 to 10,900. Without it, answers are the same as before (D-145, D-146).
- `get_trace` and `diff_traces` check trace ids, and `get_trace` its `page`, in the tool instead of the schema, and `run_action`'s `timeoutMs` has no description. That keeps `tools/list` under 4,000 characters with `includeCode` (3,990, D-146).
- The Lightpath logo (a path mark in indigo and pink, built in code as SVG) in the README, on the npm page and on the site. Sources and the build are in `brand/logo/`.

### Tests

- A new CI end-to-end test, `scripts/e2e-invoices-fix.mjs`, plants the demo bug in `examples/invoices`, fixes it, and checks that one `run_action` call with `compareTo: "last"` shows `getSummary` running its summing lines again (D-144).
- `scripts/e2e-invoices.mjs` checks that a default answer has no code, and that `get_trace` with `includeCode: true` returns it (D-146).

## [0.1.0] - 2026-11-04

Your coding agent can now run the loop itself: click something in your app, get the code that ran, look closer, fix, and check the fix. All 7 npm packages move to 0.1.0, because every one of them ships changed files (D-133). The VS Code extension stays at 0.0.1, which still reads 0.1.0 traces (D-137). Needs Node.js 22.12 or newer, as before.

### Benchmark

Lightpath did not raise the fix rate, and runs with it cost more. Kiro CLI 2.37.0 with `claude-sonnet-5.5` fixed seeded bugs in two suites, with and without Lightpath, scored by rules committed before any run ([full write-up](bench/agent-suite/results/2026-11-03-full-benchmark.md)):

| Set                     | Fixed without | Fixed with                     | Steps per run, without → with | Credits per run, without → with |
| ----------------------- | ------------- | ------------------------------ | ----------------------------- | ------------------------------- |
| Shop, 7 visible bugs    | 21 of 21      | 20 of 21 (21 without the flaw) | 5.00 → 7.10                   | 0.317 → 0.493                   |
| tududi, 3 visible bugs  | 15 of 15      | 15 of 15                       | 9.87 → 13.47                  | 0.980 → 1.329                   |
| Shop, 3 held-out bugs   | 9 of 9        | 9 of 9                         | 5.67 → 6.56                   | 0.339 → 0.434                   |
| tududi, 2 held-out bugs | 9 of 10       | 6 of 10 (7 without the flaw)   | 12.50 → 13.44                 | 1.116 → 1.333                   |
- "The flaw": the scoring's void check wrongly flagged 5 runs on paths inside the trial. By the rules as written, 2 of them count as not fixed. The rules weren't changed after results came in; both numbers are given.
- With Lightpath, the agent called it by itself in 31 of 53 valid runs (D-134).
- tududi has only 3 visible bugs, and all 5 of its fixes are public on GitHub, so the model may have seen them in training. One held-out bug, h01, accounts for the tududi held-out drop.
- One agent and one model were run. Token counts are estimates (D-111).

### Added

- **`run_action`**: a new MCP tool. The agent names a button or link (`button "Checkout"`, visible text, or `css=…`), and Lightpath clicks it, or presses Enter or Space, in the browser it opened. The answer is that action's trace, frontend and backend, in one call. It can fill form fields first; the values it types never show up in any output. It runs on 127.0.0.1 with the daemon's token, through a new `POST /v1/action` endpoint, and opens no debug port (D-113, D-114, D-115, D-127, [ADR 0007](docs/adr/0007-run-action.md)).
- **Compact output by default**: every tool answer is at most 16,000 characters, about 4,000 tokens (D-109). A trace now reads as a list of functions, grouped by what ran before the request, on the server, and after the response, each with its line range, call count and the lines that didn't run (D-116, D-128). When a trace is too big, whole files are left out, least-used first, and the last line says how to see them.
- **A deeper look on request**: `get_trace` with a `file` or a `function` shows the lines that ran, with the ones that didn't run folded and marked, in pages (D-117).
- **Fix checking**: `diff_traces` compares two traces by function, not line number, so a fix that moves lines still compares: which functions and branches ran in only one, changed call counts, changed request status, errors that appeared or went away (D-118).
- **`lightpath init --agent <claude-code|cursor|vscode|kiro>`**: one command per agent writes its MCP config and a short `AGENTS.md` block that says when to use Lightpath. `lightpath doctor` checks what init wrote. CI tests all four on Windows, macOS and Linux with no agent installed (D-120).
- **Errors in traces**: thrown errors, `console.error`, failed requests (status 400 and up, or network errors) and a Node server's crash show in the trace of the action they belong to, as counts plus the first message (D-121, D-132).
- **Auto-start**: with `"autoStart": true` in `lightpath.config.json` (`lightpath init` writes it), `lightpath mcp` starts `lightpath dev` by itself the first time a tool needs it, and stops it when the agent closes. Every answer from that first call says the command it ran (D-122).
- **`run_request`**: a new MCP tool for API-only backends. The agent sends one HTTP request to the app on localhost and gets the backend code it ran, with no browser. It sends only to `localhost`, `127.0.0.1` or `[::1]`, follows no redirect and uses no proxy (D-125).
- The MCP server tells agents what Lightpath is for, in its `instructions`, and its six tool descriptions start with what each tool does (D-119, D-129).
- `mcpName` in `@lightpath-dev/cli`'s `package.json`, for the Official MCP Registry.

### Security

- **Secrets hidden** in everything a tool returns: query values and `key=value` pairs whose name holds `token`, `key`, `secret`, `pass`, `auth`, `session` or `sig`, `Bearer` tokens, and JWT-like strings become `[redacted]`. Request and response bodies and headers are never collected. Your source code, shown by `get_trace`, isn't changed (D-123).

### Fixed

- `lightpath dev --url <url>` opened the page before the dev server was listening, and nothing retried, so no browser opened. It now waits until the URL answers, up to 60 s (D-126).
- The VS Code editor test failed now and then at its Replay check on a Windows desktop. It now checks the tab in front instead of an editor event that VS Code doesn't always send. Test only (D-131).

### Changed

- Wire protocol, still version 1 (every addition is optional): `POST /v1/action`, the `problem` ingest message, `beforeRequest` on browser deltas, and `phases`, `functions`, `problems` on traces ([docs/PROTOCOL.md](docs/PROTOCOL.md)).
- Config: a new key, `autoStart` (D-122).
- The browser reads coverage once more per action, as its first request leaves the page: 27.99 / 38.82 ms p50 / p99 on Actual Budget, measured on a busy machine ([bench/README.md](bench/README.md), D-128).

## [0.0.2] - 2026-10-30

A fix for the browser collector. Only the npm packages whose published files changed get 0.0.2: `@lightpath-dev/browser` and `@lightpath-dev/cli` (D-107). `npx @lightpath-dev/cli@0.0.2` installs browser 0.0.2 with the 0.0.1 packages below.

### Fixed

- On a busy page, the coverage read right after `load` could take longer than the 20 ms press budget and move the click boundary to the mouse release before the first click. Then `pointerdown` and `mousedown` code was left out of every click's trace (Actual Budget: 1 run in 3). Now only a read at a pointer press moves the boundary (D-105).
- The D-085 require-hook test failed when run from a color terminal, because the child process printed `true` in color. It now ignores color codes. Test only; no package changed.

### Docs

- `@lightpath-dev/cli` has a README for its npm page.
- [bench/README.md](bench/README.md): the press pause on Actual Budget after D-105 is 15.00 / 17.73 ms p50 / p99, most of it Chrome reading coverage, and it stays as it is (D-106).

### Stays at 0.0.1

`@lightpath-dev/protocol`, `@lightpath-dev/core`, `@lightpath-dev/node-agent`, `@lightpath-dev/daemon`, `@lightpath-dev/mcp`, and the VS Code extension `lightpath-dev.lightpath-vscode`: nothing they ship changed (D-107).

## [0.0.1] - 2026-10-30

The first release. On npm as the 7 `@lightpath-dev/*` packages (install with `npx @lightpath-dev/cli`), on the VS Code Marketplace as `lightpath-dev.lightpath-vscode`, and on PyPI as `lightpath-agent` (uploaded 2026-10-28). Tagged `v0.0.1`. Click something in your app and see every line of frontend and backend code it ran, in the terminal, in VS Code, and for your coding agent over MCP. It covers milestones M1 to M5 of the [roadmap](docs/ROADMAP.md).

Needs Node.js 22.12 or newer (D-099) and Chrome or Edge (D-031). The VS Code extension needs VS Code 1.101 or newer (D-071). The Python agent needs Python 3.12 or newer.

### Packages

| Package                          | What it is                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `@lightpath-dev/cli`             | The `lightpath` command: `dev`, `doctor`, `mcp`                                                         |
| `@lightpath-dev/node-agent`      | In-process Node agent, loaded with `--require` through `NODE_OPTIONS`                                   |
| `@lightpath-dev/browser`         | Opens Chrome or Edge, marks each click, reads frontend coverage                                         |
| `@lightpath-dev/daemon`          | Joins frontend and backend coverage into one trace per action, on localhost only                        |
| `@lightpath-dev/core`            | Turns V8 coverage ranges into source lines through source maps                                          |
| `@lightpath-dev/mcp`             | MCP server for coding agents                                                                            |
| `@lightpath-dev/protocol`        | Wire protocol version 1 ([docs/PROTOCOL.md](docs/PROTOCOL.md))                                          |
| `lightpath-dev.lightpath-vscode` | VS Code extension                                                                                       |
| `lightpath-agent` (PyPI)         | Python agent with WSGI and ASGI middleware (0.0.1 was published on 2026-10-28 to claim the name, D-065) |

### Added

- `lightpath dev -- <your dev command>` runs your app with the Node agent preloaded (D-015, D-085), finds the app URL in the command's output (D-042), opens the browser, and prints each click and request with its files and lines.
- Coverage comes from V8 precise coverage deltas read at action boundaries, never on a timer (D-004 to D-006). Lines are mapped through inline and external source maps (D-010, D-076), including tsx's Windows paths (D-068, D-084) and webpack dev builds (D-087). Only workspace files are shown (D-012).
- A click starts at the press, or at the release on pages where reading coverage takes longer than 20 ms (D-024, D-082). Enter and Space are actions too (D-079). A full-page navigation stays in the action that caused it (D-080, D-091). A click ends after 300 ms without requests, at most 5 s (D-028).
- Requests the page makes are tagged with the trace id, same origin and any loopback port (D-029, D-086), and the backend's lines join the click's trace. Service workers are blocked in the browser Lightpath opens (D-089).
- Backend requests are bracketed with `diagnostics_channel` (D-016). Tested with Express, Fastify 5 and NestJS 12, run by type stripping, `tsx`, `tsx watch` and `tsc` output (D-073, D-077). Tool processes (Vite, webpack, nodemon, concurrently) are skipped (D-018, D-088).
- Files touched only by timers or polling are marked background and toned down (D-083).
- Clicks are labelled by the nearest control, and by a `data-testid` only outside any control (D-090, D-098).
- `lightpath doctor` checks Node, the browser, the agent file, the config file and the daemon.
- `lightpath.config.json` with a JSON Schema, checked strictly; flags win over the file (D-094). `ignore` globs leave files out of traces (D-095).
- `lightpath mcp` with `find_code_for_action`, `list_traces`, `get_trace` and `diff_traces` (D-096). Setup for Claude Code, Cursor, VS Code and Kiro is in the README.
- VS Code extension: heat decorations in 8 levels by hit count, `× N` gutter counts, the Actions view, Replay, Clear Highlights, Keep Highlights, and Pause or Resume Live Highlighting. It activates when `.lightpath/daemon.json` exists (D-039, D-040, D-093).
- Benchmarks in [bench/README.md](bench/README.md): 4 to 6 ms per backend request on the examples; a click pause under 12 ms p99 up to 3,000 React components; on Actual Budget (about 35,000 page functions) 15.9 / 19.8 ms p50 / p99 (D-078, D-081, D-097).

### Fixed during the 0.0.1 install test

- Frontend files showed as `no-source` after any full page reload (a first `lightpath dev` reloads once when Vite optimizes its dependencies). The browser collector now announces each script id, not only each new hash (D-101).
- `lightpath doctor` in a subfolder said the daemon was not running while `lightpath mcp` in the same folder found it. Both now look in the parents too (D-102).

### Known limits

See [Known limits](README.md#known-limits) in the README. In short: Chromium-based browsers only; overlapping requests in one process are marked, not separated; Web Workers, WebSocket messages, Next.js server components and worker threads aren't traced yet; bundled backends (esbuild, webpack) are untested; on very large pages the click starts at the mouse release, so `pointerdown` handlers are left out.
