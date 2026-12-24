import type { Trace } from '@lightpath-dev/protocol';
import { describe, expect, it } from 'vitest';
import { filesOf, traceAttachments } from '../src/attachments.js';

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** The README demo's "Mark as paid" trace, with the stale summary cache planted. */
const trace: Trace = {
  id: 't_abc123def456',
  label: 'button: Mark as paid',
  origin: 'browser',
  startedAt: 1000,
  endedAt: 1400,
  files: [
    { path: 'src/InvoiceTable.tsx', collector: 'browser', lines: [{ line: 60, count: 1 }], firstSeenAt: 1 },
    { path: 'src/api.ts', collector: 'browser', lines: [{ line: 34, count: 1 }], firstSeenAt: 2 },
    {
      path: 'src/poll.ts',
      collector: 'browser',
      lines: [{ line: 3, count: 4 }],
      firstSeenAt: 3,
      background: true,
    },
    { path: 'server/services/ledger.ts', collector: 'node', lines: [{ line: 15, count: 1 }], firstSeenAt: 4 },
  ],
  requests: [
    {
      collector: 'node',
      pid: 1,
      method: 'POST',
      path: '/api/invoices/INV-2041/pay',
      status: 200,
      durationMs: 3,
      overlapped: false,
    },
  ],
  dropped: [],
  phases: [{ kind: 'backend', request: 0 }, { kind: 'after-response' }],
  functions: [
    {
      path: 'server/services/ledger.ts',
      collector: 'node',
      name: 'getSummary',
      startLine: 14,
      endLine: 28,
      count: 1,
      notRun: range(16, 27),
      phase: 0,
    },
  ],
};

describe('traceAttachments', () => {
  it("gives each trace its id, its files by side, and get_trace's text", () => {
    const [text, index, ...rest] = traceAttachments([trace]);
    expect(rest).toEqual([]);
    expect(text?.name).toBe('lightpath trace 1 (button: Mark as paid)');
    expect(text?.contentType).toBe('text/plain');
    const lines = text?.body.split('\n') ?? [];
    expect(lines.slice(0, 3)).toEqual([
      'Lightpath trace t_abc123def456: button: Mark as paid',
      'browser files: src/InvoiceTable.tsx, src/api.ts',
      'server files: server/services/ledger.ts',
    ]);
    expect(text?.body).toContain('Trace t_abc123def456: button: Mark as paid');
    expect(text?.body).toContain('request: POST /api/invoices/INV-2041/pay');
    expect(text?.body).toMatch(/^ {4}getSummary 14-28 \S+ not run: 16-27$/m);
    expect(index?.name).toBe('lightpath.json');
    expect(JSON.parse(index?.body ?? '')).toEqual({
      traces: [
        {
          id: 't_abc123def456',
          label: 'button: Mark as paid',
          browserFiles: ['src/InvoiceTable.tsx', 'src/api.ts'],
          serverFiles: ['server/services/ledger.ts'],
        },
      ],
    });
  });

  it('says so when the test opened no trace', () => {
    const [only, ...rest] = traceAttachments([]);
    expect(rest).toEqual([]);
    expect(only?.name).toBe('lightpath');
    expect(only?.body).toContain('no trace opened during this test');
  });

  it('lists at most 10 files per side and counts the rest', () => {
    const many: Trace = {
      ...trace,
      files: range(1, 12).map((i) => ({
        path: `src/f${i}.ts`,
        collector: 'browser' as const,
        lines: [{ line: 1, count: 1 }],
        firstSeenAt: i,
      })),
    };
    const head = traceAttachments([many])[0]?.body.split('\n')[1];
    expect(head).toBe(
      `browser files: ${range(1, 10)
        .map((i) => `src/f${i}.ts`)
        .join(', ')}, +2 more`,
    );
    expect(filesOf(many).browser).toHaveLength(12);
  });

  it('redacts a secret in a label', () => {
    const secret = { ...trace, label: 'button: token=ghp_0123456789abcdefghijABCDEFGHIJ012345' };
    const [text, index] = traceAttachments([secret]);
    expect(text?.body).not.toContain('ghp_0123456789abcdefghij');
    expect(index?.body).not.toContain('ghp_0123456789abcdefghij');
  });
});
