<p align="center">
  <a href="https://unknown-333.github.io/Lightpath/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="brand/logo/svg/lightpath-lockup-horizontal-reversed.svg">
      <img alt="Lightpath" src="brand/logo/svg/lightpath-lockup-horizontal-colour.svg" height="64">
    </picture>
  </a>
</p>

<p align="center"><b>See the exact lines one click ran, in the browser and on the server.</b><br>An MCP server for coding agents working on React + Node apps.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@lightpath-dev/cli"><img alt="npm" src="https://img.shields.io/npm/v/@lightpath-dev/cli?label=npm&color=cb3837"></a>
  <a href="https://github.com/Unknown-333/Lightpath/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Unknown-333/Lightpath/actions/workflows/ci.yml/badge.svg"></a>
  <a href="#mcp-tools"><img alt="MCP server" src="https://img.shields.io/badge/MCP-server-4f46e5"></a>
  <a href="#quick-start"><img alt="Node 22.12+" src="https://img.shields.io/badge/node-22.12%2B-339933"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <a href="https://glama.ai/mcp/servers/Unknown-333/Lightpath"><img alt="Unknown-333/Lightpath MCP server" src="https://glama.ai/mcp/servers/Unknown-333/Lightpath/badges/score.svg"></a>
</p>

<p align="center">
  <a href="https://unknown-333.github.io/Lightpath/"><b>Website</b></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/LAUNCH_CASE_STUDY.md">Case study</a> ·
  <a href="https://dev.to/unknown333/my-debugging-tool-was-reporting-lines-that-never-ran-heres-how-v8-coverage-fooled-me-12jb">Blog</a> ·
  <a href="https://github.com/Unknown-333/Lightpath/releases/latest">Release notes</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">If it helps you, a ⭐ helps others find it.</p>

<p align="center">
  <a href="docs/media/promo/lightpath-promo-16x9.mp4"><img alt="The Lightpath promo film: a click on Mark as paid leaves Outstanding unchanged. A pink thread follows the click into server/services/ledger.ts, where getSummary lines 16-27 did not run. After a one-line fix, the click runs them and Outstanding drops." src="docs/media/promo/lightpath-promo.gif" width="640"></a><br>
  <a href="docs/media/promo/lightpath-promo-16x9.mp4">Watch the 29-second film</a>
</p>

---

**Playwright shows your agent the page. Lightpath shows it the code that ran.**

Lightpath is an MCP server for React + Node apps: your agent clicks a button in your running app and gets back the lines that click ran, in the browser and on the server, from V8's own coverage.

See it first, with nothing to set up: `npx @lightpath-dev/cli try` runs a small demo app with a planted bug and shows the trace your agent would read ([docs/try.md](docs/try.md)).

Next.js apps work too, under `next dev`: [docs/nextjs.md](docs/nextjs.md).

```sh
npx @lightpath-dev/cli init --agent claude-code   # or: cursor, vscode, kiro, other
npx @lightpath-dev/cli doctor
```

Restart your agent and tell it the bug: "I click Mark as paid and Outstanding doesn't drop." It calls `run_action` and gets:

```
POST /api/invoices/INV-2041/pay → 200 [node, 8 ms]
  …
  server/services/ledger.ts
    getSummary 14-28 ×1 not run: 16-27
    markPaid 38-46 ×1
```

`getSummary` ran but skipped lines 16-27, where the totals are summed: it returned a stale cache. That is part of a real answer from a [one-run case study](docs/LAUNCH_CASE_STUDY.md) on a planted bug, where the agent without Lightpath fixed it too.

![In tududi, a user reports that "Plan your day" lists low-priority tasks first. The agent clicks the link with run_action, the trace shows GET /api/daily-plan/candidates ran orderCandidates in ranking.js, and the agent flips the priority comparison](docs/media/tududi-demo.gif)

**Works with Playwright MCP.**

- [Playwright MCP](https://github.com/microsoft/playwright-mcp) lets your agent see the page and click through it. Lightpath shows the code each click ran.
- One command sets up both on the same browser: `npx @lightpath-dev/cli init --agent claude-code --with-playwright`
- How it fits together: [Lightpath + Playwright MCP](#lightpath--playwright-mcp).

## Quick start

In your app's folder (React in the browser, a Node server, a `dev` script in `package.json`):

```sh
npx @lightpath-dev/cli init --agent claude-code   # or: cursor, vscode, kiro, other
npx @lightpath-dev/cli doctor                     # checks what init wrote
# restart your agent, then tell it the bug: "I click Save and the list doesn't update"
```

That's all. The first time the agent calls a Lightpath tool, Lightpath starts your dev server and its own browser by itself, and stops them when the agent closes.

Needs Node.js 22.12+ and Chrome or Edge. What changed: [latest release notes](https://github.com/Unknown-333/Lightpath/releases/latest), [CHANGELOG](CHANGELOG.md).

## What your agent gets

This is an agent's `run_action` call on this repo's small example app, `examples/invoices`, from an earlier recorded run with a planted bug, and the start of what came back (cut where it says `…`; the full answer is in [the transcript](docs/media/demo-run/transcript.jsonl)). It is shown here instead of the GIF's tududi trace because it is short enough to read whole:

```
run_action  target: button "Mark as paid"  within: "Kestrel Labs"

Trace t_dw649hdbx0jj: button: Mark as paid
action: click button "Mark as paid" within "Kestrel Labs" (boundary press, settled quiet)
page: http://localhost:5174/
request: POST /api/invoices/INV-2041/pay → 200 (node, 4 ms)

before POST /api/invoices/INV-2041/pay [browser]
  src/api.ts
    payInvoice 31-33 ×1
  src/App.tsx
    App 14-103 ×2 not run: 22-28, 35-42, 96-98
    pay 31-43 ×1 not run: 35-42
  …
POST /api/invoices/INV-2041/pay → 200 [node, 4 ms]
  server/data.ts
    findInvoice 85-87 ×1
    (anonymous) 86 ×1
  server/routes/invoices.ts
    payInvoice 9-20 ×1 not run: 14-19
  server/services/ledger.ts
    getSummary 14-28 ×1 not run: 16-27
    markPaid 38-46 ×1
after the response [browser]
  …
```

Each function that ran is listed with its lines, how often it was called, and the lines inside it that did **not** run. Here `getSummary` ran, but lines 16-27, where the totals are summed, didn't: it returned a cached copy. That's the bug, and the agent said so in its answer.

0.1.2 fixed lines that showed as run when they didn't: untaken `else if` and `switch` branches, and the untaken arm of a multi-line ternary or `&&`. When a call throws, V8 has no count for the lines after it. When the throw is a `throw` in your code, the trace marks them unknown and names the line that threw ([limits](docs/nextjs.md#limits)). pnpm accuracy checks every line of small Node and React apps against results written by hand ([D-149](decisions.md), [D-153](decisions.md)).

Every answer is at most 16,000 characters (about 4,000 tokens). When a trace is bigger, the least-used files are left out and the last line says how to see them with `get_trace` ([D-109](decisions.md), checked in `pnpm e2e`).

## MCP tools

| Tool                   | What it does                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| `run_action`           | Clicks a button or link, or presses Enter or Space, in your app, and returns that click's trace  |
| `run_request`          | Sends one HTTP request to your app on localhost and returns the backend code it ran (no browser) |
| `find_code_for_action` | The latest trace for an action by its label, without acting ("which code handles Checkout?")     |
| `get_trace`            | One file or function of a trace, line by line, with the lines that didn't run marked             |
| `diff_traces`          | Two traces of the same action, before and after a fix: what ran in only one                      |
| `list_traces`          | Recent actions, newest first, with their trace ids                                               |

`run_action` can fill form fields first, for example to sign in. A plain-text `fill` target such as `password` finds the field by its label or placeholder ([D-169](decisions.md)). The values it types never appear in any output. The whole tool list is under 4,000 characters, so it costs your agent little context (`packages/mcp/test/output.test.ts`).

Options on `run_action`, new in 0.1.1:

| Option        | What it does                                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `compareTo`   | Re-runs the action and returns the new trace plus what ran in only one of the two, so a fix is checked in one call ([D-144](decisions.md), `scripts/e2e-invoices-fix.mjs`)     |
| `times`       | Repeats the same action, up to 5 times, in one call and one trace ([D-142](decisions.md))                                                                                      |
| `includeCode` | Adds the code of the lines that ran, with not-run lines folded. Off by default, because it makes answers about 4-6 times longer ([D-145](decisions.md), [D-146](decisions.md)) |
| `follow`      | New in 0.1.6: later requests whose path contains this text, like a job's polls, join the trace ([docs](docs/follow-requests.md), [D-164](decisions.md))                        |

When a target isn't found, the answer names the closest buttons and links on the page, and says when the page is a sign-in form ([D-139](decisions.md)). On a sign-in form it also names `npx @lightpath-dev/cli login`, so a person can sign in once ([below](#apps-behind-a-sign-in-page)). Code in any answer is redacted the same way as everything else: keys and tokens written in your source come back as `[redacted]`.

## Set up your agent

One command in your project folder. Each writes the agent's MCP config, a `lightpath.config.json` with your dev command, and a short block in `AGENTS.md` (and `CLAUDE.md` if you have one) that tells the agent when to use Lightpath.

| Agent       | Command                                           | Writes                    | Guide                                                    |
| ----------- | ------------------------------------------------- | ------------------------- | -------------------------------------------------------- |
| Claude Code | `npx @lightpath-dev/cli init --agent claude-code` | `.mcp.json`               | [docs/agents/claude-code.md](docs/agents/claude-code.md) |
| Cursor      | `npx @lightpath-dev/cli init --agent cursor`      | `.cursor/mcp.json`        | [docs/agents/cursor.md](docs/agents/cursor.md)           |
| VS Code     | `npx @lightpath-dev/cli init --agent vscode`      | `.vscode/mcp.json`        | [docs/agents/vscode.md](docs/agents/vscode.md)           |
| Kiro        | `npx @lightpath-dev/cli init --agent kiro`        | `.kiro/settings/mcp.json` | [docs/agents/kiro.md](docs/agents/kiro.md)               |
| Other       | `npx @lightpath-dev/cli init --agent other`       | no client config          | [Any MCP client](#any-mcp-client)                        |

What is tested: CI runs all five `init` commands on Linux, macOS and Windows with no agent installed, starts the server each config names (for `other`, the entry it prints), lists its tools, and runs `doctor` (`scripts/setup-check.mjs`). Only Kiro (kiro-cli 2.37.0) has run Lightpath for real, in the benchmark and the GIF. How Claude Code, Cursor and VS Code pick and call MCP tools is **from their docs**, not tested here.

Other servers in the config file stay. Running init again changes nothing. On Windows, init writes `cmd /c npx …`, which doesn't run on macOS or Linux, so a teammate there runs init again; `doctor` flags the wrong form.

### One-click install

[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_Lightpath_MCP-0098FF)](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522lightpath%2522%252C%2522type%2522%253A%2522stdio%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522%2540lightpath-dev%252Fcli%2522%252C%2522mcp%2522%255D%257D)

The button adds only the MCP server, in the macOS and Linux form (`npx`). It doesn't write `lightpath.config.json` or the `AGENTS.md` block, so auto-start stays off and the agent isn't told when to use Lightpath: run `init` for those. On Windows, run `init` instead, because it writes `cmd /c npx`. The link format is from [VS Code's docs](https://code.visualstudio.com/api/extension-guides/ai/mcp).

Cursor documents only a `cursor://` link ([Cursor's docs](https://cursor.com/docs/context/mcp/install-links)), and a GitHub page links only to `http` and `https` addresses. The **Add to Cursor** button is on [the site](https://unknown-333.github.io/Lightpath/#start), under the Cursor tab. Clicking either button was not tested here.

## Any MCP client

For a client without its own `init` (`--agent other` prints this entry and writes no client config). Add it to the client's MCP config:

```json
{
  "mcpServers": {
    "lightpath": {
      "command": "npx",
      "args": ["-y", "@lightpath-dev/cli", "mcp"]
    }
  }
}
```

- On Windows, use `"command": "cmd"` and `"args": ["/c", "npx", "-y", "@lightpath-dev/cli", "mcp"]`, the form `init` writes.
- VS Code reads `"servers"` instead of `"mcpServers"`, and each entry has `"type": "stdio"`.
- `init` pins the version, like `@lightpath-dev/cli@0.1.2`, so `lightpath mcp` and `lightpath dev` match.
- Auto-start needs a `lightpath.config.json` with your dev command; `init --agent other` writes it, with the `AGENTS.md` block.

It should work in clients that start a stdio MCP server, such as Windsurf, Cline, Zed, Continue, Codex CLI, Gemini CLI and Claude Desktop. None of them is tested.

## Lightpath + Playwright MCP

[Playwright MCP](https://github.com/microsoft/playwright-mcp) lets your agent see the page and click through it. Lightpath shows the code each click ran. Set `"cdpPort"` and both work on the same browser: Playwright MCP attaches to the browser `lightpath dev` opened, and every click it makes there is traced.

```bash
npx @lightpath-dev/cli init --agent claude-code --with-playwright
```

That adds `"cdpPort": 9333` to `lightpath.config.json` and a second server next to `lightpath`:

```json
{
  "mcpServers": {
    "lightpath": { "command": "npx", "args": ["-y", "@lightpath-dev/cli", "mcp"] },
    "playwright": {
      "command": "npx",
      "args": ["-y", "@playwright/mcp@0.0.88", "--cdp-endpoint", "http://127.0.0.1:9333"]
    }
  }
}
```

1. Start `lightpath dev`, or have the agent call a Lightpath tool first so auto-start does. Chrome then listens on 127.0.0.1:9333.
2. The agent drives the page with Playwright MCP, like `browser_snapshot`, then `browser_click`.
3. The agent reads what that click ran with Lightpath's `find_code_for_action` (words from the label), `list_traces` or `get_trace`.

- Any program on your computer can drive that browser while `lightpath dev` runs. The port is off unless you set `"cdpPort"`.
- With the port on, clicks are traced from the mouse release, so `pointerdown` and `mousedown` handlers aren't in click traces. Playwright MCP's click sends its release without waiting, and Chrome drops a release that comes while Lightpath reads coverage at the press.
- Only the page `lightpath dev` opened is traced. A tab that Playwright MCP opens itself isn't.
- On Windows, `init` writes both servers with `"command": "cmd"` and `"args": ["/c", "npx", ...]`.
- Tested with `@playwright/mcp` 0.0.88 on the example invoices app (`scripts/e2e-playwright-mcp.mjs`).

## Apps behind a sign-in page

New in 0.1.6. A person signs in once with a test account, and `lightpath dev` starts signed in from then on:

```sh
npx @lightpath-dev/cli init --profile   # sets "profile": true in lightpath.config.json
npx @lightpath-dev/cli login http://localhost:5173/login   # your sign-in page; sign in, then close the window
```

Without a URL, `login` opens `"url"` from `lightpath.config.json`.

`lightpath login` never reads, types or stores a password. The cookies stay in your user cache folder, outside the project; `lightpath profile clear` deletes them. Details and limits (OAuth pages, Google sign-in): [docs/sign-in.md](docs/sign-in.md) ([D-163](decisions.md)).

## A trace as a web page

New in 0.1.6. `lightpath open` writes one trace as one HTML file and opens it in your browser, with each file's code and every line marked "ran ×N", "not run" or "unknown":

```sh
npx @lightpath-dev/cli open last
```

The file goes to `.lightpath/html/`, is redacted like every answer, and loads nothing from the network, so you can send it to someone. It needs `lightpath dev` running: traces live in its memory. [docs/html-trace.md](docs/html-trace.md) ([D-165](decisions.md)).

## Playwright Test

New in 0.1.6. `@lightpath-dev/playwright` gives Playwright Test a `test` whose report shows the code each click ran:

```sh
npm install -D @lightpath-dev/playwright @playwright/test
```

```ts
import { expect, test } from '@lightpath-dev/playwright';
```

It needs `lightpath dev` running with `"cdpPort"` set. Without it, your tests run as before. Only Playwright worker 0 is traced, so use `--workers=1` for traces in every test. Setup and limits: [docs/playwright-test.md](docs/playwright-test.md) ([D-166](decisions.md)).

## API tests

New in 0.1.8. `@lightpath-dev/api-test` starts your Node API under Lightpath while `node --test` or Vitest runs, and each test's output shows the server code its requests ran:

```sh
npm install -D @lightpath-dev/api-test
```

```ts
import { startApp } from '@lightpath-dev/api-test';
```

It sends requests one at a time, so each trace is that request's own, and your suite is slower. `LIGHTPATH_API_TEST=0` turns it off. Setup and limits: [docs/api-test.md](docs/api-test.md) ([D-180](decisions.md)).

## How it works

```
 Lightpath's browser ──(V8 coverage over DevTools)──┐
       │ click → request + x-lightpath-trace         │
       ▼                                             ▼
 your Node server ──(in-process agent)──────► lightpath daemon ──► MCP (your agent), terminal, VS Code
```

| Part           | How                                                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Browser        | V8 precise coverage over the Chrome DevTools Protocol. Reading it resets the counters, so a read before and after a click gives exactly that click's code                      |
| Click boundary | A capture `pointerdown` listener pauses the page for the read, before your handlers run ([ADR 0003](docs/adr/0003-click-boundary.md))                                          |
| Agent clicks   | `run_action` acts in the browser Lightpath opened, through Playwright, on 127.0.0.1 with the daemon's token. No debug port is opened ([ADR 0007](docs/adr/0007-run-action.md)) |
| Node backend   | An agent preloaded with `--require` brackets each HTTP request with coverage reads, using `diagnostics_channel`                                                                |
| Joining them   | Requests from the click carry an `x-lightpath-trace` header                                                                                                                    |
| Mapping        | Byte offsets → lines → source maps → your files, in a pure, tested pipeline                                                                                                    |

No code changes to your app. The daemon listens on `127.0.0.1` and needs a token. Nothing leaves your machine. Secrets in URLs, `key=value` pairs, `Bearer` tokens and JWT-like strings become `[redacted]` in every answer, and request and response bodies and headers are never collected ([D-123](decisions.md), `packages/mcp/test/redact.test.ts`, `pnpm e2e`).

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PROTOCOL.md](docs/PROTOCOL.md), [docs/adr](docs/adr).

## Limits

- Chromium browsers only (Chrome or Edge): precise coverage is a DevTools Protocol feature.
- Node backends. A Python agent is a preview and isn't joined into click traces yet.
- `run_action` does click, Enter and Space, with fields filled first. Not hover, drag, file upload, dialogs, popups or iframes ([docs/design/agent-loop.md](docs/design/agent-loop.md), section 15).
- Next.js 16.5.x under `next dev` is traced, not `next build && next start` ([docs/nextjs.md](docs/nextjs.md)).
- Not traced yet: WebSocket messages (socket.io), Web Workers, worker threads.
- Lines can show as run after a call that threw when Lightpath finds no `throw` to follow: a runtime or library error in a call that isn't awaited, a `throw` inside a callback, or a function called under another name ([docs/nextjs.md](docs/nextjs.md#limits)).
- Overlapping requests in one process can't be told apart; their traces say "overlapped". When a timer the request didn't start fires during it, the trace says "other async work ran during this request"; its lines may be in the trace ([docs/shared-isolate.md](docs/shared-isolate.md), [D-167](decisions.md)).
- In very large apps (over about 3,000 React components in dev mode), clicks are traced from the mouse release, so `pointerdown` and `mousedown` handlers are left out.
- webpack needs source maps in development (`devtool: 'eval-cheap-module-source-map'`); Lightpath says so when they're missing. Vite needs nothing.
- A Node server bundled with esbuild or webpack needs a source map; what each webpack `devtool` shows: [docs/bundled-backends.md](docs/bundled-backends.md) ([D-172](decisions.md)).
- Service workers are off in Lightpath's browser, so requests stay visible to it. Offline mode and push don't work there.
- A click's trace closes after `maxSettleMs` (5,000 ms) even if requests are still running. The answer then names them, and lines marked "not run" may only be not run yet. Requests that start later, like progress polls, join only with `follow`.

Found another? [Open an issue](https://github.com/Unknown-333/Lightpath/issues) with your stack and what you clicked.

## Troubleshooting

Run `npx @lightpath-dev/cli doctor` in your project folder first. These are the messages you may see, and the fix:

| Message                                                                    | Fix                                                                                                                    |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `Lightpath couldn't start a Chromium-based browser`                        | Install Google Chrome or Microsoft Edge, or run `npx playwright@1.64.1 install chromium`                               |
| `starts a bare npx, which a client can't start on Windows without a shell` | Run `npx @lightpath-dev/cli init --agent <agent>` again on this machine; it writes `cmd /c npx`                        |
| `starts "cmd", which exists only on Windows`                               | Run `npx @lightpath-dev/cli init --agent <agent>` again on this machine; it writes `npx`                               |
| `webpack is serving your code without source maps (devtool 'eval')`        | Set `devtool: 'eval-cheap-module-source-map'` in your webpack config for development                                   |
| `Lightpath isn't running in <folder>`                                      | Run `npx @lightpath-dev/cli dev -- npm run dev`, or set `"autoStart": true` and `"command"` in `lightpath.config.json` |
| `stale .lightpath/daemon.json (port <n> not answering); delete it`         | Delete `.lightpath/daemon.json`; `lightpath dev` writes a new one                                                      |

## Uninstall

`init` writes these, and nothing else:

1. The `"lightpath"` entry in your agent's MCP config: `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json` or `.kiro/settings/mcp.json`. Delete that entry; other servers there are yours. `--agent other` writes no client config, so remove the entry you pasted.
2. `lightpath.config.json`. Delete it.
3. The block from `<!-- lightpath:start -->` to `<!-- lightpath:end -->` in `AGENTS.md`, and in `CLAUDE.md` if you have one. Delete the block.

`lightpath dev` also writes a `.lightpath` folder in your project; delete it. A server added with a one-click button is removed in the editor's MCP server list. Nothing is installed globally: `npx` runs Lightpath from npm's cache.

## Without an agent

`lightpath dev` runs your dev command and opens your app; each click prints its code path in the terminal:

```sh
npx @lightpath-dev/cli dev -- npm run dev
```

```
◆ button: Checkout 335 ms
  → POST /api/orders 201
  ├─ src/Cart.tsx :11-14, 16-19, 21-28, 30-33, 35-44, 46-48, 50 ×4
  ├─ server/routes/orders.ts :11-14, 19-21, 25, 29, 31-33, 38-40
  └─ server/services/pricing.ts :12-19, 21-22, 26-33
```

(From the example shop, cut to 3 of its 8 files.) A [VS Code extension](https://marketplace.visualstudio.com/items?itemName=lightpath-dev.lightpath-vscode) (0.0.1) lights up the lines that ran in your editor and can replay a click file by file.

### Config file

Flags are enough for most apps. To save them, or to hide generated code, put a `lightpath.config.json` next to your `package.json` (`init` writes one):

```json
{
  "$schema": "./node_modules/@lightpath-dev/cli/lightpath.config.schema.json",
  "command": "npm run dev",
  "autoStart": true,
  "ignore": ["src/generated/**", "*.gen.ts"]
}
```

| Key                       | What it does                                                                                                                                                                                                                                                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command`                 | Your dev command. A string runs in a shell; a list runs as is                                                                                                                                                                                                                                            |
| `autoStart`               | Lets `lightpath mcp` start `lightpath dev` the first time a tool needs it                                                                                                                                                                                                                                |
| `url`                     | Your app's URL, if Lightpath can't find it in the command's output                                                                                                                                                                                                                                       |
| `webRoot`                 | The folder your dev server serves from, if it isn't this one                                                                                                                                                                                                                                             |
| `backend`                 | Remote API origins to link to clicks. Local ones on any port are linked already                                                                                                                                                                                                                          |
| `roots`                   | Folders whose files show in traces (default: this one)                                                                                                                                                                                                                                                   |
| `ignore`                  | Globs for files to leave out of traces                                                                                                                                                                                                                                                                   |
| `settleMs`, `maxSettleMs` | How long a click waits for quiet (300 ms) and at most (5,000 ms)                                                                                                                                                                                                                                         |
| `follow`                  | The default `follow` text for `run_action` calls that pass none ([docs/follow-requests.md](docs/follow-requests.md))                                                                                                                                                                                     |
| `browser`, `headless`     | `browser: false` traces backend requests only; `headless: true` hides the window                                                                                                                                                                                                                         |
| `profile`                 | `true` keeps the browser's cookies and sign-ins between runs (off by default). They are saved in your user cache folder, outside the project, for whatever sites you sign in to; on macOS and Linux the browser encrypts them only weakly, so use a test account. `lightpath profile clear` deletes them |
| `cdpPort`                 | Opens Chrome's debugging port on 127.0.0.1 at this port (off by default), for [Playwright MCP](#lightpath--playwright-mcp). Any program on your computer can drive the browser while it runs                                                                                                             |

A flag on the command line wins over the file. Unknown keys are errors, so typos don't pass silently.

## Performance

For development, not production or load tests. Measured on Windows 11 with a Ryzen 7 9700X ([bench/README.md](bench/README.md)):

| What                                                | Cost                     |
| --------------------------------------------------- | ------------------------ |
| Backend request, Express/Fastify/Nest examples      | 4 to 6 ms extra          |
| Backend request, about 50,000 functions             | about 50 ms extra        |
| Click pause, 100 React components                   | 2.4 ms p50, 3.0 ms p99   |
| Click pause, 3,000 React components                 | 7.9 ms p50, 11.3 ms p99  |
| Click pause, Actual Budget (about 35,000 functions) | 15.9 ms p50, 19.8 ms p99 |

## Tested on real apps

| App                                                                               | Stack                                 | Result                                              |
| --------------------------------------------------------------------------------- | ------------------------------------- | --------------------------------------------------- |
| [stepful/fullstack_boilerplate](https://github.com/stepful/fullstack_boilerplate) | React + Vite, Fastify under `ts-node` | Works with no flags                                 |
| [chrisvel/tududi](https://github.com/chrisvel/tududi)                             | React + webpack, Express              | Works once webpack has source maps                  |
| [actualbudget/actual](https://github.com/actualbudget/actual)                     | React 19 + Vite, bundled Express 5    | Works, 263 frontend files on one click              |
| [louislam/uptime-kuma](https://github.com/louislam/uptime-kuma)                   | Vue + Vite, Express + socket.io       | Works for HTTP requests; socket.io messages not yet |

Details: [docs/tested-apps.md](docs/tested-apps.md).

## Try it on the example apps

```sh
git clone https://github.com/Unknown-333/Lightpath.git
cd Lightpath
corepack pnpm install
corepack pnpm build
corepack pnpm --filter invoices lightpath   # the app in the GIF; or: --filter shop
```

## Packages

| Package                                            | What it does                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| [`@lightpath-dev/cli`](packages/cli)               | `lightpath init`, `mcp`, `dev`, `doctor`, `login`, `open`, `try` |
| [`@lightpath-dev/playwright`](packages/playwright) | Playwright Test fixture: traces in each test's report            |
| [`@lightpath-dev/api-test`](packages/api-test)     | Node API tests: each test's trace in its output                  |
| [`@lightpath-dev/mcp`](packages/mcp)               | The MCP tools                                                    |
| [`@lightpath-dev/daemon`](packages/daemon)         | Receives coverage, builds traces, runs actions                   |
| [`@lightpath-dev/browser`](packages/browser)       | Chrome launcher, click boundary, frontend coverage               |
| [`@lightpath-dev/node-agent`](packages/node-agent) | Runs inside your Node process; no dependencies                   |
| [`@lightpath-dev/core`](packages/core)             | Coverage ranges to source lines; pure and fully tested           |
| [`@lightpath-dev/protocol`](packages/protocol)     | Message schemas and the daemon client                            |
| [`lightpath-vscode`](extensions/vscode)            | Editor highlights and replay (0.0.1)                             |
| [`lightpath-agent`](agents/python) (PyPI)          | Python agent with WSGI and ASGI middleware (preview)             |

## Roadmap

What shipped, what is being built now and what comes later: [docs/ROADMAP.md](docs/ROADMAP.md). Changes: [CHANGELOG.md](CHANGELOG.md).

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md); `corepack pnpm check` runs what CI runs. Good first issues are labelled [`good first issue`](https://github.com/Unknown-333/Lightpath/labels/good%20first%20issue).

## License

[MIT](LICENSE)
