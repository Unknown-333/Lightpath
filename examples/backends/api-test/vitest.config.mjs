// The Vitest API tests only; orders.test.ts is node:test's. One file at a time: the app has one port.
import { fileURLToPath } from 'node:url';

export default {
  test: {
    root: fileURLToPath(new URL('..', import.meta.url)),
    include: ['api-test/*.vitest.ts'],
    fileParallelism: false,
  },
};
