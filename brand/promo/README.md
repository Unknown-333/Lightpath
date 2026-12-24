# Lightpath promo film

A 29.5-second animated film, drawn and timed in code around real runs. It is rendered with [Remotion](https://www.remotion.dev) at 60 fps. Every frame is React + SVG: an original character, the light that runs the path, kinetic type, a moving camera, and the real app screens and tool answers. The score is synthesized in code from the same timeline, so hits in the sound land on hits in the picture. All words are burned into the picture, so the film works muted.

Why it looks the way it does is in [RESEARCH.md](RESEARCH.md) (v3 section), with sources. Credits and licences are in [CREDITS.md](CREDITS.md).

## Rebuild

```sh
FFMPEG=<full path to ffmpeg> pnpm promo:build     # installs this folder's tools, then every output and the checks
node brand/promo/build.mjs --only wide           # one cut: wide | square | tall
node brand/promo/peek.mjs --stills 1.3,20.6      # design loop: PNG frames in brand/promo/.peek/
node brand/promo/peek.mjs --range 0-10 --sound   # a short MP4 of part of the film
pnpm --dir brand/promo studio                    # Remotion Studio, to scrub the timeline
```

`promo:build` installs this folder's own dependencies (`brand/promo` is its own small pnpm project, outside the main workspace, so Remotion and React never reach the published packages or the root lockfile). The first render downloads Remotion's Chrome Headless Shell. ffmpeg with ffprobe next to it is needed for the loudness meter and the GIF (the gyan.dev essentials build 9.0.2 was used).

The build fails if an MP4 is 15 MB or larger, is not H.264 with AAC sound, or is not 20 to 35 s long; if the GIF is 8 MB or larger; if a poster is missing; if the score is more than 1 LU away from -14 LUFS; or if the scene code, this file, RESEARCH.md or CREDITS.md contains a banned claim word. The numbers go to `docs/media/promo/check.json`.

### Remotion's licence

Remotion is source-available, not open source. Its [Free License](https://www.remotion.dev/docs/license/pricing) covers individuals and companies of up to 3 people, which covers this repo's owner. Someone who rebuilds the film for a company of 4 or more people needs a Remotion Company License. Server-side rendering sends no telemetry under the Free License. The film files themselves carry no Remotion terms.

## Where the content comes from

`prepare.mjs` reads it from files already in the repo and stops the build if a line it needs is missing or has changed. Nothing that looks like tool output is typed into the scenes.

| Moment               | Source                                                                                                                                                                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hook: the file names | The source files the real tududi trace names (`docs/media/tududi-run/transcript.jsonl`), shortened to their last two path parts.                                                                                                                                                                              |
| The app and its bug  | [tududi](https://github.com/chrisvel/tududi) (MIT), the real run in `docs/media/tududi-run/` (D-138): `frames/f0000.jpg` before the click, `frames/f0014.jpg` after it with the planted bug, `after.jpg` after the fix. Priorities come from `run.json`; the list order after the fix from `after.json`.      |
| 1. run_action        | The agent's real call (`target: link "Plan your day"`) and the trace it got: `GET /api/daily-plan/candidates`, `ranking.js`, `orderCandidates 98-113 ×1`. The one-line fix is `agent-fix.diff`. The "after" list was clicked by `record-tududi.mjs --after`, not by the agent; the film says "After the fix". |
| 2. Early return      | `examples/invoices`: `getSummary 14-28 ×1 not run: 16-27` from `real/1-run_action.txt`, the code of `server/services/ledger.ts` 14-28 with the demo bug planted, and `getSummary: now runs 16-27` from `real/2-compare.txt` (`compareTo: "last"`).                                                            |
| 3. Playwright MCP    | `real/3-playwright-click.txt` (its `browser_click` in the Mira Health row) and `real/3-lightpath.txt` (Lightpath's trace of that click). The screen is `real/app-3-before.png`.                                                                                                                               |

`brand/promo/real/` is recorded by `pnpm build && pnpm promo:capture` (see `capture.mjs`; it uses ports 3002, 5174 and 9333). The tududi run is redone with `scripts/demo-gif/record-tududi.mjs` (costs Kiro credits).

## Shots

| Shot    | Time        | On screen                                                                                                                                |
| ------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| hook    | 0.0-3.0 s   | "Your agent reads file after file." The agent at its laptop; file cards fly out, pile on its head and fall.                              |
| ask     | 3.0-5.0 s   | Close-up. The agent turns to you: "Can you click it and tell me what you see?"                                                           |
| app     | 5.0-7.5 s   | "You use Claude Code or Cursor on a React + Node app." The real tududi page; the pointer clicks "Plan your day" (impact frame).          |
| bug     | 7.5-9.0 s   | The real list, with each task's priority: "High priority comes last."                                                                    |
| name    | 9.0-12.0 s  | The light runs the path of the logo; the name lands; "See the exact lines one click ran."                                                |
| run     | 12.0-14.5 s | 1: "Your agent clicks it." The run_action call; the light runs from the button to the server; the request it made.                       |
| fix     | 14.5-19.0 s | "The trace names what ran." orderCandidates lights up. "The agent fixes one line." The diff. "After the fix: high priority first."       |
| compare | 19.0-23.5 s | 2: "An early return: lines 16-27 never ran." The light leaves getSummary at line 15. After the fix it runs every line: "now runs 16-27". |
| duo     | 23.5-26.5 s | 3: "Playwright MCP clicks. Lightpath traces it." Its browser_click, the real row, Lightpath's trace.                                     |
| end     | 26.5-29.5 s | The light draws the logo; `npx @lightpath-dev/cli init`; `github.com/Unknown-333/Lightpath`; "Free · local · MIT".                       |

Each cut (16:9, 1:1, 9:16) is laid out for its own shape. On 9:16 the words stay out of the strips phone apps cover.

## Outputs (`docs/media/promo/`)

| File                       | What                                                                       |
| -------------------------- | -------------------------------------------------------------------------- |
| `lightpath-promo-16x9.mp4` | 1920x1080, 60 fps, H.264 + AAC (README, X, YouTube)                        |
| `lightpath-promo-1x1.mp4`  | 1080x1080 (X and LinkedIn feeds)                                           |
| `lightpath-promo-9x16.mp4` | 1080x1920 (phones, shorts)                                                 |
| `lightpath-promo.gif`      | the 16:9 film drawn again small with no grain; size and rate in check.json |
| `poster*.png`              | the "not run: 16-27" frame of each cut                                     |
| `stills/`                  | eight frames of the 16:9 cut, for review                                   |

## Look

- Palette: the brand inks from `brand/src/palette.mjs`. Night scenes use the indigo overprints; pink marks lit things: the light, the click, the lines that ran. Glow, motion streaks and grain are used in the film only, never on code or tool text.
- Motion: characters and effects are drawn on twos (12 drawings a second), the camera moves on every frame. Landings decelerate with a long tail, exits accelerate, big scale changes move in log space. Impact frames (two or three frames of two inks) mark the hits.
- Type: IBM Plex Sans and IBM Plex Mono (SIL OFL). Titles rise out of a mask or land from larger than life; code and tool text are set flat and crisp.

## Files

| File              | What                                                                      |
| ----------------- | ------------------------------------------------------------------------- |
| `build.mjs`       | the whole build: content, score, three cuts, posters, stills, GIF, checks |
| `prepare.mjs`     | reads the real runs into `src/story.json`, copies images and fonts        |
| `sound.mjs`       | the synthesized score and sound effects                                   |
| `peek.mjs`        | stills or short clips for the design loop                                 |
| `capture.mjs`     | records the invoices runs into `real/`                                    |
| `src/timeline.js` | shots and sound cues: the one timing source                               |
| `src/Film.jsx`    | one Sequence per shot, the score                                          |
| `src/shots-a.jsx` | hook, ask, app, bug, name                                                 |
| `src/shots-b.jsx` | run, fix, compare, duo, end                                               |
| `src/kit.jsx`     | eases, camera, impact frames, speed and focus lines, the light, type      |
| `src/cast.jsx`    | the agent                                                                 |
| `src/layers.jsx`  | the browser window around the real screens                                |
