# Next.js browser side (P2): notes and decisions

Line of work P2 of [nextjs.md](nextjs.md) (on the integrator's branch): Next.js client chunks and source maps under `next dev` (Turbopack, Next 16's default) and `next dev --webpack`. Branch `feat/nextjs-browser`. The integrator copies D-176 and D-177 into `decisions.md`.

## What was measured

Scratch app outside the repo: `next@16.5.3`, `react@19.3.1`, Windows 11, Chrome. Files:

- `app/components/Counter.tsx` (`'use client'`, `onAdd` with an early return, `onReset`), `lib/price.ts` (`applyDiscount` with an `n > 10` branch), `app/page.tsx` (a server component that renders `Counter`).
- `app/(shop)/cart/page.tsx` (route group, client page), `pages/legacy.tsx` (Pages Router), `app/layout.tsx` importing `app/globals.css`.
- The same files under `src/` (`src/app`, `src/lib`) in a second copy; `basePath: '/docs'` through `next.config.mjs`.

| Question                 | Turbopack (`next dev`)                                                                                                              | webpack (`next dev --webpack`)                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Script URL of user code  | `http://<origin>/_next/static/chunks/<name>._.js` (one chunk holds several modules)                                                 | `webpack-internal:///(app-pages-browser)/./app/components/Counter.tsx` (one script per module, `eval-source-map`) |
| `sourceMapURL`           | external, relative: `<name>._.js.map`, same origin, `application/json`                                                              | inline `data:` URL                                                                                                |
| Map shape                | index map: `version: 3`, `sources: []`, `sections` (4 for the Counter chunk, up to 104 for Next's client chunk), no nested sections | plain map                                                                                                         |
| `sources` of user files  | `file:///C:/.../app/components/Counter.tsx` (absolute file URLs; no `turbopack:///[project]/` seen in 16.5.3)                       | `C:\...\app\components\Counter.tsx` (Windows absolute path; already handled by sourcemap.ts)                      |
| Next/Turbopack internals | `turbopack:///[turbopack]/...` sources; next-devtools sources `webpack://next/./src/next-devtools/...`                              | `webpack-internal://nextjs/webpack.js`; `webpack-internal:///(app-pages-browser)/./node_modules/...`              |
| Scripts with no map      | chunk-list glue (`_1anvha4rlo79g._.js`), the HMR client stub                                                                        | `_next/static/chunks/app/page.js`, `main-app.js` (entry wrappers, no user code)                                   |
| Server stand-ins         | `about://React/Server/<.next/dev/server/... path>?N`, `sourceMapURL` `http://<origin>/__nextjs_source-map?filename=...`             | `about://React/Server/webpack-internal:///(rsc)/./app/page.tsx?N`, same endpoint                                  |

Fixtures: `packages/core/test/fixtures/nextjs-{turbopack,webpack}{,-group,-pages}.json`, captured with `packages/core/scripts/capture-nextjs.mjs` (one click, the delta between two precise-coverage takes, as the collector does). The app root is masked to x's of the same length, so V8 offsets still line up.

## D-176: the browser collector fetches external source maps from the app's own origin

Turbopack serves every client chunk with an external `.js.map`; the collector sent only `data:` maps, so every Turbopack chunk reached the daemon with no map. `packages/browser/src/external-maps.ts` fetches a script's map when:

- the script and the map are `http:`/`https:`, the map is on the script's origin, and that origin is the app's (`CollectorOptions.url`); the URL comes from the page, so it is untrusted;
- it is not Next's `/__nextjs_source-map` endpoint (that maps server files; its scripts are `about://React/Server/...` stand-ins, never browser code);
- no redirects (`redirect: 'error'`), a 5 s time limit, at most 8 MiB, read as a stream and stopped at the cap; it must be a version 3 map or index map. Sections that point at another URL are not followed. The cap is above the Node agent's 3 MiB because the collector hands maps to the daemon in the same process, and Next 16.5.3's own dev-tools chunk has a 3.04 MiB map: under 3 MiB, that chunk showed as one `no-source-map` drop in a Pages Router click (measured, gone at 8 MiB). The largest maps measured: 3.04 MiB (next-devtools), 1.78 MiB (react-dom client), 1.27 MiB (Next client); flattening and walking the largest takes about 56 ms.

`sources` are made absolute against the map URL and `sourceRoot` (Windows paths are left for sourcemap.ts). The map goes to the daemon as a `data:` URL, so the daemon still never fetches or reads anything an agent names. Fetches start at `Debugger.scriptParsed`, keyed by script hash, URL and map URL, so a click's delta does not wait and an edited file gets its new map. A map over the cap sets `ScriptInfo.unmapped: 'map-over-cap'` (D-174, docs/PROTOCOL.md); the daemon names the script and shows none of its code. Core flattens index maps with `FlattenMap` (`new TraceMap` throws "TraceMap passed sectioned source map" on a Turbopack map, checked on the fixture).

## D-177: Next.js paths, and code that is not the user's file is never shown as theirs

- `webpackModulePath` removes Next 16.5.3's webpack layer before the module path. The list is `WEBPACK_LAYERS_NAMES` in `next/dist/lib/constants.js`: `shared`, `rsc`, `ssr`, `action-browser`, `api-node`, `api-edge`, `middleware`, `instrument`, `edge-asset`, `app-pages-browser`, `pages-dir-browser`, `pages-dir-edge`, `pages-dir-node`. Only these are removed, so a route group such as `app/(shop)/` stays in the path. `webpack://next/...` and `webpack-internal://nextjs/...` (Next's own prebuilt bundles and runtime) are internal; before this, `webpack://next/./src/next-devtools/...css` resolved to `<root>/src/next-devtools/...`, a file the user does not have.
- `turbopack:///[project]/<path>` resolves against the same base as webpack paths (the dev server root, else the first workspace root); any other `turbopack://` source (`[turbopack]`, `[next]`) is internal. `about:` URLs are internal.
- Next.js build output is never a user file: `/_next/` URLs (with any `basePath`) and paths under `.next/` are dropped as `no-source-map` when they have no usable map, and still map through their map when they have one.
- `ResolveContext.exists` (set by `lightpath dev`, a `statSync(...).isFile()` check): a resolved path that is not a file on disk is dropped as `no-source-map`. A source map naming a moved or missing file, or a page route resolving to `<root>/cart`, gives no lines instead of lines under a path that does not exist.
- `ScriptResult.unmapped: { path, reason }[]` lists code inside the roots that ran but has no lines: `generated` (`.next/`, `/_next/`), `no-source-map` (a webpack module without a map, a missing file), `map-over-cap`, `map-sources-outside-roots` (the map's files are all outside the roots). Internals, `node_modules`, ignored files, URLs outside the roots and a page's own inline scripts (URL is the route) are never listed. The integrator prints them as `[unmapped source] <path> (<reason>)` (D-174).

## Nearby inputs and what was tested

| Input                                                           | Turbopack                             | webpack                      | How                                                   |
| --------------------------------------------------------------- | ------------------------------------- | ---------------------------- | ----------------------------------------------------- |
| App Router client component + imported `lib/` file              | pass                                  | pass                         | fixture test (hand-checked lines) + live `run_action` |
| Route group `app/(shop)/cart/page.tsx`                          | pass                                  | pass                         | fixture test + live                                   |
| Pages Router `pages/legacy.tsx`                                 | pass                                  | pass                         | fixture test + live                                   |
| `src/app`, `src/lib`                                            | pass                                  | pass                         | live only (second scratch copy)                       |
| `basePath: '/docs'`                                             | pass                                  | not run                      | live; unit test for `/docs/_next/` URLs               |
| CSS (`globals.css`)                                             | no script, nothing shown              | no script, nothing shown     | live (CSS arrives as `<link>`, no coverage)           |
| Chunk with no map                                               | `generated`, no lines                 | entry wrappers: no user code | unit test on the real chunk with its map removed      |
| Map over the cap                                                | `map-over-cap`, no lines              | n/a (inline maps)            | unit tests (header and streamed body)                 |
| Map whose files are outside the roots                           | `map-sources-outside-roots`, no lines | outside, no lines            | unit test on the real chunk with other roots          |
| Missing source file (`exists` false)                            | `no-source-map`, no lines             | same                         | fixture test                                          |
| `about://React/Server/...` stand-ins                            | internal, map never fetched           | internal                     | unit tests                                            |
| Next's own sources (`webpack://next/`, `nextjs`, `[turbopack]`) | internal                              | internal                     | unit tests                                            |

Live checks used Lightpath's own daemon and browser collector (`run_action` on the button) against the scratch app, ports 7810-7814. Same lines under both bundlers for every case, for example `app/components/Counter.tsx` lines 5-9, 13-14, 18-22, 25 ran and 10-12, 15-17 did not (the early return and `onReset`).

## What can't be mapped (for the limits text)

- A Turbopack chunk whose `.js.map` is over 8 MiB: `[unmapped source] _next/static/chunks/<chunk> (map-over-cap)`. Measured chunks: user code 24 KB, Next's largest 3.04 MiB.
- A map on another origin (a CDN `assetPrefix`) is not fetched; its chunk shows as generated.
- Sections of an index map that point at another URL (`url` instead of `map`) are not followed; Turbopack 16.5.3 does not write them.
- Server components and the `about://React/Server/...` stand-ins are not browser code and are not shown in the browser half.
- `turbopack:///[project]/` paths resolve against the dev server root; in a monorepo where Turbopack's project root is above the app, those paths can point at the wrong folder and are then dropped by the `exists` check rather than shown. 16.5.3 wrote `file:///` sources, so this was not seen.
- If the dev server serves a new chunk under the same URL after the script was parsed, the map fetched at parse time may be newer than the script; the hash in the cache key covers edits seen as new scripts, not that race.

## For the integrator

- The Node agent's own copy of the webpack rule (`webpackModule` in `packages/node-agent/src/sourcemap-file.ts`, D-172) does not remove Next's layers or treat `webpack://next/` as internal. Server-side `webpack://_N_E/./app/...` or `(rsc)/` sources need the same rule there (P1/integrator owns that file).
- Integrated: the over-cap case uses `ScriptInfo.unmapped` (D-174), the one path for it on both sides; `sourceMapProblem` and `mapProblem` were dropped at merge. The daemon prints `result.unmapped`.
- `lightpath dev` sets `exists` (packages/cli/src/dev.ts); `startDaemon` takes it as `DaemonOptions.exists`.
