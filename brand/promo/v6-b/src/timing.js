// The take's clock: frame rate, length and the beats, in seconds (README.md has the shot list).
// The score runs at 96 BPM (one beat = 0.625 s) with a bar line at 1.875 s and every 2.5 s after
// it, so the click, the skip, the lines lighting and the logo land on bar lines, and the other
// key moments on beats (mix.mjs lines the track up so its beats fall on this grid).
export const FPS = 60;
export const LENGTH = 29.5;
export const BPM = 96;
export const BEAT = 60 / BPM;
export const BAR0 = 1.875;

export const T = {
  line1: [0.3, 3.1],
  pointerIn: [0.45, 1.75],
  press: 1.875, // bar line: the click
  paid: 2.35,
  toast: [2.4, 4.6],
  born: 1.9,
  lift: 3.125, // beat: the light leaves the page
  line2: [3.35, 5.55],
  L14: 5.9,
  L15: 6.6,
  arc: [6.875, 8.125], // bar line: the skip over 16-27; lands on 28 on a beat
  label: 9.0,
  toFix: 15.0,
  insert: [15.8, 16.15],
  type: [16.25, 17.5], // the fix is typed by a beat
  wide: 17.8,
  reset: [17.95, 18.5],
  rowReset: 18.2,
  pointer2: [18.05, 18.62],
  press2: 18.75, // beat: the second click
  paid2: 19.15,
  toast2: [19.2, 21.5],
  born2: 18.8,
  L14b: 20.0,
  L28b: 21.875, // bar line: every line of getSummary lit
  L47b: 22.5,
  card: 23.75, // beat: the light reaches Outstanding
  tick: [23.75, 24.4],
  end: 25.0,
  fadeApp: [25.1, 25.8],
  dot: 25.625, // beat: the light lands on the mark's dot
  draw: [25.625, 26.5],
  wordmark: 26.5,
  tagline: 26.875, // bar line
  install: 27.2,
  repo: 27.5,
};
