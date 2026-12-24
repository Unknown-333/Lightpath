# One trace as one HTML page: `lightpath open`

`lightpath open` turns one trace into a single HTML file you can send to someone else. They open it in any browser and see what the click ran: the requests, each file's code with every line marked, and the browser and server parts apart. The file needs nothing else: no Lightpath, no network, no project checkout.

![The page for "Mark as paid" on Kestrel Labs with the README demo bug planted: getSummary's lines 16-27 are marked "not run"](media/html-trace.png)

## Use it

`open` is new after 0.1.5: it is in the repo now and ships with the next release.

With `lightpath dev` running (or started by your agent), do the action, then:

```sh
npx @lightpath-dev/cli open last          # the newest trace; opens it in your browser
npx @lightpath-dev/cli open t_abc123def456 # a trace by id (list_traces shows ids)
npx @lightpath-dev/cli open last --no-open # only print the file path
```

The file is written to `.lightpath/html/<traceId>.html` in your project. That folder has its own `.gitignore`, so the page is not committed by accident. `--root <dir>` looks for the running Lightpath from another folder, as `lightpath mcp --root` does.

Traces are kept in the memory of `lightpath dev` (the last 200), so they are gone once it stops. Then `open` says so and prints the command to start it again. Do the action again, then run `lightpath open last`.

## What the page shows

- The action label, trace id, start time, how long it took, and whether it was a browser action or a backend request (`run_request`).
- Errors, failed requests, and the timeout line when the trace closed with requests still running.
- **Left out**: scripts Lightpath leaves out of every trace (`node_modules`, files with no source map, ...), files whose source could not be read, files changed after the trace, and files whose code was left out to keep the page small.
- The requests, then what ran in order: each phase (browser code before a request, the request on the server, the browser after the response) with its files and functions, as `get_trace` prints them.
- Each file's source, under **Browser code** and **Server code**. Every line has a mark in words, not only colour:

| Mark      | Meaning                                                                                       |
| --------- | --------------------------------------------------------------------------------------------- |
| ● ran ×N  | the line ran N times in this action                                                           |
| ○ not run | the line is in a function that ran, and it did not run                                        |
| ? unknown | no count: a call threw before it, and its catch ran                                           |
| (none)    | no data for this action: blank lines, comments, types, or code outside the functions that ran |

A line that ran but had a part that did not (the `throw` after an `if`) says `// part not run: ...` after the code. "Hide lines with no mark" leaves only the marked lines.

## What it hides

Every string in the page goes through the same redaction as Lightpath's MCP answers before it is HTML-escaped:

- runtime text (labels, request paths, error messages): query values and `key=value` pairs whose name holds `token`, `key`, `secret`, `pass`, `auth`, `session` or `sig`, bearer tokens and JWT-like strings;
- source code: string literals assigned to such names, bearer tokens, JWTs, well-known key formats (Stripe, AWS, GitHub, Slack, Google) and PEM private keys. Line numbers never move.

Values typed with `run_action`'s `fill` are not stored in the trace, so the page cannot hide them by value. `get_trace` has the same limit. Read the page before you send it if a form's value could show up in an error message.

The page has no script and a Content-Security-Policy of `default-src 'none'`, so it loads nothing, even from a string that got through.

## Limits

- At most 4,000,000 characters of source per page, most-used files first. Past that, a file shows its line numbers and marks without code, and **Left out** names it.
- A file over 3,000 lines shows its marked lines with 4 lines around each.
- A line over 1,000 characters (minified code) is cut, with how much was cut.
- A file Lightpath can't read from the workspace (outside the project, or deleted) shows line numbers only.
- Line numbers come from the file as it is now. A file changed after the trace gets a warning, and its marks may not match.
- Dark mode follows the reader's system setting.

How it was built and why the code is shown by default: [decisions.md, D-165](../decisions.md).
