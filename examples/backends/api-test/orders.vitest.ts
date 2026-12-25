// Vitest API tests with @lightpath-dev/api-test (D-180). Run by run.mjs:
// vitest run --config api-test/vitest.config.mjs
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileName, startApp, type TracedApp } from '@lightpath-dev/api-test';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { APPS, backends, lines, order, url } from './apps.ts';

const traceDir = process.env.TRACE_DIR;
let app: TracedApp;
beforeAll(async () => {
  app = await startApp({ command: APPS.express.command, cwd: backends, url, traceDir });
});
afterAll(() => app?.stop());

test('vitest: POST /api/orders names its route and service lines in task.meta', async (ctx) => {
  const api = app.for(ctx);
  const res = await api.post('/api/orders', { json: order });
  expect(res.status).toBe(201);
  if (!app.traced) return;
  expect(ctx.task.meta).toMatchObject({
    lightpath: {
      requests: [
        {
          method: 'POST',
          path: '/api/orders',
          status: 201,
          overlapped: false,
          files: expect.arrayContaining(['express/server.ts', 'shared/checkout.ts']),
        },
      ],
    },
  });
  expect(
    lines(api.requests[0], 'express/server.ts', ['res.status(201)', 'res.status(result.status)']),
  ).toEqual({
    'res.status(201)': 'lit',
    'res.status(result.status)': 'dark',
  });
});

let attempts = 0;
test('vitest: a retried test keeps the requests of its last attempt', { retry: 1 }, async (ctx) => {
  attempts += 1;
  const api = app.for(ctx);
  await api.post('/api/orders', { json: attempts === 1 ? { lines: [] } : order });
  expect(attempts).toBe(2); // the first attempt fails on purpose
  if (!app.traced || !traceDir) return;
  // Vitest's full name starts with the file: api-test-orders.vitest.ts-vitest-a-retried-test-....txt
  const text = await readFile(join(traceDir, fileName(ctx.task.fullName)), 'utf8');
  expect(text).toMatch(/^Lightpath: 1 request,/);
  expect(text).toContain('→ 201');
});
