<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Unknown-333/Lightpath/main/brand/logo/svg/lightpath-lockup-horizontal-reversed.svg">
  <img alt="Lightpath" src="https://raw.githubusercontent.com/Unknown-333/Lightpath/main/brand/logo/svg/lightpath-lockup-horizontal-colour.svg" height="56">
</picture>

# @lightpath-dev/cli

[![npm](https://img.shields.io/npm/v/@lightpath-dev/cli?label=npm&color=cb3837)](https://www.npmjs.com/package/@lightpath-dev/cli)
[![CI](https://github.com/Unknown-333/Lightpath/actions/workflows/ci.yml/badge.svg)](https://github.com/Unknown-333/Lightpath/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/Unknown-333/Lightpath/blob/main/LICENSE)

**Show your coding agent the exact lines one click ran.**

Lightpath is an MCP server for React + Node apps. Your agent clicks a button in your running app and gets back the code that click ran, in the browser and on the server, line by line. It reads V8's own coverage, so it shows the lines that ran and the lines that did not.

See it first, with nothing to set up: `npx @lightpath-dev/cli try` runs a small demo app with a planted bug and shows the trace your agent would read ([how it works](https://github.com/Unknown-333/Lightpath/blob/main/docs/try.md)).

![In tududi, a user reports that "Plan your day" lists low-priority tasks first. The agent clicks the link with run_action, the trace shows GET /api/daily-plan/candidates ran orderCandidates in ranking.js, and the agent flips the priority comparison](https://raw.githubusercontent.com/Unknown-333/Lightpath/main/docs/media/tududi-demo.gif)

A real kiro-cli 2.37.0 run (claude-sonnet-5.5, 6 tool calls, 0.68 credits) on [tududi](https://github.com/chrisvel/tududi), an open-source task manager, run locally. Screens from tududi (MIT, © Tududi Developers), recoloured to Lightpath's palette. The bug was planted for the demo; tududi doesn't have it. Time is shortened. [How it was made](https://github.com/Unknown-333/Lightpath/tree/main/docs/media/tududi-run).

## Quick start

In your app's folder (React in the browser, a Node server, a `dev` script in `package.json`):

```sh
npx @lightpath-dev/cli init --agent claude-code   # or: cursor, vscode, kiro
npx @lightpath-dev/cli doctor                     # checks what init wrote
# restart your agent, then tell it the bug: "I click Save and the list doesn't update"
```

The first time the agent calls a Lightpath tool, Lightpath starts your dev server and its own browser by itself, and stops them when the agent closes. Needs Node.js 22.12+ and Chrome or Edge.

Without an agent, `npx @lightpath-dev/cli dev -- npm run dev` opens your app and prints each click's code path in the terminal.

## Commands

| Command                                                      | What it does                                                                                                          |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `lightpath init --agent <claude-code\|cursor\|vscode\|kiro>` | Writes that agent's MCP config, `lightpath.config.json` and the `AGENTS.md` block                                     |
| `lightpath mcp`                                              | MCP server over stdio: `run_action`, `run_request`, `find_code_for_action`, `get_trace`, `diff_traces`, `list_traces` |
| `lightpath dev`                                              | Runs your dev command with Lightpath and opens your app                                                               |
| `lightpath doctor`                                           | Checks Node, the browser, the agent, your config file and what init wrote                                             |
| `lightpath init --profile`                                   | Sets `"profile": true`, so sign-ins are kept between runs                                                             |
| `lightpath login [url]`                                      | Opens the browser on the saved profile so you sign in once, with a test account                                       |
| `lightpath open [traceId\|last]`                             | Writes one trace as a self-contained HTML page and opens it                                                           |
| `lightpath try`                                              | Runs a small demo app with a planted bug and prints the trace an agent would read                                     |

New in 0.1.8:

- [Next.js](https://github.com/Unknown-333/Lightpath/blob/main/docs/nextjs.md) 16.5.x under `next dev`: browser and server lines of a click, in your own files. Lines can still show as run after a throw with no `throw` in your code to follow ([limits](https://github.com/Unknown-333/Lightpath/blob/main/docs/nextjs.md#limits)).
- [`lightpath try`](https://github.com/Unknown-333/Lightpath/blob/main/docs/try.md): a demo app inside the CLI, one click, one trace, nothing to set up.
- [`@lightpath-dev/api-test`](https://github.com/Unknown-333/Lightpath/blob/main/docs/api-test.md): in `node --test` or Vitest API tests, each test shows the server code its requests ran.
- [Bundled Node backends](https://github.com/Unknown-333/Lightpath/blob/main/docs/bundled-backends.md): webpack bundles run from a parent folder, and webpack's `eval` modules, now show your files.
- `run_action`: a plain-text `fill` target such as `password` finds the field by its label or placeholder.

New in 0.1.6:

- [Sign in once](https://github.com/Unknown-333/Lightpath/blob/main/docs/sign-in.md) with `lightpath login`; `run_action`'s sign-in hint names `npx @lightpath-dev/cli login`.
- [`follow` on `run_action`](https://github.com/Unknown-333/Lightpath/blob/main/docs/follow-requests.md): later requests to one path, like a job's progress polls, join the click's trace.
- [`lightpath open`](https://github.com/Unknown-333/Lightpath/blob/main/docs/html-trace.md): one trace as one HTML page you can send to someone.
- [`@lightpath-dev/playwright`](https://github.com/Unknown-333/Lightpath/blob/main/docs/playwright-test.md): each Playwright Test report shows the code its clicks ran.
- [Shared isolate line](https://github.com/Unknown-333/Lightpath/blob/main/docs/shared-isolate.md): a Node trace says when a timer the request didn't start ran during it.

Everything stays on your machine: the daemon listens on `127.0.0.1` only and needs a token, and secrets are redacted in every tool answer.

## More

- [What your agent gets](https://github.com/Unknown-333/Lightpath#what-your-agent-gets) and [the MCP tools](https://github.com/Unknown-333/Lightpath#mcp-tools).
- [Set up per agent](https://github.com/Unknown-333/Lightpath#set-up-your-agent) and [how it works](https://github.com/Unknown-333/Lightpath#how-it-works).
- [The benchmark](https://github.com/Unknown-333/Lightpath/blob/main/docs/ROADMAP.md#does-it-help-an-agent): Lightpath didn't raise the fix rate, and the roadmap says so.
- [Limits](https://github.com/Unknown-333/Lightpath#limits) and [real apps it was tested on](https://github.com/Unknown-333/Lightpath#tested-on-real-apps).
- [Issues](https://github.com/Unknown-333/Lightpath/issues) and the [changelog](https://github.com/Unknown-333/Lightpath/blob/main/CHANGELOG.md).

MIT licensed.
