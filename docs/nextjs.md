# Lightpath with Next.js

Lightpath traces a Next.js app under `next dev`: the browser lines a click ran, and the server lines of the requests it sent (route handlers, server actions, Pages API routes, middleware and `runtime = 'edge'` routes), mapped to your own `.ts` and `.tsx` files, with the lines that did not run. Tested with Next.js 16.5.3 and Node 22.12 or newer, under Turbopack (`next dev`, the default in Next 16) and webpack (`next dev --webpack`).

## Set up

```sh
npx @lightpath-dev/cli init --agent <agent>
npx @lightpath-dev/cli doctor
```

`init` finds a Next.js app by `next` in `package.json` plus a `next.config.*` file or a script that runs `next dev`. It writes your `dev` script as the command Lightpath runs, and keeps the block Next writes into `AGENTS.md`. When `next.config.*` sets `basePath`, it also writes `"url"` with that path (for `basePath: '/docs'` and `next dev -p 7844`: `http://localhost:7844/docs`), because `next dev` prints the bare origin, which is a 404 page.

`doctor` checks the Next.js version, the dev command, `NODE_OPTIONS` and the `basePath` URL, and prints the command that fixes each problem ([D-178](../decisions.md)). `doctor` is a Node program too, so a `NODE_OPTIONS` that stops Node stops `doctor` before it can say so: `--inspect-brk` waits for a debugger, and a `--require` of a missing file ends it with `MODULE_NOT_FOUND`. Clear it first, then run `doctor` again:

```sh
# PowerShell
Remove-Item Env:NODE_OPTIONS
# cmd
set NODE_OPTIONS=
# macOS and Linux
unset NODE_OPTIONS
```

Then start your app through Lightpath as usual:

```sh
npx @lightpath-dev/cli dev -- npm run dev
```

## What a trace shows

Server lines come from `next dev`'s server process. Next's own build output in `.next/` is never shown as your code: a `.next` file counts only through its source map back to your files ([D-173](../decisions.md)). In the browser, Turbopack's external source maps are read from your app's own origin ([D-176](../decisions.md)), and Next's webpack layers such as `(rsc)` are removed from paths while route groups like `app/(shop)/` stay ([D-177](../decisions.md)).

A file that ran but can't be mapped to your files is named, not shown as code:

```text
[unmapped source] .next/dev/server/chunks/<chunk>.js (no-source-map)
```

The reason is one of `no-source-map`, `map-over-cap` (a map over 3 MiB on the server or 8 MiB in the browser), `map-sources-outside-roots` or `generated` ([D-174](../decisions.md)).

## Limits

These lines appear in a trace when they apply ([D-179](../decisions.md)).

A request that compiles a route or loads a module for the first time runs that module's top level (imports, constants, function declarations) inside the request, so those lines count as run. Under `next dev --webpack` this happens on every request, because webpack's dev server runs a route's modules again each time. The trace names the files:

```text
limit (cold): GET /api/cold loaded app/api/cold/route.ts, lib/cold.ts while it ran; their top-level lines (imports, constants, declarations) count as run in this trace
```

Lightpath holds a click's first request while it reads the page's coverage, usually under 10 ms. When the hold is 50 ms or more, the click's other requests may have run without it, so they may not be marked overlapped:

```text
limit (overlap): GET /api/slow was held 560 ms while Lightpath read the page's coverage; the click's other requests may not have run at the same time as they would without Lightpath
```

A line after a call that threw, when nothing in the function caught the error (a route handler answering 500), is shown as `unknown`: V8 keeps no count after the call, so it can't say whether that line ran. The thrower is found by name through any number of files; a `.catch()` or `.then(ok, failed)` on the call counts as caught.

That works for your own `throw` statements. These throws are not followed, so the lines after the call can still show as run:

- an error from the runtime or a library in a call that isn't awaited, such as `JSON.parse` on bad text or reading a property of `null`;
- a `throw` inside a callback or other unnamed function, such as `items.forEach((x) => check(x))`;
- a function called under another name, such as one passed in as an argument.

An awaited call that rejects is exact: the lines after it show as not run.

A request with no trace header that ends while a traced one runs (`next dev`'s HMR files when a route compiles) leaves its lines in the traced request, which is then marked `overlapped with another request`.

Also:

- Only `next dev`. `next build && next start` is not covered.
- A source map on another origin (a CDN `assetPrefix`) is not fetched, so that chunk shows as unmapped.
- Next.js versions outside 16.5.x were not run under Lightpath; `doctor` warns and names the tested version.
