# Lightpath promo v5: "I'll be the eyes"

A 30-second indie commercial. Real person, real desk, real screen.

- **Length:** 30 s. 15 shots, 1.5-2.5 s each. The end card is 2.5 s, then a 1.5 s logo hold.
- **Audience:** one developer, alone, using Claude Code or Cursor on a React + Node app.
- **Idea:** the agent asks _you_ to click the button and say what happened. Lightpath lets the agent see for itself.
- **Tone:** dry, tired, a little funny. A friend telling you about their afternoon. No hype.
- **Two kinds of shot:**
  - **LIFE:** a person at a desk. Generate it with a video model, or better, film it yourself (see "Film it yourself" below).
  - **SCREEN:** real screen recordings and type, added in the edit. The video model never draws UI or text.

---

## Narration (read it out loud before you record)

> Paid. But the total didn't move.
> So I asked my agent.
> It read file after file.
> Then it asked me to click it.
> And tell it what I saw.
> Sure. I'll be the eyes.
> So I added Lightpath.
> Now it clicks the button itself.
> And sees the lines that ran.
> And the lines that didn't.
> That's where the bug was.
> Fix. Click again. Now they run.
> Lightpath. Free, open source, runs on your machine.
> Show your agent what actually ran.

About 70 words. Read it slowly and plainly, mid-low energy, like talking to one person across a table. Record it in a small room with soft things around you (a closet works). Don't smile while reading the tired lines. Do smile a little on "Sure. I'll be the eyes."

**Every line is true.** It makes no speed, time or fix-rate claim. Don't add "faster", "saves hours" or "fixes bugs": the repo's own benchmark doesn't support them, and HN readers check.

---

## Shot list

The words in quotes are the narration (VO = voice-over).

| #   | Time      | Type   | What we see                                                                                                             | VO                                                    |
| --- | --------- | ------ | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 1   | 0.0-2.0   | SCREEN | A pointer clicks "Mark as paid" on Kestrel Labs. The row flips to **Paid**. **Outstanding stays $42,485.50.**           | "Paid. But the total didn't move."                    |
| 2   | 2.0-4.0   | LIFE   | A developer at a kitchen table leans toward the laptop and frowns.                                                      | "So I asked my agent."                                |
| 3   | 4.0-6.0   | SCREEN | The agent terminal scrolls: `Read server/routes/invoices.ts`, `Read src/App.tsx`, `Read server/services/ledger.ts`...   | "It read file after file."                            |
| 4   | 6.0-8.0   | LIFE   | Close-up of a coffee mug: a thin skin on top, no steam.                                                                 | "Then it asked me to click it."                       |
| 5   | 8.0-10.0  | SCREEN | The agent's message, alone on screen: _"Can you click Mark as paid and tell me what you see?"_                          | "And tell it what I saw."                             |
| 6   | 10.0-12.0 | LIFE   | The developer rubs one eye with a knuckle and lets out a short breath through the nose.                                 | "Sure. I'll be the eyes."                             |
| 7   | 12.0-14.0 | SCREEN | A terminal: `npx @lightpath-dev/cli init --agent claude-code` is typed, then a green check.                             | "So I added Lightpath."                               |
| 8   | 14.0-16.0 | SCREEN | The agent's `run_action` call. The pointer moves to "Mark as paid" by itself and clicks.                                | "Now it clicks the button itself."                    |
| 9   | 16.0-18.0 | SCREEN | `ledger.ts`: lines 14-15 and 28 light up.                                                                               | "And sees the lines that ran."                        |
| 10  | 18.0-20.0 | SCREEN | Tight on lines 16-27, dim, with the label `not run: 16-27`. Line 15 `if (summaryCache) return summaryCache;` stays lit. | "And the lines that didn't."                          |
| 11  | 20.0-22.0 | LIFE   | The developer's hand pushes the cold mug aside. A small half-smile.                                                     | "That's where the bug was."                           |
| 12  | 22.0-24.0 | SCREEN | After the fix, `compareTo: "last"` shows `now runs 16-27`, and Outstanding drops to **$38,625.00**.                     | "Fix. Click again. Now they run."                     |
| 13  | 24.0-26.0 | LIFE   | Wide: the developer leans back in the chair by the window. The laptop is open, and the screen faces away.               | "Lightpath. Free, open source, runs on your machine." |
| 14  | 26.0-28.5 | SCREEN | End card: the command, `github.com/Unknown-333/Lightpath`, "Claude Code · Cursor · VS Code · Kiro"                      | "Show your agent what actually ran."                  |
| 15  | 28.5-30.0 | SCREEN | Logo hold. Room tone only.                                                                                              | (silence)                                             |

**Rhythm:** shots alternate LIFE / SCREEN, so the person and the code take turns telling the story. Shot 1 is the hook: a bug everyone has seen, inside the first 2 seconds, and nothing but the bug.

---

## LIFE shots: video-model prompts

**Use the same person in every shot.** Make or pick one reference photo (for example from your own phone shot). Feed it as the image reference to every generation, with the same clothes and the same room. Generate 5 s and trim to the best 2 s: the start of a clip is the most stable part.

**Add this to the end of every prompt:**
> Shot on 35mm cinema lens, natural motivated daylight, authentic candid atmosphere, realistic surface imperfections and natural skin texture, matte materials, grounded real-world physics, true-to-life muted color grade, subtle 35mm film grain. No slow-motion float.

**Negative prompt (every shot):**
> plastic skin, glossy HDR, hyper-saturated, neon glow, floating orbiting camera, morphing objects, gibberish text, readable screen text, logos, stock commercial look, airbrushed, uncanny perfection, fast motion blur, extra fingers

**The person and the room (paste into every prompt):**
> A developer in their late 20s with short, slightly messy dark hair and faint under-eye shadows, wearing a faded charcoal crewneck sweatshirt with a little pilling on the cuffs. A small rented apartment kitchen: a scratched light-oak table against a single tall window, a chipped off-white ceramic mug, a tangled white charger cable, a yellow sticky note curling at one corner, a slightly droopy pothos plant on the sill. A silver laptop seen from the side or back, so its screen is never readable.

### Shot 2: lean in (2 s)

> [person and room]. Late afternoon. Soft daylight comes through the window on camera left, and a faint cool glow from the laptop falls on the face. The developer leans forward from a relaxed sitting position toward the laptop, eyebrows pulling together slightly. Side profile at chest height, 50mm framing. Locked-off tripod shot.

### Shot 4: the mug (2 s)

> Extreme close-up of the chipped off-white ceramic mug on the scratched light-oak table. The coffee is cold, with a thin matte skin on its surface and a dry brown ring on the inside wall. Daylight from the window on the left is turning slightly blue toward dusk. Tiny dust specks hang in the window light. Nothing moves except a very slight shift in the light. Macro framing. Locked-off tripod shot.

### Shot 6: tired knuckle (2 s)

> [person and room]. Early dusk. Blue-grey window light from camera left, with the laptop's faint glow on the cheek. The developer rubs one eye slowly with the knuckle of the index finger, then lets the hand drop to the table and breathes out once through the nose. Medium close-up at eye level, 50mm framing. Subtle handheld micro-movement.

### Shot 11: mug aside (2 s)

> [person and room]. Same dusk light, now with a small warm desk lamp switched on at frame right, mixing warm and cool on the face. The developer's hand slides the cold mug a few centimetres away across the table, and a small, tired half-smile appears at one corner of the mouth. Medium close-up, slightly lower angle, 50mm framing. Locked-off tripod shot.

### Shot 13: lean back (2 s)

> [person and room]. Dusk window light with the warm desk lamp on. Wide shot from across the kitchen. The developer leans back in a worn wooden chair, both hands loosely behind the head. The laptop stays open on the table with its screen facing away from the camera. The pothos and the window frame are visible. Wide 35mm framing. Locked-off tripod shot.

**Why these 5:** each is one small, easy movement (a lean, a hand, a breath). Video models handle that well. They break on fast hands, typing, and screens, so those are all SCREEN shots.

---

## SCREEN shots: build them from real runs

Everything on screen comes from Lightpath itself, so the trace text is real.

| Shot      | Source                                                                                                                                                                                  |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 8      | Screen-record `examples/invoices` with `VITE_THEME=hero` (the v4 look). Run `pnpm promo:capture` for the real click. 60 fps, 1920x1080, browser zoom 125% so the text reads on a phone. |
| 3, 5, 7   | A real Claude Code terminal session, recorded with OBS. Use a light terminal theme in the brand colours and a large font (about 22 px).                                                 |
| 9, 10, 12 | Reuse v4's trace panels from `brand/promo/` (Remotion). Remove the v4 beams and stickers: this version is quiet.                                                                        |
| 14, 15    | v4's end card, cleaned up: one command line, the repo URL, the agent names, the logo. No "free · local · MIT" line, because the narration says it.                                      |

**Type rules for SCREEN shots:**
- One font family, the brand sans, plus the brand mono for code.
- At most 6 words of added type on screen at once. Most shots have none beyond the UI itself.
- Burn in captions of the narration at the bottom, in 2 lines at most, for muted autoplay on X.
- Screens stay sharp: no grain, no grade and no blur on any UI.

---

## Sound

- **Music:** one quiet instrument, such as felt piano or a nylon-string guitar, at about 80-90 BPM. It enters at shot 7 ("So I added Lightpath"). Before that there's only room sound. Use a licensed track (YouTube Audio Library, Pixabay Music, or Artlist if you have it) and note it in `brand/promo/CREDITS.md`.
- **Real sounds:** trackpad clicks, a ceramic mug sliding on wood, a chair creak, faint street noise through the window, the fridge hum. Record them yourself on your phone. They make the film feel real more than anything else does.
- **No whooshes** this time. Cuts land on clicks.
- **Mix:** voice at about -16 LUFS integrated, music 12 dB under the voice.

## Grade and edit

- Edit in DaVinci Resolve (free).
- **LIFE shots:** a muted grade, lifted blacks, slightly warm highlights, subtle 35mm grain. Match all 5 shots to shot 2.
- **SCREEN shots:** no grade at all.
- **Cuts:** hard cuts only, cut on the click or the breath. No zooms, spins or wipes.
- **Exports:** 16:9 master, then 1:1 and 9:16. In 9:16, the LIFE shots crop to the face or hands, and the SCREEN shots crop to the code panel at 90% of the width.

## Film it yourself (recommended)

The 5 LIFE shots are simple enough to film on a phone in one evening, and real footage beats generated footage every time:

1. Use your own kitchen table by a window, around 5-6 PM.
2. Put the phone on a tripod or a stack of books, and lock exposure and focus.
3. Use the 1x lens, not the ultra-wide.
4. Turn the room lights off, so the window is the only light. For shots 11 and 13, add one desk lamp.
5. Do each action 5 times and keep the most natural take.

Use the AI prompts only for shots you can't film.

## Before you post

- Watch it on your phone with the sound off. Does shot 1 make sense with no sound?
- Show it to one developer friend and ask: "What does it do?" If they can't say it in one sentence, the edit needs work.
- Check that every word on screen and in the narration is true.
