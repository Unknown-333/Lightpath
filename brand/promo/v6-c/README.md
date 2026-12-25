# Lightpath promo v6, concept C: "Under the page" (draft)

A 26.5 s film at 60 fps, drawn in code with [Remotion](https://www.remotion.dev): React + SVG, IBM Plex (SIL OFL), Lightpath's palette. There is no sound, and the film reads muted. Design notes and the public skills used are in [RESEARCH.md](RESEARCH.md).

The dashboard is a drawing of `examples/invoices` (Harbor) in its hero theme. It is not a screenshot. Its clients, ids, amounts, dates and totals come from `examples/invoices/server/data.ts`.

## Shots

| Time        | Shot                    | On screen                                                                                                                                                                                                                                                                                 |
| ----------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.0-2.9 s   | Surface                 | The dashboard. The pointer presses Mark as paid on Kestrel Labs. The row turns Paid, and Outstanding stays `$42,485.50`, and its card gets a pink outline. "Playwright shows your agent the page."                                                                                                                          |
| 2.9-5.0 s   | Lens                    | A pink lens grows from the Outstanding card. The code of `server/services/ledger.ts` sits under it. "Lightpath shows it the code that ran."                                                                                                                                               |
| 5.0-14.0 s  | Under the number (hero) | The lens fills the frame. Lines 14 and 15 light, the light jumps to 28, and 16-27 stay dark under the stuck number. The trace's line `getSummary 14-28 ×1 not run: 16-27` sets in beside them. The camera drifts slowly down the dark block.                                              |
| 14.0-23.0 s | Fix, look again         | The camera goes down to `markPaid`, and `summaryCache = null; // the totals changed` types into line 45. Back at the card, the pointer clicks Mark as paid on Kestrel Labs again. Lines 14-28 all light, and `getSummary: now runs 16-27` sets in. The lens closes, and the cards change. |
| 23.0-26.5 s | End card                | The logo, "No changes to your app.", the README's install command, `github.com/Unknown-333/Lightpath`.                                                                                                                                                                                    |

## Where the content comes from

`prepare.mjs` reads it and stops if a line it needs is missing or has changed. Nothing that looks like code or tool output is typed into the scenes.

| Moment                  | Source                                                                                                                                                                                                                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The dashboard           | `examples/invoices/server/data.ts`, laid out like `src/App.tsx`, `SummaryCards.tsx` and `InvoiceTable.tsx`, in the colours of `src/theme-hero.css`                                                                                                                                                        |
| The code                | `examples/invoices/server/services/ledger.ts` lines 14-47, with the demo bug planted (the fix line taken out, so the file numbers the way the first trace saw it)                                                                                                                                         |
| The first trace         | `brand/promo/real/1-run_action.txt`: `getSummary 14-28 ×1 not run: 16-27`                                                                                                                                                                                                                                 |
| The fix                 | line 45 of `ledger.ts`: `summaryCache = null; // the totals changed`                                                                                                                                                                                                                                      |
| The second trace        | `brand/promo/real/2-compare.txt`, or `$V6_REAL/2-compare.txt` when it is set: `getSummary: now runs 16-27`                                                                                                                                                                                                |
| The cards after the fix | **TODO:** Outstanding comes from the Kestrel Labs re-capture (`$V6_REAL/capture.json`, `screenshots["2-fixed"].text`). Until that exists it is a placeholder, getSummary's own sum on the seed data with Kestrel Labs paid (`$30,085.50`). `prepare.mjs` stops if the capture and the seed data disagree. |
| "Paid Dec 24"           | the capture date of `1-run_action.txt` (`brand/promo/real/capture.json`)                                                                                                                                                                                                                                  |
| The end card            | `brand/logo/svg/lightpath-lockup-horizontal-colour.svg` and the install line of the repo README                                                                                                                                                                                                           |

## Rebuild

```sh
cd brand/promo/v6-c
pnpm install
node render.mjs --stills --out <dir>      # 6 stills at 16:9 and the same 6 at 9:16
node render.mjs --draft --out <dir>       # the 16:9 draft MP4 (H.264, muted)
node render.mjs --at 9.5,16.4 --shape tall  # any frames, to out/peek/
pnpm studio                               # Remotion Studio
```

Set `V6_REAL=<folder>` to use the Kestrel Labs re-capture. Renders run Remotion's headless Chrome with a concurrency of 4. The first render downloads Chrome Headless Shell. `render.mjs` stops if the film's source or these notes use a banned claim word.

Remotion is source-available. Its Free License covers individuals and companies of up to 3 people (see `brand/promo/README.md`).
