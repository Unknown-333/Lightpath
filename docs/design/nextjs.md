# Design: Next.js support

Status: **Draft**. Written 2026-12-24 for work item it_e576e477 (N1, integrator). Nothing is built or measured yet; every claim about Next.js below is an open question until a test answers it. Decisions are reserved as D-173 to D-179 in [decisions.md](../../decisions.md); the server-side decision gets its own ADR (0009).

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

| #   | Question                                                                                                                                                                                                                                                                                       | Why it matters                                                                                                                               | Answered by          |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| 1   | Does `NODE_OPTIONS=--require=<register.js>` reach every Node process `next dev` starts (the CLI, the router server, render workers, any `jest-worker` children)? Which one runs user code?                                                                                                     | [ADR 0002](../adr/0002-node-agent-in-process.md): the agent loads only through inherited `NODE_OPTIONS`. Next.js may rewrite or strip it.      | P1, D-173            |
| 2   | Which process runs route handlers, server actions and API routes in `next dev`, and is it the same one per request? Does the node-agent's `argv` skip list (`packages/node-agent/src/config.ts`) need a Next.js entry so only that process is instrumented?                                   | A wrong process gives an empty or doubled server trace.                                                                                      | P1, D-173            |
| 3   | How are requests bracketed? Do `http.server.request.start` / `response.finish` fire around the handler in the process that runs it, or does Next.js proxy to an internal server so the outer request closes early? Does the `x-lightpath-trace` header ([ADR 0004](../adr/0004-request-correlation.md)) survive to that process? | The click trace joins server lines by that header; a lost header falls back to `matchedBy: 'time'`.                                           | P1, D-174            |
| 4   | Server actions are a `POST` to the page URL with a `Next-Action` header. Does the click's request to the dev server origin get the trace header, and does the trace name the action?                                                                                                        | Server actions are the common Next.js write path.                                                                                            | P1, D-174            |
| 5   | Source maps of `.next/server/**` output in dev: are they emitted (inline or `.map`), and do their `sources` resolve to the user's files (`webpack://`, `file://`, relative)? What does the shared runtime chunk map to?                                                                       | Server lines must land on `app/**/*.ts`, not on `.next/server/...`.                                                                          | P1, D-175 (after R8, D-172) |
| 6   | Client chunk source maps under `next dev` (webpack): which `devtool` does Next.js set in dev, and does it map to the user's `.tsx`?                                                                                                                                                           | The README says webpack needs `eval-cheap-module-source-map`; Next.js picks its own `devtool`.                                                | P2                   |
| 7   | Client chunk source maps under `next dev --turbopack`: does Chrome coverage of Turbopack chunks map back through their source maps (sections maps, `turbopack://` sources)? If not, the answer is `[unmapped source]` plus a stated limit.                                                     | Turbopack is the default in newer Next.js versions.                                                                                           | P2                   |
| 8   | What can't be traced, and how does the trace say it? Candidates: Edge runtime (route handlers or middleware with `runtime = 'edge'` run outside Node, so the node-agent can't see them), RSC rendering (server components render during navigation, not inside a click's request window), middleware, Turbopack if question 7 says no. | The owner's rule: limits are stated inside the trace output, never left silent.                                                               | P1, P2, integrator   |
| 9   | Does Fast Refresh (HMR) or the dev overlay add requests or chunks during a click that look like user code?                                                                                                                                                                                    | They must be dropped as tooling, like Vite's HMR glue ([docs/ARCHITECTURE.md](../ARCHITECTURE.md)).                                           | P2, P3               |
| 10  | Does the first request to a route (on-demand compile in `next dev`) take longer than `maxSettleMs` (5,000 ms)?                                                                                                                                                                                | A cold compile could close the trace before the handler runs.                                                                                | P3                   |

## Cross-checks

- Server lines: compare the trace's covered lines for each fixture with `NODE_V8_COVERAGE` output of the same process, mapped through the same source maps (the method `pnpm accuracy` already uses).
- Browser lines: compare with Chrome's own coverage of the same click.
- Every fixture in `scripts/accuracy/fixtures/nextjs` has exact, hand-written expected marks (ran, not run, `xN` counts) or an exact `[unmapped source]` answer. No fixture's expected output is copied from Lightpath's own output.

## Lines of work

| Line       | Branch                 | Scope                                                                                                                                                             |
| ---------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1         | `feat/nextjs-server`   | node-agent inside `next dev`: questions 1 to 5 and the server half of 8; ADR 0009; D-173 to D-175                                                                  |
| P2         | `feat/nextjs-browser`  | Next.js client chunks and source maps under webpack dev and Turbopack dev: questions 6, 7, 9 and the browser half of 8                                            |
| P3         | `feat/nextjs-tests`    | accuracy fixtures in `scripts/accuracy/fixtures/nextjs`, an `examples/nextjs` app (ports 7800 to 7899) with a planted early-return bug, `scripts/e2e-nextjs.mjs` |
| Integrator | `feat/nextjs`          | merges P1 to P3; `init` and `doctor` Next.js detection; limits text; `docs/nextjs.md`; D-176 to D-179; its own CI job                                              |

A tester who wrote none of the code reviews the merged branch last.

## Out of scope

- Python and WebSocket tracing.
- Benchmark runs.
- Any change to the tool descriptions unless a test needs it (`tools/list` is at 3,960 of 4,000 characters).
- Production builds (`next build && next start`). Only `next dev` is in this item.

## Files other items own

| File or folder                                    | Owner           | Rule here                                                       |
| ------------------------------------------------- | --------------- | --------------------------------------------------------------- |
| `packages/browser/src/target.ts`                  | S1              | Don't edit                                                      |
| `bench/`                                          | S2              | Don't edit                                                      |
| `packages/cli/src/main.ts`, `package.json` `files` | S3              | A small entry in `main.ts` only, after S3 merges                |
| `packages/core` source-map code                   | R8 (D-172)      | Merge R8 first, then build on it                                |
| `README.md`, `CHANGELOG.md`                       | release item    | README text goes in the PR body, not the file                   |
| `.github/workflows/ci.yml`                        | R8, S3          | A separate job; merge `origin/main` before landing              |
