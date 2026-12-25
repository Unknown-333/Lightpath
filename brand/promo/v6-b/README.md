# Lightpath promo v6, concept B: "Follow the light"

A 29.5-second film in one continuous take, drawn in code with [Remotion](https://www.remotion.dev)
at 60 fps, 16:9 and 9:16. There is no sound and there are no captions: the film is made to be
watched muted. Why it looks the way it does, and the public skills read before building it, are
in [RESEARCH.md](RESEARCH.md).

## The take

| Time (s) | What happens | Words on screen |
| --- | --- | --- |
| 0-2.6 | The invoices page. The pointer presses "Mark as paid" on Kestrel Labs. The row turns Paid; Outstanding stays $42,485.50. | Playwright shows your agent the page. |
| 2.6-5.9 | A pink thread leaves the button. The camera follows it past `POST /api/invoices/INV-2041/pay → 200` into `server/services/ledger.ts`. | Lightpath shows it the code that ran. |
| 5.9-15.0 | The thread lights 14 and 15, arcs over 16-27, lands on 28. The 12 lines fade. The trace line `getSummary 14-28 ×1 not run: 16-27` sets in beside them and the frame holds. | none |
| 15.0-17.8 | Line 45 opens and `summaryCache = null; // the totals changed` is typed. | none |
| 17.8-24.6 | The whole world in one frame. The pointer clicks Kestrel Labs again; the thread runs every line, 14 to 28 and 38 to 47, and `getSummary: now runs 16-27` sets in. It returns to the Outstanding card, which rolls to the after-fix total. | none |
| 25.1-29.5 | The thread draws the Lightpath mark; the wordmark, "No changes to your app.", the install command and the repo. | the end card |

## Where everything comes from

`prepare.mjs` reads it from files and stops if a line it needs is missing or changed. Nothing that
looks like code, tool output or app data is typed into the scenes.

| On screen | Source |
| --- | --- |
| The code, line numbers, the fix | `examples/invoices/server/services/ledger.ts` (the demo bug is that file without line 45) |
| `POST /api/invoices/INV-2041/pay → 200`, `getSummary 14-28 ×1 not run: 16-27` | `brand/promo/real/1-run_action.txt` (run_action on Kestrel Labs) |
| `getSummary: now runs 16-27` | the Kestrel re-capture `2-compare-kestrel.txt`; until it exists, `brand/promo/real/2-compare.txt` |
| Clients, invoice numbers, amounts, the totals before the fix | `examples/invoices/server/data.ts`, checked against `brand/promo/real/capture.json` ($42,485.50) |
| The totals after the fix | `capture-kestrel.json` from `capture-kestrel.mjs`. **Until it has run, they are computed from data.ts and every frame from 23.5 s to 25.6 s carries a pink TODO tag.** |
| The install command | `README.md` (`npx @lightpath-dev/cli init --agent claude-code`) |
| The logo | `brand/logo/svg/lightpath-lockup-horizontal-colour.svg` |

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
node brand/promo/v6-b/capture-kestrel.mjs   # writes <Desktop>\lightpath promo\v6\real\*-kestrel.*
```

Remotion's [Free License](https://www.remotion.dev/docs/license/pricing) covers individuals and
companies of up to 3 people. IBM Plex is under the SIL Open Font License (`site/src/fonts`).
