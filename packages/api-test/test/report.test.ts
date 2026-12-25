import type { Trace } from '@lightpath-dev/protocol';
import { describe, expect, it } from 'vitest';
import { serial } from '../src/client.js';
import { fileName, OVERLAP_NOTE, requestText, testText } from '../src/report.js';

const trace = (overlapped: boolean): Trace => ({
  id: 't_abcdefabcdef',
  label: 'POST /api/orders',
  origin: 'backend',
  startedAt: 1,
  endedAt: 2,
  files: [],
  requests: [
    {
      collector: 'node',
      pid: 1,
      method: 'POST',
      path: '/api/orders',
      status: 201,
      durationMs: 3,
      overlapped,
    },
  ],
  dropped: [],
});

describe('report', () => {
  it('names a test file with safe characters only', () => {
    expect(fileName('orders > POST /api/orders: 201?')).toBe('orders-POST-api-orders-201.txt');
    expect(fileName('../..')).toBe('test.txt');
    expect(fileName('x'.repeat(300))).toHaveLength(124);
  });

  it('says when a test sent no requests', () => {
    expect(testText([])).toContain('sent no requests');
  });

  it('says when a request got no trace', () => {
    expect(requestText({ method: 'GET', path: '/x', status: 200 })).toMatch(/^GET \/x -> 200: no trace\./);
  });

  it('adds the overlap note only to an overlapped trace', () => {
    const r = { method: 'POST', path: '/api/orders', status: 201 };
    expect(requestText({ ...r, trace: trace(true) })).toContain(OVERLAP_NOTE);
    expect(requestText({ ...r, trace: trace(false) })).not.toContain('note:');
  });
});

describe('serial', () => {
  it('runs one call at a time, in order, even after one fails', async () => {
    let running = 0;
    let most = 0;
    const order: number[] = [];
    const job = (n: number, fail = false) =>
      serial(async () => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((r) => setTimeout(r, 5));
        order.push(n);
        running -= 1;
        if (fail) throw new Error('boom');
        return n;
      });
    const results = await Promise.allSettled([job(1), job(2, true), job(3)]);
    expect(most).toBe(1);
    expect(order).toEqual([1, 2, 3]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  });
});
