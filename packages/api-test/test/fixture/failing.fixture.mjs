// Run by app.test.ts with `node --test`: a test that fails after its request still shows its trace.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startApp } from '@lightpath-dev/api-test';

const port = process.env.PORT;
let app;
before(async () => {
  app = await startApp({
    command: [process.execPath, 'server.mjs'],
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    url: `http://127.0.0.1:${port}`,
    env: { PORT: port },
    traceDir: process.env.TRACE_DIR,
  });
});
after(() => app.stop());

test('fails after its request', async (t) => {
  const res = await app.for(t).get('/price');
  assert.equal(res.status, 500);
});

test('sends no request', () => {});
