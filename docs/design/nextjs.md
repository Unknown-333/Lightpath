# Design: Next.js support

Status: **Draft**. Written 2026-12-24; the server line moved to the integrator after the plan review for work item it_e576e477 (N1, integrator). Nothing is built or measured yet; every claim about Next.js below is an open question until a test answers it. Decisions are reserved as D-173 to D-179 in [decisions.md](../../decisions.md); the server-side decision gets its own ADR (0009).

Today the README's "Limits" section says "Not traced yet: ... Next.js server components". This note plans how a Next.js app gets the same trace a Vite + Node app gets now, and what stays out.

## Outcome

`lightpath dev -- next dev` on a Next.js app. `run_action` on a button returns one trace with:

- the browser lines that ran (client components, event handlers), mapped to the user's own `.tsx`/`.ts` files;
- the server lines that ran for the requests that click sent: route handlers (`app/**/route.ts`), server actions (`'use server'`) and API routes (`pages/api/**`), mapped the same way;
- the lines in those files that did not run, marked "not run".

A file Lightpath can't map prints `[unmapped source]`, never a line range it made up. What can't be traced (Edge runtime, RSC rendering, Turbopack if it stays unsupported) is said inside the trace output and in `docs/nextjs.md`, the same way the "overlapped" and settle-timeout limits are today.

## The rule for unmappable code

Same rule as [scripts/accuracy/README.md](../../scripts/accuracy/README.md) (`tsc-no-map`, `webpack-eval`): if a generated file has no usable source map, or a position maps outside the workspace roots, the answer names the generated file with `[unmapped source]` and shows no lines for it. Lines are never moved onto another path or another line. A Next.js fixture that passes only with lines Lightpath made up is a failing fixture.

## Open questions

Each question gets a test before it gets code. The answer, with how it was measured, goes into the decision that closes it.

| #   | Question                                                                                                                                                                                                                                                                                                                               | Why it matters                                                                                                                            | Answered by                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| 1   | Does `NODE_OPTIONS=--require=<register.js>` reach every Node process `next dev` starts (the CLI, the router server, render workers, any `jest-worker` children)? Which one runs user code?                                                                                                                                             | [ADR 0002](../adr/0002-node-agent-in-process.md): the agent loads only through inherited `NODE_OPTIONS`. Next.js may rewrite or strip it. | P1, D-173                   |
| 2   | Which process runs route handlers, server actions and API routes in `next dev`, and is it the same one per request? Does the node-agent's `argv` skip list (`packages/node-agent/src/config.ts`) need a Next.js entry so only that process is instrumented?                                                                            | A wrong process gives an empty or doubled server trace.                                                                                   | P1, D-173                   |
| 3   | How are requests bracketed? Do `http.server.request.start` / `response.finish` fire around the handler in the process that runs it, or does Next.js proxy to an internal server so the outer request closes early? Does the `x-lightpath-trace` header ([ADR 0004](../adr/0004-request-correlation.md)) survive to that process?       | The click trace joins server lines by that header; a lost header falls back to `matchedBy: 'time'`.                                       | P1, D-174                   |
| 4   | Server actions are a `POST` to the page URL with a `Next-Action` header. Does the click's request to the dev server origin get the trace header, and does the trace name the action?                                                                                                                                                   | Server actions are the common Next.js write path.                                                                                         | P1, D-174                   |
| 5   | Source maps of `.next/server/**` output in dev: are they emitted (inline or `.map`), and do their `sources` resolve to the user's files (`webpack://`, `file://`, relative)? What does the shared runtime chunk map to?                                                                                                                | Server lines must land on `app/**/*.ts`, not on `.next/server/...`.                                                                       | P1, D-175 (after R8, D-172) |
| 6   | Client chunk source maps under `next dev` (webpack): which `devtool` does Next.js set in dev, and does it map to the user's `.tsx`?                                                                                                                                                                                                    | The README says webpack needs `eval-cheap-module-source-map`; Next.js picks its own `devtool`.                                            | P2                          |
| 7   | Client chunk source maps under `next dev --turbopack`: does Chrome coverage of Turbopack chunks map back through their source maps (sections maps, `turbopack://` sources)? If not, the answer is `[unmapped source]` plus a stated limit.                                                                                             | Turbopack is the default in newer Next.js versions.                                                                                       | P2                          |
| 8   | What can't be traced, and how does the trace say it? Candidates: Edge runtime (route handlers or middleware with `runtime = 'edge'` run outside Node, so the node-agent can't see them), RSC rendering (server components render during navigation, not inside a click's request window), middleware, Turbopack if question 7 says no. | The owner's rule: limits are stated inside the trace output, never left silent.                                                           | P1, P2, integrator          |
| 9   | Does Fast Refresh (HMR) or the dev overlay add requests or chunks during a click that look like user code?                                                                                                                                                                                                                             | They must be dropped as tooling, like Vite's HMR glue ([docs/ARCHITECTURE.md](../ARCHITECTURE.md)).                                       | P2, P3                      |
| 10  | Does the first request to a route (on-demand compile in `next dev`) take longer than `maxSettleMs` (5,000 ms)?                                                                                                                                                                                                                         | A cold compile could close the trace before the handler runs.                                                                             | P3                          |

## Pins

- Next.js 16.5.3, exact. In Next 16, `next dev` uses Turbopack by default; `next dev --webpack` uses webpack. Both are in scope, and each is reported on its own.
- Node 22.12 or newer, the node-agent's floor ([ADR 0002](../adr/0002-node-agent-in-process.md)).
- Measurements come from a throwaway scratch app outside the repo. The only committed app is `examples/nextjs` (P3), on ports 7800 to 7899.

## Known gaps

A read-only plan review (item it_53f7f809, on main 341cdb6) read the code against this plan. It ran no `next dev`. Its Next.js claims are from Next's source as the reviewer knew it, so each one is checked by a measured run on the pinned version before code depends on it. Its findings, in short:

### High

| #   | Gap                                                                                                                                                                                                                                                                                                     | Owner, fix                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | The node-agent sends only scripts whose URL starts with `file://` (`#inWorkspace` in `packages/node-agent/src/agent.ts`). Next's webpack dev server runs user modules as eval'd scripts named `webpack-internal:///(rsc)/./app/...`, so the server half of a trace would be empty.                      | Server line (integrator): accept an eval'd script when its inline map's sources are inside the roots. D-173, with a test.                                                        |
| H2  | `webpackModulePath` in `packages/core/src/resolve.ts` keeps Next's layer prefix: `(rsc)/./app/actions.ts` becomes `<root>/(rsc)/app/actions.ts`, a file that doesn't exist. Stripping every `(name)` segment is wrong too, because route groups like `app/(shop)/page.tsx` are real folders.            | P2 owns `resolve.ts`: strip only Next's known layer names (`(rsc)`, `(ssr)`, `(action-browser)`, `(app-pages-browser)` and the like), with a unit case for a real route group.   |
| H3  | Turbopack writes index maps (`sections`, no top-level `sources`) with `turbopack://` sources. `sourcemap-file.ts` (node-agent) rejects maps without `sources`; `newTraceMap` in `packages/core/src/sourcemap.ts` uses `TraceMap`, which doesn't take sections; `resolve.ts` has no `turbopack://` case. | node-agent `sourcemap-file.ts`: server line. Core `sourcemap.ts` and `resolve.ts`: P2. Until both land, `.next/` files and `turbopack://` sources print `[unmapped source]`.     |
| H4  | The browser collector (`packages/browser/src/collector.ts`) passes on only `data:` source maps; it doesn't fetch external ones. Turbopack client chunks use external `.js.map` URLs, so their lines would be unmapped.                                                                                  | P2: fetch maps from the page's own origin only, with a size cap. The URL is untrusted input. D-176.                                                                              |
| H5  | `MAX_MAP_BYTES` (3 MB, tied to the daemon's request body cap) may be below the size of real Next maps.                                                                                                                                                                                                  | Server line measures map sizes. A map over the cap prints `[unmapped source]` with the reason, never generated code. Raising the cap is a protocol change with its own decision. |
| H6  | The server and browser lines need a running Next app before P3's app exists, and the plan pinned no Next version.                                                                                                                                                                                       | Each line measures on its own scratch app outside the repo; P3 owns the only committed app. Next 16.5.3 is pinned (above).                                                       |

### Medium

| #   | Gap                                                                                                                                                                                                                                                                                  | Fix                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | `next dev` is a parent CLI that forks the process that serves requests. If the parent also loads the agent, it starts coverage and says hello for nothing.                                                                                                                           | Measure which process runs each kind of handler; add Next's CLI to `DEFAULT_SKIP` in `packages/node-agent/src/config.ts`.                    |
| M2  | Next rewrites `NODE_OPTIONS` before it forks (it strips `--inspect` and adds flags). The `--require` that `packages/cli/src/env.ts` adds might not survive.                                                                                                                          | Test on Windows with a path that has a space, and with a user `--inspect`; check the child's `LIGHTPATH_DEBUG` line.                         |
| M3  | Middleware and `runtime = 'edge'` routes run in an Edge sandbox through `vm`; their scripts aren't files, and `resolve.ts` drops them.                                                                                                                                               | State it in the trace ("middleware.ts (Edge runtime) not traced"); one accuracy case for the stated limit.                                   |
| M4  | "RSC rendering" is too broad a limit. Server components render in the same Node process, inside the request window, so they may be covered. The likely gaps are streamed Suspense chunks that finish after the response ends, and work after the response (`after()`, revalidation). | P3 writes a server component case and a Suspense case. The limits text names only what fails.                                                |
| M5  | Precise coverage covers every function V8 compiled in the process, which includes the bundler and Next itself. A route's first request compiles it inside the click's window.                                                                                                        | Record coverage `take` ms; the e2e test opens each route once before the measured click.                                                     |
| M6  | Next sends extra requests around a click: RSC prefetches (`?_rsc=`), HMR, stack-frame lookups, and a refresh after a server action. Coverage is per process, so untagged work in the window mixes in.                                                                                | An overlap case (a server action and a prefetch at once); the limits text names it, like the existing "overlapped" limit.                    |
| M7  | `packages/cli/src/detect.ts` finds the dev server's URL; nothing in `init` or `doctor` detects a framework. Next.js detection is new code.                                                                                                                                           | Detect `next` in `package.json` plus a `next.config.*`. No new CLI flags (`main.ts` is S3's). Fix commands are exact (`next dev --webpack`). |
| M8  | `scripts/accuracy/run.mjs` has only fixed `node` and `web` variants. A Next side must start `next dev` twice (Turbopack, webpack).                                                                                                                                                   | P3 adds `scripts/accuracy/lib/next.mjs` without changing existing variants. Failing Turbopack cases go into `KNOWN` with a reason.           |
| M9  | `NODE_V8_COVERAGE` writes eval'd webpack modules under their `webpack-internal://` URLs with no maps applied.                                                                                                                                                                        | The cross-check compares generated ranges per script, not only final lines.                                                                  |

### Low

- L1. Next listens on 3000 by default. Every app here passes `-p` (scratch: 7820 to 7829; `examples/nextjs`: 7800 to 7899).
- L2. `.next/` is inside the workspace root. Treat it as generated, so it never shows as a user file.
- L3. Docs don't call Turbopack supported until its accuracy cases pass. README and CHANGELOG wait for the release item.
- L4. Limits text goes in the trace output (`packages/mcp`), not tool descriptions (3,960 of 4,000 chars). Check a Next trace against the 16,000-char cap.
- L5. Decision numbers are fixed up front: D-173 to D-175 server line, D-176 and D-177 from P2's notes, D-178 and D-179 integrator (init/doctor, limits text).
- L6. CI for Next.js is a separate workflow, `.github/workflows/nextjs.yml`, because others edit `ci.yml`.

### Missing from the first plan

- A measure-first step: dump script URLs, `sourceMapURL` values and map shapes (webpack and Turbopack, server and client) before any mapping code.
- Pages Router `pages/api/*` and App Router `app/api/*/route.ts` are different code paths; both get cases.
- `[unmapped source]` also covers a source that resolves to a missing file.

## Measured so far (Turbopack, one scratch run, Windows, Node 24.13, next 16.5.3)

- Two processes load the agent: the parent CLI (`next/dist/bin/next dev`) and the forked child (`next/dist/server/lib/start-server.js`). Server actions (`POST /`), the App Router route handler (`GET /api/total`) and the Pages API route (`GET /api/legacy`) all ran in the child, with the trace header intact. The parent sent only a hello. Add the parent to `DEFAULT_SKIP`.
- The `--require` from `packages/cli/src/env.ts` reached the child, also from a path with a space and next to a user `--inspect` (Next moved the child's inspector to the next port).
- `--webpack`: user modules run as eval'd `webpack-internal:///(rsc)/./app/...`, `(action-browser)`, `(ssr)` and `(api-node)` scripts with inline maps whose sources are absolute paths. Since D-172 and D-173 the route handler and the Pages API route show exact lines and not-run lines through `run_request`. Next's own `.next/dev/server/**` files have no map (one is 9.7 MB) and are left out (D-173).
- Turbopack after D-173 to D-177: the route handler and the Pages API route show the same lines as webpack mode (core reads index maps since D-176).
- Turbopack server code runs as `file://` chunks under `.next/dev/server/chunks/` with external index maps (the agent sends them as `data:` URLs) (`sections`, 1 to 137 sections). The largest inline map was about 2.1 MB as a data URL (a Next `node_modules` chunk). User code sits in small `[root-of-the-server]__*.js` and `_*._.js` chunks.
- Coverage `take`: 14 to 67 ms per request in the child.
- The sections' `sources` are `file://` URLs of the user's files (no `turbopack:///[project]/` on 16.5.3).

## Cross-checks

- Server lines: compare the trace's covered lines for each fixture with `NODE_V8_COVERAGE` output of the same process, mapped through the same source maps (the method `pnpm accuracy` already uses).
- Browser lines: compare with Chrome's own coverage of the same click.
- Every fixture in `scripts/accuracy/fixtures/nextjs` has exact, hand-written expected marks (ran, not run, `xN` counts) or an exact `[unmapped source]` answer. No fixture's expected output is copied from Lightpath's own output.

## Lines of work

| Line                                     | Branch                | Scope                                                                                                                                                            |
| ---------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1 (server line, done by the integrator) | `feat/nextjs`         | node-agent inside `next dev`: questions 1 to 5 and the server half of 8; ADR 0009; D-173 to D-175                                                                |
| P2                                       | `feat/nextjs-browser` | Next.js client chunks and source maps under webpack dev and Turbopack dev: questions 6, 7, 9 and the browser half of 8                                           |
| P3                                       | `feat/nextjs-tests`   | accuracy fixtures in `scripts/accuracy/fixtures/nextjs`, an `examples/nextjs` app (ports 7800 to 7899) with a planted early-return bug, `scripts/e2e-nextjs.mjs` |
| Integrator                               | `feat/nextjs`         | merges P1 to P3; `init` and `doctor` Next.js detection; limits text; `docs/nextjs.md`; D-176 to D-179; its own CI job                                            |

A tester who wrote none of the code reviews the merged branch last.

## Out of scope

- Python and WebSocket tracing.
- Benchmark runs.
- Any change to the tool descriptions unless a test needs it (`tools/list` is at 3,960 of 4,000 characters).
- Production builds (`next build && next start`). Only `next dev` is in this item.

## Files other items own

| File or folder                                     | Owner        | Rule here                                          |
| -------------------------------------------------- | ------------ | -------------------------------------------------- |
| `packages/browser/src/target.ts`                   | S1           | Don't edit                                         |
| `bench/`                                           | S2           | Don't edit                                         |
| `packages/cli/src/main.ts`, `package.json` `files` | S3           | A small entry in `main.ts` only, after S3 merges   |
| `packages/core` source-map code                    | R8 (D-172)   | Merge R8 first, then build on it                   |
| `README.md`, `CHANGELOG.md`                        | release item | README text goes in the PR body, not the file      |
| `.github/workflows/ci.yml`                         | R8, S3       | A separate job; merge `origin/main` before landing |
