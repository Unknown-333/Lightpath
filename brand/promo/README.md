# Lightpath promo film

A 33-second anime-style short, drawn in code. Every frame is an SVG made by `story.mjs`, rendered by Chrome through `playwright-core` and piped into ffmpeg. There are no AI images, no screenshots and no recorded footage.

## Rebuild

```sh
FFMPEG=<full path to ffmpeg> pnpm promo:build        # all three cuts, the GIF, posters, stills, then the checks
pnpm promo:build --only wide                         # one cut: wide | square | tall
pnpm promo:build --peek 4.9,26.4                     # design loop: a few PNG frames in brand/promo/.peek/, no video
pnpm promo:build --with-playwright-mcp               # adds the optional scene (see below)
```

It needs Google Chrome (or set `LP_BROWSER_CHANNEL`) and ffmpeg with ffprobe next to it. The build used here took about 2 minutes with ffmpeg 9.0.2 (the gyan.dev essentials build for Windows, the same one `brand/` uses).

The build fails if any output is 8 MB or larger, if an MP4 is not H.264, if the film is not 25 to 35 s long, if a poster is missing, or if the scene code contains a banned claim word. The numbers go to `docs/media/promo/check.json`.

## Outputs (`docs/media/promo/`)

| File                       | What                                                  | Size        |
| -------------------------- | ----------------------------------------------------- | ----------- |
| `lightpath-promo-16x9.mp4` | 1920x1080, 30 fps, H.264, 33.2 s (README, YouTube, X) | 6.3 MB      |
| `lightpath-promo-1x1.mp4`  | 1080x1080 cut (X, Reddit feeds)                       | 4.1 MB      |
| `lightpath-promo-9x16.mp4` | 1080x1920 cut (phone, shorts)                         | 6.0 MB      |
| `lightpath-promo.gif`      | 960x540, 15 fps, made from the 16:9 cut               | 3.3 MB      |
| `poster*.png`              | the "found it" frame of each cut                      | 0.2-0.4 MB  |
| `stills/`                  | three frames of the 16:9 cut, for review              | 0.2 MB each |

Each cut is laid out for its own shape, not cropped from the wide one.

## Story

| Scene     | Time        | What happens                                                                              |
| --------- | ----------- | ----------------------------------------------------------------------------------------- |
| title     | 0.0-2.4 s   | Title card: "The click that did nothing".                                                 |
| user      | 2.4-6.6 s   | A click on Mark as paid; the total stays. "I click Mark as paid and nothing changes"      |
| agent     | 6.6-11.8 s  | The agent reads file after file, then asks "can you click it and tell me what you see?"   |
| lightpath | 11.8-17.6 s | Impact frame, the mascot, then it clicks the button and the light runs browser to server. |
| trace     | 17.6-23.2 s | The real trace types out; the getSummary line is called out.                              |
| found     | 23.2-28.2 s | `ledger.ts` 14-28: lines 14, 15 and 28 lit, 16-27 marked "not run". "found it"            |
| end       | 28.2-33.2 s | Logo, "See the exact lines one click ran.", the repo URL, "free · local · MIT".           |

## Where the words come from

Nothing on screen that looks like tool output is typed into the scene code. `loadStory()` reads it from the repo and the build stops if a line has moved or changed:

- Trace lines: `docs/media/case-study/d1/run_action.txt`, the real `run_action` answer from the launch case study (trace `t_ra0uz9kfihbo`). The film shows the header and the server block unchanged; a `…` row marks the browser lines left out.
- Code: lines 14-28 of `docs/media/case-study/planted-ledger.ts`, the ledger that trace ran against. Long lines are cut with `…` so they stay readable on a phone.
- The total on the invoice card (`$42,485.50`) and the button and request labels come from the same case study (`lk.mjs` prompt, the trace's action and request lines).
- File names in the agent scene are files of `examples/invoices` that appear in that trace.

The invoice card, the browser and server boxes and the trace panel are drawings, not screenshots.

## Look

- Palette: the brand inks from `brand/src/palette.mjs`: marshmallow paper, deep indigo and bubblegum pink, their tints and overprints. Pink marks lit things only: the click, the light, the lines that ran, the mascot's head (the logo's click dot) and their reflection in the agent's eyes.
- Anime devices: bold outlines, flat cel shading, radial speed lines, motion streaks, screen-tone dots, an impact frame, camera shake, a spiky shout bubble. Characters move on twos (15 drawings a second) inside the 30 fps video.
- Characters are original: the mascot is the Lightpath path mark (head, one bend, end node) and the agent is a chibi coder in a hoodie. No other brand's logo or character appears.
- The GIF uses only eight fixed colours (brand inks plus two extra indigo tint steps, no dither), so soft edges never turn pink.
- Fonts: IBM Plex Sans and IBM Plex Mono, SIL Open Font License, from `site/src/fonts/` (licences next to them).

## Optional scene: "+ Playwright MCP"

`scenes/playwright-mcp.mjs` is a 2.6 s title card placed before the end card. It is off by default because the feature it names is not merged. With `--with-playwright-mcp` the outputs go to `docs/media/promo/with-playwright-mcp/` and the default files stay as they are. Check its sub-line against the merged feature before using it.

## Files

| File                        | What                                                           |
| --------------------------- | -------------------------------------------------------------- |
| `build.mjs`                 | renders frames, runs ffmpeg, writes posters, stills and checks |
| `story.mjs`                 | the timeline, the seven scenes and the layouts per shape       |
| `art.mjs`                   | speed lines, screen tone, bubbles, the mascot and the agent    |
| `scenes/playwright-mcp.mjs` | the optional scene                                             |
