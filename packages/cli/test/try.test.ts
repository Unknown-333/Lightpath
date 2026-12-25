import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { tryDemo } from '../src/try.js';

const copies = () => readdirSync(tmpdir()).filter((f) => f.startsWith('lightpath-try-'));
let empty: string | undefined;
afterEach(() => {
  if (empty) rmSync(empty, { recursive: true, force: true });
});

describe('lightpath try (D-171)', () => {
  it('without the built demo, says how to build it and starts nothing', async () => {
    empty = mkdtempSync(join(tmpdir(), 'lp-try-test-'));
    const before = copies();
    const errs: string[] = [];
    const outs: string[] = [];
    const code = await tryDemo({
      version: 'test',
      open: false,
      demoDir: empty,
      out: (l) => outs.push(l),
      err: (l) => errs.push(l),
    });
    expect(code).toBe(1);
    expect(errs.join('\n')).toContain('node scripts/build-try-demo.mjs');
    expect(outs).toEqual([]);
    expect(copies()).toEqual(before);
  });
});
