// A stand-in for `lightpath dev --headless`, which AutoStarter runs as `node <bin> dev --headless`.
// Its daemon answers at once and writes the discovery file in its folder; its "browser" opens
// BROWSER_AFTER_MS later, as a real one does. Like lightpath dev, it closes the daemon (and so
// removes the discovery file) on SIGTERM and on the auto-start's IPC stop message (D-182).
import { startDaemon } from '@lightpath-dev/daemon';

const BROWSER_AFTER_MS = 1500;
// The stop handlers go in before the daemon writes its discovery file: a test may stop this
// process the moment that file appears.
const starting = startDaemon({ workspaceRoots: [process.cwd()] });
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await (await starting).close();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('message', (m) => {
  if (m === 'lightpath:stop') void stop();
});
const daemon = await starting;
// FAKE_NOT_ACTIONABLE=<k>: the first k presses answer not_actionable, as a slow browser's checks did
// right after a cold start (D-186).
let notActionable = Number(process.env.FAKE_NOT_ACTIONABLE ?? 0);
let n = 0;
setTimeout(() => {
  daemon.setActionRunner(async () => {
    if (notActionable > 0) {
      notActionable -= 1;
      return {
        ok: false,
        error: {
          code: 'not_actionable',
          message:
            'button "Mark as paid" is not actionable (locator.isEnabled: Timeout 1000ms exceeded.); nothing was pressed.',
        },
      };
    }
    n += 1;
    const id = `t_fake${String(n).padStart(8, '0')}`;
    const now = Date.now();
    daemon.store.put({
      id,
      label: 'button: Mark as paid',
      origin: 'browser',
      startedAt: now,
      endedAt: now + 5,
      files: [{ path: 'src/App.tsx', collector: 'browser', lines: [{ line: 3, count: 1 }], firstSeenAt: 0 }],
      requests: [],
      dropped: [],
    });
    return {
      ok: true,
      traceId: id,
      boundary: 'press',
      settled: 'quiet',
      pageUrl: 'http://localhost:5173/',
      tagged: [],
      warnings: [],
    };
  });
}, BROWSER_AFTER_MS);

// Stays up, like a dev server.
setInterval(() => {}, 1000);
