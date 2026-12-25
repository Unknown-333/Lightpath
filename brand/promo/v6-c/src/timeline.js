// Every beat of the film, in seconds. Shots: surface (0-3.6), peel (3.6-6), under the number
// (6-15, the hero), fix and look again (15-23), end card (23-26.5).
export const T = {
  words1: 0.5,
  click1: 1.55, // the pointer presses Mark as paid on Kestrel Labs
  flip1: 1.8, // the row turns Paid; Outstanding stays
  toastIn: 2.0,
  toastOut: 3.4,
  lensOpen: [3.6, 5.6], // the lens grows from the Outstanding card
  words2: 3.9,
  wordsOut: [6.0, 6.6],
  lensWide: [6.0, 8.2], // the lens widens to fill the frame
  lit14: 6.6,
  lit15: 7.0,
  skip: [7.3, 7.95], // the light jumps from 15 to 28
  lit28: 7.95,
  dark: [6.7, 7.6], // 16-27 sink to dark as the trace lands
  label1: 9.0, // "getSummary 14-28 x1 not run: 16-27"
  traceOff: [14.8, 15.3],
  toFix: [15.0, 16.6], // the camera glides down to markPaid
  shift: [16.5, 16.9], // lines 45-46 move down one
  type: [16.8, 17.7], // summaryCache = null; types in at line 45
  rowReset: 16.0, // the app restarts with the fix: Kestrel Labs is open again
  back: [17.9, 19.0], // the camera glides back; the lens shrinks to the card
  click2: 19.3,
  flip2: 19.55,
  relight: [19.6, 20.7], // every line 14-28 lights, top to bottom
  label2: 20.6, // "getSummary: now runs 16-27"
  lensClose: [21.3, 22.1],
  roll: [21.9, 22.5], // Outstanding becomes the after-fix value
  outro: [23.0, 23.6], // the page fades away
  end: 23.2,
};
