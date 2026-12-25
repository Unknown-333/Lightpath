# Credits and licences (promo v6, concept C)

## Music

|         |                                                                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Track   | **Gravity Turn** (action version)                                                                                                                 |
| Author  | vitalezzz                                                                                                                                         |
| Licence | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain dedication: commercial use allowed, no credit required, no claim)    |
| Page    | [opengameart.org/content/gravity-turn](https://opengameart.org/content/gravity-turn)                                                              |
| File    | `https://opengameart.org/sites/default/files/gravity_turn_action.flac`, sha256: f52de89b073436504b6cd701663daaa5023be69b699f28723045bcc8292fc104  |
| Used    | 24.0 s into the track onward, slowed from 130 to 118 BPM (ffmpeg `atempo`), level automated under the sound effects, faded out under the end card |

The track is not stored in this repo. `sound.mjs` downloads it into `.cache/` and checks the SHA-256 above. Credit is not required under CC0; it is given here anyway.

## Sound effects

All of them are made in code in `sound.mjs` from sine waves and seeded noise, with no samples. They are original to this repo and under its MIT licence:

| Sound                                   | Where                                                                         |
| --------------------------------------- | ----------------------------------------------------------------------------- |
| Soft trackpad click (press and release) | each press of "Mark as paid"                                                  |
| Quiet key ticks                         | while `summaryCache = null;` types into line 45                               |
| Low swell                               | as the lens opens, and as it opens again                                      |
| Soft low hit                            | when the light jumps over 16-27 and lands on 28; when the logo's square lands |
| Bright, airy resolve                    | when every line of getSummary lights; when the logo's dot appears             |

## Type, logo, tools

- IBM Plex Sans and IBM Plex Mono, SIL Open Font License 1.1 (`site/src/fonts/`).
- The Lightpath logo, `brand/logo/svg/lightpath-lockup-horizontal-colour.svg`, this repo.
- Rendered with [Remotion](https://www.remotion.dev) under its Free License (see `brand/promo/README.md`); audio cut, mixed and measured with ffmpeg.

## Real runs

`real/` holds the two real Kestrel Labs runs on `examples/invoices` that the film's trace lines and numbers come from, recorded by `brand/promo/v6-b/capture-kestrel.mjs` (see `real/README.txt`).
