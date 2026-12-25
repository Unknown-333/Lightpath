// Where everything sits, in world units, for each frame shape. The page (the drawn dashboard)
// and the code under it share one world. Under the lens the page is gone except the Outstanding
// card, which keeps its place; the code starts right under it, so the stuck number sits on top
// of the code that did not run.
import story from './story.json';

const MONO_W = 0.6;

/**
 * Soft wrap with a hanging indent: continuation rows start two columns past the line's own
 * indent. Breaks at the last space that fits; a word longer than the row breaks hard.
 */
export function wrap(line, max) {
  if (line.length <= max) return [line];
  const indent = /^ */.exec(line)[0].length + 2;
  const rows = [];
  let rest = line;
  let first = true;
  while (rest.length > 0) {
    const pad = first ? '' : ' '.repeat(indent);
    const room = max - pad.length;
    if (rest.length <= room) {
      rows.push(pad + rest);
      break;
    }
    let cut = rest.lastIndexOf(' ', room);
    if (cut <= (first ? indent : 0)) cut = room;
    rows.push(pad + rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^ +/, '');
    first = false;
  }
  return rows;
}

export function layout(shape) {
  const L = { wide: wideLayout, tall: tallLayout, square: squareLayout }[shape]();
  // tall and square stack the cards and use the compact table
  const tall = L.stacked;
  const { code } = L;
  // The code lines the film shows: getSummary (14-28) and markPaid (38-46 as the bug ran it).
  // The class between them (29-37) is left out; a blank gap marks the jump.
  const shown = story.code.lines.filter(({ n }) => n <= 28 || n >= 38);
  const pos = {};
  let y = code.top;
  let longest = 0;
  for (const { n, l } of shown) {
    if (n === 38) y += code.gap * code.lh;
    const rows = wrap(l, code.max);
    pos[n] = { y, rows };
    y += rows.length * code.lh;
    for (const r of rows) longest = Math.max(longest, r.length);
  }
  const fixRows = wrap(story.code.fix, code.max);
  const charX = (col) => code.x + col * code.fs * MONO_W;
  const cardX = (i) => (tall ? L.cards[i].x : L.cx0 + i * (L.card.w + L.card.gap));
  const rowY = (i) => L.panel.rowsY + i * L.panel.rowH;
  const btn = {
    x: L.cx1 - L.btnPad - L.button.w,
    y: rowY(0) + (L.panel.rowH - L.button.h) / 2,
    w: L.button.w,
    h: L.button.h,
  };
  const c0 = tall ? L.cards[0] : { x: cardX(0), y: L.card.y, w: L.card.w, h: L.card.h };
  const last = pos[28].y + (pos[28].rows.length - 1) * code.lh;
  const fixTop = pos[38].y;
  const fixBottom = pos[46].y + fixRows.length * code.lh;
  return {
    ...L,
    shown,
    pos,
    fixRows,
    longest,
    charX,
    cardX,
    rowY,
    btn,
    lens: { x: c0.x + c0.w / 2, y: c0.y + c0.h / 2 },
    lineY: (n) => pos[n].y,
    // camera targets: the hero (the card and getSummary) and the fix (markPaid)
    hero: { x: L.heroX, y: (c0.y - 40 + last + code.lh * 0.6) / 2 },
    fixAt: { x: L.heroX, y: (fixTop - code.fs + fixBottom) / 2 },
    codeRight: code.x + longest * code.fs * MONO_W,
  };
}

function wideLayout() {
  const win = { x: 180, y: 236, w: 1560, h: 770, r: 28, bar: 44 };
  const side = 232;
  const cx0 = win.x + side + 56;
  const cx1 = win.x + win.w - 56;
  const card = { y: 432, h: 164, gap: 24, w: (cx1 - cx0 - 48) / 3, fig: 50, label: 14, hint: 16, padX: 30 };
  const panel = { y: 624, h: 336, rowsY: 624 + 64, rowH: 88, headY: 624 + 40 };
  // 28 px Plex Mono: the longest line (16, 96 columns) fits the frame at zoom 1
  const code = {
    fs: 28,
    lh: 48,
    numRight: cx0 + 40,
    x: cx0 + 72,
    max: 200,
    top: card.y + card.h + 96,
    gap: 1.6,
  };
  return {
    shape: 'wide',
    W: 1920,
    H: 1080,
    win,
    side,
    cx0,
    cx1,
    title: { y: win.y + win.bar + 78, fs: 46, sub: 18 },
    card,
    panel,
    cols: {
      avatar: cx0 + 52,
      avatarR: 21,
      name: cx0 + 88,
      nameFs: 18,
      contactFs: 14,
      invoice: cx0 + 420,
      due: cx0 + 590,
      amount: cx0 + 860,
      amountFs: 18,
      pill: cx0 + 900,
      pillW: 92,
      pillH: 30,
      pillFs: 13,
    },
    button: { w: 156, h: 44, fs: 16 },
    btnPad: 28,
    code,
    words: { y1: 112, y2: 186, fs: 58 },
    // the hero frame: from the card's left edge to the end of the longest line
    heroX: (cx0 - 40 + code.x + 96 * code.fs * MONO_W + 40) / 2,
    stacked: false,
    ui: {
      cardR: 22,
      headFs: 12,
      urlFs: 14,
      nameDy: 3,
      contactDy: 4,
      paidFs: 15,
      bandOff: 84,
      arcX: -22,
      bulge: 48,
      chipFs: 28,
      chipDy: 0,
      cam: { P: [960, 540, 1], H2dy: 24, H2z: 1.03, near: [930, 556, 1.05], card: [840, 500, 1.06] },
      lensSmall: 250,
      ptr: { start1: [1660, 1020], start2: [1740, 960], scale: 1.2 },
      end: { lw: 760, cyOff: 90, fsCmd: 38, cmdOff: 176, tagOff: 112, tagFs: 40, repoOff: 76, repoFs: 32 },
    },
  };
}

function squareLayout() {
  const win = { x: 40, y: 230, w: 1000, h: 844, r: 28, bar: 40 };
  const cx0 = 76;
  const cx1 = 1004;
  const w2 = (cx1 - cx0 - 24) / 2;
  const cards = [
    { x: cx0, y: 400, w: cx1 - cx0, h: 150, fig: 54 },
    { x: cx0, y: 566, w: w2, h: 120, fig: 32 },
    { x: cx0 + w2 + 24, y: 566, w: w2, h: 120, fig: 32 },
  ];
  const panel = { y: 702, h: 348, rowsY: 702 + 56, rowH: 92, headY: 702 + 36 };
  // 30 px Plex Mono, 53 columns a row; long lines wrap with a hanging indent
  const code = { fs: 30, lh: 42, numRight: 70, x: 90, max: 53, top: cards[0].y + cards[0].h + 70, gap: 6 };
  return {
    shape: 'square',
    W: 1080,
    H: 1080,
    win,
    side: 0,
    cx0,
    cx1,
    title: { y: win.y + win.bar + 62, fs: 40, sub: 18 },
    card: { label: 16, hint: 17, padX: 28 },
    cards,
    panel,
    cols: {
      avatar: cx0 + 40,
      avatarR: 24,
      name: cx0 + 80,
      nameFs: 22,
      contactFs: 17,
      pill: cx0 + 470,
      pillW: 100,
      pillH: 34,
      pillFs: 15,
    },
    button: { w: 178, h: 48, fs: 19 },
    btnPad: 20,
    code,
    words: { y1: 92, y2: 152, fs: 40 },
    heroX: 540,
    stacked: true,
    ui: {
      cardR: 24,
      headFs: 14,
      urlFs: 15,
      nameDy: 4,
      contactDy: 5,
      paidFs: 18,
      bandOff: 66,
      arcX: 12,
      bulge: 8,
      chipFs: 28,
      chipDy: 0,
      // the lens opens with the camera pulled back, so it clears the two lines of words
      cam: { P: [540, 540, 1], H2dy: 20, H2z: 1.0, near: [540, 520, 1.0], card: [540, 380, 0.85] },
      lensSmall: 480,
      ptr: { start1: [1000, 1060], start2: [1040, 1000], scale: 1.35 },
      end: { lw: 700, cyOff: 80, fsCmd: 26, cmdOff: 180, tagOff: 112, tagFs: 36, repoOff: 70, repoFs: 28 },
    },
  };
}

function tallLayout() {
  const win = { x: 40, y: 430, w: 1000, h: 1130, r: 34, bar: 44 };
  const cx0 = 84;
  const cx1 = 996;
  const w2 = (cx1 - cx0 - 24) / 2;
  const cards = [
    { x: cx0, y: 650, w: cx1 - cx0, h: 196, fig: 72 },
    { x: cx0, y: 870, w: w2, h: 164, fig: 42 },
    { x: cx0 + w2 + 24, y: 870, w: w2, h: 164, fig: 42 },
  ];
  const panel = { y: 1058, h: 452, rowsY: 1058 + 74, rowH: 124, headY: 1058 + 46 };
  // 40 px Plex Mono; 40 columns a row, long lines wrap with a hanging indent
  // the gap before markPaid keeps it out of the hero frame
  const code = { fs: 40, lh: 52, numRight: 76, x: 96, max: 40, top: cards[0].y + cards[0].h + 78, gap: 6 };
  return {
    shape: 'tall',
    W: 1080,
    H: 1920,
    win,
    side: 0,
    cx0,
    cx1,
    title: { y: win.y + win.bar + 86, fs: 56, sub: 24 },
    card: { label: 20, hint: 21, padX: 32 },
    cards,
    panel,
    cols: {
      avatar: cx0 + 46,
      avatarR: 30,
      name: cx0 + 94,
      nameFs: 27,
      contactFs: 21,
      pill: cx0 + 470,
      pillW: 116,
      pillH: 40,
      pillFs: 18,
    },
    button: { w: 216, h: 60, fs: 23 },
    btnPad: 24,
    code,
    words: { y1: 300, y2: 372, fs: 44 },
    heroX: 540,
    stacked: true,
    ui: {
      cardR: 28,
      headFs: 17,
      urlFs: 17,
      nameDy: 5,
      contactDy: 6,
      paidFs: 21,
      bandOff: 72,
      arcX: 14,
      bulge: 8,
      chipFs: 32,
      chipDy: 2,
      cam: { P: [540, 960, 1], H2dy: 40, H2z: 1.0, near: [540, 930, 1.04], card: [540, 820, 1.0] },
      lensSmall: 480,
      ptr: { start1: [1000, 1500], start2: [1040, 1420], scale: 1.6 },
      end: { lw: 820, cyOff: 130, fsCmd: 33, cmdOff: 210, tagOff: 134, tagFs: 46, repoOff: 84, repoFs: 36 },
    },
  };
}
