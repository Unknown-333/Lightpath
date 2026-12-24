// The one timing source for the film: shots, light-beam transitions and sound cues, on a 120 BPM
// grid (one beat = 0.5 s). The scenes (src/), the transitions (Film.jsx) and the score
// (sound.mjs) all read this file, so every beam lands on a beat and on its whoosh.
export const FPS = 60;
export const BPM = 120;
export const BEAT = 60 / BPM;

// [name, seconds, direction the beam travels into this shot (degrees, 0 = to the right)]
const DUR = [
  ['hookApp', 1.0, 0], // POV: the pointer clicks Mark as paid
  ['hookCode', 2.0, 90], // the beam lands on the code: the lines that ran light up, 16-27 stay dim
  ['habit', 2.0, 0], // the old way: file after file, "can you click it and tell me what you see?"
  ['name', 2.0, -20], // the light draws the logo; the payoff
  ['click', 2.0, 0], // 1: the agent clicks; Outstanding doesn't move
  ['trace', 2.0, 90], // 2: the trace the agent gets: 16-27 never ran
  ['fix', 1.5, 0], // 3: the fix, one line in markPaid
  ['check', 2.5, 90], // 4: run it again: they run
  ['open', 1.0, 0], // montage: lightpath open
  ['follow', 1.0, 0], // montage: follow job polls
  ['duo', 1.0, 0], // montage: Playwright MCP
  ['login', 1.0, 0], // montage: lightpath login
  ['claim', 2.0, -20], // "Debug with the code that ran, not the code you read."
  ['end', 3.5, 0], // the install line, the repo
];
export const SHOTS = [];
{
  let from = 0;
  for (const [name, dur, dir] of DUR) {
    SHOTS.push({ name, from, dur, dir });
    from += dur;
  }
}
export const LENGTH = SHOTS.at(-1).from + SHOTS.at(-1).dur; // 25.5 s

/** A beam transition lasts this long, centred on the cut; the next shot starts drawing at -LEAD. */
export const TRANSITION = 0.5;
export const LEAD = TRANSITION / 2;

/** Start of a shot, in seconds. */
export const shotStart = (name) => {
  const s = SHOTS.find((x) => x.name === name);
  if (!s) throw new Error(`no shot ${name}`);
  return s.from;
};

// Times inside shots that the picture and the sound share.
export const HOOK = { press: 0.5 }; // the click, on the second beat
export const CODE = { land: 0.0, l14: 0.08, l15: 0.2, jump: 0.32, l28: 0.45, dim: 0.5, tag: 0.55 };
export const HABIT_FILES = [0.05, 0.2, 0.35, 0.5, 0.65];
export const HABIT = { ask: 0.95, stamp: 1.45 };

// [shot, seconds into it, kind, extra]. kind: hit, click, tick, pop, stamp, zip, riser, shoom.
const REL = [
  ['hookApp', HOOK.press, 'click'],
  ['hookCode', CODE.l14, 'tick'],
  ['hookCode', CODE.l15, 'tick'],
  ['hookCode', CODE.jump, 'zip', { to: CODE.l28 }],
  ['hookCode', CODE.l28, 'tick'],
  ['hookCode', CODE.tag, 'stamp'],
  ...HABIT_FILES.map((at) => ['habit', at, 'pop']),
  ['habit', HABIT.ask, 'pop'],
  ['habit', HABIT.stamp, 'stamp'],
  ['name', 0.0, 'zip', { to: 0.6 }],
  ['name', 0.6, 'hit', { big: true }],
  ['click', 0.9, 'click'],
  ['click', 1.3, 'stamp'],
  ['trace', 0.45, 'stamp'], // the getSummary line of the answer lights up
  ['trace', 0.9, 'tick'],
  ['fix', 0.5, 'stamp'],
  ...Array.from({ length: 9 }, (_, i) => ['check', 0.6 + i * 0.07, 'tick']),
  ['check', 1.25, 'stamp'],
  ['check', 1.6, 'pop'],
  ['open', 0.3, 'pop'],
  ['follow', 0.3, 'pop'],
  ['duo', 0.3, 'pop'],
  ['login', 0.3, 'pop'],
  ['claim', 0.1, 'hit'],
  ['end', 0.0, 'zip', { to: 0.6 }],
  ['end', 0.6, 'hit', { big: true }],
  ['end', 1.0, 'pop'],
  ['end', 1.9, 'click'],
];
export const CUES = [
  // a whoosh on every beam, peaking on the cut
  ...SHOTS.slice(1).map((s) => ({ at: s.from, kind: 'shoom' })),
  ...REL.map(([shot, at, kind, extra = {}]) => {
    const s = shotStart(shot);
    return { ...extra, at: s + at, kind, ...(extra.to !== undefined ? { to: s + extra.to } : {}) };
  }),
];
