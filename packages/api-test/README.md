# @lightpath-dev/api-test

Node API tests with [Lightpath](https://github.com/Unknown-333/Lightpath): each test's output shows the server code its requests ran. It starts your API under Lightpath's Node agent, sends each request through a client bound to the test, and attaches the trace: the route and status, the server files, and in each function the lines that ran (`×N`) and the lines that did not. Works with `node --test` and Vitest.

Requests run one at a time in this mode, so a suite is slower. `LIGHTPATH_API_TEST=0` turns it off; without Lightpath, tests pass or fail as before.

```ts
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp, type TracedApp } from '@lightpath-dev/api-test';

let app: TracedApp;
before(async () => {
  app = await startApp({ command: [process.execPath, 'server.ts'], url: 'http://127.0.0.1:3001' });
});
after(() => app.stop());

test('POST /api/orders answers 201', async (t) => {
  const res = await app.for(t).post('/api/orders', { json: { lines: [{ sku: 'lamp', qty: 2 }] } });
  assert.equal(res.status, 201);
});
```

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

Options, Vitest, `traceDir`, `connectApp` and limits: [docs/api-test.md](https://github.com/Unknown-333/Lightpath/blob/main/docs/api-test.md).

MIT license.
