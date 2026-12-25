# Lightpath promo film v5: "I'll be the eyes"

A 30-second film, 60 fps, in 16:9, 1:1 and 9:16. It follows the owner's script (`SCRIPT.md`, 15 shots) shot by shot. This is the screen-led cut: every screen shot comes from real runs, and the 5 LIFE shots (2, 4, 6, 11, 13) are quiet stand-ins with no people. Your own phone clips replace them with one re-render.

## Re-render (with or without your clips)

```powershell
cd C:\Users\user\lightpath-trials\goal\v5-film        # or any checkout of this branch
pnpm --dir brand/promo install --frozen-lockfile        # once
$env:FFMPEG = "C:\Users\user\lightpath-trials\tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffmpeg.exe"
node brand/promo/v5/build.mjs --out "C:\Users\user\Desktop\lightpath promo\v5"
```

The build looks in `<out>\life\`. A file that is there replaces its stand-in; a missing file keeps the stand-in:

| File              | Shot | Time    | What to film                                        |
| ----------------- | ---- | ------- | --------------------------------------------------- |
| `life\shot02.mp4` | 2    | 2-4 s   | You lean toward the laptop and frown.               |
| `life\shot04.mp4` | 4    | 6-8 s   | Close-up of a cold coffee mug.                      |
| `life\shot06.mp4` | 6    | 10-12 s | You rub one eye with a knuckle and breathe out.     |
| `life\shot11.mp4` | 11   | 20-22 s | Your hand pushes the mug aside; a small half-smile. |
| `life\shot13.mp4` | 13   | 24-26 s | Wide: you lean back; the laptop screen faces away.  |
| `life\vo.wav`     | all  | 0-30 s  | The narration (optional).                           |

Each clip's first 2 seconds are used, so trim it on the phone first. Each clip is cropped to fill the frame, so keep the face or hands in the middle (the 9:16 cut keeps only the middle). Clips get the script's grade (muted, lifted blacks, warm highlights) and fine grain; screens never do. A clip's own sound plays quietly under its shot.

The voice: record all 14 lines in one take while the film plays muted, reading each caption as it appears, then save it as `vo.wav` starting at 0:00. The build sets the voice to -16 LUFS and the music 12 dB under it. With no `vo.wav`, the captions carry the words.

## Film it yourself (6 lines)

1. Kitchen table by a window, around 5-6 PM; room lights off, so the window is the only light.
2. Phone on a tripod or a stack of books, 1x lens, exposure and focus locked; 1920x1080 at 60 fps if it has it.
3. Same clothes, same chair, same mug in every shot; the laptop screen never readable.
4. Do each action 5 times, slowly, and keep the most natural take; shots 11 and 13 add one desk lamp.
5. Trim each take to its best 2 seconds and save it as `shot02.mp4` ... `shot13.mp4` in the `life` folder.
6. Read the narration in a small, soft room (a closet works), plainly, mid-low energy; smile a little on "Sure. I'll be the eyes."

## Where everything comes from

| Shot      | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 6, 8   | `examples/invoices` in the hero look (`VITE_THEME=hero`), screenshots of the real click at 2x pixels: `real/app-0-start.png` before, `real/app-1-bug.png` after (`node brand/promo/capture.mjs --out brand/promo/v5/real --scale 2`). The pointer is drawn.                                                                                                                                                                                                                                     |
| 2         | The person's prompt, "Mark as paid works, but Outstanding doesn't change.", is written for the film (the person's own words).                                                                                                                                                                                                                                                                                                                                                                   |
| 3, 4      | The real tool calls of an agent with no Lightpath on `examples/invoices`: Step 4 benchmark, held-out bug h03, trial h03-without-1, claude-sonnet-5.5 through kiro-cli 2.37.0 (`real/agent-reads.txt`). "working..." is drawn.                                                                                                                                                                                                                                                                   |
| 5         | **Dramatized.** No run on file has an agent asking for a click in these words. The closest real line, from the same trial, is "I haven't clicked "Mark as paid" on INV-2042 in the running app." The ask is written as a plain line in `prepare.mjs` (`story.ask`).                                                                                                                                                                                                                             |
| 7         | The README's install line, then the real output of `init --agent claude-code` in a fresh copy of `examples/invoices` (`real/init.txt`). The check mark is drawn.                                                                                                                                                                                                                                                                                                                                |
| 8         | The agent's real `run_action` call (`target: button "Mark as paid"`, `within: "Kestrel Labs"`).                                                                                                                                                                                                                                                                                                                                                                                                 |
| 9, 10, 11 | `server/services/ledger.ts` lines 14-28 with the demo bug planted, lit by the real trace `getSummary 14-28 ×1 not run: 16-27` (`real/1-run_action.txt`).                                                                                                                                                                                                                                                                                                                                        |
| 12        | The fix: the one line the demo's fix adds to `markPaid` (line 45 of the fixed `ledger.ts`). Then `compareTo: "last"` answered `server/services/ledger.ts getSummary: now runs 16-27` (`real/2-compare.txt`), and Outstanding went from $42,485.50 to $38,625.00 (`real/app-2-reloaded.png`, `real/app-2-fixed.png`). The server restarted with the fix, so its data started over, and this second click paid Oakline Coffee ($3,860.50), not Kestrel Labs: $42,485.50 - $3,860.50 = $38,625.00. |
| 13        | The real lines `lightpath dev` printed while the capture ran (`real/dev.txt`).                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 14, 15    | The logo, the install line, the repo, the four agents `init` supports.                                                                                                                                                                                                                                                                                                                                                                                                                          |

`prepare.mjs` stops the build if any of these lines is missing or has changed.

## Outputs (`--out`)

| File                            | What                                               |
| ------------------------------- | -------------------------------------------------- |
| `lightpath-promo-v5-16x9.mp4`   | 1920x1080, 60 fps, H.264 + AAC                     |
| `lightpath-promo-v5-1x1.mp4`    | 1080x1080                                          |
| `lightpath-promo-v5-9x16.mp4`   | 1080x1920                                          |
| `lightpath-promo-v5-poster.png` | the "not run: 16-27" frame of the 16:9 cut         |
| `stills/`                       | six frames of the 16:9 cut                         |
| `check.json`                    | sizes, codecs, lengths, loudness of the last build |

The build fails if an MP4 is 15 MB or larger, is not H.264 with AAC, is not 60 fps, or is not 30 s long, or if the scene code, this file or `CREDITS.md` uses a banned word.

## Files

| File              | What                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------- |
| `SCRIPT.md`       | the owner's script, the contract                                                        |
| `build.mjs`       | the whole build                                                                         |
| `prepare.mjs`     | reads the real runs into `src/story.json`                                               |
| `mix.mjs`         | the sound: room tone, clicks, typing, the piano score, the voice and clip sound         |
| `sounds.json`     | every sound used, with its Freesound page and licence                                   |
| `peek.mjs`        | PNG frames for the design loop: `node brand/promo/v5/peek.mjs --shape tall --at 1.5,19` |
| `src/timeline.js` | the 15 shots, captions and sound cues: the one timing source                            |
| `src/scenes.jsx`  | every shot and its stand-in                                                             |
| `src/Film.jsx`    | the edit: hard cuts, captions, the LIFE clips                                           |

It renders with Remotion 4.0.551 from `brand/promo/node_modules` (see `brand/promo/README.md` for its licence) and reuses the v4 film's code panel, pointer and logo (`brand/promo/src/`). It needs Node 22.12+, ffmpeg with ffprobe next to it, and network access to cdn.freesound.org the first time (the sounds are cached in `.cache/`).
