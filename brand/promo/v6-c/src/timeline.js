// Every beat of the film, in seconds. Shots: surface (0-2.9), lens (2.9-5), under the number
// (5-14, the hero), fix and look again (14-23), end card (23-26.5).
export const T = {
  words1: 0.4,
  click1: 1.0, // the pointer presses Mark as paid on Kestrel Labs
  flip1: 1.25, // the row turns Paid; Outstanding stays
  lensOpen: [2.9, 4.7], // the lens grows from the Outstanding card
  words2: 3.1,
  wordsOut: [5.0, 5.6],
  lensWide: [5.0, 7.2], // the lens widens to fill the frame
  lit14: 5.6,
  lit15: 6.0,
  skip: [6.3, 6.95], // the light jumps from 15 to 28
  lit28: 6.95,
  dark: [5.7, 6.6], // 16-27 sink to dark as the trace lands
  label1: 8.0, // "getSummary 14-28 x1 not run: 16-27"
  traceOff: [13.8, 14.3],
  toFix: [14.0, 15.6], // the camera glides down to markPaid
  shift: [15.5, 15.9], // lines 45-46 move down one
  type: [15.8, 16.7], // summaryCache = null; types in at line 45
  rowReset: 15.0, // the app restarts with the fix: Kestrel Labs is open again
  back: [16.9, 18.0], // the camera glides back; the lens shrinks to the card
  click2: 18.3,
  flip2: 18.55,
  relight: [18.6, 19.7], // every line 14-28 lights, top to bottom
  label2: 19.6, // "getSummary: now runs 16-27"
  lensClose: [20.4, 21.2],
  roll: [21.0, 21.6], // the cards change to the after-fix totals, then hold
  outro: [23.0, 23.6], // the page fades away
  end: 23.2,
};
