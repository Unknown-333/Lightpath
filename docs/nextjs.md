# Lightpath with Next.js

Lightpath traces a Next.js app under `next dev`: the browser lines a click ran, and the server lines of the requests it sent (route handlers, server actions and Pages API routes), mapped to your own `.ts` and `.tsx` files, with the lines that did not run. Tested with Next.js 16.5.3 and Node 22.12 or newer, under Turbopack (`next dev`, the default in Next 16) and webpack (`next dev --webpack`).

## Set up

```sh
npx @lightpath-dev/cli init --agent <agent>
npx @lightpath-dev/cli doctor
```

`init` finds a Next.js app by `next` in `package.json` plus a `next.config.*` file or a script that runs `next dev`. It writes your `dev` script as the command Lightpath runs, and keeps the block Next writes into `AGENTS.md`. `doctor` checks the Next.js version, the dev command, `NODE_OPTIONS` and Edge runtime files, and prints the command that fixes each problem ([D-178](../decisions.md)).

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

Every trace with a request `next dev` served says this in one line ([D-179](../decisions.md)):

```text
limit (edge): code on the Edge runtime (middleware, runtime = 'edge' route handlers) is not in the trace
```

Middleware and `runtime = 'edge'` routes run in Next's Edge sandbox, where the Node agent can't see them. `doctor` lists those files.

Lightpath holds a click's first request while it reads the page's coverage. When that takes 50 ms or more (seen on Turbopack pages while another request of the same click was running), the trace says so, because the requests may then not run at the same time as they would without Lightpath, and are not marked overlapped:

```text
limit (overlap): GET /api/slow was held 560 ms while Lightpath read the page's coverage; the click's other requests may not have run at the same time as they would without Lightpath
```


Also:

- Only `next dev`. `next build && next start` is not covered.
- A source map on another origin (a CDN `assetPrefix`) is not fetched, so that chunk shows as unmapped.
- Next.js versions outside 16.5.x were not run under Lightpath; `doctor` warns and names the tested version.
