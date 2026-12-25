# Lightpath promo v6, concept B: "Follow the light"

A 29.5-second film in one continuous take, drawn in code with [Remotion](https://www.remotion.dev)
at 60 fps, in 16:9, 9:16 and 1:1. This is the README film (`docs/media/promo/`). It has a CC0
music track and sound effects made in code (see [CREDITS.md](CREDITS.md)), and no captions: every
beat is also shown, so it works muted. Why it looks the way it does, and the public skills read
before building it, are in [RESEARCH.md](RESEARCH.md).

## Sound

`mix.mjs` builds the score from `src/timing.js`, the same clock the picture uses. The picture runs
on a 96 BPM grid (a beat every 0.625 s, bar lines at 1.875 s and every 2.5 s after). The track is
slowed from its measured 97.4 BPM to 96 and started so its bar lines fall on that grid. The click
(1.875 s), the skip over 16-27 (6.875 s), the last line of getSummary lighting after the fix
(21.875 s) and the end chord (26.875 s) are on bar lines; the light leaving the page, the second
click, the light reaching Outstanding and the mark's dot are on beats.

| Moment                          | Sound                                                     |
| ------------------------------- | --------------------------------------------------------- |
| Each press of "Mark as paid"    | a soft trackpad click                                     |
| The light moving                | quiet air (filtered noise) that swells and fades with it  |
| Lines 14, 15 and 28 light       | small bells                                               |
| The arc over 16-27              | a soft low A under the skip                               |
| Line 45 typed                   | key ticks, then a small bell                              |
| Every line lights after the fix | a rising C major pentatonic, then a chord on the bar line |
| Outstanding changes             | two bells                                                 |
| The mark and the end card       | a bell on the dot, a warm C major chord under the words   |

The music sits about 10 dB under the effects and dips while the hero holds. The mix is two-pass
loudness-normalised to -14 LUFS.

## The take

| Time (s)  | What happens                                                                                                                                                                                                                              | Words on screen                       |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| 0-2.6     | The invoices page. The pointer presses "Mark as paid" on Kestrel Labs. The row turns Paid; Outstanding stays $42,485.50.                                                                                                                  | Playwright shows your agent the page. |
| 2.6-5.9   | A pink thread leaves the button. The camera follows it past `POST /api/invoices/INV-2041/pay → 200` into `server/services/ledger.ts`.                                                                                                     | Lightpath shows it the code that ran. |
| 5.9-15.0  | The thread lights 14 and 15, arcs over 16-27, lands on 28. The 12 lines fade. The trace line `getSummary 14-28 ×1 not run: 16-27` sets in beside them and the frame holds.                                                                | none                                  |
| 15.0-17.8 | Line 45 opens and `summaryCache = null; // the totals changed` is typed.                                                                                                                                                                  | none                                  |
| 17.8-24.6 | The whole world in one frame. The pointer clicks Kestrel Labs again; the thread runs every line, 14 to 28 and 38 to 47, and `getSummary: now runs 16-27` sets in. It returns to the Outstanding card, which rolls to the after-fix total. | none                                  |
| 25.1-29.5 | The thread draws the Lightpath mark; the wordmark, "No changes to your app.", the install command and the repo.                                                                                                                           | the end card                          |

## Where everything comes from

`prepare.mjs` reads it from files and stops if a line it needs is missing or changed. Nothing that
looks like code, tool output or app data is typed into the scenes.

| On screen                                                                                     | Source                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The code, line numbers, the fix                                                               | `examples/invoices/server/services/ledger.ts` (the demo bug is that file without line 45)                                                                                                                                        |
| `POST /api/invoices/INV-2041/pay → 200`, `getSummary 14-28 ×1 not run: 16-27`                 | `real/1-run_action-kestrel.txt` (run_action on Kestrel Labs, bug planted)                                                                                                                                                        |
| `getSummary: now runs 16-27`                                                                  | `real/2-compare-kestrel.txt` (the same row after the fix, compareTo "last")                                                                                                                                                      |
| Clients, invoice numbers, amounts, the totals before the fix                                  | `examples/invoices/server/data.ts`, checked against `brand/promo/real/capture.json` and `real/capture-kestrel.json` ($42,485.50)                                                                                                 |
| The totals after the fix ($30,085.50, $0.00, $38,330.75, "3 open invoices") and "Paid Dec 25" | `real/capture-kestrel.json`, read from the page after each click by `capture-kestrel.mjs` (2026-12-25). Without that file the build computes them from data.ts and marks every frame from 23.3 s to 25.5 s with a pink TODO tag. |
| The install command                                                                           | `README.md` (`npx @lightpath-dev/cli init --agent claude-code`)                                                                                                                                                                  |
| The logo                                                                                      | `brand/logo/svg/lightpath-lockup-horizontal-colour.svg`                                                                                                                                                                          |

## Rebuild

```sh
cd brand/promo && pnpm install          # Remotion and React, once (brand/promo is its own pnpm project)
node brand/promo/v6-b/build.mjs --stills                # 6 stills, 16:9 and 9:16, to <out>/stills
node brand/promo/v6-b/build.mjs --draft                 # <out>/draft-16x9.mp4
node brand/promo/v6-b/build.mjs --at 6.2,12 --only tall # any frames, to brand/promo/v6-b/.peek
node brand/promo/v6-b/build.mjs --final                 # both cuts, after the owner's pick
```

`<out>` is `C:\Users\user\Desktop\lightpath promo\v6\B` unless `--out` or `V6B_OUT` says
otherwise. Renders are headless, one at a time, at most 4 tabs. An MP4 of 15 MB or more fails the
build (the 16:9 draft is 14.0 MB at CRF 20).

The 16:9 code panel is wide enough for the longest line, so no line is cut or faded. The 9:16 cut
soft-wraps long lines at 39 characters with a hanging indent and keeps the real line numbers; its
hero holds the panel edge to edge, so the code is 40 px or more.

The after-fix numbers (needs Chrome free: it starts the example app and Lightpath):

```sh
pnpm install && pnpm build
node brand/promo/v6-b/capture-kestrel.mjs --out brand/promo/v6-b/real   # *-kestrel.txt and capture-kestrel.json
```

Remotion's [Free License](https://www.remotion.dev/docs/license/pricing) covers individuals and
companies of up to 3 people. IBM Plex is under the SIL Open Font License (`site/src/fonts`).
