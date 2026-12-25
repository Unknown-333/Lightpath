// D-170 dry run: proves `run.mjs --signed-in` on one tududi bug WITHOUT starting any agent
// (no kiro-cli, 0 credits). For the `with` and `without` arms it does what run.mjs does up to the
// agent start (the same functions, in the same order), then checks the start:
//   with:    lightpath dev opens the trial's saved profile; a run_action on a target that is on no
//            page answers not_found from the signed-in page (no sign-in hint), and records no trace.
//   without: the agent file has no browser; the database holds the same signed-in state as `with`;
//            a browser on a fresh profile (what the `browser` arm's --isolated gets) lands on /login.
// Each trial's profile is cleared at the end (`lightpath profile clear`), and the script fails if a
// folder or lock is left, or if the test account's password shows up in any file it wrote.
//
//   node bench/agent-suite-v2/signed-in-dry.mjs [--bug v01] [--log <file>]
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { agentConfig, excludeKiroDir } from '../agent-suite/lib/agent.mjs';
import { parseArgs, REPO_DIR, run, TRIALS_ROOT } from '../agent-suite/lib/common.mjs';
import {
  initTrial,
  prepareLightpath,
  startLightpathDev,
  waitAppBackend,
} from '../agent-suite/lib/lightpath.mjs';
import {
  clearProfile,
  currentUser,
  lightpathParts,
  pinSessionSecret,
  startSignedIn,
  startTrialApp,
} from './lib/signin.mjs';
import * as tududi from './lib/tududi.mjs';

const args = parseArgs(process.argv.slice(2));
const bug = String(args.bug ?? 'v01');
const logFile = resolve(args.log ?? join(TRIALS_ROOT, `signed-in-dry-${bug}.log`));
mkdirSync(dirname(logFile), { recursive: true });
writeFileSync(logFile, '');
const say = (line) => {
  const text = `${new Date().toISOString()} ${line}`;
  console.log(text);
  appendFileSync(logFile, `${text}\n`);
};
const failures = [];
const check = (ok, message) => {
  say(`${ok ? 'PASS' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};

const bugDir = join(tududi.BUGS_DIR, bug);
if (JSON.parse(readFileSync(join(bugDir, 'bug.json'), 'utf8')).app !== 'tududi')
  throw new Error(`${bug} is not a tududi bug`);
// run.mjs --suite v2 --signed-in sets these keys for tududi (lightpathConfig plus D-170's "profile").
const LIGHTPATH_CONFIG = { command: 'node dev.mjs', url: tududi.WEB_URL, headless: true, profile: true };
const BACKEND = { backendUrl: `${tududi.API_URL}/api/version`, pageHtml: 'public/index.html' };

const requireBrowser = createRequire(join(REPO_DIR, 'packages', 'mcp', 'package.json'));
const { Client } = requireBrowser('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = requireBrowser('@modelcontextprotocol/sdk/client/stdio.js');

/** The database at the agent's start: the dev user's session count and settings, no secrets or times. */
async function dbState(trialDir) {
  const sqlite3 = createRequire(join(trialDir, 'package.json'))('sqlite3');
  const db = new sqlite3.Database(join(trialDir, 'backend', 'db', 'development.sqlite3'));
  const all = (sql, params = []) =>
    new Promise((done, fail) => db.all(sql, params, (err, rows) => (err ? fail(err) : done(rows))));
  try {
    const tables = (await all("SELECT name FROM sqlite_master WHERE type='table'")).map((r) => r.name);
    const sessionsTable = tables.find((t) => /^sessions$/i.test(t));
    const sessions = sessionsTable
      ? (await all(`SELECT data FROM "${sessionsTable}"`)).map((r) => r.data)
      : [];
    const [user] = await all('SELECT * FROM users WHERE email = ?', [tududi.USER.email]);
    const kept = Object.fromEntries(
      Object.entries(user ?? {}).filter(([k]) => !/password|token|secret|salt|uid|^id$|_at$|At$/i.test(k)),
    );
    return {
      sessions: sessions.length,
      signedInSessions: sessions.filter((s) => /userId/.test(s)).length,
      user: kept,
    };
  } finally {
    await new Promise((done) => db.close(() => done()));
  }
}

function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
  });
}

const lightpath = prepareLightpath(say);
const parts = await lightpathParts(lightpath);
const template = tududi.prepareTemplate(say);
say(
  `dry run of run.mjs --suite v2 --signed-in, bug ${bug}; tested commit ${lightpath.commit}${lightpath.dirty ? ' (dirty packages/)' : ''}; no agent, no kiro-cli`,
);
const states = {};
const written = [logFile];

for (const condition of ['with', 'without']) {
  const id = `${bug}-${condition}-dry`;
  const outDir = join(TRIALS_ROOT, '_runs', id);
  mkdirSync(outDir, { recursive: true });
  say(`--- ${condition}`);
  tududi.assertPortsFree();
  const trialDir = tududi.createTrial({ id, bugDir, template, fresh: true });
  let serverEntry = null;
  if (condition === 'with') {
    const setup = initTrial(trialDir, lightpath, LIGHTPATH_CONFIG, join(outDir, 'lightpath-init.log'));
    excludeKiroDir(trialDir);
    tududi.refreshPristine(trialDir);
    serverEntry = setup.serverEntry;
    check(setup.configWritten.profile === true, 'with: lightpath.config.json has "profile": true');
    written.push(join(trialDir, 'lightpath.config.json'), join(outDir, 'lightpath-init.log'));
  }
  pinSessionSecret();
  const signinLog = join(outDir, 'signin-app.log');
  written.push(signinLog);
  const start = await startSignedIn({
    trialDir,
    condition,
    app: tududi,
    parts,
    logFile: signinLog,
    log: say,
  });
  tududi.refreshPristine(trialDir);
  say(`${condition}: signedInStart ${JSON.stringify(start)}`);
  check(
    start.ok && start.currentUser === tududi.USER.email,
    `${condition}: the harness signed in as ${tududi.USER.email}`,
  );
  check(
    start.browserSignedIn === (condition === 'with'),
    `${condition}: browserSignedIn is ${condition === 'with'}`,
  );
  states[condition] = await dbState(trialDir);
  say(`${condition}: database at the agent's start ${JSON.stringify(states[condition])}`);

  if (condition === 'with') {
    check(existsSync(start.profileDir), 'with: the saved profile is there for lightpath dev');
    const devLog = join(outDir, 'lightpath-dev.log');
    written.push(devLog);
    const dev = await startLightpathDev(trialDir, lightpath, devLog);
    say(`with: lightpath dev watching after ${dev.readyMs} ms`);
    let agent;
    try {
      say(`with: backend ${JSON.stringify(await waitAppBackend(trialDir, BACKEND))}`);
      agent = new Client({ name: 'signed-in-dry', version: '0.0.0' });
      await agent.connect(
        new StdioClientTransport({ command: serverEntry.command, args: serverEntry.args, cwd: trialDir }),
      );
      const probe = await agent.callTool({
        name: 'run_action',
        arguments: { target: 'link "lightpath dry-run probe"' },
      });
      const text = probe.content?.[0]?.text ?? '';
      say(`with: run_action probe ->\n${text}`);
      check(/not_found/.test(text), 'with: the probe target is on no page (not_found, nothing clicked)');
      check(
        !/sign-in form/.test(text),
        'with: no sign-in hint, so the page lightpath dev opened is not the sign-in form',
      );
      check(!/Forgot your password/i.test(text), "with: the closest links are not the sign-in page's");
      const traces = await agent.callTool({ name: 'list_traces', arguments: {} });
      const listed = traces.content?.[0]?.text ?? '';
      say(`with: list_traces ->\n${listed}`);
      // The page's own load traces its data requests; the probe itself records nothing.
      check(!/probe/.test(listed), 'with: the probe recorded no trace');
      check(
        /GET \/api\/inbox/.test(listed),
        "with: the page lightpath dev opened loaded the signed-in user's inbox",
      );
    } finally {
      await agent?.close().catch(() => {});
      dev.stop();
    }
  } else {
    const config = agentConfig(condition);
    check(
      Object.keys(config.mcpServers).length === 0,
      'without: the agent file has no MCP server, so no browser',
    );
    check(!existsSync(start.profileDir), 'without: its profile was cleared right after the sign-in');
    // A browser on a fresh profile (the `browser` arm's --isolated Chrome gets one) starts signed out.
    const app = await startTrialApp(trialDir, tududi, signinLog);
    const fresh = join(TRIALS_ROOT, '_runs', id, 'fresh-profile');
    try {
      const context = await parts.launchPersistent(fresh, { headless: true });
      try {
        const page = context.pages()[0] ?? (await context.newPage());
        await page.goto(tududi.WEB_URL);
        await page.waitForURL((u) => /login/.test(u.pathname), { timeout: 30_000 }).catch(() => {});
        const path = new URL(page.url()).pathname;
        say(`without: a fresh profile lands on ${path}, current user ${await currentUser(context, tududi)}`);
        check(/login/.test(path), 'control: a browser on a fresh profile lands on the sign-in page');
      } finally {
        await context.close().catch(() => {});
      }
    } finally {
      app.stop();
    }
  }
  const after = await clearProfile(trialDir, parts, { waitMs: 20_000 });
  say(
    `${condition}: lightpath profile clear -> exit ${after.exit}, left ${after.left}, lock ${after.lock}: ${after.output}`,
  );
  check(
    after.exit === 0 && !after.left && !after.lock,
    `${condition}: no profile folder or lock left after the trial`,
  );
}

check(
  JSON.stringify(states.with) === JSON.stringify(states.without),
  'with and without start on the same database state (the session and the user row)',
);
check(states.with.signedInSessions === 1, 'one signed-in session at the agent start');

const leaked = written.filter((f) => existsSync(f) && readFileSync(f, 'utf8').includes(tududi.USER.password));
const devLogs = filesUnder(join(TRIALS_ROOT, '_runs')).filter(
  (f) => f.includes('-dry') && f.endsWith('.log'),
);
const leakedLogs = devLogs.filter((f) => readFileSync(f, 'utf8').includes(tududi.USER.password));
check(
  leaked.length === 0 && leakedLogs.length === 0,
  `the password is in none of the ${written.length} files written (${[...leaked, ...leakedLogs].join(', ')})`,
);
check(
  run('git', ['status', '--porcelain', '--', 'bench/agent-suite-v2/results'], {
    cwd: REPO_DIR,
  }).stdout.trim() === '',
  'no results file changed',
);

say(failures.length === 0 ? 'SIGNED-IN DRY RUN PASSED' : `SIGNED-IN DRY RUN FAILED (${failures.length})`);
process.exit(failures.length === 0 ? 0 : 1);
