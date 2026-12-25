# ADR 0009: Next.js server code is traced by the same in-process agent; build output counts only through a map, and what can't be mapped is named

- Status: accepted for the server side (built on `feat/nextjs`); browser side open (P2)
- Date: 2026-12-25
- Decisions: D-173 (the agent inside `next dev`), D-174 (`[unmapped source]`), D-175 (one bad map costs one script). Design: [docs/design/nextjs.md](../design/nextjs.md).

## Context

`next dev` runs the user's route handlers, server actions, Pages API routes and server components inside Node, but not as the user's files. Measured on Next.js 16.5.3, Node 24.13, Windows, with a scratch app:

- `next dev` is a CLI process that forks `next/dist/server/lib/start-server.js`. Every request kind ran in the child. Both load the agent through the inherited `NODE_OPTIONS` (ADR 0002), also from a path with a space and next to a user `--inspect` (Next moves the child's inspector to the next port).
- With `--webpack`, user modules run as eval'd scripts named `webpack-internal:///(rsc)/./app/...`, `(action-browser)`, `(ssr)` and `(api-node)`, each with an inline map whose source is the absolute path of the user's file. Next's own code runs from `.next/dev/server/**` files with no map, up to 9.7 MB each.
- With Turbopack (the default), user code is in small `file://` chunks under `.next/dev/server/chunks/` with external index maps (`sources: []` and `sections`, sources as `file://` URLs). Next's runtime chunks have the same maps, pointing into `node_modules`.
- Pages API routes re-run the same module code as a new script on later requests.

## Options

| Option                                                                      | Pros                                                                | Cons                                                                                  |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Same agent; `.next/` files count only through a map to the user's files** | No Next.js plugin, no config; works for webpack and Turbopack alike | The agent reads each `.next` chunk's map once, to check where it points               |
| A Next.js plugin (`next.config` wrapper) that adds instrumentation          | Could name routes and actions                                       | A setup step and a file change in the user's app; tied to Next's internal APIs        |
| Treat `.next/` like any workspace file                                      | No new code                                                         | Shows Next's generated code as the user's files: wrong files, and 9.7 MB sources sent |

## Decision

The agent stays as it is and learns three rules (D-173): skip `next dev`'s CLI process; send a `.next/` script only when its map names a workspace file outside `.next/` and `node_modules`, and otherwise leave it out like `node_modules`; read index maps section by section. A script whose lines can't be put on the user's files is never shown as code. The agent names it with `unmapped` and sends no source, the daemon keeps it on the trace, and the answer prints `[unmapped source] <path> (<reason>)` (D-174).

## Consequences

- With `--webpack`, route handlers and Pages API routes show their own lines and not-run lines (scratch app, both checked by hand against the code).
- With Turbopack, core reads the index maps (`FlattenMap`, D-176) and the same requests show the same lines as webpack mode. A chunk whose map can't be read is named `[unmapped source] ... (no-source-map)` (D-175), never shown as code.
- Middleware and `runtime = 'edge'` routes run in the same Node process under `next dev` 16.5.3 and are traced like any route (measured, D-179). A request that loads a module for the first time states it with a `limit (cold)` line (D-179).
- A Next major that changes its process layout or `.next` paths needs a new measurement; `next` is pinned to 16.5.3 in the tests.
