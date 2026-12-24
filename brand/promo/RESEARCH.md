# Promo film: research and choices

## v4 (2026-12-24): point of view, hero style

The owner found v3 (a cartoon agent in an anime style) "not bad" and asked for a promotion that makes people try Lightpath: no character, a point of view where a real mouse pointer does every click, the 2D style and colours of the Lightpath hero, a hook, smooth motion with strong contrast and transitions, nothing that looks like AI slop. He named two references, and the lead added rulings while the film was built:

- **Palette.** The site hero's colours and type: marshmallow paper, violet and indigo inks, pink for light. Space is an accent only (a soft violet starfield and glow on the night scenes), never a black background.
- **Transitions.** Every scene change is a beam of light that joins the two shots, with a whoosh ("shoom") on the cut. Bloom, flare and motion blur go on the beam only.
- **The light is the metaphor.** Lit lines are the code that ran, dim lines what it missed. At least once the beam lands on the code and becomes the ran-line highlight. The film does this in the first two seconds.
- **Our own example only.** examples/invoices, dressed in the hero look behind a flag, recorded by real runs.
- **Claims.** No speed, efficiency or fix-rate claim. In the measured trial the agent fixed 3 of 9 bugs with Lightpath and 4 of 9 without, so the film says what Lightpath shows, never that it fixes more or works quicker. The lines are taken from the lead's list: "Built for debugging.", "Show your agent what actually ran.", "And what it missed.", "No more 'click it and tell me what you see'." (split into the ask and "No more."), "Debug with the code that ran, not the code you read."

Both references were studied from their thumbnails, pages and write-ups only; neither film was downloaded or reused. Content was rephrased for compliance with licensing restrictions.

### Reference 1: Apple, MacBook Air "Stickers" (2014)

[The ad on YouTube](https://www.youtube.com/watch?v=HxeBdPfVZ4E). Made by TBWA\Media Arts Lab, 30 seconds, set to Hudson Mohawke's "Chimes". ([creativepool](https://creativepool.com/magazine/leaders/tbwamedia-arts-lab-defy-expectations-with-new-macbook-air-stickers-spot-for-apple.3230), [Chimes on Wikipedia](https://en.wikipedia.org/wiki/Chimes_(song)))

- **Pacing.** It flashes through a great many sticker-covered lids, each on screen for a moment, cut tight to the track. ([OS X Daily](https://osxdaily.com/2014/07/21/apple-stickers-ad-macbook-air-decals/), [Campaign](https://www.campaignlive.com/article/apples-macbook-air-stickers-tv-spot-celebrates-love-customisation/1304866))
- **Pop on, pop off.** Stickers appear whole, without fades, partly in stop motion. One object stays fixed (the lid) while what is on it changes.
- **Type and contrast.** No words until the end line, "The notebook people love." Flat, saturated stickers on plain aluminium give high contrast with no glow. ([MacRumors](https://www.macrumors.com/2014/07/21/apple-new-macbook-air-ad/), [MacStories](https://www.macstories.net/news/stickers-are-front-and-center-in-apples-new-macbook-air-ad/))
- **Music sync.** Every change lands on the music. The track became the most Shazamed ad song in the UK that week. ([The Drum](https://www.thedrum.com/news/2014/08/05/uk-top-shazamed-ads-apple-steals-top-spot-chimes-hudson-mohawke))
- **Length and ending.** 30 s, one line and the logo, nothing else on the end card. Reviewers noted it felt unlike other Apple ads, closer to something its users made. ([Macworld](https://www.macworld.com/article/223838/with-stickers-commercial-apple-wants-us-to-connect-with-our-devices.html), [Fast Company](https://www.fastcompany.com/3033410/apple-shows-a-more-human-side-with-an-ad-depicting-sticker-strewn-product))

**Taken from Apple:** labels that pop on whole and leave without fades, one fixed object (the code panel) whose state changes, flat high-contrast colour, every cut and pop on the beat of a 120 BPM score, a montage of about one second a shot, and a short end card.

### Reference 2: SpeakoFlow, "Open-Source Dictation and Voice Assistant"

[The film on YouTube](https://www.youtube.com/watch?v=S5YW-IImnlk), with its [site](https://speakoflow.com) and [repository](https://github.com/AbhishekBarali/SpeakoFlow) (MIT).

- **The product working, for real.** The page and film show the real app typing into a long row of everyday apps, one after another, instead of describing it.
- **One sentence of what it does.** The site leads with the action itself (hold a key and talk) before any feature list.
- **Open source as the pitch.** "Free", "open source" and "works offline" sit together as one line, next to two plain calls to action: download, and star on GitHub.

**Taken from SpeakoFlow:** every product moment is a real capture (the app, the tool answers, the `lightpath open` page), the payoff is one sentence ("See the exact lines one click ran."), and the end card is the install command, the GitHub address and "free · local · MIT".

### Choices for v4

| Choice        | Decision                                                                                                                                                                                                | Why                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Hook          | Frame 0 already says "Your agent clicks." over the real app; the pointer clicks Mark as paid at 0.5 s and the beam lands on the code: lines 14-15 and 28 light, 16-27 go dim, "not run: 16-27" by 1.1 s | The payoff first, inside the first 1.5 s; the thumbnail carries the line.          |
| Story         | One bug from start to end: the click, the total that does not move, the trace (16-27 never ran, an early return), the one-line fix, run again and they run                                              | One story a viewer can follow muted.                                               |
| Contrast      | The old habit after the hook, in a single 2 s night shot: files piling up, the ask, "No more."                                                                                                          | The viewer sees what Lightpath replaces after seeing what it does.                 |
| Point of view | No character. A real-looking pointer moves on eased paths, presses (scale down) and leaves a ripple                                                                                                     | Owner's ruling; the viewer is the one clicking.                                    |
| Transitions   | A pink beam crosses the frame and reveals the next shot behind it: bloom, a lens flare with an anamorphic streak, four fading copies as motion blur; a band-pass noise sweep ("shoom") peaks on the cut | Lead's ruling; light is the metaphor, so the transition is the product's own idea. |
| Look          | The hero palette and IBM Plex; paper scenes and violet night scenes alternate for contrast; a still grain on the video cuts only                                                                        | Lead's ruling; the film reads as Lightpath's own.                                  |
| Montage       | Four 1 s shots: `lightpath open` (the trace as a page), `follow` (job polls), Playwright MCP clicking with Lightpath tracing it, `lightpath login`                                                      | Breadth without a feature list; each is a real answer.                             |
| Phones        | On 9:16 code is at least 40 px and panels fill at least 90% of the width; terminals are sized to their longest line                                                                                     | Read on a phone without zooming.                                                   |
| Length        | 24.5 s at 60 fps                                                                                                                                                                                        | Inside the 20-30 s brief, under the 30 s line.                                     |

### Skills used

Found with the crew's skill search (`skill_search`, `skill_discover`) and read before building:

- `living-ui` (local): rules for how motion feels and where the eye goes in the first second; used for one focal point per shot, the pointer's eased paths, the press and the pop springs.
- `remotion-dev/skills/remotion-best-practices` (fetched with `skill_fetch`): only its index file was available, not its rule files; used for the composition, `Sequence` and asset layout.

### Grades

The pre-steering v4 draft (stickers, no beams) had one fresh-eyes grade, C+; its notes on frame 0, repeated layouts and 9:16 type sizes shaped this rebuild. The rebuild had one fresh grade and one round of fixes, recorded in the pull request.

## v3 (2026-12-24): fully animated

The owner found v1 (anime drawn in code, PR #84) and v2 (Apple-style still cards, PR #86) weak, and asked for a fully animated film with the energy of a top anime opening (MAPPA, ufotable), made to a high standard and not looking like AI slop. The story spine stays: the old habit first, no logo intro; the name and one payoff line; real working moments with short captions; one audience; one next step. The lead ruled that glow, light flares and motion blur are allowed in the film (the riso and no-blur rules were for the landing page), that code and trace text stay crisp, and that a real open-source app should carry a moment. Findings below are paraphrased; each links its source. Content was rephrased for compliance with licensing restrictions.

### What the sources say

**Anime opening editing**

- **Cut to the music, not the story.** A TV opening is cut to its song: about a cut per bar in a verse and per half bar in a chorus reads as "on the music". Motion retimed to 12 or 8 drawings a second (on twos or threes) is what gives it the hand-drawn look. ([ScreenWeaver guide](https://www.screenweaver.ai/blog/how-to-make-an-anime-opening-with-ai))
- **Impact frames** are monochrome or colour-stylised drawings that flash for a fraction of a second inside a sequence to give a hit extra force. ([Sakugabooru glossary](https://blog.sakugabooru.com/glossary/impact-frames/))
- **Smears** are deliberately distorted in-between drawings, one or two frames long, that carry extreme speed or impact between two key poses. ([Animation Cel glossary](https://animation-cel.com/fr/glossaire/smear-frame))
- **Anticipation** is short for small actions (2-4 frames) and longer for big beats, about one part anticipation to two or three parts action. ([animation principles skill on LobeHub](https://lobehub.com/skills/dylantarre-animation-principles-anticipation-mastery))

**What makes a launch film look made, not generated**

- **One world, one signature move.** Pick one visual idea grown from what the project is, a world with its own camera, instead of a sequence of panels; build it as a flat world under a moving camera with depth from parallax, scale and light. A shot described as "a card appears" gets redesigned. Picture and score read one timing source so hits land on hits; synthesizing the music in code keeps that lock exact. Review rendered frames with a fresh-eyes reviewer who has not seen the plan. ([dzhng/skills launch-video](https://github.com/dzhng/skills/blob/main/skills/graphics/launch-video/SKILL.md))
- **Motion that looks "AI".** The common mistakes are easing to a stop at every key, everything moving in lockstep, settling too fast, scaling linearly (big scale changes should move in log space), and easing in at the start of a shot instead of cutting in on motion. ([per-simmons/launch-video-clone, motion-feel.md](https://github.com/per-simmons/launch-video-clone/blob/main/references/motion-feel.md))
- **Measured pro motion.** Across 53 frame-measured professional moments: the median move is about 10 frames at 30 fps; landings decelerate and exits accelerate; overshoot is rare (under 9%) and late; things arrive from larger than life rather than growing from zero; elements arrive by moving far more often than by fading; cuts happen on motion. The loudest slop tells are page chrome (corner labels, counters), held left headlines beside a card, letter-by-letter typed headlines and fades everywhere. ([motionmaxxing](https://github.com/Tejashmakwana/motionmaxxing))

**Toolchain**

- **Remotion** renders React components frame by frame into video, with springs, interpolation with easing, a motion-blur package and audio. It is free for individuals and companies of up to 3 people, with all features; bigger companies need a Company License. It is source-available, not open source, and server-side rendering has no automatic telemetry. ([pricing](https://www.remotion.dev/docs/license/pricing), [licence FAQ](https://www.remotion.dev/docs/license/faq))
- **Motion Canvas** is MIT and made for vector explainer animation in TypeScript, but it renders from its editor in the browser, which is harder to run as one headless build command. ([motion-canvas on GitHub](https://github.com/motion-canvas/motion-canvas), [docs](https://motioncanvas.io/docs/quickstart/))

### Choices for v3

| Choice   | Decision                                                                                                                                                                                                                                                                     | Why                                                                                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool     | Remotion 4.0.551, in its own small pnpm project under `brand/promo` (not in the main workspace), 60 fps                                                                                                                                                                      | One headless command renders all three cuts, stills and sound; the owner is an individual, so the Free License covers him. The licence limit is in README.md. |
| World    | A night world in the brand's indigo overprints; one character (your agent); one signature move: the pink light running the path a click took, browser to server, through code                                                                                                | The logo is that path; the product's job is showing it. One idea carried through every shot.                                                                  |
| Real app | tududi (MIT) carries moment 1 from the committed real run in `docs/media/tududi-run/` (no new capture, no new credits); examples/invoices keeps moments 2 and 3, whose runs are also real (`real/`)                                                                          | The owner's rule: demos use a real polished open-source app. The invoices runs show the early return and the Playwright duo, which the tududi run does not.   |
| Timing   | 120 BPM; every shot and hit is placed on the grid in `src/timeline.js`; the score is synthesized from the same file                                                                                                                                                          | Cut and hit on the beat; the lock is exact.                                                                                                                   |
| Motion   | Characters and effects on twos (12 drawings a second), the camera on every frame and always moving; anticipation before the click and the turn; impact frames on the hits; speed lines and smear copies on fast moves; titles rise from a mask or land from larger than life | The anime opening and pro-motion findings above.                                                                                                              |
| Text     | Burned in; code and tool text flat and crisp, never under glow or grain; at least about 30 px on 1080 wide                                                                                                                                                                   | Muted autoplay and phone reading (v2 findings below).                                                                                                         |
| Sound    | Synthesized in code: a 120 BPM A minor track and the sound effects, trimmed to -14 LUFS by measurement                                                                                                                                                                       | Licence-clear by construction; loudness checked by meter, since it cannot be checked by ear here.                                                             |
| Length   | 29.5 s                                                                                                                                                                                                                                                                       | Under the 30 s line where X completion drops (v2 findings).                                                                                                   |

### What a coded film cannot reach

MAPPA- or ufotable-level animation is hand-drawn key animation by teams of animators. This film is drawn in code: its character is a vector puppet whose poses change, not drawings made frame by frame. Reaching that level would need a hired animator, which costs money and is the owner's call.

---

## v2 (2026-12-24): research and choices

Research done on 2026-12-24 for the second Lightpath film. The owner's brief: open on the old habit, name the product with a one-sentence payoff, show 2 or 3 real moments of it working, narrow to one audience, end on one next step, and make it feel like an Apple product film. Findings are paraphrased; each one links its source.

## What the sources say

### Structure and timing of dev-tool launch films

- **The product shows up early.** Demosmith timed nine launch films (Notion, Cursor, Linear, Loom, Figma, Raycast) frame by frame. The median film said what was new at 4.5 s and showed the real product at 8 s; eight of nine showed it within 16 s. The one that held the product back (Raycast for Windows, at 46 s) was a story for people who already knew Raycast. ([Demosmith](https://demosmith.ai/blog/saas-product-launch-video-examples))
- **One idea per beat.** In the same set, Loom gave each feature about 5 s and its own caption, and Notion's 2024 film opened a new idea every 10 s with a headline card. No film showed two features at once. ([Demosmith](https://demosmith.ai/blog/saas-product-launch-video-examples))
- **No voice is fine.** Five of the nine had no voiceover, including the two with the most views (Cursor 2.0, about 9.5 M; Notion AI 2024, about 8.2 M). Captions and title cards carried them. ([Demosmith](https://demosmith.ai/blog/saas-product-launch-video-examples))
- **Most forget the ask.** Only two of the six endings Demosmith could see asked the viewer to do anything. ([Demosmith](https://demosmith.ai/blog/saas-product-launch-video-examples))
- **Four beats under a minute.** A teardown of 720+ launch films (Linear, Cursor, Raycast, OpenAI and others) found most top films use a hook in 0-4 s, the old painful workflow in 4-12 s, the product loop until about 34 s, then a tagline and URL. The author sells a related product; I use the shape, not the numbers. ([ShipScenes on dev.to](https://dev.to/shipscenes/we-analyzed-720-ai-startup-launch-videos-openai-linear-cursor-raycast-here-is-the-4-beat-43c))
- **Problem before solution.** Arc's viral launch kept naming the problem ("a browser that doesn't browse") before each answer, and showed use cases, not tech. ([Off-Menu](https://www.off-menu.com/thinking/three-reasons-arcs-launch-video-went/))
- **Real screens, real flow.** Agencies and guides agree: open on the customer's problem, show the real product within seconds, one outcome, one action at the end. ([Komet Media](https://www.kometmedia.com/blogs/product-launch-videos-for-saas)) A feature film works at 15-20 s when it opens on the problem and closes on the product doing the work. ([Bricx Labs](https://bricxlabs.com/blogs/saas-feature-launch-video))
- I found no first-party breakdown of Warp's or Vercel's launch films, so they are not used as evidence here.

### Apple's product-film editing

- **Measured Apple pacing.** A frame-by-frame analysis of six Apple recap films (1,107 s) found a median shot of 1.9 s, about 3.2 cuts per 10 s, and 92% of transitions as plain cuts. Designer-set type appeared less than once per 10 s, was one line 84% of the time, and was centred 60% of the time; most text on screen was the product's own UI. Animated type entries finished in about 8 frames. ([apple-motion, via aicss](https://www.aicssanimations.com/directory/Motion-Prompts/apple-style-kinetic-recap), [repo](https://github.com/IskakovDamir/apple-motion))
- **Restraint.** Apple-style films put the product alone on a clean stage, use slow glides and push-ins instead of whip pans and shakes, one sans family with at most two weights, one to four words per line, and hold the end frame 2-3 s. ([Videotto](https://www.videotto.com/blog/how-to-make-an-apple-style-launch-film))
- **What to leave out.** No neon, particle swarms, falling code or HUD overlays; lots of empty space. ([Motion-Graphics skill](https://github.com/Kisnagarg/Motion-Graphics/blob/main/SKILL.md)) Scenes alternate light and dark, and the background change is the divider. ([apple-marketing skill](https://github.com/The-Gabri/design-skills/blob/main/skills/apple-marketing/SKILL.md))

### X (Twitter) autoplay

- **Muted by default.** X autoplays in the feed with no sound, so the first second has to say what the video is. Burn captions into the picture: an SRT track is not shown during autoplay. The first frame is the feed thumbnail, so it must not be blank. ([Tight Studio](https://tight.studio/blog/how-to-make-a-video-for-twitter/), [Blitzcut](https://blitzcutai.com/blog/how-to-add-captions-x-twitter-video))
- **Sound-off is common.** In a 2019 Verizon Media and Publicis Media survey of 5,616 US adults, 69% said they watch video with the sound off in public, 25% even in private. ([Streaming Media](https://www.streamingmedia.com/Articles/News/Online-Video-News/80-of-Video-Caption-Users-Arent-Hearing-Impaired-Finds-Verizon-131860.aspx))
- **Length.** Most X videos that spread are under 30 s; drop-off is steep past 60 s. ([Tight Studio](https://tight.studio/blog/how-to-make-a-video-for-twitter/)) Completion falls off after about 30 s, and 15-30 s clips are the most reposted. ([BuzzVoice](https://buzzvoice.com/blog/how-long-can-twitter-videos-be)) X counts a view at 2 s with half the player on screen. ([Supabird](https://supabird.io/articles/video-to-twitter))
- **Shapes.** 16:9 plays full width; 1:1 takes about 78% more phone screen than 16:9 in the timeline; 9:16 plays full screen in the video tab. H.264 MP4 at 30 fps. ([Tight Studio](https://tight.studio/blog/how-to-make-a-video-for-twitter/))
- **Phone type size and safe zones.** On 1080x1920, captions read well at about 60-80 px font size; keep text out of the top ~180 px, the bottom ~380 px and the right ~150 px, where apps draw their buttons. ([capsai](https://capsai.co/blogs/subtitle-font-size-for-reels-shorts-and-tiktok), [Vidova](https://vidova.ai/blog/instagram-reels-tiktok-youtube-shorts-safe-zones))

## What v1 did against this

v1 (PR #84) was 33.2 s and opened on a 2.4 s title card, then characters. The real product (the trace) first appeared at 17.6 s, past the point where X viewers drop off. It showed one moment, had no audience line, and its end card had the repo URL but no install command. The anime look (speed lines, screen tone, camera shake, shout bubbles) is the opposite of the restraint the Apple sources describe.

## Choices for v2

| Choice                 | Decision                                                                                                                                                                                                                         | Why                                                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Length                 | 28.8 s                                                                                                                                                                                                                           | Under the 30 s line where X completion drops; room for a hook, a name card, three moments of about 5 s and a held end card.            |
| Opening                | The old habit in big type over the real file list: the agent reads file after file, and doesn't see which lines a click ran (the README's own line). No logo.                                                                    | Owner's brief; Arc's "name the problem first"; the 0-4 s hook. The first frame already has words, so the feed thumbnail is not blank.  |
| Audience               | One line at 3.6 s: "You use Claude Code or Cursor on a React + Node app."                                                                                                                                                        | Owner's brief (one situation). Both agents have init support (`init --agent claude-code`, `cursor`).                                   |
| Name + payoff          | The Lightpath logo at 7.0 s with "See the exact lines one click ran."                                                                                                                                                            | The README's own line, so the film makes no new claim. Product name inside the first 8 s, like the Demosmith median.                   |
| Moments                | (1) `run_action` on "Mark as paid" in Kestrel Labs: the trace and the 12 lines that did not run. (2) After the fix, `compareTo: "last"`: what changed. (3) Playwright MCP clicks; Lightpath traces it.                           | Three real flows, start -> action -> result, each about 5-6 s with one caption. Text comes from saved real runs (`brand/promo/real/`). |
| Real product on screen | Screenshots of `examples/invoices` taken during the same capture run, in a browser frame drawn in code. Trace text is the real tool answer, set in Plex Mono.                                                                    | Apple films show the product's own UI as most of the on-screen text. No fake numbers.                                                  |
| Look                   | Marshmallow paper stage, indigo type, pink only for lit things (the click, lines that ran). Big centred type, one line per shot, lots of empty space. Plain cuts and short fades, slow push-ins; entries done in about 8 frames. | Apple restraint; brand palette.                                                                                                        |
| Anime                  | Dropped. No characters, speed lines, shake or screen tone.                                                                                                                                                                       | The Apple sources ask for the opposite. One idea per shot is easier to read without them.                                              |
| Sound                  | None. The film is silent.                                                                                                                                                                                                        | It has to work muted (X autoplay). A licence-free track adds a licence to check and credit for little gain when most views are muted.  |
| Captions               | Every line is burned in. Wide: headlines 96-120 px, captions 56 px or more. Tall: captions at least 64 px, inside the 9:16 safe zone.                                                                                            | Muted autoplay; phone reading sizes above.                                                                                             |
| End                    | `npx @lightpath-dev/cli init` and `github.com/Unknown-333/Lightpath`, held about 4 s. "Free · local · MIT."                                                                                                                      | One clear next step (the README's own install line). Most launch films forget the ask.                                                 |
| Shapes                 | 16:9, 1:1 and 9:16, each laid out for its own frame, not cropped. GIF from 16:9.                                                                                                                                                 | X supports all three; each plays best in a different place.                                                                            |
