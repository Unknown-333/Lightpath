// Suite v2's opt-in signed-in start (D-170, `run.mjs --signed-in`), tududi only. For every arm,
// before the agent starts, the harness (never the agent): resets the trial's database, starts the
// app, signs in as the seeded dev user with the checks' own `signInPage()` in Lightpath's saved
// browser profile for the trial, and stops the app. So every arm starts on the same database
// state (the dev user's session and the welcome screen done). Only the `with` arm's browser
// (`lightpath dev` with `"profile": true`) opens that profile; the other arms have none, so their
// profile is cleared right away. Without the flag nothing here runs.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, openSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { killTree, listeners, run, sleep, waitForHttp } from '../../agent-suite/lib/common.mjs';
import { signInPage } from './tududi.mjs';

// tududi makes a random session secret at each start unless this is set
// (backend/config/config.js), so a sign-in would not outlive the app start it was made on.
export const SECRET_ENV = 'TUDUDI_SESSION_SECRET';

/** One random secret per trial: the sign-in's app, `lightpath dev`, kiro-cli and the agent's shell inherit it. */
export function pinSessionSecret(env = process.env) {
  env[SECRET_ENV] = randomBytes(32).toString('hex');
}

/** The packed Lightpath (D-130's install): its profile folder rule (cli profile.ts), its launcher, its bin. */
export async function lightpathParts(lightpath) {
  const mod = (pkg) =>
    import(
      pathToFileURL(join(lightpath.dir, 'node_modules', '@lightpath-dev', pkg, 'dist', 'index.js')).href
    );
  const [cli, browser] = await Promise.all([mod('cli'), mod('browser')]);
  return {
    profileDir: cli.profileDir,
    heldLock: browser.heldLock,
    launchPersistent: browser.launchPersistent,
    bin: lightpath.bin,
  };
}

/**
 * `lightpath profile clear` in the trial, then whether the folder or its lock is still there.
 * `waitMs`: a browser that was just stopped may hold its lock a moment, so clear is tried again.
 */
export async function clearProfile(trialDir, parts, { waitMs = 0, runCmd = run } = {}) {
  const dir = parts.profileDir(trialDir);
  const deadline = Date.now() + waitMs;
  let res = runCmd(process.execPath, [parts.bin, 'profile', 'clear'], { cwd: trialDir, timeoutMs: 60_000 });
  while (existsSync(dir) && Date.now() < deadline) {
    await sleep(500);
    res = runCmd(process.execPath, [parts.bin, 'profile', 'clear'], { cwd: trialDir, timeoutMs: 60_000 });
  }
  const lock = existsSync(dir) ? await parts.heldLock(dir) : undefined;
  return {
    exit: res.code,
    output: `${res.stdout}${res.stderr}`.trim(),
    left: existsSync(dir),
    lock: lock ?? null,
  };
}

/** `/api/current_user` with a browser context's cookies: the signed-in email, or null. */
export async function currentUser(context, app) {
  const res = await context.request.get(`${app.API_URL}/api/current_user`);
  const body = await res.json().catch(() => null);
  return res.ok() ? (body?.user?.email ?? null) : null;
}

/** `node dev.mjs` in the trial, on the trial's own database, as `lightpath dev` and an agent run it. */
export async function startTrialApp(trialDir, app, logFile, timeoutMs = 300_000) {
  const fd = openSync(logFile, 'a');
  const child = spawn(process.execPath, ['dev.mjs'], {
    cwd: trialDir,
    stdio: ['ignore', fd, fd],
    windowsHide: true,
  });
  closeSync(fd);
  const stop = () => killTree(child.pid);
  try {
    await Promise.all([
      waitForHttp(`${app.API_URL}/api/version`, timeoutMs, { anyStatus: true }),
      waitForHttp(`${app.WEB_URL}/`, timeoutMs, { anyStatus: true }),
    ]);
  } catch (err) {
    stop();
    throw err;
  }
  return { pid: child.pid, stop };
}

async function waitPortsFree(ports, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (listeners(ports).length > 0) {
    if (Date.now() > deadline) throw new Error(`app ports ${ports.join(', ')} still busy after the sign-in`);
    await sleep(500);
  }
}

const DEFAULT_DEPS = { startTrialApp, waitPortsFree, clearProfile, signInPage, currentUser };

/**
 * The signed-in start. The steps, account and page are the same for every arm; `condition` only
 * decides whether the profile is kept for `lightpath dev` (`with`) or cleared right after.
 * Throws when any step fails (the driver then writes a harness-void line). Returns the run line's
 * `signedInStart`. The password is never logged or returned.
 */
export async function startSignedIn({ trialDir, condition, app, parts, logFile, log = () => {}, deps = {} }) {
  const d = { ...DEFAULT_DEPS, ...deps };
  const started = Date.now();
  const before = await d.clearProfile(trialDir, parts, { waitMs: 20_000 });
  if (before.exit !== 0 || before.left)
    throw new Error(`could not clear the trial's profile: ${before.output}`);
  // Reset: the database the app makes on its first start, so the sign-in is the last change before the agent.
  rmSync(join(trialDir, 'backend', 'db'), { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });

  const profile = parts.profileDir(trialDir);
  const running = await d.startTrialApp(trialDir, app, logFile);
  const appReadyMs = Date.now() - started;
  let welcome;
  let user;
  let landed;
  try {
    const context = await parts.launchPersistent(profile, { headless: true });
    try {
      const page = context.pages()[0] ?? (await context.newPage());
      page.setDefaultTimeout(30_000);
      welcome = await d.signInPage(page);
      landed = new URL(page.url()).pathname;
      user = await d.currentUser(context, app);
    } finally {
      // Closing the context writes the cookies to the profile.
      await context.close().catch(() => {});
    }
  } finally {
    running.stop();
  }
  await d.waitPortsFree(app.PORTS);
  if (user !== app.USER.email) throw new Error(`signed-in start failed: current user is ${user}`);
  const meta = join(profile, 'lightpath-profile.json');
  const browser = existsSync(meta) ? JSON.parse(readFileSync(meta, 'utf8')).channel : null;
  const browserSignedIn = condition === 'with';
  let after = null;
  if (!browserSignedIn) {
    after = await d.clearProfile(trialDir, parts, { waitMs: 20_000 });
    if (after.left || after.lock) throw new Error(`the profile is still there after clear: ${after.output}`);
  }
  log(`signed in as ${app.USER.email}: landed ${landed}, welcome ${welcome ? 'passed' : 'not shown'}`);
  return {
    ok: true,
    by: 'harness (D-170): signInPage() in the saved profile, before the agent',
    account: app.USER.email,
    landed,
    welcome: welcome ? 'passed' : 'not shown',
    currentUser: user,
    dbReset: true,
    browserSignedIn,
    profileDir: profile,
    profileBrowser: browser,
    profileCleared: !browserSignedIn,
    sessionSecret: `${SECRET_ENV} pinned for this trial (value not kept)`,
    appReadyMs,
    ms: Date.now() - started,
  };
}
