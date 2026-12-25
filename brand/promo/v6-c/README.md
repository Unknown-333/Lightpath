# Lightpath promo v6, concept C: "Under the page" (the X and LinkedIn film)

A 29.5 s film at 60 fps, drawn in code with [Remotion](https://www.remotion.dev): React + SVG, IBM Plex (SIL OFL), Lightpath's palette. It has music and sound design, and it still reads muted: there are no subtitles and no words beyond the two idea lines, the real UI and code, and the end card. Design notes and the public skills used are in [RESEARCH.md](RESEARCH.md); every sound and the track are credited in [CREDITS.md](CREDITS.md).

The dashboard is a drawing of `examples/invoices` (Harbor) in its hero theme. It is not a screenshot. Its clients, ids, amounts, dates and totals come from `examples/invoices/server/data.ts`, and they match the real runs in `real/`.

## Shots

The cuts sit on the beat grid of the music (118 BPM; `src/timeline.js`).

| Time        | Shot                    | On screen                                                                                                                                                                                                                 | Sound                                                       |
| ----------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 0.0-3.0 s   | Surface                 | The dashboard (3 invoices). The pointer presses Mark as paid on Kestrel Labs. The row turns Paid, Outstanding stays `$42,485.50`, and its card gets a pink outline. "Playwright shows your agent the page."               | trackpad click on the beat                                  |
| 3.0-5.1 s   | Lens                    | A pink lens grows from the Outstanding card. Inside it the page goes dark; only the card stays. "Lightpath shows it the code that ran."                                                                                   | low swell                                                   |
| 5.1-14.0 s  | Under the number (hero) | The lens fills the frame. The card sits above `getSummary` (lines 14-28). Lines 14 and 15 light, the light jumps to 28, and 16-27 stay dark. The trace line `getSummary 14-28 ×1 not run: 16-27` sets in on its own chip. | soft low hit as 28 lights                                   |
| 14.0-18.0 s | The fix                 | The camera goes down to `markPaid`, and `summaryCache = null; // the totals changed` types into line 45 on the beat. The lens closes.                                                                                     | quiet key ticks                                             |
| 18.0-24.6 s | Look again              | The pointer clicks Mark as paid on Kestrel Labs again, and the cards change. The lens opens again: lines 14-28 all light, and `getSummary: now runs 16-27` sets in. The lens closes.                                      | click, swell, bright resolve; the music is fullest here     |
| 24.6-29.5 s | End card                | The light draws the Lightpath mark (dot, stem, bend, bar, square), the wordmark wipes in, then "No changes to your app.", the README's install command and `github.com/Unknown-333/Lightpath` arrive one beat apart.      | resolve on the dot, soft hit on the square; the music fades |

Under the lens nothing of the page shows through except the Outstanding card. Code never runs off the frame: on 16:9 the longest line shown (16, 96 columns) fits at 28 px; on 1:1 the code is 30 px and on 9:16 40 px, and long lines soft-wrap with a hanging indent, keeping the real line numbers. Lines 29-37 (`LedgerError`) are left out; a gap marks the jump to `markPaid`. The code fades in only once the lens is wide, so the lens edge never cuts through a line.

## Where the content comes from

`prepare.mjs` reads it and stops if a line it needs is missing or has changed. Nothing that looks like code or tool output is typed into the scenes.

| Moment                      | Source                                                                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The dashboard               | `examples/invoices/server/data.ts`, laid out like `src/App.tsx`, `SummaryCards.tsx` and `InvoiceTable.tsx`, in the colours of `src/theme-hero.css`                                                        |
| The code                    | `examples/invoices/server/services/ledger.ts` lines 14-47, with the demo bug planted (the fix line taken out, so the file numbers the way the first trace saw it)                                         |
| The first trace             | `real/1-run_action-kestrel.txt`: the click on Kestrel Labs, `getSummary 14-28 ×1 not run: 16-27`                                                                                                          |
| The fix                     | line 45 of `ledger.ts`: `summaryCache = null; // the totals changed`                                                                                                                                      |
| The second trace            | `real/2-compare-kestrel.txt`: the same click after the fix, `getSummary: now runs 16-27`                                                                                                                  |
| The cards, before and after | `real/capture-kestrel.json` (Outstanding `$42,485.50` stays with the bug; `$30,085.50`, `$0.00`, `$38,330.75`, "3 open invoices" after the fix). `prepare.mjs` stops if they disagree with the seed data. |
| "Paid Dec 25"               | `real/capture-kestrel.json`, the date of the real runs                                                                                                                                                    |
| The end card                | `brand/logo/svg/lightpath-lockup-horizontal-colour.svg` and the install line of the repo README                                                                                                           |

`real/` was recorded on 2026-12-25 by `brand/promo/v6-b/capture-kestrel.mjs` (see `real/README.txt`).

## Rebuild

```sh
cd brand/promo/v6-c
pnpm install
FFMPEG=<path to ffmpeg> node render.mjs --final --out <dir>   # final-16x9/1x1/9x16.mp4 + posters + checks
node render.mjs --stills --out <dir>      # 6 stills at 16:9, 1:1 and 9:16
node render.mjs --draft --out <dir>       # the 16:9 draft MP4 (no sound)
node render.mjs --at 9.5,16.4 --shape tall  # any frames, to out/peek/
FFMPEG=<path to ffmpeg> node sound.mjs    # the mix alone, to public/mix.wav
pnpm studio                               # Remotion Studio
```

`--final` downloads the music once into `.cache/` and checks its SHA-256, builds the mix at -14 LUFS, renders each cut with no sound (16:9 and 9:16 at 60 fps, 1:1 at 60 fps then re-encoded at 30 fps), adds the mix as AAC, and writes a poster (the hero frame) for each. It stops if a cut is 15 MB or larger, is not H.264 + AAC, is not 29.5 s, or is more than 1 LU from -14 LUFS. The numbers go to `out/check.json`. Renders run Remotion's headless Chrome with a concurrency of 4. `render.mjs` stops if the film's source or these notes use a banned claim word.

Remotion is source-available. Its Free License covers individuals and companies of up to 3 people (see `brand/promo/README.md`).
