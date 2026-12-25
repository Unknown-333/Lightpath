# v6-B "Follow the light": research and choices

Concept B from `v6/concepts.md` (lead, 2026-12-25): one continuous take with no cuts. A pink
thread of light leaves the "Mark as paid" button, the camera follows it through the request into
`server/services/ledger.ts`, it arcs over lines 16-27, and after the fix it runs through every
line, back to the page, and draws the Lightpath mark.

## Skills read before building

Public skills from the skills.sh registry, read with `skill_fetch` (not installed):

| Skill                                                                      | What it changed here                                                                                                                                                                                                              |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `remotion-dev/skills/remotion-best-practices` (Remotion's official router) | Frame-pure scenes (every value from the frame number), fonts loaded before frame 0 with `delayRender`, headless renders from a script.                                                                                            |
| `iart-ai/motion-design-skills/motion-art-direction`                        | A written motion language (below); one hero per frame; one "wow" moment (the skip); restraint: no transition effect at all, since the take has no cuts.                                                                           |
| `iart-ai/motion-design-skills/animation-principles`                        | Enter with a decelerating ease, exit with an accelerating one, move with a symmetric one; stagger in reading order; the light's path uses arcs, not straight jumps.                                                               |
| `emilkowalski/skills/apple-design`                                         | Critically damped springs (no bounce) for the camera; press feedback on the press itself (the button dips and flashes the instant the pointer goes down); tight negative tracking on large type; soft, layered shadows for depth. |
| `anthropics/skills/frontend-design`                                        | Spend boldness in one place (the light), keep everything else quiet; avoid template tells: no numbered badges, no all-caps eyebrows, no accent on one word of a headline, no "→" on labels.                                       |
| `immamdouhaboammar/unslop-preflight/unslop-preflight`                      | Read for its checklist only; its CLI was not run (it is a web-app auditor).                                                                                                                                                       |

## Why v4 read as slop, and what this cut does instead

| v4                                                      | v6-B                                                                                |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 14 shots in 24.5 s                                      | 1 shot, no cuts                                                                     |
| A beam transition on every cut                          | No transitions; the light only moves through the code                               |
| Centred headline + panel + tilted pill, numbered badges | No badges, no stickers; the only label is the real trace line, flat, beside the gap |
| Text explains the story                                 | Two lines of words, then none until the end card                                    |
| The not-run lines get 2 s                               | The skip and the dim block get 9 s (5.9-15.0 s)                                     |
| Kestrel Labs clicked, Oakline shown after the fix       | Kestrel Labs both times (after-fix numbers wait on a re-capture, see README)        |
| Dust, grain, starfield                                  | Flat paper; one soft glow, on the light only                                        |

## Motion language

| Property           | Choice                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Landing ease       | `cubic-bezier(0.16, 1, 0.3, 1)`                                                                                   |
| Exit ease          | `cubic-bezier(0.7, 0, 0.84, 0)`                                                                                   |
| Move ease          | `cubic-bezier(0.65, 0, 0.35, 1)`                                                                                  |
| The light's travel | `cubic-bezier(0.42, 0, 0.3, 1)`: soft start, even cruise, soft stop                                               |
| Camera             | A critically damped spring (response 0.62 s, zoom 0.8 s) that chases a target; zoom moves in log space            |
| Transitions        | None                                                                                                              |
| Hold               | The hero holds 6.7 s after the arc lands, with only a slow 2.8 s breath on the glow                               |
| Colour             | Paper `#fcf5ec`, indigo `#2b2684` for ink and UI, pink `#ff4f9f` only for the light, the click and lines that ran |
| Type               | IBM Plex Sans 600 for the two lines (-0.022em), IBM Plex Mono for code                                            |

## The example app

The page is an illustration of `examples/invoices` ("Harbor"), drawn in React, not a screenshot.
Its clients, invoice numbers, contacts, dates, amounts, labels and the toast text come from
`examples/invoices/server/data.ts` and the app's own components; the first four rows are shown,
and the tall cut drops the Invoice and Due columns so the rows read on a phone.
