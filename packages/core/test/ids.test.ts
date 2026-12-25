import { TraceId } from '@lightpath-dev/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newTraceId } from '../src/ids.js';

describe('newTraceId', () => {
  afterEach(() => vi.restoreAllMocks());

  it('makes ids with no secret word in them (D-183, QA M4)', () => {
    // About 1 in 2,200 random ids held one, so 200,000 ids would hold about 90.
    const words = /token|key|secret|pass|auth|session|sig/;
    for (let i = 0; i < 200_000; i++) {
      const id = newTraceId();
      if (words.test(id) || !TraceId.safeParse(id).success) expect.fail(`bad trace id ${id}`);
    }
  });

  it('draws again when the bytes spell a secret word', () => {
    // 'k', 'e', 'y' are 20, 14, 34 in the alphabet; the first 16 bytes spell t_key000000000.
    const first = [20, 14, 34, ...Array(13).fill(0)];
    let call = 0;
    const fake = (a: Uint8Array) => {
      a.set(call++ === 0 ? first : Array(16).fill(1));
      return a;
    };
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(fake as typeof crypto.getRandomValues);
    expect(newTraceId()).toBe('t_111111111111');
  });
});
