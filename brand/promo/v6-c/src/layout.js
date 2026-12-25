// Where everything sits, in world units, for each frame shape. The page (the drawn dashboard)
// and the code under it share one world, so the lens over the Outstanding card shows the code
// that sits right under the stuck number: the not-run block 16-27 is centred on the figure.

export function layout(shape) {
  if (shape === 'tall') {
    const win = { x: 40, y: 440, w: 1000, h: 1700, r: 30, bar: 40 };
    const side = 0;
    const cx0 = 76;
    const cx1 = 1004;
    const card = { y: 640, h: 180, w: 296, gap: 20, fig: 38, label: 19, hint: 18, padX: 26 };
    const panel = { y: 852, rowsY: 852 + 146, rowH: 96 };
    const code = { fs: 40, lh: 70, numRight: 118, x: 150 };
    return finish({
      shape,
      W: 1080,
      H: 1920,
      win,
      side,
      cx0,
      cx1,
      title: { y: win.y + win.bar + 74, fs: 46, sub: 22 },
      card,
      panel,
      cols: {
        avatar: 104,
        avatarR: 25,
        name: 146,
        nameFs: 24,
        contactFs: 18,
        amount: 600,
        amountFs: 22,
        pill: 622,
        pillW: 114,
        invoice: null,
        due: null,
      },
      button: { w: 196, h: 54, fs: 21 },
      code,
      words: { y1: 300, y2: 372, fs: 44 },
      labelBeside: false,
    });
  }
  const win = { x: 160, y: 250, w: 1600, h: 1100, r: 22, bar: 44 };
  const side = 260;
  const cx0 = win.x + side + 48;
  const cx1 = win.x + win.w - 48;
  const card = { y: 432, h: 150, w: 398, gap: 25, fig: 42, label: 16, hint: 15, padX: 28 };
  const panel = { y: 612, rowsY: 612 + 124, rowH: 72 };
  const code = { fs: 30, lh: 54, numRight: 470, x: 512 };
  return finish({
    shape,
    W: 1920,
    H: 1080,
    win,
    side,
    cx0,
    cx1,
    title: { y: win.y + win.bar + 62, fs: 38, sub: 17 },
    card,
    panel,
    cols: {
      avatar: cx0 + 42,
      avatarR: 19,
      name: cx0 + 72,
      nameFs: 17,
      contactFs: 14,
      invoice: cx0 + 380,
      due: cx0 + 560,
      amount: cx0 + 860,
      amountFs: 17,
      pill: cx0 + 900,
      pillW: 92,
    },
    button: { w: 156, h: 42, fs: 16 },
    code,
    words: { y1: 112, y2: 186, fs: 58 },
    labelBeside: true,
  });
}

function finish(L) {
  const { card, panel, code } = L;
  const cardX = (i) => L.cx0 + i * (card.w + card.gap);
  // the lens opens on the Outstanding figure
  const lens = { x: cardX(0) + card.w / 2, y: card.y + card.h * 0.56 };
  // baseline of a code line: the not-run block 16-27 is centred on the figure
  const y0 = lens.y - 7.5 * code.lh + code.fs * 0.35;
  const rowY = (i) => panel.rowsY + i * panel.rowH;
  const btn = {
    x: L.cx1 - 20 - L.button.w,
    y: rowY(0) + (panel.rowH - L.button.h) / 2,
    w: L.button.w,
    h: L.button.h,
  };
  return {
    ...L,
    cardX,
    lens,
    rowY,
    btn,
    lineY: (n) => y0 + (n - 14) * code.lh,
    charX: (col) => code.x + col * code.fs * 0.6,
  };
}
