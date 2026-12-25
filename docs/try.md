# See a trace before you set anything up: `lightpath try`

`lightpath try` shows what Lightpath does in one command, on a small invoices app that ships inside the CLI. You need Node.js 22.12 or newer and Google Chrome or Microsoft Edge. Nothing else is installed, and nothing in your current folder is touched.

```sh
npx @lightpath-dev/cli try            # prints the trace, then opens it as a page
npx @lightpath-dev/cli try --no-open  # prints the trace and the page's path only (CI)
```

`try` is in `@lightpath-dev/cli` since 0.1.8.

## What it does

1. Copies the demo app to a new folder in your OS temp folder.
2. Starts it under `lightpath dev`, in a browser with no window, on a free port on 127.0.0.1.
3. Clicks **Mark as paid** in the **Kestrel Labs** row, the way your coding agent would with `run_action`.
4. Prints the trace your agent would read, then writes the same trace as a [`lightpath open`](html-trace.md) page and opens it.
5. Stops the app, the browser and Lightpath, and deletes the copy. Ctrl+C does the same. The page is kept in `<temp>/lightpath-try/`.

It takes a few seconds once npx has the package.

## The bug is planted

The demo is [`examples/invoices`](../examples/invoices) with one line removed: `markPaid()` in `server/services/ledger.ts` no longer clears the summary cache. So after a payment, `getSummary()` returns the old totals early, and **Outstanding** doesn't drop. The trace shows it:

```text
POST /api/invoices/INV-2041/pay → 200 [node, 4 ms]
  server/services/ledger.ts
    getSummary 14-28 ×1 not run: 16-27
    markPaid 38-46 ×1
```

Lines 16-27 are the summing code that should have run. This is the bug in the README demo, planted the same way `scripts/e2e-invoices-fix.mjs` plants it. It is there for the demo; your own app has its own bugs.

## Next: your own app

```sh
npx @lightpath-dev/cli init --agent claude-code   # or cursor, vscode, kiro, other
```

Then ask your agent about a bug you can click. The [README](../README.md) has the rest.

## What is in the package

`@lightpath-dev/cli` carries the demo in `demo/invoices/`, built when the package is packed (`scripts/build-try-demo.mjs`, D-171):

- `dist/`: the page, built with Vite. The app's code has its source map inline; React's chunk maps to `node_modules`, so traces leave it out.
- `server/` and `try-server.js`: the example's own routes and ledger compiled per file with tsc, each with its `.map`, and a small `node:http` server in place of Express.
- `src/`, `server/*.ts` and `try-server.ts`: the sources, so the trace and the page show the code.

It adds about 99 KB to the packed CLI (48,422 B to 147,220 B on 2026-12-24).

## When it fails

| What you see                             | What to do                                                                                                      |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `no Chromium-based browser could start`  | Install Google Chrome or Microsoft Edge, or run `npx playwright@1.64.1 install chromium`, then run `try` again. |
| `Lightpath needs Node.js 22.12 or newer` | Update Node.js.                                                                                                 |
| `the demo app is missing`                | Only in a clone of this repo: run `node scripts/build-try-demo.mjs` first.                                      |
| `lightpath dev exited before it started` | The last lines of its log are printed below the message.                                                        |

## Privacy

The app, Lightpath and the browser use 127.0.0.1 only. The demo page and the trace page load nothing from the network. `try` sends nothing off your machine.
