# Next.js browser side: notes (P2, WIP)

Status: measuring. No code changed yet. Scratch app: next@16.5.3, react 19.3.1, `next dev -p 7810` (Turbopack), Windows, outside the repo.

## Measured (Turbopack, App Router, one click on a client component)

- User code chunk `/_next/static/chunks/_1atjfh4i154zl._.js` has an EXTERNAL relative map (`_1atjfh4i154zl._.js.map`), same origin, 200, `application/json`, 23.7 KB.
- The map is an index (sectioned) map: `version: 3`, `sources: []`, 4 `sections`, no nested sections. Needs AnyMap/FlattenMap, not `new TraceMap`.
- Its `sources` are absolute `file:///C:/.../app/components/Counter.tsx`, `file:///.../lib/price.ts`, plus `node_modules` files. Not `turbopack:///[project]` in 16.5.3.
- Turbopack runtime sources: `turbopack:///[turbopack]/...` (must be internal).
- Some chunks have no map at all (`_1anvha4rlo79g._.js`, chunk-list glue).
- next-devtools chunk sources are `webpack://next/./src/next-devtools/...` (Next internals; must not land on user files).
- React adds `about://React/Server/<.next/dev/server/... path>?N` scripts with sourceMapURL `http://<origin>/__nextjs_source-map?filename=...`. These are server stack-frame stubs. Their maps must NOT be fetched or used: they would put server-file lines into the browser trace.

## Risk found

Today the collector drops every non-data: map. A Next chunk with no map resolves by URL; when the dev origin is registered as a dev server, `/_next/static/chunks/x.js` becomes the workspace path `_next/static/chunks/x.js` (a file that does not exist). It must be dropped instead (`[unmapped source]`).

## Left to do

1. `packages/browser/src/external-maps.ts`: same-origin fetch (script http(s), map same origin as script and page), size cap 3 MB like node-agent, version 3 check, sources made absolute against the map URL, returned as a data: URL (protocol only carries data:). Skip `about://`, `/__nextjs_source-map`. Unit tests. Small hook in collector.ts `#pushSources`.
2. `sourcemap.ts`: AnyMap for sectioned maps; test with a sectioned fixture.
3. `resolve.ts`: strip Next layer prefixes (list from Next 16.5.3 source) in `webpack-internal:///(app-pages-browser)/./app/page.tsx`, keep route groups `app/(shop)/`; `turbopack:///[project]/` → root; `[turbopack]` and `about://React/` → internal; drop `/_next/` URLs with no map.
4. Measure `next dev --webpack` the same way (port 7811).
5. Nearby inputs: route groups, `src/app`, pages router, basePath, CSS-only chunks, chunk with no map, map over the cap.
6. Decisions D-176, D-177 here. Note for integrator: the literal `[unmapped source]` string is not emitted anywhere in packages/ on main 341cdb6; the answer says `not shown: N <reason>`.
