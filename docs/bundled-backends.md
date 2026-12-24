# Bundled Node backends (esbuild, webpack)

Many projects build the server into one file before running it. Lightpath reads that file's source
map and shows the lines of your TypeScript files, not of the bundle. `pnpm e2e:api` checks this on
Linux, macOS and Windows with the Fastify app in `examples/backends`, bundled with every dependency
inside:

- `examples/backends/esbuild.config.mjs`: esbuild, one ESM file, `sourcemap: true` (an external `.map`).
- `examples/backends/webpack.config.mjs`: webpack 5 with Babel's TypeScript preset, `devtool: 'source-map'`.

Each bundled run must light exactly the lines the type-stripped run (`node fastify/server.ts`) lights,
in `fastify/server.ts` and `shared/checkout.ts`, and no `dist/` file may show up in the trace.

## What you need

- A source map. esbuild: `sourcemap: true` or `'inline'`. webpack: any `devtool` except `eval` or `false`.
- Run the bundle with plain `node` under `lightpath dev -- node dist/server.js`. `--enable-source-maps`
  is not needed (Lightpath reads the map itself) and does no harm.
- The `.map` file inside the workspace folder, at most 3 MB.

## Inputs tested

Measured on Windows (Node 24.13) on 2026-12-24 with the order request of `scripts/e2e-api.mjs`. "CI"
means the case runs in `pnpm e2e:api` on all three systems.

| Input                                                                | Result                                                                                      | CI  |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --- |
| esbuild, external `.map`                                             | same lines as type stripping                                                                 | yes |
| esbuild, minified, inline map, no `sourcesContent`, `--enable-source-maps` | same lines                                                                              | yes |
| esbuild, inline map (alone)                                          | same lines                                                                                  | no  |
| esbuild, `sourcesContent: false` (alone)                             | same lines                                                                                  | no  |
| esbuild, `packages: 'external'` (only your files bundled)            | same lines                                                                                  | no  |
| webpack, `devtool: 'source-map'`                                     | same lines                                                                                  | yes |
| webpack, run from a parent folder (the repo root)                    | same lines, under `examples/backends/...` (was wrong before D-172, see below)               | yes |
| webpack, `inline-source-map`                                         | same lines                                                                                  | no  |
| webpack, `nosources-source-map`                                      | same lines                                                                                  | no  |
| webpack, `eval-source-map`                                           | same lines                                                                                  | no  |
| webpack, `cheap-module-source-map`                                   | one line differs: see "Cheap maps"                                                          | no  |
| webpack, `eval-cheap-module-source-map`                              | the same one line differs; the rest match (was "no workspace code ran" before D-172)        | yes |
| webpack, `eval` (webpack's default for `mode: 'development'`)        | no lines: the modules have no map, so they are hidden as `no-source-map` (D-087)             | no  |
| webpack, `mode: 'production'` (minified by Terser, `source-map`)     | code lines match; the brace-only line `});` that closes the handler is not shown             | no  |

## Fixed by D-172

- webpack writes each source as `webpack://<name>/./fastify/server.ts`, relative to its `context`
  folder, and the map doesn't say which folder that is. Lightpath used to read it from the folder
  `lightpath dev` runs in. Run from a parent folder, as in a monorepo, the trace named
  `fastify/server.ts`, a file that doesn't exist. The Node agent now looks for the file from the map's
  folder up to the workspace root and uses the nearest one that exists. If none has it, the source is
  left as it was.
- With webpack's `eval` devtools, each module runs as its own script named `webpack://...`. The Node
  agent sent only `file:` scripts, so those were hidden as `no-source` and the trace said "no
  workspace code ran". It now sends them (never a `node_modules` module), so their inline maps are used.
  It looks for their files from the folder of the script Node was started with.

## Limits

- **Cheap maps** (`cheap-*`, `eval-cheap-*`) have one mapping per line, at column 0, so each line
  takes the count of its first code. In `app.post('/api/orders', async (request, reply) => {`, the
  first code (`app.post`) ran at start-up and the handler's start ran in the request: the line shows as
  not run. Use `source-map` or `eval-source-map` for exact lines.
- **No map** (webpack `eval`, or `devtool: false`): webpack modules are hidden as `no-source-map`.
  Lightpath never lights a bundle's lines by guessing where they came from.
- **Maps over 3 MB** (read from the code, not run) are not read (`MAX_MAP_BYTES` in `packages/node-agent/src/sourcemap-file.ts`),
  and neither are maps outside the workspace folder. The bundle then shows as its own generated file,
  such as `dist/server.js`. The example's maps are 1.8 MB (webpack) and 2.3 MB (esbuild) with every
  dependency inside; a larger app can pass 3 MB. Keep dependencies out of the bundle
  (`packages: 'external'` in esbuild, `externals` in webpack) to make the map smaller.
- **Minified builds** can leave a line that holds only braces, like `});`, without a mapping of its own,
  so it is not shown. Lines with code are not affected.
