// node:test API tests with @lightpath-dev/api-test (D-180): each test's output shows the server
// lines its requests ran. Run by run.mjs: node --test --test-concurrency=1 api-test/orders.test.ts
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp, type TracedApp } from '@lightpath-dev/api-test';
import { APPS, backends, lines, order, url } from './apps.ts';

for (const [name, { command, route }] of Object.entries(APPS)) {
  describe(name, () => {
    let app: TracedApp;
    before(async () => {
      app = await startApp({ command, cwd: backends, url, traceDir: process.env.TRACE_DIR });
    });
    after(() => app.stop());

    test('POST /api/orders runs the checkout loop and answers 201', async (t) => {
      const api = app.for(t);
      const res = await api.post('/api/orders', { json: order });
      assert.equal(res.status, 201);
      assert.deepEqual(await res.json(), { subtotalCents: 7800, discountCents: 0, totalCents: 7800 });
      if (!app.traced) return assert.equal(api.traces.length, 0);

      const [record] = api.requests;
      assert.deepEqual(
        record?.trace?.requests.map((r) => [r.method, r.path, r.status, r.overlapped]),
        [['POST', '/api/orders', 201, false]],
      );
      const files = record?.trace?.files.map((f) => f.path) ?? [];
      assert.ok(files.includes(route) && files.includes('shared/checkout.ts'), files.join(', '));
      assert.deepEqual(
        lines(record, 'shared/checkout.ts', ['subtotalCents += price', "'Your cart is empty.'"]),
        {
          'subtotalCents += price': 'lit',
          "'Your cart is empty.'": 'dark',
        },
      );
      assert.match(api.text(), /shared\/checkout\.ts\n {4}checkout \d+-\d+ ×1 not run: /);
    });

    test('an empty cart answers 400 and skips the loop', async (t) => {
      const api = app.for(t);
      const res = await api.post('/api/orders', { json: { lines: [] } });
      assert.equal(res.status, 400);
      if (!app.traced) return;
      assert.deepEqual(
        lines(api.requests[0], 'shared/checkout.ts', ['subtotalCents += price', "'Your cart is empty.'"]),
        {
          'subtotalCents += price': 'dark',
          "'Your cart is empty.'": 'lit',
        },
      );
    });

    test('requests sent at once run one at a time, so no trace is overlapped', async (t) => {
      const api = app.for(t);
      const sent = await Promise.all([
        api.post('/api/orders', { json: order }),
        api.post('/api/orders', { json: { lines: [{ sku: 'nope', qty: 1 }] } }),
        api.post('/api/orders', { json: { ...order, coupon: 'WELCOME10' } }),
      ]);
      assert.deepEqual(
        sent.map((r) => r.status),
        [201, 404, 201],
      );
      if (!app.traced) return;
      assert.equal(api.traces.length, 3);
      for (const trace of api.traces) assert.equal(trace.requests[0]?.overlapped, false, trace.id);
    });

    test('a test that sends no request has no trace', (t) => {
      const api = app.for(t);
      assert.equal(api.requests.length, 0);
      assert.match(api.text(), /sent no requests/);
    });
  });
}
