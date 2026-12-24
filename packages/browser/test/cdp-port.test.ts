import { createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import { assertPortFree } from '../src/collector.js';

// D-161: Chrome starts without its debugging port when the port is taken, and a CDP client would
// then reach the other program. The collector checks first.
describe('assertPortFree', () => {
  it('passes on a free port and names a taken one', async () => {
    const server = createServer();
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as { port: number };
    try {
      await expect(assertPortFree(port)).rejects.toThrow(`Port ${port} on 127.0.0.1 is in use`);
    } finally {
      await new Promise((r) => server.close(r));
    }
    await expect(assertPortFree(port)).resolves.toBeUndefined();
  });
});
