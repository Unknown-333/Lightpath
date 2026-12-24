# Lightpath promo film

A 28.8-second product film, drawn in code around real runs. Every frame is an SVG made by `story.mjs`, rendered by Chrome through `playwright-core` and piped into ffmpeg. The tool answers and the app screenshots on screen come from one real capture run; nothing that looks like tool output is typed into the scene code. There are no AI images and no recorded screen video. The film is silent and every line is burned in, so it works muted.

Why it looks the way it does (length, pacing, type, no anime, no sound) is in [RESEARCH.md](RESEARCH.md), with sources.

## Rebuild

```sh
pnpm build && pnpm promo:capture                     # only when the runs should be recorded again
FFMPEG=<full path to ffmpeg> pnpm promo:build        # all three cuts, the GIF, posters, stills, then the checks
pnpm promo:build --only wide                         # one cut: wide | square | tall
pnpm promo:build --peek 2.6,14.6                     # design loop: a few PNG frames in brand/promo/.peek/, no video
```

`promo:build` only reads `brand/promo/real/`, so it does not need the app running. It needs Google Chrome (or set `LP_BROWSER_CHANNEL`) and ffmpeg with ffprobe next to it (the gyan.dev essentials build 9.0.2 was used, as in `brand/`).

The build fails if any output is 8 MB or larger, if an MP4 is not H.264, if the film is not 20 to 40 s long, if a poster is missing, or if the scene code, this file or RESEARCH.md contains a banned claim word. The numbers go to `docs/media/promo/check.json`.

## The real runs (`brand/promo/real/`)

`capture.mjs` runs Lightpath on `examples/invoices` the way `scripts/e2e-invoices-fix.mjs` and `scripts/e2e-playwright-mcp.mjs` do: `lightpath dev --headless` with a debugging port, and an MCP client calling Lightpath's tools. It plants the demo bug (`markPaid()` no longer clears the summary cache), and puts `ledger.ts` back at the end.

| File                                        | What it is                                                                                                |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `1-run_action.txt`                          | `run_action` on button "Mark as paid" within "Kestrel Labs", bug planted                                  |
| `2-compare.txt`                             | the fix put back, `run_action` within "Oakline Coffee" with `compareTo: "last"`                           |
| `3-playwright-click.txt`, `3-lightpath.txt` | Playwright MCP's `browser_click` in the "Mira Health" row, then Lightpath's `find_code_for_action`        |
| `app-*.png`                                 | the app's page in Lightpath's browser at each step, 1280x820                                              |
| `capture.json`                              | date, Lightpath commit, trace ids, and where the button and the Outstanding figure are in each screenshot |

`loadStory()` picks the lines it shows by pattern and stops the build if one is missing, for example if `getSummary 14-28 ×1 not run: 16-27` is not in the first answer or `getSummary: now runs 16-27` is not in the diff. It also stops if Outstanding moved with the bug or did not move after the fix. A `…` row marks lines of an answer left out; long lines wrap the way a terminal wraps them. The code panel is lines 14-28 of `examples/invoices/server/services/ledger.ts` with the demo bug planted, the code the first trace ran.

The browser window, the panels and the pointer are drawn in code; the page inside the window is the real screenshot.

## Shots

| Shot     | Time        | On screen                                                                                                          |
| -------- | ----------- | ------------------------------------------------------------------------------------------------------------------ |
| hook     | 0.0-3.6 s   | "Your agent reads file after file." over the files the trace names, then "It doesn’t see which lines a click ran." |
| bug      | 3.6-7.0 s   | "You use Claude Code or Cursor on a React + Node app." The real page: a click on Mark as paid, Outstanding stays.  |
| name     | 7.0-10.0 s  | The Lightpath logo, "See the exact lines one click ran.", "An MCP server for coding agents."                       |
| moment-1 | 10.0-15.6 s | 1: the `run_action` call and its answer, getSummary lit; then ledger.ts 14-28 with 16-27 "not run".                |
| moment-2 | 15.6-20.2 s | 2: `compareTo: "last"` after the fix, "getSummary: now runs 16-27"; Outstanding with the bug and after the fix.    |
| moment-3 | 20.2-24.4 s | 3: Playwright MCP's `browser_click`, then Lightpath's trace of that click.                                         |
| end      | 24.4-28.8 s | Logo, `npx @lightpath-dev/cli init`, `github.com/Unknown-333/Lightpath`, "Free · local · MIT".                     |

Each cut is laid out for its own shape, not cropped from the wide one. On 9:16 the text stays out of the strips phone apps cover.

## Outputs (`docs/media/promo/`)

| File                       | What                                          |
| -------------------------- | --------------------------------------------- |
| `lightpath-promo-16x9.mp4` | 1920x1080, 30 fps, H.264 (README, X, YouTube) |
| `lightpath-promo-1x1.mp4`  | 1080x1080 (X and Reddit feeds)                |
| `lightpath-promo-9x16.mp4` | 1080x1920 (phones, shorts)                    |
| `lightpath-promo.gif`      | 960x540, 15 fps, from the 16:9 cut            |
| `poster*.png`              | the "not run: 16-27" frame of each cut        |
| `stills/`                  | three frames of the 16:9 cut, for review      |

Sizes and lengths of the last build are in `check.json`.

## Look

- Palette: the brand inks from `brand/src/palette.mjs`: marshmallow paper, deep indigo and bubblegum pink with their tints. Pink marks lit things only: the click and the lines that ran.
- Type: IBM Plex Sans and IBM Plex Mono (SIL Open Font License, from `site/src/fonts/`), one line or two per shot, centred or set on the left edge of the frame. Code and tool text are never blurred or textured.
- Motion: plain cuts between shots, entries that finish in 8 frames, a slow push-in of 1.5-2.5% over a shot.
- The GIF uses a 128-colour palette made from the film, because the screenshots carry the app's own colours.

## Files

| File          | What                                                           |
| ------------- | -------------------------------------------------------------- |
| `capture.mjs` | records the real runs into `real/`                             |
| `build.mjs`   | renders frames, runs ffmpeg, writes posters, stills and checks |
| `story.mjs`   | loads the real runs, the timeline, the seven shots per shape   |
| `art.mjs`     | type, panels, the browser frame, the click ring, motion curves |
| `RESEARCH.md` | what makes launch films work, and the choices made here        |
