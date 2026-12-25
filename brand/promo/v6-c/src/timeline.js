// Every beat of the film, in seconds. Shots: surface (0-2.9), lens (2.9-5), under the number
// (5-14, the hero), the fix (14-18), look again (18-24.6), end card (24.6-27.8).
export const LENGTH = 27.8;
export const T = {
  words1: 0.4,
  click1: 1.0, // the pointer presses Mark as paid on Kestrel Labs
  flip1: 1.25, // the row turns Paid; Outstanding stays
  lensOpen: [2.9, 4.6], // the lens grows from the Outstanding card
  words2: 3.1,
  wordsOut: [5.0, 5.6],
  lensWide: [5.0, 7.0], // the lens fills the frame: the page is gone, the card stays
  lit14: 5.6,
  lit15: 6.0,
  skip: [6.3, 6.95], // the light jumps from 15 to 28
  lit28: 6.95,
  dark: [5.7, 6.6], // 16-27 sink to dark as the trace lands
  label1: 8.0, // "getSummary 14-28 x1 not run: 16-27"
  traceOff: [13.8, 14.3],
  toFix: [14.0, 15.6], // the camera glides down to markPaid
  rowReset: 15.0, // the app restarts with the fix: Kestrel Labs is open again (under the lens)
  shift: [15.5, 15.9], // the lines after 44 move down
  type: [15.8, 16.7], // summaryCache = null; types in at line 45
  close1: [17.0, 17.9], // the lens closes; back on the page
  click2: 18.4,
  flip2: 18.65, // Paid, and this time the cards change
  roll: [18.75, 19.35],
  reopen: [19.6, 20.8], // the lens opens again
  relight: [20.9, 22.0], // every line 14-28 lights, top to bottom
  label2: 21.9, // "getSummary: now runs 16-27"
  lensClose: [23.0, 23.8],
  outro: [24.6, 25.2], // the page fades away
  end: 24.8,
};
