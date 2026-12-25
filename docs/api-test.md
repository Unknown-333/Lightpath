# Lightpath in Node API tests

`@lightpath-dev/api-test` runs your API under Lightpath's Node agent while your API tests run. Each test gets the trace of the requests it sent: the route and status, the server files that ran, and inside each function the lines that ran (with `×N` counts) and the lines that did not. It works with `node --test` and Vitest. Decision: D-180 in [decisions.md](../decisions.md).

**This mode sends requests one at a time, so your suite is slower.** V8 counts lines per process, not per request, so two requests in flight at once can't be told apart (Lightpath marks such a trace `overlapped`). The client queues every request it sends in the test process, and after each response it waits for that request's trace (usually 50 to 100 ms, at most 1.5 s when no trace comes). Turn it off with `LIGHTPATH_API_TEST=0` when you only want pass or fail.

The package is new and not on npm yet.

## Set it up

1. Install it as a dev dependency:

   ```sh
   npm install -D @lightpath-dev/api-test
   ```

2. Start the app with `startApp` in your test file, and send requests through `app.for(t)`:

   ```ts
   // orders.test.ts, run with: node --test --test-concurrency=1
   import assert from 'node:assert/strict';
   import { after, before, test } from 'node:test';
   import { startApp, type TracedApp } from '@lightpath-dev/api-test';

   let app: TracedApp;
   before(async () => {
     app = await startApp({
       command: [process.execPath, 'server.ts'], // your app's start command
       url: 'http://127.0.0.1:3001',             // startApp waits until this answers
       traceDir: 'test-traces',                  // optional: one .txt per test
     });
   });
   after(() => app.stop());

   test('POST /api/orders answers 201', async (t) => {
     const api = app.for(t);
     const res = await api.post('/api/orders', { json: { lines: [{ sku: 'lamp', qty: 2 }] } });
     assert.equal(res.status, 201);
   });
   ```

   Vitest is the same, with the test context in place of `t`:

   ```ts
   test('POST /api/orders answers 201', async (ctx) => {
     const res = await app.for(ctx).post('/api/orders', { json: order });
     expect(res.status).toBe(201);
   });
   ```

3. Run your tests as usual. Always call `app.stop()` in `after` or `afterAll`: it stops the app and Lightpath, and a test process with the app still running doesn't exit.

## What a test shows

`node --test` prints each request's trace under its test, failing or not:

```text
✔ POST /api/orders answers 201 (15.4ms)
ℹ Trace t_fa2i5t24qisb: POST /api/orders
request: POST /api/orders → 201 (node, 4 ms)

POST /api/orders → 201 [node, 4 ms]
  fastify/server.ts
    (anonymous) 12-18 ×1 not run: 15-16
  shared/checkout.ts
    checkout 18-32 ×1 not run: 20-21, 26-27
```

This is the text `get_trace` gives a coding agent, with the same redaction and the same 16,000-character cap.

- **node:test**: one diagnostic per request (`t.diagnostic`). The `spec` reporter (the default in a terminal) prints it as above; the `tap` reporter prints it as one `#` line with `\n` for each line break.
- **Vitest**: one annotation per request (`ctx.annotate(text, 'lightpath')`), shown with `--reporter=verbose` and by reporters that show annotations. `ctx.task.meta.lightpath` holds the requests (method, path, status, trace id, `overlapped`, server files) for a custom reporter.
- **`traceDir`**: each test's text goes to `<traceDir>/<test name>.txt`, rewritten after each request, so a test that fails later still has its file. Vitest's test names start with the file path. A test that sends no request writes no file.
- **In code**: `api.requests` (each request and its trace), `api.traces` and `api.text()`.

## The client

`app.for(t)` returns a client for one test. `t` is node:test's test context, Vitest's test context, a name, or nothing.

- `api.fetch(path, init)`: `fetch`, with `path` resolved against `url`. It returns a normal `Response`.
- `api.get`, `api.post`, `api.put`, `api.patch` and `api.delete`, with the same options plus `json`: the body, sent as JSON with `content-type: application/json`.
- Redirects are not followed unless you pass `redirect: 'follow'`, as in supertest, so one request is one trace.
- The client reads the whole response body before it waits for the trace, then gives you a new `Response` with the same status, headers and body. `res.url` and `res.redirected` are not kept.

`supertest(app)` runs the app inside the test process, and Lightpath traces only an app started under its agent, so use `startApp` and this client instead. Requests that don't go through the client run as before, with no trace and no queue.

## Options

`startApp(options)`:

| Option           | Default            | What it does                                                                               |
| ---------------- | ------------------ | ------------------------------------------------------------------------------------------ |
| `command`        | (required)         | The app's command and arguments. On Windows it runs in a shell, so `npm` works.            |
| `url`            | (required)         | The app's base URL. `startApp` waits until anything answers there.                         |
| `cwd`            | the working folder | Where the command runs.                                                                    |
| `env`            |                    | Added to the app's environment.                                                            |
| `roots`          | `cwd`              | Folders whose files traces show.                                                           |
| `ignore`         |                    | Globs for files to leave out, as `ignore` in `lightpath.config.json`.                      |
| `traceDir`       |                    | Write each test's text to this folder.                                                     |
| `trace`          | `true`             | `false` starts the app without Lightpath.                                                  |
| `startTimeoutMs` | 30,000             | How long to wait for `url`. On a timeout or an early exit it throws with the app's output. |
| `traceWaitMs`    | 1,500              | How long to wait for a request's trace after its response.                                 |

`startApp` runs its own Lightpath daemon inside the test process on a free port and writes no `.lightpath/daemon.json`, so a `lightpath dev` in the same folder isn't touched, and coding agents don't see these traces.

`connectApp({ url })` instead uses a `lightpath dev` that already runs your app (`lightpath dev --no-browser -- npm start`). It finds `.lightpath/daemon.json` from the working folder upward (or from `from`). It takes `traceDir`, `trace` and `traceWaitMs` too.

## When Lightpath isn't there

Tests pass or fail the same with or without Lightpath.

- `LIGHTPATH_API_TEST=0` or `trace: false`: the app starts without the agent, and requests go out with no trace header and no queue. Nothing is printed.
- The daemon can't start (for example Node older than 22.12), or `connectApp` finds no running `lightpath dev`: requests go straight to the app, and each test that sends one gets one note, such as `Not traced by Lightpath: no lightpath dev runs in /app or a folder above it.`
- A request gets no trace (the process isn't under the agent, or it took longer than `traceWaitMs`): its text says `no trace` and why.

## Limits

- **One request at a time per test process.** Test files that run in parallel, in separate processes, against one app can still overlap. Such a trace gets a `note:` line that says so. Run test files one at a time: `node --test --test-concurrency=1`, or `vitest --no-file-parallelism`. Two files that each `startApp` the same app on a fixed port also clash on that port; one at a time fixes both.
- **Timers and other work in the app.** A timer the app made before the request that fires during it adds its lines to that request's trace. The trace then says `other async work ran during this request (N timer callbacks); its lines may be in this trace` (D-167).
- **Node only.** The app must be a Node process under the agent, as with `lightpath dev`: the same rules for tsx, ts-node, bundled servers and skipped tool processes apply. Python and other servers are not traced by this package.
- **WebSockets** and other traffic that isn't an HTTP request and response are not traced.
- **Retries** (Vitest `retry`): each attempt calls `app.for(ctx)` again, and the `traceDir` file holds the last attempt. Annotations of every attempt stay on the test.

## Try it in this repo

```sh
pnpm install
pnpm e2e:api-test
```

It runs [`examples/backends/api-test`](../examples/backends/api-test): node:test suites against the Express and Fastify apps, a Vitest suite against Express, and the node:test suites again with `LIGHTPATH_API_TEST=0`. The apps listen on port 3001.
