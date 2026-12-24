// The one timing source for the film: shots and sound cues on a 120 BPM grid (one beat = 0.5 s).
// The scenes (src/) and the score (sound.mjs) both read this file, so hits in the picture land on
// hits in the sound. Cue times are seconds into their shot.
export const FPS = 60;
export const BPM = 120;
export const BEAT = 60 / BPM;

const DUR = [
  ['hook', 3], // the agent opens file after file; the pile falls on it
  ['ask', 2], // "Can you click it and tell me what you see?"
  ['app', 2.5], // the audience line; the real tududi page; the click
  ['bug', 1.5], // the real list: high priority comes last
  ['name', 3], // the light draws the logo; the payoff line
  ['run', 2.5], // moment 1: run_action; the light runs browser -> server
  ['fix', 4.5], // the trace, the one-line fix, the list after the fix
  ['compare', 4.5], // moment 2: lines 16-27 never ran; after the fix they do
  ['duo', 3], // moment 3: Playwright MCP clicks, Lightpath traces it
  ['end', 3], // the install line and the repo
];
export const SHOTS = [];
{
  let from = 0;
  for (const [name, dur] of DUR) {
    SHOTS.push({ name, from, dur });
    from += dur;
  }
}
export const LENGTH = SHOTS.at(-1).from + SHOTS.at(-1).dur; // 29.5 s

/** Start of a shot, in seconds. */
export const shotStart = (name) => {
  const s = SHOTS.find((x) => x.name === name);
  if (!s) throw new Error(`no shot ${name}`);
  return s.from;
};

// The file ticks of the hook: one per file the agent opens, quicker and quicker.
export const HOOK_TICKS = [0.0, 0.18, 0.34, 0.48, 0.6, 0.72, 0.84, 0.95, 1.05, 1.15, 1.25, 1.35, 1.45];
export const HOOK_FALL = 2.0;

// [shot, seconds into it, kind, extra]. kind: hit, click, whoosh, tick, pop, stamp, zip, riser.
const REL = [
  ...HOOK_TICKS.map((at) => ['hook', at, 'tick']),
  ['hook', 0.25, 'pop'],
  ['hook', 0.45, 'pop'],
  ['hook', 0.65, 'pop'],
  ['hook', HOOK_FALL, 'hit', { big: true }],
  ['ask', 0, 'hit'],
  ['ask', 0.12, 'pop'],
  ['ask', 1.85, 'whoosh'],
  ['app', 0.1, 'pop'],
  ['app', 0.3, 'pop'],
  ['app', 2.0, 'click'],
  ['app', 2.0, 'hit'],
  ['bug', 0.0, 'stamp'],
  ['bug', 0.5, 'riser', { to: 1.5 }],
  ['name', 0.0, 'zip', { to: 1.0 }],
  ['name', 1.0, 'hit', { big: true }],
  ['run', 0.0, 'whoosh'],
  ['run', 0.6, 'zip', { to: 1.6 }],
  ['run', 1.6, 'hit'],
  ['fix', 0.4, 'stamp'],
  ['fix', 1.5, 'whoosh'],
  ['fix', 2.0, 'stamp'],
  ['fix', 3.1, 'whoosh'],
  ['compare', 0.0, 'whoosh'],
  ['compare', 0.35, 'zip', { to: 1.15 }],
  ['compare', 1.2, 'stamp'],
  ['compare', 1.9, 'whoosh'],
  ...Array.from({ length: 15 }, (_, i) => ['compare', 2.15 + i * 0.07, 'tick']),
  ['compare', 3.3, 'hit'],
  ['duo', 0.0, 'whoosh'],
  ['duo', 0.7, 'click'],
  ['duo', 0.8, 'zip', { to: 1.5 }],
  ['duo', 1.5, 'hit'],
  ['end', 0.0, 'whoosh'],
  ['end', 0.05, 'zip', { to: 0.7 }],
  ['end', 0.7, 'hit', { big: true }],
  ['end', 1.1, 'pop'],
];
export const CUES = REL.map(([shot, at, kind, extra = {}]) => {
  const s = shotStart(shot);
  return { ...extra, at: s + at, kind, ...(extra.to !== undefined ? { to: s + extra.to } : {}) };
});
