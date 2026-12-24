# Other async work inside a request (shared isolate)

Lightpath reads a Node request's lines from V8's coverage counters ([ARCHITECTURE 5.2](ARCHITECTURE.md)). Those counters belong to the whole process (one V8 isolate), not to the request. So a request's trace holds every line that ran between its start and its response, including code the request did not start: a timer from an earlier request, a cache cleanup interval, a polling loop.

Lines are never removed. Instead, the trace says when this happened, in three ways:

| Case                                                                   | What the trace says                                                                            | Since |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----- |
| Two requests in flight in the same process                             | `overlapped with another request`                                                              | D-020 |
| A file whose lit code also ran in 3 quiet windows (polling, intervals) | `(background)` on the file                                                                     | D-083 |
| A timer callback the request did not create ran inside its window      | `other async work ran during this request (N timer callbacks); its lines may be in this trace` | D-167 |

The third line is for the case the first two miss: one request in flight, and a one-off `setTimeout` (or an interval that has not run in 3 quiet windows yet) fires during it. No second request is needed for the isolate to be busy with other work.

## How it is counted

The Node agent enables one `async_hooks` hook with only a `before` callback ([D-167](../decisions.md)).

1. When a request starts, the agent takes a watermark: the async id of a new `AsyncResource`. Async ids only grow, so a timer made before the request has a smaller id.
2. While a request is in flight, each `Timeout` or `Immediate` callback with an id below its watermark is counted for it. The request did not make that timer, since it was made before the request started.
3. At the response, callbacks whose function is in Node's own code (`node:` scripts, such as the HTTP `Date` header cache and undici's timers) or in the agent itself are left out: they never add workspace lines. `node:timers/promises` and functions V8 cannot place (a promise's `resolve`) count, because they resume other code.
4. The count goes on the delta as `shared: { timers: N }` and on the trace's request ([PROTOCOL](PROTOCOL.md)).

## What counts, what does not

| Input                                                                           | Counted?                                                       | Tested                                                                                                 |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `setTimeout` made before the request, firing inside it                          | yes, once                                                      | `shared.integration.test.ts`                                                                           |
| `setInterval` set up before the request                                         | yes, each tick                                                 | `shared.integration.test.ts`                                                                           |
| `setImmediate` queued before the request, running inside it                     | yes                                                            | `shared.integration.test.ts`                                                                           |
| A promise resolved by an older timer (`new Promise((r) => setTimeout(r, 150))`) | yes, once, through the timer                                   | `shared.integration.test.ts`                                                                           |
| `await setTimeout(150)` from `node:timers/promises`                             | yes                                                            | `shared.integration.test.ts`                                                                           |
| A timer, immediate or `process.nextTick` the request makes itself               | no                                                             | `shared.integration.test.ts`                                                                           |
| A request with no other work                                                    | no marker                                                      | `shared.integration.test.ts`; 0 of 1,745 steady-state traces on the Express, Fastify and Nest examples |
| Two overlapping requests                                                        | still `overlapped` (the other request's timers may also count) | `shared.integration.test.ts`                                                                           |
| Node's own timers (HTTP `Date` cache, socket timeouts, undici) and the agent's  | no                                                             | indirectly: no marker in the runs above                                                                |
| A worker thread                                                                 | no: it has its own isolate, so its code never mixes in         | `shared.integration.test.ts`                                                                           |
| A worker's messages handled on the main thread                                  | **no** (a limit, below)                                        | `shared.integration.test.ts`                                                                           |
| A chain of `setImmediate` or `setTimeout` that keeps re-arming                  | **only the first link** (a limit, below)                       | `shared.integration.test.ts`                                                                           |
| A file whose code only runs while idle                                          | the D-083 `background` mark, unchanged                         | `packages/daemon/test/correlator.test.ts`                                                              |

## Limits

These are not counted, so a trace without the line can still hold other work's lines:

- **Promise callbacks.** A promise callback runs as part of whatever settled the promise. Counting them on their own would mean carrying each request's context through every promise (an `init` hook on every async resource on Node 22), for every promise in the app. A promise settled by an older timer is counted through that timer.
- **`process.nextTick`.** It runs right after the callback that queued it, so it belongs to that callback.
- **I/O callbacks of other work**: sockets, files, `MessagePort` messages (including a worker's). The request's own database or HTTP client sockets are usually older than the request too, so an age rule would mark nearly every request. Telling them apart needs the same per-resource parent tracking as promises.
- **Work made inside the window by other work.** Each link of a re-arming chain is made inside the window by the link before it, so only the first link counts. The number is a lower bound.
- **`timer.refresh()`** keeps a timer's old id. A request that refreshes an older timer has that timer counted as other work.

The line says "may be in this trace": the count says other work ran, not which lines are its. To see only one request's lines, send it while the app is otherwise idle, or compare two runs with `diff_traces`.

## Cost

The `before` hook also turns on V8's promise hooks, so it runs once per callback and per `await` in the app, and returns at once when no request is in flight. On Node 24.13 (Windows, Ryzen 7 9700X), the hook alone changed the median request time by -0.029 ms (Express), +0.002 ms (Fastify) and -0.014 ms (Nest), over 5 rounds of 2,000 requests each: within the noise. The full agent against the `origin/main` agent was also within the noise of its coverage reads (which take about 5 to 13 ms per request on these examples). The hook keeps nothing alive, never throws into the app, and `stop()` disables it.
