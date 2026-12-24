import type { FunctionHit, Trace, TraceFollow, TraceRequest } from '@lightpath-dev/protocol';
import { describe, expect, it } from 'vitest';
import { describeActionResult } from '../src/format.js';
import { followLine, summarizeTrace } from '../src/summary.js';

const request = (status: number, follow?: boolean): TraceRequest => ({
  collector: 'node',
  pid: 1,
  method: 'GET',
  path: '/api/jobs/j1',
  status,
  durationMs: 2,
  overlapped: false,
  ...(follow ? { follow: true } : {}),
});
const fn = (phase: number, notRun: number[]): FunctionHit => ({
  path: 'server/jobs.ts',
  collector: 'node',
  name: 'jobStatus',
  startLine: 10,
  endLine: 16,
  count: 1,
  ...(notRun.length ? { notRun } : {}),
  phase,
});
const window: TraceFollow = {
  match: '/api/jobs',
  startedAt: 1000,
  forMs: 4600,
  endedAt: 5600,
  matched: 3,
  inFlight: [],
  total: 0,
};

/** A click that starts a job, then three polls in the follow window: 404, running, done. */
const trace: Trace = {
  id: 't_abc123def456',
  label: 'button: Start job',
  origin: 'browser',
  startedAt: 0,
  endedAt: 900,
  files: [
    { path: 'server/jobs.ts', collector: 'node', lines: [{ line: 10, count: 4 }], firstSeenAt: 1 },
    { path: 'src/App.tsx', collector: 'browser', lines: [{ line: 5, count: 1 }], firstSeenAt: 0 },
  ],
  requests: [
    { ...request(202), method: 'POST', path: '/api/jobs' },
    request(404, true),
    request(200, true),
    request(200, true),
  ],
  dropped: [],
  phases: [
    { kind: 'backend', request: 0 },
    { kind: 'browser' },
    { kind: 'backend', request: 1 },
    { kind: 'backend', request: 2 },
    { kind: 'backend', request: 3 },
  ],
  functions: [
    { ...fn(0, []), name: 'startJob', startLine: 3, endLine: 8 },
    {
      path: 'src/App.tsx',
      collector: 'browser',
      name: 'start',
      startLine: 5,
      endLine: 7,
      count: 1,
      phase: 1,
    },
    fn(2, [13, 14, 15]),
    fn(3, [12, 15]),
    fn(4, [12, 13, 14]),
  ],
  follow: window,
};

describe('run_action follow (D-164)', () => {
  it('shows each follow-up with its status and its own server lines, never folded', () => {
    const text = summarizeTrace(trace);
    expect(text).toContain('request: GET /api/jobs/j1 → 404 (node, 2 ms, follow-up)');
    expect(text).toContain(
      'follow: 3 requests to paths containing "/api/jobs" joined after the click settled (window 4,600 ms); they are marked follow-up.',
    );
    expect(text).toContain('failed requests: 1 (first: GET /api/jobs/j1 → 404)');
    // Each poll keeps its own phase and lines, after the browser phase: 3 polls would fold (D-141).
    expect(text).not.toContain('folded:');
    const blocks = text.split('\n').filter((l) => l.startsWith('follow-up: '));
    expect(blocks).toEqual([
      'follow-up: GET /api/jobs/j1 → 404 [node, 2 ms]',
      'follow-up: GET /api/jobs/j1 → 200 [node, 2 ms]',
      'follow-up: GET /api/jobs/j1 → 200 [node, 2 ms]',
    ]);
    expect(text).toContain('    jobStatus 10-16 ×1 not run: 13-15');
    expect(text).toContain('    jobStatus 10-16 ×1 not run: 12-14');
    expect(text.indexOf('in the browser [browser]')).toBeLessThan(text.indexOf('follow-up: GET'));
  });

  it('names matching requests still running at the close, redacted, without the query', () => {
    const inFlight = [
      { method: 'GET', path: '/api/jobs/token=zq9x77' },
      { method: 'GET', path: '/api/jobs/j2?session=s3cr3t' },
    ];
    const line = followLine({ ...trace, follow: { ...window, inFlight, total: 7 } });
    expect(line).toBe(
      'follow: 3 requests to paths containing "/api/jobs" joined after the click settled (window 4,600 ms); they are marked follow-up. ' +
        'The window closed with 7 still in flight: GET /api/jobs/token=[redacted], GET /api/jobs/j2, 5 more; their server lines may arrive later, get_trace shows them.',
    );
  });

  it('says when nothing matched, when the next action closed it, and when no time was left', () => {
    const none = { ...trace, follow: { ...window, matched: 0, endedAt: 3000, endedEarly: true } };
    expect(followLine(none)).toBe(
      'follow: no request path contained "/api/jobs" in the 2,000 ms after the click settled, closed early by the next run_action.',
    );
    expect(followLine({ ...trace, follow: { ...window, forMs: 0, matched: 0 } })).toBe(
      'follow: no time was left to follow requests to "/api/jobs": the click used all of timeoutMs. Raise timeoutMs.',
    );
    const open = {
      ...trace,
      follow: { match: '/api/jobs', startedAt: 1000, forMs: 4600, matched: 0, inFlight: [], total: 0 },
    };
    expect(followLine(open)).toBe(
      'follow: open for 4,600 ms after the click settled, for requests to paths containing "/api/jobs".',
    );
  });

  it('changes nothing without follow', () => {
    const { follow: _, ...plain } = trace;
    const requests = plain.requests.map(({ follow: __, ...r }) => r);
    const text = describeActionResult(
      { target: 'button "Start job"' },
      {
        ok: true,
        trace: { ...plain, requests },
        boundary: 'press',
        settled: 'quiet',
        backend: 'complete',
        pageUrl: 'http://localhost:5174/',
        warnings: [],
      },
    );
    expect(text).not.toContain('follow');
    // Without follow marks, three polls of one file fold as before (D-141).
    expect(text).toContain('folded:');
  });
});
