// The one timing source for the v5 film ("I'll be the eyes"): 15 shots, hard cuts, the narration
// as captions, and the sound cues. The scenes, the edit (Film.jsx) and the mix (mix.mjs) all read
// it. Times follow brand/promo/v5/SCRIPT.md shot by shot.
export const FPS = 60;
export const LENGTH = 30;
// The score is in 3/4 at 90 BPM, so one bar is 2 s: every cut from shot 7 on lands on a downbeat.
export const BPM = 90;
export const MUSIC_IN = 12;

// [n, name, from, to, kind, caption]. kind: screen | life (a LIFE shot: a phone clip in
// life/shotNN.mp4 replaces the stand-in).
const LIST = [
  [1, 'hook', 0, 2, 'screen', "Paid. But the total didn't move."],
  [2, 'asked', 2, 4, 'life', 'So I asked my agent.'],
  [3, 'reads', 4, 6, 'screen', 'It read file after file.'],
  [4, 'mug', 6, 8, 'life', 'Then it asked me to click it.'],
  [5, 'ask', 8, 10, 'screen', 'And tell it what I saw.'],
  [6, 'eyes', 10, 12, 'life', "Sure. I'll be the eyes."],
  [7, 'init', 12, 14, 'screen', 'So I added Lightpath.'],
  [8, 'clicks', 14, 16, 'screen', 'Now it clicks the button itself.'],
  [9, 'ran', 16, 18, 'screen', 'And sees the lines that ran.'],
  [10, 'missed', 18, 20, 'screen', "And the lines that didn't."],
  [11, 'aside', 20, 22, 'life', "That's where the bug was."],
  [12, 'fixed', 22, 24, 'screen', 'Fix. Click again. Now they run.'],
  [13, 'leanback', 24, 26, 'life', 'Lightpath. Free, open source, runs on your machine.'],
  [14, 'end', 26, 28.5, 'screen', 'Show your agent what actually ran.'],
  [15, 'logo', 28.5, 30, 'screen', null],
];
export const SHOTS = LIST.map(([n, name, from, to, kind, caption]) => ({
  n,
  name,
  from,
  dur: to - from,
  kind,
  caption,
  life: kind === 'life' ? `shot${String(n).padStart(2, '0')}` : null,
}));

/** Start of a shot, in seconds. */
export const shotStart = (name) => {
  const s = SHOTS.find((x) => x.name === name);
  if (!s) throw new Error(`no shot ${name}`);
  return s.from;
};

// Moments inside shots that the picture and the sound share (seconds into the shot).
export const HOOK = { press: 0.62 };
export const INIT = { typeFrom: 0.1, typeTo: 0.85, enter: 0.95, out: [1.08, 1.18, 1.28], done: 1.45 };
export const CLICKS = { press: 1.88 }; // shot 8: the agent's click, just before the cut to the code
export const RAN = { l14: 0.12, l15: 0.3, l28: 0.62 };
export const FIXED = { press: 0.38, cascade: 0.62, step: 0.045, diff: 1.15 };

// [shot, seconds into it, kind]. kind: click | typing (with `to`) .
const REL = [
  ['hook', HOOK.press, 'click'],
  ['init', INIT.typeFrom, 'typing', { to: INIT.typeTo }],
  ['init', INIT.enter, 'enter'],
  ['clicks', CLICKS.press, 'click'],
  ['fixed', FIXED.press, 'click'],
];
export const CUES = REL.map(([shot, at, kind, extra = {}]) => {
  const s = shotStart(shot);
  return { kind, at: s + at, ...(extra.to !== undefined ? { to: s + extra.to } : {}) };
});
