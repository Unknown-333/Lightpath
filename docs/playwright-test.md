# Lightpath in Playwright Test

`@lightpath-dev/playwright` gives Playwright Test a `test` whose `page` Lightpath traces. While `lightpath dev` runs your app, each test's report gets the trace of every click and Enter or Space press the test made: the browser and server files and lines that ran, and the lines inside each function that did not. When `lightpath dev` isn't running, `page` is Playwright's own and nothing changes. Decision: D-166 in [decisions.md](../decisions.md).

The package is new in this repository and is not on npm yet.

## Set it up

1. Install it next to Playwright Test:

   ```sh
   npm install -D @lightpath-dev/playwright @playwright/test
   ```

2. Turn on Lightpath's debugging port in `lightpath.config.json` (D-161). The fixture reaches Lightpath's browser through it:

   ```json
   { "command": "npm run dev", "cdpPort": 9333 }
   ```

3. Import `test` and `expect` from the package instead of `@playwright/test`:

   ```ts
   import { expect, test } from '@lightpath-dev/playwright';

   test('Mark as paid moves Kestrel Labs to paid', async ({ page }) => {
     await page.goto('/');
     const row = page.getByRole('row').filter({ hasText: 'Kestrel Labs' });
     await row.getByRole('button', { name: 'Mark as paid' }).click();
     await expect(page.getByText('INV-2041 marked as paid')).toBeVisible();
   });
   ```

   With your own fixtures, combine the two: `mergeTests(test, yourTest)` from `@playwright/test`.

4. Start the app under Lightpath, then run the tests with one worker:

   ```sh
   npx lightpath dev --headless
   npx playwright test --workers=1
   ```

The example is [examples/invoices/e2e](../examples/invoices/e2e). CI runs it with `node scripts/e2e-playwright-test.mjs` (job "Playwright Test fixture") and keeps the HTML report as the `playwright-test-report` artifact.

## What the report shows

Each trace is one text attachment, named `lightpath trace <n> (<what was clicked>)`. Its first lines name the trace id and the files that ran for the action, by side. Files of code that also runs while the page is idle (timers, polling) are left out of these two lines. The rest is the text that `get_trace` gives an agent, redacted and cut to 16,000 characters the same way. This one is from the example, with the README's demo bug planted (`markPaid()` no longer clears the summary cache):

```text
Lightpath trace t_b2olnczkt3ot: button: Mark as paid
browser files: src/api.ts, src/App.tsx, src/format.ts, src/InvoiceTable.tsx, src/SummaryCards.tsx
server files: server/data.ts, server/routes/invoices.ts, server/services/ledger.ts

Trace t_b2olnczkt3ot: button: Mark as paid
request: POST /api/invoices/INV-2041/pay → 200 (node, 8 ms)
...
POST /api/invoices/INV-2041/pay → 200 [node, 8 ms]
  server/data.ts
    findInvoice 85-87 ×1
  server/routes/invoices.ts
    payInvoice 9-20 ×1 not run: 13-19
  server/services/ledger.ts
    getSummary 14-28 ×1 not run: 16-27
    markPaid 38-46 ×1
```

`lightpath.json` lists the same traces for scripts: `{ "traces": [{ "id", "label", "browserFiles", "serverFiles" }] }`. A test that made no click or key press gets one `lightpath` note that says so. A test that couldn't be traced gets a `lightpath` note that says why and how to fix it.

## How it works

`lightpath dev` with `"cdpPort"` opens Chrome's debugging port on `127.0.0.1` (D-161). For each test, the fixture finds `.lightpath/daemon.json` from the Playwright config's folder upward, checks that the daemon answers, connects to Lightpath's Chrome with `chromium.connectOverCDP`, and hands the test the first page of its default context: the page Lightpath's collector instruments. During the test it listens to the daemon's trace feed. After the test it waits until the test's traces have not changed for 1 second (at most 8 seconds, for a click whose requests are still running), then attaches them.

## Limits

- Chromium only. In Firefox or WebKit the test runs on its own page and gets a note.
- One page. Lightpath's browser has one instrumented page, so only worker 0 uses it. Tests in other workers run on their own pages and get a note naming `--workers=1`. They still pass.
- Tests share that page. There is no fresh browser context per test: cookies, storage and the page's state carry over from one test to the next. Don't close the page, and don't use the `context` fixture for it.
- Clicks start at the mouse release while the debugging port is open (D-161), so `pointerdown` and `mousedown` handlers are not in click traces.
- Only clicks and Enter or Space presses open traces. Page loads, `page.goto` and `fill` don't.
- `baseURL` is applied to `page.goto` only. A relative URL in `waitForURL` or `toHaveURL` isn't resolved on Lightpath's page.
- Steps: traces are per test, not per `test.step`.
- Each traced test waits about 1 second after its last step, so its last click can settle and its backend lines arrive.
- Requests from two workers that reach the same server at the same time are marked "overlapped with another request" in the trace: their server lines may mix.
- Any program on this computer can drive Lightpath's browser while the debugging port is open (D-161).

Not checked: whether Playwright's `screenshot`, `video` and `trace` options record Lightpath's page.

## Nearby inputs, and where they are tested

| Input                                     | What happens                                          | Test                                                |
| ----------------------------------------- | ----------------------------------------------------- | --------------------------------------------------- |
| `lightpath dev` not running               | Playwright's own page, no attachment, the test passes | `scripts/e2e-playwright-test.mjs`, `detect.test.ts` |
| A discovery file left by a stopped daemon | Same as not running                                   | `packages/playwright/test/detect.test.ts`           |
| `lightpath dev` without `"cdpPort"`       | Own page, a note with the line to add                 | `detect.test.ts`                                    |
| The debugging port doesn't answer         | Own page, a note: restart `lightpath dev`             | `detect.test.ts`                                    |
| Firefox or WebKit                         | Own page, a note: Chromium only                       | `detect.test.ts`                                    |
| Two workers                               | Worker 0 traced, the other gets a note; both pass     | `scripts/e2e-playwright-test.mjs`                   |
| A click that sends no request             | A trace with browser files, `server files: none`      | `scripts/e2e-playwright-test.mjs`                   |
| A test that fails after its click         | It fails, and each attempt still has its trace        | `scripts/e2e-playwright-test.mjs`                   |
| Retries                                   | Each attempt has its own trace                        | `scripts/e2e-playwright-test.mjs`                   |
| A test with no click                      | One note: no trace opened                             | `packages/playwright/test/record.test.ts`           |
| Another page's request while a test runs  | Not in the test's traces (it has no trace header)     | `record.test.ts`                                    |
