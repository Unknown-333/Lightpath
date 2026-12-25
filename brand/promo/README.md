# Lightpath promo film

> **The README film is now v6-B, "Follow the light": [`v6-b/`](v6-b/README.md).** It renders
> `docs/media/promo/` (the 16:9, 9:16 and 1:1 MP4s, the GIF, the posters, the stills and
> `check.json`) with `FFMPEG=<path to ffmpeg> node brand/promo/v6-b/build.mjs --final`. The rest of
> this page describes the v4 film that used to be there; its source stays in this folder.

A 24.5-second promo film, drawn and timed in code around real runs. It is rendered with [Remotion](https://www.remotion.dev) at 60 fps. There is no character: the film is a point of view, and a mouse pointer makes every click. Every frame is React + SVG in the colours of the Lightpath hero: the real app screens and tool answers, kinetic type, a moving camera, and pink beams of light that join one shot to the next. The light is the idea: lit lines are the code that ran, dim lines what it missed. The score is synthesized in code from the same timeline, so hits in the sound land on hits in the picture. All words are burned into the picture, so the film works muted.

Why it looks the way it does is in [RESEARCH.md](RESEARCH.md) (v4 section), with sources. Credits and licences are in [CREDITS.md](CREDITS.md).

## Rebuild

```sh
FFMPEG=<full path to ffmpeg> pnpm promo:build     # installs this folder's tools, then every output and the checks
node brand/promo/build.mjs --only wide           # one cut: wide | square | tall
node brand/promo/peek.mjs --stills 0.45,2.4      # design loop: PNG frames in brand/promo/.peek/
node brand/promo/peek.mjs --range 0-10 --sound   # a short MP4 of part of the film
pnpm --dir brand/promo studio                    # Remotion Studio, to scrub the timeline
```

`promo:build` installs this folder's own dependencies (`brand/promo` is its own small pnpm project, outside the main workspace, so Remotion and React never reach the published packages or the root lockfile). The first render downloads Remotion's Chrome Headless Shell. ffmpeg with ffprobe next to it is needed for the loudness meter and the GIF (the gyan.dev essentials build 9.0.2 was used).

The build fails if an MP4 is 15 MB or larger, is not H.264 with AAC sound, or is not 20 to 35 s long; if the GIF is 8 MB or larger; if a poster is missing; if the score is more than 1 LU away from -14 LUFS; or if the scene code, this file, RESEARCH.md or CREDITS.md contains a banned claim word. The numbers go to `docs/media/promo/check.json`.

### Remotion's licence

Remotion is source-available, not open source. Its [Free License](https://www.remotion.dev/docs/license/pricing) covers individuals and companies of up to 3 people, which covers this repo's owner. Someone who rebuilds the film for a company of 4 or more people needs a Remotion Company License. Server-side rendering sends no telemetry under the Free License. The film files themselves carry no Remotion terms.

## Where the content comes from

`prepare.mjs` reads it from files already in the repo and stops the build if a line it needs is missing or has changed. Nothing that looks like tool output is typed into the scenes.

| Moment            | Source                                                                                                                                                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The app           | `examples/invoices` in the hero look (`src/theme-hero.css`, loaded only with `VITE_THEME=hero` or `?theme=hero`). Screens `real/app-*.png`; positions of the button and cards in `real/capture.json`.                                           |
| The file names    | The source files the real trace names (`real/1-run_action.txt`).                                                                                                                                                                                |
| Click and trace   | The agent's real `run_action` call on Mark as paid in the Kestrel Labs row and the trace it got: `getSummary 14-28 ×1 not run: 16-27` (`real/1-run_action.txt`), with the code of `server/services/ledger.ts` 14-28 as the demo plants the bug. |
| The fix           | `markPaid` (lines 38-47) with the one line the demo's fix adds, `summaryCache = null;`. Outstanding before and after from the real screens.                                                                                                     |
| Run it again      | `getSummary: now runs 16-27` from `real/2-compare.txt` (`compareTo: "last"`).                                                                                                                                                                   |
| `lightpath open`  | `real/open-page.png`: the HTML page of the trace, shot from `lightpath open last --no-open`.                                                                                                                                                    |
| `follow`          | `real/4-follow.txt`: `run_action` on Export CSV with `follow: "/api/exports/"`, and the job polls it waited for.                                                                                                                                |
| Playwright MCP    | `real/3-playwright-click.txt` (its `browser_click` in the Mira Health row) and `real/3-lightpath.txt` (Lightpath's trace of that click).                                                                                                        |
| `lightpath login` | The `login` line of `real/5-help.txt` (`lightpath --help`).                                                                                                                                                                                     |
| The end card      | The install line of the repo README: `npx @lightpath-dev/cli init --agent claude-code` (or cursor, vscode, kiro).                                                                                                                               |

`brand/promo/real/` is recorded by `pnpm build && pnpm promo:capture` (see `capture.mjs`; it uses ports 3002, 5174 and 9333 and starts the app with `VITE_THEME=hero` and `VITE_EXAMPLE_JOBS=1`). It runs five steps: the click, the compare after the fix, Playwright MCP, `follow`, and `--help`.

## Shots

Every cut between shots is a pink beam with a "shoom" on the cut.

| Shot     | Time        | On screen                                                                                                                          |
| -------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| hookApp  | 0.0-1.0 s   | "Your agent clicks." over the real app; the pointer clicks Mark as paid.                                                           |
| hookCode | 1.0-3.0 s   | The beam lands on the code and becomes the highlight: 14-15 and 28 light, 16-27 go dim, "not run: 16-27". "And what it missed."    |
| habit    | 3.0-5.0 s   | Night. "Without it, your agent reads file after file." File names pile up; "Can you click it and tell me what you see?" "No more." |
| name     | 5.0-7.0 s   | The light draws the logo; "See the exact lines one click ran." "Built for debugging."                                              |
| click    | 7.0-9.0 s   | 1: the agent's run_action call; the pointer clicks Mark as paid; "Outstanding doesn't move."                                       |
| trace    | 9.0-11.0 s  | 2: "Lines 16-27 never ran." "The early return skips the totals."                                                                   |
| fix      | 11.0-12.5 s | 3: markPaid, the one added line: `summaryCache = null;`.                                                                           |
| check    | 12.5-15.0 s | 4: "Run it again": every line of getSummary lights; "now runs 16-27"; the real Outstanding after the fix.                          |
| open     | 15.0-16.0 s | "Every trace as a page." `lightpath open last`.                                                                                    |
| follow   | 16.0-17.0 s | "It follows job polls." The polls after Export CSV.                                                                                |
| duo      | 17.0-18.0 s | "Playwright MCP clicks too." Its browser_click and Lightpath's trace.                                                              |
| login    | 18.0-19.0 s | "Sign in once." `lightpath login`.                                                                                                 |
| claim    | 19.0-21.0 s | Night. "Debug with the code that ran, not the code you read."                                                                      |
| end      | 21.0-24.5 s | The logo; `npx @lightpath-dev/cli init --agent claude-code`; `github.com/Unknown-333/Lightpath`; "free · local · MIT".             |

Each cut (16:9, 1:1, 9:16) is laid out for its own shape. On 9:16 code is at least 40 px, panels fill at least 90% of the width, and the words stay out of the strips phone apps cover.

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

- Palette and type: the hero's marshmallow paper, violet and indigo inks and pink light; IBM Plex Sans and IBM Plex Mono (SIL OFL). Paper scenes and violet night scenes alternate; the night scenes carry a soft starfield, never black.
- Light: the beams, the logo and the lit lines are one pink light. Bloom, flare and motion blur go on the beam only; code and tool text stay flat and crisp.
- Motion: the pointer moves on eased paths, presses and leaves a ripple; labels pop on whole on the beat and leave without fades; the camera always drifts; big scale changes move in log space.

## Files

| File              | What                                                                      |
| ----------------- | ------------------------------------------------------------------------- |
| `build.mjs`       | the whole build: content, score, three cuts, posters, stills, GIF, checks |
| `prepare.mjs`     | reads the real runs into `src/story.json`, copies images and fonts        |
| `sound.mjs`       | the synthesized score and sound effects                                   |
| `peek.mjs`        | stills or short clips for the design loop                                 |
| `capture.mjs`     | records the invoices runs into `real/`                                    |
| `src/timeline.js` | shots, beam directions and sound cues: the one timing source              |
| `src/Film.jsx`    | one Sequence per shot, the beams between them, the score                  |
| `src/beam.jsx`    | the light-beam transition                                                 |
| `src/scenes.jsx`  | every shot                                                                |
| `src/kit.jsx`     | palette, eases, camera, the light, type, grain                            |
| `src/layers.jsx`  | the browser window around the real screens, the pointer                   |
