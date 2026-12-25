# Concept C, "Under the page": research and design notes

Concept C of promo v6 (`C:\Users\user\Desktop\lightpath promo\v6\concepts.md` on the lead's machine). The page is the surface, which is what Playwright gives an agent. A lens opens on the Outstanding card and shows the code under the number that did not move.

## Public skills read before building

Each was read with `skill_fetch` from the skills.sh registry. None was installed, and no file from them is in this folder.

| Skill                                                          | What it changed here                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `remotion-dev/skills/remotion-best-practices` (Remotion's own) | Every frame is a pure function of the frame number. Fonts load through `delayRender` before frame 0. Renders run headless through `@remotion/renderer`, one job at a time.                                                                                                                       |
| `emilkowalski/skills/apple-design`                             | One focal point per shot, and motion starts where the eye already is: the lens grows from the card that holds the stuck number. Hierarchy comes from weight, size and tight tracking (-0.02em on the two lines of words). Soft two-layer shadows on the window. No overshoot on serious content. |
| `iart-ai/motion-design-skills/motion-art-direction`            | A written motion language with one value per row (below). The film has one "wow" moment, the lens, and the edit leaves things out: no transitions between shots, no texture, no stickers.                                                                                                        |
| `emilkowalski/skills/review-animations`                        | Entrances move a short distance plus opacity, never from scale 0. Nothing moves at once without a stagger (the second trace lights 14 to 28 one line at a time, the end card arrives in four steps 0.2-0.25 s apart).                                                                            |

## Motion language

| Property    | Choice                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Tone        | Calm and precise (premium tech)                                                                                                       |
| Eases       | Two only. LAND `cubic-bezier(0.16, 1, 0.3, 1)` for things arriving; GLIDE `cubic-bezier(0.45, 0, 0.2, 1)` for the camera and the lens |
| Base unit   | 0.4 s (presses 0.32 s, entrances 0.8 s, camera moves 1.1-2.2 s, the hero drift 7 s)                                                   |
| Transitions | None between shots. The lens is the only way from the page to the code and back                                                       |
| Intensity   | Travel of 10-16 px on entrances, scale 0.96-1.0 on presses, no overshoot, no shake                                                    |
| Glow        | One soft glow, on the light only (lit lines and the lens rim). Code and words are never blurred                                       |

## Fixes for the "why v4 reads as slop" list

1. Too many shots: 5 shots (surface, lens, under the number, fix and look again, end card), joined by camera moves.
2. One gimmick repeated: no beams, flares or whooshes. The lens opens once and closes once.
3. Template layout: no numbered badges, no tilted pills, no centred headline on every shot. The trace's own words sit straight on the code.
4. Text explains everything: the only words are the two idea lines, the real UI, the real code and trace text, and the end card.
5. The hero is short: the not-run block holds for 9 s (6.0-15.0 s) with a slow drift down it.
6. Two clients: Kestrel Labs only, from the first click to the number that changes.
7. Dust and grain: flat paper and flat ink.

## The see-through page

The code layer is plum ink at 96.5% over the page, so the page shows through at about 3.5%. The brief asked for about 15%. At 15%, and again at 10%, the ghost table and headings sat on top of the code lines, and the fresh grader called it "a botched double exposure". The stuck figure, `$42,485.50`, is drawn again at 20% on top of the ink, so it still reads over the dark block.

## The grade and the one round of fixes

A fresh subagent graded the first 12 stills **C+**. It said the first frame does not show the bug, the ghost page muddies the hero, the trace lines read like comments, and the phone frames clip. These were fixed once:

- The click moved from 1.55 s to 1.0 s. After it, the Outstanding card gets a pink outline, and the lens opens from that card at 2.9 s (it was 3.6 s). The hero now runs 5-14 s.
- The page shows through at about 3.5% (above). Lines 16-27 drop to 24% ink, and the jump arc from 15 to 28 is twice as thick.
- Both trace lines sit on their own flat paper chip with a pink edge, above the lens, so they read as tool output, not code.
- On 9:16 the code starts at the frame edge, the hero block sits in the upper part of the frame, and the card text is larger.
- The toast was cut, because it covered table rows. The end card is about 1.25 times larger, with darker words.

## The lead's still check (second round)

- Under the lens the page is gone (0%). Only the Outstanding card stays, in its own place above the code, never behind a code line.
- No code runs off the frame. On 16:9 the code is 28 px, so line 16 (96 columns) fits. On 9:16 the code is 40 px, shows lines 14-28 only in the hero, and soft-wraps long lines with a hanging indent under their real line numbers.
- The dashboard is redrawn as a premium layout: 3 invoices, more space, 22-34 px radii, soft two-layer shadows instead of borders, larger figures with tight tracking (-0.02em). On 9:16 the Outstanding card is full width.
- The pointer stays on Kestrel Labs' button after the press.
- The second click now changes the cards at once, as the real app does, before the lens opens again.
- The draft encodes at crf 23. `render.mjs` stops if an MP4 is 15 MB or larger.

## The final round (X and LinkedIn)

- **Music.** Pixabay and FreePD could not be reached from here (Pixabay answers 403; FreePD has closed), so the track comes from OpenGameArt under CC0: "Gravity Turn" (action version) by vitalezzz, a sci-fi electronic score with a slow build. Its tempo was measured at 130 BPM with an onset comb, and it is slowed to 118 BPM. The cut starts so a beat lands on the first click. Details and the file's SHA-256 are in CREDITS.md.
- **On the beat.** `src/timeline.js` puts the click (beat 0), the lens (beat 4), the light landing on 28 over the dark block (beat 12), the fix typing (beat 29), the second click (beat 34), the lines lighting (beat 39) and the logo (beats 47-52) on the grid.
- **Sound design.** Made in code (`sound.mjs`): trackpad clicks, key ticks, two low swells, soft low hits, and a bright, airy resolve built from noise and high glints. It has no fixed pitch, so it cannot clash with the key of the track. The music sits under the effects and rises through the reveal, and the mix is set to -14 LUFS with a limiter 2 dB under full scale.
- **The real number.** The after-fix figures now come from the real Kestrel Labs runs in `real/`, not from the placeholder.
- **The end card**, as in concept B: the light draws the mark (dot, stem, bend, bar, square), the drawn strokes hand over to the logo file, the wordmark wipes in, and the line, the command and the repo arrive one beat apart. The code is written here and adapted from B's idea, not imported.
- **1:1 cut** for the X and LinkedIn feeds: the stacked layout of 9:16 at 1080x1080, 30 px code. The camera pulls back as the lens opens, so the lens clears the two lines of words.
