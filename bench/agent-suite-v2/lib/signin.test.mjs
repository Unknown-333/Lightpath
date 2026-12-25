// node --test bench/agent-suite-v2/lib/signin.test.mjs  (D-170; needs `pnpm build` for the cli's profileDir)
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pinSessionSecret, SECRET_ENV, startSignedIn } from './signin.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
// The folder rule of packages/cli/src/profile.ts, the one `lightpath dev` uses; imported, not copied.
const { profileDir } = await import(pathToFileURL(join(REPO, 'packages', 'cli', 'dist', 'index.js')).href);
const APP = {
  WEB_URL: 'http://localhost:8611',
  API_URL: 'http://localhost:3611',
  PORTS: [3611, 8611],
  USER: { email: 'dev@tududi.test', password: 'not-the-real-one-but-secret' },
};

/** startSignedIn with every outside step faked; returns its record and the steps it took. */
async function fakeStart(
  condition,
  trialDir,
  { user = APP.USER.email, clear = { exit: 0, left: false, lock: null } } = {},
) {
  const steps = [];
  const norm = (v) => (typeof v === 'string' ? v.replaceAll(trialDir, '<trial>') : v);
  const page = { setDefaultTimeout: () => {}, url: () => `${APP.WEB_URL}/today` };
  const parts = {
    profileDir,
    heldLock: async () => undefined,
    launchPersistent: async (dir, opts) => {
      steps.push(['launchPersistent', dir === profileDir(trialDir) ? '<profile of trial>' : dir, opts]);
      return { pages: () => [page], newPage: async () => page, close: async () => steps.push(['close']) };
    },
    bin: 'lightpath-bin',
  };
  const deps = {
    clearProfile: async (dir, _parts, opts) => {
      steps.push(['clearProfile', norm(dir), opts]);
      return { ...clear, output: '' };
    },
    startTrialApp: async (dir, app, log) => {
      steps.push(['startTrialApp', norm(dir), app.WEB_URL, norm(log)]);
      return { stop: () => steps.push(['stopApp']) };
    },
    signInPage: async (p) => {
      steps.push(['signInPage', p === page]);
      return true;
    },
    currentUser: async (_c, app) => {
      steps.push(['currentUser', app.API_URL]);
      return user;
    },
    waitPortsFree: async (ports) => steps.push(['waitPortsFree', ports]),
  };
  const record = await startSignedIn({
    trialDir,
    condition,
    app: APP,
    parts,
    logFile: join(trialDir, 'signin-app.log'),
    deps,
  });
  return { record, steps };
}

const root = mkdtempSync(join(tmpdir(), 'lp-signin-test-'));
const trial = (id) => {
  const dir = join(root, id);
  mkdirSync(join(dir, 'backend', 'db'), { recursive: true });
  return dir;
};
test.after(() => rmSync(root, { recursive: true, force: true }));

test('with and without get the same start: same steps, account, page and database reset', async () => {
  const w = await fakeStart('with', trial('v01-with-1'));
  const wo = await fakeStart('without', trial('v01-without-1'));
  // `without` has no browser to open the profile, so it ends with one more step: the profile is cleared.
  assert.deepEqual(wo.steps.slice(0, w.steps.length), w.steps);
  assert.deepEqual(wo.steps.slice(w.steps.length), [['clearProfile', '<trial>', { waitMs: 20_000 }]]);
  assert.deepEqual(
    w.steps.map((s) => s[0]),
    [
      'clearProfile',
      'startTrialApp',
      'launchPersistent',
      'signInPage',
      'currentUser',
      'close',
      'stopApp',
      'waitPortsFree',
    ],
  );
  const same = ({
    profileDir: _p,
    browserSignedIn: _b,
    profileCleared: _c,
    appReadyMs: _a,
    ms: _m,
    ...rest
  }) => rest;
  assert.deepEqual(same(w.record), same(wo.record));
  assert.equal(w.record.browserSignedIn, true);
  assert.equal(wo.record.browserSignedIn, false);
  assert.equal(wo.record.profileCleared, true);
  assert.equal(w.record.account, 'dev@tududi.test');
  assert.equal(w.record.dbReset, true);
});

test('the profile is the one lightpath dev opens for that trial (cli profile.ts), and it is headless', async () => {
  const dir = trial('v04-with-2');
  const { record, steps } = await fakeStart('with', dir);
  assert.equal(record.profileDir, profileDir(dir));
  assert.deepEqual(
    steps.find((s) => s[0] === 'launchPersistent'),
    ['launchPersistent', '<profile of trial>', { headless: true }],
  );
});

test('the password is in no record', async () => {
  for (const condition of ['with', 'without']) {
    const { record } = await fakeStart(condition, trial(`v08-${condition}-3`));
    assert.ok(!JSON.stringify(record).includes(APP.USER.password));
  }
});

test('a wrong current user or a profile that will not clear stops the trial', async () => {
  await assert.rejects(fakeStart('with', trial('b'), { user: null }), /signed-in start failed/);
  await assert.rejects(
    fakeStart('without', trial('c'), { clear: { exit: 1, left: true, lock: null } }),
    /could not clear/,
  );
});

test('the session secret is pinned once per trial, 64 hex characters', () => {
  const env = {};
  pinSessionSecret(env);
  const first = env[SECRET_ENV];
  assert.match(first, /^[0-9a-f]{64}$/);
  pinSessionSecret(env);
  assert.notEqual(env[SECRET_ENV], first);
});

// The owner froze the v1 shop suite and Steps 4 and 5 pin `run.mjs --suite v2`: without
// --signed-in nothing may change. These are the bytes of main e41f1b8 (LF line ends).
const MAIN = {
  'bench/agent-suite/run.mjs': '3279907a157ba2f2ab58092cba59c8d177611a2de538b117f5e9e9ff49740a47',
  'bench/agent-suite/lib/agent.mjs': '4188992359d70c5de89ac84893d8480d4d304bcdcd19f26c9c062b786735c036',
  'bench/agent-suite/lib/check.mjs': '5f9d92cfc28c9978fd5d8f93bd3df1288bc75159d003a4e98490e4e59c5e9995',
  'bench/agent-suite/lib/common.mjs': '0dc0262947ae0eeba09eee673b8f2f8b4652ab6a06181d821bc726e38db6f021',
  'bench/agent-suite/lib/lightpath.mjs': 'ac3dfe45d20213429abb45da586c4aafc624abf9f9479e83c24c133b20f18e63',
  'bench/agent-suite/lib/shop.mjs': '3ffe95e9d5f8f900ae623036a8e2ccba31ef95de39f4f7640873abfd678ca896',
  'bench/agent-suite/lib/trial.mjs': 'e68c1b89d48ec5aac715cddd04c8ed3c2a5b8da8f405b4b6d21599d6b2d04237',
  'bench/agent-suite/lib/outside.mjs': 'a80385cb396e81ca13ceaa0b86efec5159f3de97f012da5cb2b20a2ae8b46921',
  'bench/agent-suite/realapp/lib/app.mjs': '93f36a6baecdf5c7d3b1a0c4ffb947d5c51203561e67272ac3362b8e086b8f96',
  'bench/agent-suite/realapp/dev.mjs': '1d29359257eac27a4c20982465494a780b8186f0fedbd3a6243a803384756a1e',
};
const sha = (text) => createHash('sha256').update(text).digest('hex');
const lf = (file) => readFileSync(join(REPO, file), 'utf8').replace(/\r\n/g, '\n');

test('v1 trial setup is byte-identical to main: every v1 harness file is unchanged', () => {
  for (const [file, hash] of Object.entries(MAIN)) {
    if (file === 'bench/agent-suite/run.mjs') continue;
    assert.equal(sha(lf(file)), hash, file);
  }
});

test('run.mjs without its D-170 blocks is byte-identical to main, and every block is behind --signed-in', () => {
  const text = lf('bench/agent-suite/run.mjs');
  const blocks = [...text.matchAll(/^[ \t]*\/\/ D-170 begin\n([\s\S]*?)^[ \t]*\/\/ D-170 end\n/gm)];
  assert.ok(blocks.length > 0);
  const stripped = text.replace(/^[ \t]*\/\/ D-170 begin\n[\s\S]*?^[ \t]*\/\/ D-170 end\n/gm, '');
  assert.equal(sha(stripped), MAIN['bench/agent-suite/run.mjs']);
  // Each block runs only with the flag: it reads args['signed-in'], S.signedInApp or parts
  // (set only when S.signedInApp is), or is the import.
  for (const [, body] of blocks) {
    assert.match(
      body,
      /args\['signed-in'\]|S\.signedInApp|if \(parts\)|record\.profileAfter &&|^import /m,
      body,
    );
  }
});
