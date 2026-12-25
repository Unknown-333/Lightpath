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

The code layer is plum ink at 90% over the page, so the page shows through at about 10%. That is a little darker than the 15% in the brief. At 15% the ghost of the table and headings made the code look muddy in the first stills. The stuck figure, `$42,485.50`, is drawn again at 16% on top of the ink, so it still reads over the dark block.
