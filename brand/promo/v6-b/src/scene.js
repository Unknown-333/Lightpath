// One continuous take, laid out as a single world: the page, the request, the code, the end card.
// The wide cut lays them left to right, the tall cut top to bottom. The light runs real routes
// through that world, and the camera is a spring that follows it. Everything here is geometry
// and time; the drawing is in the .jsx files.
import { CRUISE, clamp, LAND, LINEAR, lerp, MOVE, Route, ramp, schedule, springTrack } from './motion.js';

import story from './story.json';
import { FPS, LENGTH, T } from './timing.js';

export { FPS, LENGTH, T };

function layout(shape) {
  if (shape === 'wide') {
    const app = { x: 0, y: 0, w: 1500, h: 880, bar: 48, side: 260, wide: true };
    Object.assign(app, {
      main: [316, 1444],
      cards: { y: 196, h: 148, w: 360, xs: [316, 700, 1084], fig: 40 },
      head: 380,
      rows: { y: 416, h: 92 },
      button: { w: 152, h: 46, right: 1444 },
      toast: { x: 880, y: 832 },
    });
    const rowC = app.rows.y + app.rows.h / 2;
    const req = { x: 1590, y: rowC - 28, size: 28 };
    // wide enough for the longest line (line 16, 98 characters): no line runs off the edge
    const code = {
      x: 2330,
      w: 1740,
      title: 58,
      pad: 18,
      lane: 34,
      nums: 112,
      text: 136,
      arcX: 2195,
      font: 26,
      rowH: 48,
      wrap: 200,
    };
    code.y = rowC - code.title - code.pad - code.rowH / 2;
    const frame = { W: 1920, H: 1080 };
    const words = { y: 78, size: 46 };
    const end = { x: 750, y: 440, lockW: 640 };
    return withLines({ shape, app, req, code, frame, words, end, rowC });
  }
  // the tall page is narrower, so the camera can hold it closer and its rows read on a phone
  const app = { x: 100, y: 0, w: 800, h: 980, bar: 48, side: 0, wide: false };
  Object.assign(app, {
    main: [36, 764],
    cards: { y: 196, h: 156, w: 232, xs: [36, 284, 532], fig: 30 },
    head: 392,
    rows: { y: 424, h: 108 },
    button: { w: 136, h: 46, right: 764 },
    toast: { x: 400, y: 925 },
  });
  const rowC = app.rows.y + app.rows.h / 2;
  // long lines soft-wrap at 37 characters with a hanging indent; the hero holds the code at 40 px or more
  const code = {
    x: 128,
    w: 745,
    title: 58,
    pad: 14,
    lane: 24,
    nums: 64,
    text: 76,
    arcX: 132,
    font: 28,
    rowH: 37,
    wrap: 39,
  };
  code.y = 1230;
  const req = { x: code.x + code.lane + 34, y: 1142, size: 26 };
  // the square cut shares the tall world, framed for a 1080 x 1080 feed post
  const sq = shape === 'square';
  const frame = sq ? { W: 1080, H: 1080 } : { W: 1080, H: 1920 };
  const words = sq ? { y: 72, size: 42 } : { y: 300, size: 52 };
  const end = { x: 500, y: 560, lockW: sq ? 620 : 700 };
  return withLines({ shape, app, req, code, frame, words, end, rowC });
}

/** Greedy word wrap at `cap` characters; rows after the first start 2 past the line's own indent. */
export function wrapLine(src, cap) {
  const indent = src.length - src.trimStart().length;
  if (src.length <= cap) return [src];
  const words = src.trimStart().split(' ');
  const rows = [];
  let row = ' '.repeat(indent);
  for (const w of words) {
    const empty = row.trim() === '';
    if (!empty && row.length + 1 + w.length > cap) {
      rows.push(row);
      row = ' '.repeat(indent + 2) + w;
    } else row += (empty ? '' : ' ') + w;
  }
  rows.push(row);
  return rows;
}

/** Each code line's rows and box: getSummary 14-28, a fold row, markPaid 38-47 (45 is the fix). */
function withLines(L) {
  const { code } = L;
  const src = Object.fromEntries(
    [...story.code.getSummary, ...story.code.markPaidFixed].map(({ n, l }) => [n, l]),
  );
  L.rows = {};
  for (const [n, l] of Object.entries(src)) L.rows[n] = wrapLine(l, code.wrap);
  L.top = code.y + code.title + code.pad;
  return L;
}

/** The box of code line n: top, height, centre. Lines after 45 move down as the fix line opens. */
export function lineBox(L, n, inserted = 1) {
  const { rowH } = L.code;
  const h = (m) => (m === 'fold' ? rowH : L.rows[m].length * rowH * (m === 45 ? inserted : 1));
  let y = L.top;
  const order = [...range(14, 28), 'fold', ...range(38, 47)];
  for (const m of order) {
    if (m === n) return { top: y, h: h(m), c: y + h(m) / 2 };
    y += m === 'fold' ? rowH : h(m);
  }
  if (n === 'end') return { top: y, h: 0, c: y };
  throw new Error(`no line ${n}`);
}
export const lineY = (L, n, inserted = 1) => lineBox(L, n, inserted).c;

function routes(L) {
  const { app, code, rowC } = L;
  const lane = code.x + code.lane;
  const btnR = app.x + app.button.right;
  const y14 = lineY(L, 14);
  const y15 = lineY(L, 15);
  const y28 = lineY(L, 28);
  const y38 = lineY(L, 38);
  const y47 = lineY(L, 47);
  const toPanel = (r) => {
    if (L.shape === 'wide') {
      r.line(app.x + app.w, rowC).mark('appEdge');
      r.line(L.req.x - 20, rowC).mark('reqStart');
      r.line(lane - 16, rowC).mark('reqEnd');
      r.corner(lane, y14 + 16, true).mark('L14');
    } else {
      r.corner(btnR + 64, rowC + 40, true);
      r.line(btnR + 64, app.h + 20).mark('appEdge');
      r.cubic(btnR + 64, app.h + 120, lane, app.h + 40, lane, L.req.y - 50).mark('reqStart');
      r.line(lane, L.req.y + 40).mark('reqEnd');
      r.line(lane, y14).mark('L14');
    }
    return r;
  };
  // run 1: the planted bug. 14, 15, then the early return jumps to 28.
  const r1 = toPanel(new Route(btnR, rowC).mark('start'));
  r1.line(lane, y15).mark('L15');
  // one smooth arc: it leaves 15 heading down the lane, swings out to its apex and comes back
  // into the lane at 28, so there is no corner where the line meets the arc
  const bow = L.code.arcX;
  const mid = (y15 + y28) / 2;
  const h = mid - y15;
  r1.cubic(lane, y15 + h * 0.3, bow, mid - h * 0.62, bow, mid);
  r1.cubic(bow, mid + h * 0.62, lane, y28 - h * 0.3, lane, y28).mark('L28');
  r1.done();

  // run 2: after the fix, every line, then back to the Outstanding card.
  const r2 = toPanel(new Route(btnR, rowC).mark('start'));
  r2.line(lane, y28).mark('L28');
  r2.line(lane, y38).mark('L38');
  r2.line(lane, y47).mark('L47');
  const card = app.cards;
  let cardPt;
  if (L.shape === 'wide') {
    cardPt = [app.x + card.xs[0] + 274, card.y + card.h];
    r2.cubic(lane, y47 + 260, 1300, y47 + 120, 1000, 1150);
    r2.cubic(800, 1000, cardPt[0], 760, cardPt[0], 560);
    r2.line(cardPt[0], cardPt[1]).mark('card');
  } else {
    cardPt = [app.x + card.xs[0], card.y + card.h / 2];
    r2.cubic(lane, y47 + 180, -60, y47 + 160, -60, y47 - 200);
    r2.line(-60, card.y + card.h / 2 + 60);
    r2.corner(cardPt[0], cardPt[1], false).mark('card');
  }
  r2.done();
  return { r1, r2, lane, cardPt };
}

/** The Lightpath mark's centre line, in lockup units (brand/logo/svg/lightpath-mark-colour.svg × 5.781). */
export const MARK = {
  dot: [11.563, 11.563],
  pinkTo: 40.469,
  stem: 57.813,
  bend: [23.125, 69.375],
  barTo: 58.391,
  sq: [57.813, 57.813, 23.125],
  width: 11.563,
};

function fit(L, [x0, y0, x1, y1], { margin = 0.9, top = 0, bottom = 0 } = {}) {
  const { W, H } = L.frame;
  const z = Math.min((W * margin) / (x1 - x0), ((H - top - bottom) * margin) / (y1 - y0));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z, sy: top + (H - top - bottom) / 2 };
}

function build(shape) {
  const L = layout(shape);
  const R = routes(L);
  const { r1, r2 } = R;
  const run1 = schedule(r1, [
    [T.born + 0.1, 'start'],
    // the light is born on the button at the click and waits there while the page answers
    [T.lift + 0.2, 36, MOVE],
    [T.L14, 'L14', CRUISE],
    [T.L15, 'L15', MOVE],
    [T.arc[0], 'L15', LINEAR],
    [T.arc[1], 'L28', MOVE],
  ]);
  const run2 = schedule(r2, [
    [T.born2 + 0.1, 'start'],
    [T.L14b, 'L14', CRUISE],
    [T.L28b, 'L28', LINEAR],
    [T.L47b, 'L47', LINEAR],
    [T.card, 'card', MOVE],
  ]);

  // When the light reaches each line: lit (it ran) or passed over (it did not).
  const lane = R.lane;
  const events = { run1: {}, run2: {} };
  const scan = (run, out, litSet, skipFrom) => {
    for (let t = run.t0; t <= run.t1 + 0.01; t += 1 / 480) {
      const s = run.s(t);
      const [x, y] = run.route.point(s);
      for (const n of [...range(14, 28), ...range(38, 47)]) {
        if (out[n]) continue;
        const b = lineBox(L, n);
        if (y < b.top + Math.min(10, b.h / 2) || y > b.top + b.h) continue;
        if (litSet.has(n) && x >= lane - 2) out[n] = { lit: t };
        else if (!litSet.has(n) && skipFrom !== undefined && s >= skipFrom) out[n] = { skip: t };
      }
    }
  };
  scan(run1, events.run1, new Set([14, 15, 28]), r1.at.L15 + 1);
  scan(run2, events.run2, new Set([...range(14, 28), ...range(38, 47)]));

  const { W, H } = L.frame;
  const wide = shape === 'wide';
  const appShot = wide
    ? { x: 950, y: 430, z: 1.36, sy: 610 }
    : shape === 'square'
      ? fit(L, [L.app.x - 16, -16, L.app.x + L.app.w + 16, L.app.h + 16], { margin: 1, top: 118 })
      : { x: L.app.x + L.app.w / 2, y: L.app.h / 2, z: 1.2, sy: 978 };
  // the hero frames getSummary (14-28) and nothing else; the tall cut holds the panel edge to edge
  // so the code is 40 px or more on a 1080-wide phone frame
  const b28 = lineBox(L, 28);
  const block = wide
    ? [L.code.arcX - 40, L.code.y - 24, L.code.x + L.code.w + 24, b28.top + b28.h + 40]
    : [L.code.x + 2, L.code.y + L.code.title - 6, L.code.x + L.code.w - 2, b28.top + b28.h + 14];
  const tall = shape === 'tall';
  const hero = fit(L, block, {
    margin: wide ? 0.94 : tall ? 1.0 : 0.95,
    top: tall ? 230 : 0,
    bottom: tall ? 345 : 0,
  });
  const b38 = lineBox(L, 38);
  const b47 = lineBox(L, 47);
  const fixAt = fit(
    L,
    wide
      ? [L.code.x - 20, b38.top - 40, L.code.x + L.code.w + 20, b47.top + b47.h + 40]
      : [L.code.x + 2, b38.top - 30, L.code.x + L.code.w - 2, b47.top + b47.h + 20],
    {
      margin: wide ? 0.94 : tall ? 1.0 : 0.95,
      top: tall ? 230 : 0,
      bottom: tall ? 345 : 0,
    },
  );
  const whole = fit(L, [-60, -60, wide ? L.code.x + L.code.w + 40 : 1060, lineBox(L, 'end').top + 120], {
    margin: 0.96,
  });
  const card = L.app.cards;
  const cardShot = wide
    ? { x: L.app.x + card.xs[0] + card.w / 2 + 120, y: card.y + card.h / 2 + 40, z: 1.6, sy: H / 2 }
    : { x: L.app.x + card.xs[0] + card.w * 1.05, y: card.y + card.h / 2 + 30, z: 1.75, sy: H / 2 };
  const endShot = { x: L.end.x, y: L.end.y, z: 1.0, sy: H / 2 };
  const codeOff = wide ? 600 : L.code.w / 2 - L.code.lane;
  const follow = (run, t, look, z, sy, off = 0) => {
    const [x, y] = run.head(Math.min(t + look, run.t1));
    return { x: x + off, y, z, sy };
  };
  const text = (t) => (t < T.line2[1] ? (wide ? 600 : tall ? 1000 : appShot.sy) : H / 2);
  const target = (t) => {
    if (t < T.lift) {
      const k = ramp(t, 0.8, 1.6, MOVE);
      return { ...appShot, x: appShot.x + (wide ? 24 : 8) * k, z: appShot.z * (1 + 0.015 * k) };
    }
    if (t < T.L14 - 0.4) {
      const k = ramp(t, T.lift, T.L14 - 0.4, MOVE);
      const f = follow(run1, t, 0.45, lerp(appShot.z, wide ? 1.18 : 1.3, k), lerp(appShot.sy, text(t), k));
      // ease from the page to the head, then lean ahead toward the code
      return {
        ...f,
        x: lerp(appShot.x, f.x + codeOff * ramp(t, T.lift + 1.5, T.L14 - 0.4, MOVE), k),
        y: lerp(appShot.y, f.y, k),
      };
    }
    if (t < T.arc[1] + 0.2) return follow(run1, t, 0.3, wide ? 1.3 : 1.5, text(t), codeOff);
    if (t < T.toFix) {
      const k = ramp(t, T.arc[1] + 0.2, T.toFix, LINEAR);
      return { ...hero, z: hero.z * lerp(1.06, 0.96, LAND(k)), sy: text(t) };
    }
    if (t < T.wide) return { ...fixAt };
    if (t < T.born2 + 0.3) return { ...whole };
    if (t < T.L14b) {
      const k = ramp(t, T.born2 + 0.3, T.L14b, MOVE);
      const z = Math.exp(lerp(Math.log(whole.z), Math.log(hero.z * 0.96), k));
      return { x: lerp(whole.x, hero.x, k), y: lerp(whole.y, hero.y, k), z, sy: H / 2 };
    }
    // the gap fills in the hero's own frame, so before and after are the same picture
    if (t < T.L28b - 0.1) return { ...hero, z: hero.z * 0.96 };
    if (t < T.L47b) return follow(run2, t, 0.25, wide ? 1.05 : 1.3, H / 2, codeOff);
    if (t < T.card) {
      const k = ramp(t, T.L47b, T.card, MOVE);
      const z =
        Math.exp(lerp(Math.log(wide ? 1.05 : 1.3), Math.log(cardShot.z), k)) *
        (1 - 0.45 * Math.sin(Math.PI * k));
      const f = follow(run2, t, 0.4, z, H / 2);
      return {
        ...f,
        x: lerp(f.x, cardShot.x, ramp(t, T.card - 0.6, T.card, MOVE)),
        y: lerp(f.y, cardShot.y, ramp(t, T.card - 0.6, T.card, MOVE)),
      };
    }
    if (t < T.end) return cardShot;
    // close on the mark while the light draws it, then back to the whole card
    const lock = lockupPlace(L);
    const markShot = { x: lock.x + 46 * lock.k, y: lock.y + 46 * lock.k, z: wide ? 2.4 : 2.6, sy: H / 2 };
    if (t < T.wordmark - 0.1) return markShot;
    return endShot;
  };
  const cam = springTrack(target, LENGTH + 0.5, { response: 0.62, zoomResponse: 0.8 });

  // the end: the light leaves the card and draws the mark
  const lock = lockupPlace(L);
  const r3 = new Route(...R.cardPt).mark('start');
  const dotW = [lock.x + MARK.dot[0] * lock.k, lock.y + MARK.dot[1] * lock.k];
  const [cx, cy] = R.cardPt;
  r3.cubic(cx + 160, cy - 140, dotW[0] - 200, dotW[1] - 160, dotW[0], dotW[1]).mark('dot');
  r3.done();
  const run3 = schedule(r3, [
    [T.end, 'start'],
    [T.dot, 'dot', MOVE],
  ]);
  return { L, R, run1, run2, run3, events, cam, lock, hero, W, H };
}

export function lockupPlace(L) {
  const k = L.end.lockW / 519.463;
  const h = 98.669 * k;
  return {
    k,
    w: L.end.lockW,
    h,
    x: L.end.x - L.end.lockW / 2,
    y: L.end.y - (L.shape === 'wide' ? 185 : L.shape === 'square' ? 200 : 230),
  };
}

function range(a, b) {
  const out = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

const cache = {};
export const scene = (shape) => {
  cache[shape] ??= build(shape);
  return cache[shape];
};

/** How lit, and how dim, line n is at time t. */
export function lineState(S, n, t) {
  const e1 = S.events.run1[n];
  const e2 = S.events.run2[n];
  const reset = ramp(t, T.reset[0], T.reset[1], MOVE);
  const lit1 = e1?.lit !== undefined ? ramp(t, e1.lit, e1.lit + 0.35) : 0;
  const skip1 = e1?.skip !== undefined ? ramp(t, e1.skip, e1.skip + 0.6, MOVE) : 0;
  const lit2 = e2?.lit !== undefined ? ramp(t, e2.lit, e2.lit + 0.35) : 0;
  const lit = Math.max(lit1 * (1 - reset), lit2);
  const dim = skip1 * (1 - reset) * (1 - lit2);
  // the moment of the light passing, for a short flare on the line number
  const flash = [e1?.lit, e2?.lit]
    .filter((v) => v !== undefined)
    .reduce((m, v) => Math.max(m, clamp(1 - Math.abs(t - v - 0.05) / 0.25)), 0);
  return { lit, dim, flash, wipe: Math.max(lit1 * (1 - reset), lit2) };
}
