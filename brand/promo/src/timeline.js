// The one timing source for the film: shots and sound cues on a 120 BPM grid (one beat = 0.5 s).
// The scenes (src/) and the score (sound.mjs) both read this file, so hits in the picture land on
// hits in the sound. Cue times are seconds into their shot.
export const FPS = 60;
export const BPM = 120;
export const BEAT = 60 / BPM;

const DUR = [
  ['hook', 2], // the payoff first: a click, the code panel, the lines that ran, "not run: 16-27"
  ['habit', 2.5], // the old way, as contrast: file after file, then "what do you see?"; blown away
  ['name', 2], // the light draws the logo; the payoff line
  ['click', 2], // 1: the click, and Outstanding doesn't move
  ['trace', 2.5], // 2: the trace: getSummary 14-28 ×1 not run: 16-27
  ['fix', 2], // 3: the fix, one line in markPaid
  ['check', 3.5], // 4: run it again: now runs 16-27, Outstanding moves
  ['montage', 3], // a real app (tududi) and Playwright MCP, 1.5 s each
  ['end', 5], // the install line, the repo, free · local · MIT
];
export const SHOTS = [];
{
  let from = 0;
  for (const [name, dur] of DUR) {
    SHOTS.push({ name, from, dur });
    from += dur;
  }
}
export const LENGTH = SHOTS.at(-1).from + SHOTS.at(-1).dur; // 24.5 s

/** Start of a shot, in seconds. */
export const shotStart = (name) => {
  const s = SHOTS.find((x) => x.name === name);
  if (!s) throw new Error(`no shot ${name}`);
  return s.from;
};

// Times inside shots that both the picture and the sound use.
export const HOOK = {
  press: 0.15,
  panel: 0.3,
  lines: [0.6, 0.72],
  exit: 0.82,
  last: 1.0,
  dim: 1.1,
  sticker: 1.2,
};
export const HABIT_FILES = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1.0, 1.12]; // one sticker an eighth note
export const HABIT = { ask: 1.25, blow: 1.95 };
export const CHECK = { answer: 0.55, sweep: 1.0, sweepEnd: 1.9, money: 2.3 };

// [shot, seconds into it, kind, extra]. kind: hit, click, whoosh, tick, pop, stamp, zip, riser.
const REL = [
  ['hook', HOOK.press, 'click'],
  ['hook', HOOK.panel, 'whoosh'],
  ...HOOK.lines.map((at) => ['hook', at, 'tick']),
  ['hook', HOOK.exit, 'zip', { to: HOOK.last }],
  ['hook', HOOK.last, 'tick'],
  ['hook', HOOK.sticker, 'stamp'],
  ['hook', 1.85, 'whoosh'],
  ...HABIT_FILES.map((at) => ['habit', at, 'pop']),
  ['habit', HABIT.ask, 'stamp'],
  ['habit', HABIT.blow - 0.15, 'whoosh'],
  ['habit', 1.5, 'riser', { to: 2.5 }],
  ['name', 0.0, 'zip', { to: 0.6 }],
  ['name', 0.6, 'hit', { big: true }],
  ['click', 0.0, 'whoosh'],
  ['click', 0.7, 'click'],
  ['click', 1.1, 'stamp'],
  ['trace', 0.0, 'whoosh'],
  ['trace', 0.5, 'pop'],
  ['trace', 0.9, 'stamp'],
  ['trace', 1.3, 'whoosh'],
  ['trace', 1.7, 'stamp'],
  ['fix', 0.0, 'whoosh'],
  ['fix', 0.6, 'stamp'],
  ['check', 0.0, 'whoosh'],
  ['check', CHECK.answer, 'hit'],
  ...Array.from({ length: 9 }, (_, i) => ['check', CHECK.sweep + i * 0.1, 'tick']),
  ['check', CHECK.sweepEnd, 'stamp'],
  ['check', CHECK.money, 'pop'],
  ['montage', 0.0, 'whoosh'],
  ['montage', 0.45, 'stamp'],
  ['montage', 1.5, 'whoosh'],
  ['montage', 1.95, 'stamp'],
  ['end', 0.0, 'zip', { to: 0.6 }],
  ['end', 0.6, 'hit', { big: true }],
  ['end', 1.0, 'pop'],
  ['end', 1.25, 'pop'],
  ['end', 1.5, 'pop'],
];
export const CUES = REL.map(([shot, at, kind, extra = {}]) => {
  const s = shotStart(shot);
  return { ...extra, at: s + at, kind, ...(extra.to !== undefined ? { to: s + extra.to } : {}) };
});
