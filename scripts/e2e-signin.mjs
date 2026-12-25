// End-to-end test for the way past a sign-in page (D-163), on the shop behind its sign-in gate
// (examples/shop/signin). An agent's run_action lands on the sign-in page and is told the command;
// `lightpath login` refuses while lightpath dev has the profile open; a scripted person signs in
// with `lightpath login`'s code; then the same run_action traces the click, signed in.
//
// Usage: pnpm build && node scripts/e2e-signin.mjs
// The shop's API port is fixed in server/index.ts (3001); SHOP_SIGNIN_WEB_PORT and
// SHOP_SIGNIN_API_PORT move the sign-in gate's Vite port and its /api proxy.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const shop = join(repo, 'examples', 'shop');
const dist = (pkg) => new URL(`../packages/${pkg}/dist/index.js`, import.meta.url).href;
const { login, profileDir } = await import(dist('cli'));
const { heldLock } = await import(dist('browser'));

const WEB_PORT = Number(process.env.SHOP_SIGNIN_WEB_PORT) || 5173;
const WEB = `http://localhost:${WEB_PORT}`;
// The demo gate's test account (examples/shop/signin/vite.config.mjs).
const EMAIL = 'test@example.com';
const PASSWORD = 'shop-test-password';
const TARGET = { target: 'button "Add to cart"', within: 'Coffee mug' };

const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};
const webUp = () =>
  fetch(`${WEB}/login`).then(
    () => true,
    () => false,
  );
const portFree = async () => {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (!(await webUp())) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
};

// The saved profile goes to a cache folder of this test's own (LOCALAPPDATA on Windows,
// XDG_CACHE_HOME on Linux). macOS keeps it under ~/Library/Caches, removed at the end.
const cache = mkdtempSync(join(tmpdir(), 'lightpath-e2e-signin-'));
const env = { ...process.env, LOCALAPPDATA: cache, XDG_CACHE_HOME: cache };
const locate = (project) => profileDir(project, env);
const dir = locate(shop);

check(await portFree(), `nothing is listening on ${WEB} before the test`);
const config = join(shop, 'lightpath.config.json');
writeFileSync(config, JSON.stringify({ command: 'node signin/dev.mjs', autoStart: true, profile: true }));
const requireMcp = createRequire(join(repo, 'packages', 'mcp', 'package.json'));
const { Client } = requireMcp('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = requireMcp('@modelcontextprotocol/sdk/client/stdio.js');
const said = [];
const connect = async (name) => {
  const agent = new Client({ name, version: '0.0.0' });
  await agent.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(repo, 'packages', 'cli', 'dist', 'bin.js'), 'mcp', '--root', shop],
      env,
    }),
  );
  return agent;
};
const runAction = async (agent) => {
  const res = await agent.callTool({ name: 'run_action', arguments: TARGET });
  const out = res.content?.[0]?.text ?? '';
  said.push(out);
  console.log(`\nrun_action(${JSON.stringify(TARGET)}) ->\n${out}\n`);
  return { out, isError: res.isError === true };
};
const loginLines = [];
const out = (l) => {
  loginLines.push(l);
  console.log(`login: ${l}`);
};

let first;
let second;
let third;
try {
  // 1. Signed out: the page is the sign-in form, and the answer names the command.
  first = await connect('e2e-signin-1');
  const missed = await runAction(first);
  check(missed.isError && !missed.out.includes('\nTrace t_'), 'signed out: run_action records no trace');
  check(
    missed.out.includes('This page is a sign-in form'),
    'signed out: the answer says the page is a sign-in form',
  );
  check(
    missed.out.includes(`npx @lightpath-dev/cli login ${WEB}/login (it needs "profile": true`),
    `signed out: the answer names npx @lightpath-dev/cli login ${WEB}/login`,
  );

  // 2. lightpath dev has the profile open, so lightpath login refuses with D-158's lock message.
  const refused = await login({
    cwd: shop,
    url: `${WEB}/login`,
    headless: true,
    out,
    locate,
    signIn: async () => {},
  });
  check(refused === 1, 'lightpath login exits 1 while lightpath dev has the profile open');
  check(
    loginLines.some((l) => l.includes('The saved browser profile is in use')),
    'lightpath login says the profile is in use',
  );

  // 3. The person stops lightpath dev (here: the agent's MCP server closes) and signs in once.
  await first.close();
  first = undefined;
  check(await portFree(), 'closing the first MCP client stopped lightpath dev');
  // Its browser may take a moment longer to let go of the profile.
  const lockNow = await heldLock(dir);
  if (lockNow)
    console.log(
      `lock right after the stop: ${lockNow} -> ${await readlink(lockNow).catch(() => '(a file)')}`,
    );
  const lockDeadline = Date.now() + 15_000;
  while ((await heldLock(dir)) && Date.now() < lockDeadline) await new Promise((r) => setTimeout(r, 250));
  check(!(await heldLock(dir)), 'the profile is free within 15 s of lightpath dev stopping');
  loginLines.length = 0;
  const code = await login({
    cwd: shop,
    url: `${WEB}/login`,
    headless: true,
    out,
    locate,
    // Stands in for the person: lightpath login itself never types into the page.
    signIn: async (page) => {
      await page.getByLabel('Email').fill(EMAIL);
      await page.getByLabel('Password').fill(PASSWORD);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL(`${WEB}/`);
    },
  });
  check(code === 0, 'lightpath login exits 0 after the sign-in');
  check(
    loginLines.some((l) => l.startsWith('starting "node signin/dev.mjs" for the sign-in')),
    'lightpath login started the app from "command", since nothing answered',
  );
  check(await portFree(), 'lightpath login stopped the app it started');
  check(
    loginLines.some((l) => l.includes('Use a test account')),
    'lightpath login says to use a test account',
  );
  check(existsSync(dir), `the sign-in is in the saved profile, outside the project (${dir})`);

  // 4. The same run_action, signed in: the click is traced.
  second = await connect('e2e-signin-2');
  const traced = await runAction(second);
  check(
    /\nTrace t_[a-z0-9]{12}: button: Add to cart/.test(traced.out),
    'signed in: run_action traces the click',
  );
  check(/^ {2}src\/App\.tsx( |$)/m.test(traced.out), 'signed in: the trace lists src/App.tsx');

  // 5. D-169: no saved profile, so signed out again. The agent signs in itself, with the targets
  // Step 5's agents wrote. The page has a "Forgot your password?" link next to the password field.
  await second.close();
  second = undefined;
  check(await portFree(), 'closing the second MCP client stopped lightpath dev');
  writeFileSync(config, JSON.stringify({ command: 'node signin/dev.mjs', autoStart: true, profile: false }));
  third = await connect('e2e-signin-3');
  const call = async (args) => {
    const res = await third.callTool({ name: 'run_action', arguments: args });
    const text = res.content?.[0]?.text ?? '';
    said.push(text);
    console.log(`\nrun_action(${JSON.stringify(args).replaceAll(PASSWORD, '<password>')}) ->\n${text}\n`);
    return { out: text, isError: res.isError === true };
  };
  const vague = await call({ target: 'Sign in' });
  check(
    vague.isError && /\d elements match Sign in; nothing was clicked\./.test(vague.out),
    'D-169: "Sign in" as text is ambiguous (the heading and the button)',
  );
  check(
    vague.out.includes('This page is a sign-in form'),
    'D-169: the ambiguous answer has the sign-in hint',
  );
  const css = await call({
    target: 'button "Sign in"',
    fill: [{ target: 'input[type=email]', value: EMAIL }],
  });
  check(
    css.isError &&
      css.out.includes('No element matches input[type=email]. Did you mean css=input[type=email]?'),
    'D-169: a fill target input[type=email] without css= says "Did you mean css=input[type=email]?"',
  );
  const signedIn = await call({
    target: 'button "Sign in"',
    fill: [
      { target: 'email', value: EMAIL },
      { target: 'password', value: PASSWORD },
    ],
  });
  check(
    /^Trace t_[a-z0-9]{12}: button: Sign in$/m.test(signedIn.out) &&
      signedIn.out.includes(`\npage: ${WEB}/\n`),
    'D-169: fill "email" and "password" with button "Sign in" signs in, in one traced call',
  );
  const after = await call(TARGET);
  check(
    /^Trace t_[a-z0-9]{12}: button: Add to cart$/m.test(after.out),
    'D-169: the next run_action traces Add to cart, signed in',
  );
} catch (err) {
  failures.push(String(err?.stack ?? err));
  console.error(err);
} finally {
  await first?.close().catch(() => {});
  await second?.close().catch(() => {});
  await third?.close().catch(() => {});
  check(await portFree(), 'closing the MCP client stopped lightpath dev and the shop');
  const log = join(shop, '.lightpath', 'dev.log');
  const logText = existsSync(log) ? readFileSync(log, 'utf8') : '';
  check(
    ![...said, ...loginLines, logText].some((t) => t.includes(PASSWORD)),
    'the password is in no answer, login line or dev.log',
  );
  rmSync(config, { force: true });
  if (existsSync(log)) rmSync(log, { force: true });
  // Chrome may hold files for a moment after it stops (seen on Windows).
  for (const d of [dir, cache]) rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

if (failures.length === 0) console.log('\nE2E SIGN-IN PASSED');
else console.log(`\nE2E SIGN-IN FAILED (${failures.length})\n${failures.map((f) => `- ${f}`).join('\n')}`);
process.exit(failures.length === 0 ? 0 : 1);
