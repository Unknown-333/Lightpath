// Every beat of the film, in seconds, on the beat grid of the music (sound.mjs): "Gravity Turn"
// (action) by vitalezzz, CC0, slowed from 130 to 118 BPM. Beat k is at B(k); the cuts that matter
// sit on beats: the click (B0), the lens (B4), the dark block (B12), the fix (B29), the second
// click (B34), the light coming back (B39) and the logo (B47-B52).
// Shots: surface (0-3), lens (3-5), under the number (5-14, the hero), the fix (14-18),
// look again (18-24.6), end card (24.6-29.5).
export const BPM = 118;
export const BEAT = 60 / BPM;
export const B = (k) => 1.0 + k * BEAT;

export const LENGTH = 29.5;

const lit28 = B(12);
const type0 = B(29);
const end = B(47);

export const T = {
  words1: 0.4,
  click1: B(0), // the pointer presses Mark as paid on Kestrel Labs
  flip1: B(0) + 0.25, // the row turns Paid; Outstanding stays
  lensOpen: [B(4), B(4) + 1.7], // the lens grows from the Outstanding card
  words2: B(4) + 0.1,
  wordsOut: [5.1, 5.7],
  lensWide: [5.1, 7.0], // the lens fills the frame: the page is gone, the card stays
  lit14: lit28 - 1.3,
  lit15: lit28 - 0.9,
  skip: [lit28 - 0.65, lit28], // the light jumps from 15 to 28
  lit28, // 16-27 stay dark (a soft hit)
  dark: [lit28 - 1.2, lit28 - 0.3],
  label1: B(14), // "getSummary 14-28 x1 not run: 16-27"
  traceOff: [13.8, 14.3],
  toFix: [14.0, 15.6], // the camera glides down to markPaid
  rowReset: 15.0, // the app restarts with the fix: Kestrel Labs is open again (under the lens)
  shift: [type0 - 0.35, type0 + 0.05], // the lines after 44 move down
  type: [type0, type0 + 0.9], // summaryCache = null; types in at line 45
  close1: [17.0, 17.9], // the lens closes; back on the page
  click2: B(34),
  flip2: B(34) + 0.25, // Paid, and this time the cards change
  roll: [B(34) + 0.35, B(34) + 0.95],
  reopen: [B(36), B(39) - 0.05], // the lens opens again
  relight: [B(39), B(39) + 1.1], // every line 14-28 lights, top to bottom (a bright resolve)
  label2: B(41), // "getSummary: now runs 16-27"
  lensClose: [22.8, 23.6],
  outro: [24.0, 24.6], // the page fades away
  end, // the end card
  dot: end, // the light lands: the mark's pink dot
  draw: [end + 0.1, B(49)], // the light draws the mark
  wordmark: B(49),
  tag: B(50), // "No changes to your app."
  cmd: B(51), // the install command
  repo: B(52), // the repo
};
