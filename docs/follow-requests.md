# Following later requests after a click (`follow`)

A click's trace closes when the page has been quiet for `settleMs` (300 ms), or at `timeoutMs` (5,000 ms by default). Some bugs come from a request that runs after that: a job's progress poll, a retry, a status check. The click's own trace looks fine, and the request that set the wrong state is not in it.

Example: a click starts an export. The page polls `/api/exports/<id>/progress`. The first poll comes before the job wrote anything and gets a 404, and the page shows "finished". Without `follow`, the click's trace has only `POST /api/exports`.

## How to use it

Pass `follow` to `run_action` with text from the path of the requests to keep:

```json
{ "target": "button \"Export CSV\"", "follow": "/api/exports/", "timeoutMs": 4000 }
```

- After the click settles, every fetch or XHR request whose path contains `/api/exports/` joins the same trace, until `timeoutMs` after the press.
- `timeoutMs` is the existing parameter: 500 to 30,000 ms. Without it, the window ends `maxSettleMs` (5,000 ms) after the press. A slow job needs a larger `timeoutMs`.
- `follow` is plain text, matched against the path only (not the query). It is not a pattern.
- The next `run_action` call closes an open window at once, so it never waits the window out.
- `"follow": "/api/exports/"` in `lightpath.config.json` is the default for `run_action` calls that pass none.

## What the answer shows

Each joined request is marked `follow-up` and gets its own block, with its status and the server lines it ran. The blocks come after the click's own phases:

```
request: POST /api/exports → 202 (node, 4 ms)
request: GET /api/exports/exp-2/progress → 404 (node, 5 ms, follow-up)
request: GET /api/exports/exp-2/progress → 200 (node, 4 ms, follow-up)
failed requests: 1 (first: GET /api/exports/exp-2/progress → 404)
follow: 2 requests to paths containing "/api/exports/" joined after the click settled (window 3,683 ms); they are marked follow-up.
...
follow-up: GET /api/exports/exp-2/progress → 404 [node, 5 ms]
  server/routes/exports.ts
    exportProgress 20-27 ×1 not run: 26
follow-up: GET /api/exports/exp-2/progress → 200 [node, 4 ms]
  server/routes/exports.ts
    exportProgress 20-27 ×1 not run: 23-25
```

(From `scripts/e2e-invoices-follow.mjs`, shortened.)

- Follow-ups are never folded into the "in 3 or more requests" section, so each poll keeps its own lines.
- A poll handler that also runs while the app is idle is not marked background inside a follow-up.
- When the window closes with matching requests still running, the `follow:` line names up to 5 of them (method and path, no query). Their server lines can arrive later; `get_trace` then shows them.
- When nothing matched, the line says `no request path contained "..."`.
- `lightpath dev` prints the same `follow:` line, and the settle `timeout:` line, under each trace. A trace with an open window prints once, when the window closes.

## Limits

- Fetch and XHR only. WebSocket and EventSource streams are not followed.
- Only requests Lightpath tags anyway: the app's own origin, `backend` origins and loopback. A remote API never gets the header.
- Server lines only. Browser code that runs during the window (the handler that reads the poll's answer) is not read, and errors or console lines in the window are not attached.
- Matching is by path text. Two jobs whose ids are only in the query string can't be told apart; use text from the path.
- A person's click during the window gets its own trace, and matching requests during that click go to it.
- If the page polls faster than `settleMs`, the click never goes quiet. The polls then join the click itself and the trace ends at `timeoutMs` with a `timeout:` line.

## Try it

`examples/invoices` has the export job behind a flag. With the flag off (the default), the app is unchanged.

```sh
pnpm build
node scripts/e2e-invoices-follow.mjs
```

The script sets `VITE_EXAMPLE_JOBS=1`, so the API serves `/api/exports` and the page shows an "Export CSV" button. Design record: `decisions.md` D-164.
