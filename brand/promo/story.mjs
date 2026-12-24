// The promo film: seven shots on one timeline, each laid out for three frame shapes.
// Every tool answer, screenshot and code line comes from files in the repo (see loadStory): the real
// runs saved by capture.mjs in brand/promo/real/, and examples/invoices itself. Nothing is typed in.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  badge,
  browser,
  clickRing,
  ENTRY,
  easeInOut,
  enter,
  fitMono,
  INDIGO,
  INDIGO_TINT,
  lerp,
  lines,
  logoAt,
  MONO,
  MONO_W,
  monoLines,
  PAPER,
  panel,
  pointer,
  prog,
  pushIn,
  shotPoint,
  svgInner,
  text,
} from './art.mjs';

const FIX_LINE = '  summaryCache = null; // the totals changed\n';
const CLICK = { target: 'button "Mark as paid"' };

/** The one line of `text` that matches `re`; the build stops if there is none. */
function line(arr, re, file) {
  const hit = arr.find((l) => re.test(l));
  if (hit === undefined) throw new Error(`${file} has no line matching ${re}`);
  return hit;
}

export function loadStory(repo) {
  const real = (f) => join(repo, 'brand/promo/real', f);
  const read = (f) => readFileSync(real(f), 'utf8').replace(/\r/g, '').split('\n');
  const meta = JSON.parse(readFileSync(real('capture.json'), 'utf8'));
  if (!meta.ok || !meta.ledgerRestored)
    throw new Error('brand/promo/real/capture.json: the capture did not finish');

  // 1. run_action with the bug planted.
  const m1 = read('1-run_action.txt');
  const m1Server = m1.findIndex((l) => /^POST \/api\/invoices\/INV-2041\/pay /.test(l));
  if (m1Server < 0) throw new Error('1-run_action.txt: no server block');
  const m1Block = m1.slice(m1Server);
  const one = {
    header: line(m1, /^Trace t_[a-z0-9]{12}: button: Mark as paid$/, '1-run_action.txt'),
    request: m1[m1Server],
    file: line(m1Block, /^ {2}server\/services\/ledger\.ts$/, '1-run_action.txt'),
    getSummary: line(m1Block, /^ {4}getSummary 14-28 ×1 not run: 16-27$/, '1-run_action.txt'),
    markPaid: line(m1Block, /^ {4}markPaid \d+-\d+ ×1$/, '1-run_action.txt'),
  };

  // 2. After the fix: run_action with compareTo "last". The diff is at the end of the answer.
  const m2 = read('2-compare.txt');
  const diffAt = m2.findLastIndex((l) => /^Trace t_[a-z0-9]{12} \(button: Mark as paid\) → t_/.test(l));
  if (diffAt < 0) throw new Error('2-compare.txt: no diff');
  const diff = m2.slice(diffAt);
  const two = {
    note: line(m2, /^compareTo: t_[a-z0-9]{12}; what changed against it is at the end\.$/, '2-compare.txt'),
    branches: line(diff, /^branches changed/, '2-compare.txt'),
    nowRuns: line(diff, /^ {2}server\/services\/ledger\.ts getSummary: now runs 16-27$/, '2-compare.txt'),
  };

  // 3. Playwright MCP clicked; Lightpath's find_code_for_action read the trace.
  const m3 = read('3-lightpath.txt');
  const m3Server = m3.findIndex((l) => /^POST \/api\/invoices\/INV-2043\/pay /.test(l));
  if (m3Server < 0) throw new Error('3-lightpath.txt: no server block');
  const m3Block = m3.slice(m3Server);
  const three = {
    header: line(m3, /^Trace t_[a-z0-9]{12}: button: Mark as paid$/, '3-lightpath.txt'),
    request: m3[m3Server],
    file: line(m3Block, /^ {2}server\/services\/ledger\.ts$/, '3-lightpath.txt'),
    getSummary: line(m3Block, /^ {4}getSummary 14-28 ×1$/, '3-lightpath.txt'),
    markPaid: line(m3Block, /^ {4}markPaid \d+-\d+ ×1$/, '3-lightpath.txt'),
  };
  read('3-playwright-click.txt'); // must exist: the click the trace above is of

  // The source files the first trace names, in its order: what the agent would read one by one.
  const files = [...new Set(m1.filter((l) => /^ {2}(src|server)\/\S+$/.test(l)).map((l) => l.trim()))];

  // The ledger the first trace ran against: examples/invoices with the demo bug planted.
  const ledger = readFileSync(join(repo, 'examples/invoices/server/services/ledger.ts'), 'utf8').replace(
    /\r/g,
    '',
  );
  if (!ledger.includes(FIX_LINE)) throw new Error('ledger.ts: the fix line moved');
  const code = ledger.replace(FIX_LINE, '').split('\n');
  if (!code[13].startsWith('export function getSummary') || code[27] !== '}') {
    throw new Error('ledger.ts: getSummary is no longer lines 14-28');
  }

  // Screenshots: images in the page's defs, used by id in every frame.
  const shots = {};
  let defs = '';
  for (const [name, s] of Object.entries(meta.screenshots)) {
    const b64 = readFileSync(real(s.file)).toString('base64');
    shots[name] = { id: `shot-${name}`, w: s.width, h: s.height, at: s.at, text: s.text };
    defs += `<image id="shot-${name}" width="${s.width}" height="${s.height}" href="data:image/png;base64,${b64}"/>`;
  }
  if (shots['0-start'].text !== shots['1-bug'].text)
    throw new Error('capture: Outstanding moved with the bug');
  if (shots['2-fixed'].text === shots['1-bug'].text)
    throw new Error('capture: Outstanding did not move after the fix');

  const logo = (f) => svgInner(readFileSync(join(repo, 'brand/logo/svg', f), 'utf8'));
  return {
    one,
    two,
    three,
    files,
    code: code.slice(13, 28).map((l, i) => ({ n: i + 14, l })),
    shots,
    defs: `<svg width="0" height="0" style="position:absolute"><defs>${defs}</defs></svg>`,
    within: { one: 'Kestrel Labs', two: 'Oakline Coffee' },
    element: 'Mark as paid button in the Mira Health row',
    logo: logo('lightpath-lockup-horizontal-colour.svg'),
    logoDark: logo('lightpath-lockup-horizontal-reversed.svg'),
  };
}

// ---------------------------------------------------------------------------------------------
// Layout per frame shape. B is the box text and panels stay inside: on 9:16 it keeps out of the
// strips phone apps draw over (top 180 px, bottom 380 px, right 150 px; RESEARCH.md).

const LAYOUT = {
  wide: { B: [120, 80, 1680, 920], head: 112, cap: 62, kick: 44, mono: 46 },
  square: { B: [70, 70, 940, 940], head: 84, cap: 54, kick: 38, mono: 40 },
  tall: { B: [70, 200, 860, 1340], head: 92, cap: 62, kick: 44, mono: 42 },
};
const WRAP = {
  hook1: {
    wide: ['Your agent reads', 'file after file.'],
    square: ['Your agent reads', 'file after file.'],
    tall: ['Your agent', 'reads file', 'after file.'],
  },
  hook2: {
    wide: ['It doesn’t see which', 'lines a click ran.'],
    square: ['It doesn’t see', 'which lines', 'a click ran.'],
    tall: ['It doesn’t see', 'which lines', 'a click ran.'],
  },
  kicker: {
    wide: ['You use Claude Code or Cursor on a React + Node app.'],
    square: ['You use Claude Code or Cursor', 'on a React + Node app.'],
    tall: ['You use Claude Code', 'or Cursor on a', 'React + Node app.'],
  },
  bug: {
    wide: ['Mark as paid. Outstanding doesn’t move.'],
    square: ['Mark as paid.', 'Outstanding doesn’t move.'],
    tall: ['Mark as paid.', 'Outstanding', 'doesn’t move.'],
  },
  payoff: {
    wide: ['See the exact lines one click ran.'],
    square: ['See the exact lines', 'one click ran.'],
    tall: ['See the exact lines', 'one click ran.'],
  },
  cap1: {
    wide: ['Your agent clicks it.'],
    square: ['Your agent clicks it.'],
    tall: ['Your agent', 'clicks it.'],
  },
  cap1b: {
    wide: ['Lines 16-27 never ran.'],
    square: ['Lines 16-27 never ran.'],
    tall: ['Lines 16-27', 'never ran.'],
  },
  cap2: {
    wide: ['After the fix, it shows what changed.'],
    square: ['After the fix, it', 'shows what changed.'],
    tall: ['After the fix,', 'it shows', 'what changed.'],
  },
  cap3: {
    wide: ['Playwright MCP clicks. Lightpath traces it.'],
    square: ['Playwright MCP clicks.', 'Lightpath traces it.'],
    tall: ['Playwright MCP', 'clicks. Lightpath', 'traces it.'],
  },
};

const centred = (W, y, arr, opts) => lines(W / 2, y, arr, { ...opts, anchor: 'middle' });
const cut = (l, n) => (l.length > n ? `${l.slice(0, n - 1)}…` : l);
/** A terminal-style soft wrap at a space, the rest indented 4 more than the line. */
function wrap(l, n, pad = /^ */.exec(l)[0].length + 4) {
  if (l.length <= n) return [l];
  const at = l.lastIndexOf(' ', n);
  if (at <= pad) return [cut(l, n)];
  return [l.slice(0, at), ...wrap(`${' '.repeat(pad)}${l.slice(at + 1)}`, n, pad)];
}

/** Content that starts at the top of B and ends at `bottom`, moved down to sit in B's middle. */
function middle(L, bottom, body) {
  const [, by, , bh] = L.B;
  const dy = Math.max(0, (by + bh - bottom) / 2);
  return `<g transform="translate(0 ${dy.toFixed(1)})">${body}</g>`;
}

/** Caption with its moment number, top-left of B. Returns [svg, bottom y]. */
function caption(L, n, arr) {
  const [x, y] = L.B;
  const s = L.cap;
  const top = y + s;
  const head = n ? badge(x, top, n, s) : '';
  const tx = n ? x + s * 1.6 : x;
  return [head + lines(tx, top, arr, { size: s, lh: s * 1.18 }), top + (arr.length - 1) * s * 1.18 + s * 0.6];
}

/** A dark agent panel: the call (tint), then the answer (paper), lit lines pink. */
function agentPanel(t, x, y, w, call, answer, { size, lit = [], from = 0, every = 0.09, maxH = Infinity }) {
  const all = [...call, '', ...answer];
  const pad = size * 1.1;
  const sz = Math.min(size, fitMono(all, w - pad * 2, size), maxH / ((all.length + 0.6) * 1.45) - 0.5);
  const lh = sz * 1.45;
  const h = all.length * lh + pad * 1.4;
  const shown = Math.floor((t - from - ENTRY) / every) + 1;
  const callPart = monoLines(x + pad, y + pad * 0.7, w - pad * 2, call, {
    size: sz,
    dark: true,
    dim: call.map((_, i) => i),
  });
  const ansY = y + pad * 0.7 + (call.length + 1) * lh;
  const ans = monoLines(x + pad, ansY, w - pad * 2, answer, {
    size: sz,
    dark: true,
    lit: lit.filter((i) => i < Math.max(0, shown - call.length)),
    shown: Math.max(0, shown - call.length),
  });
  return { svg: enter(t, from, panel(x, y, w, h, { dark: true }) + callPart + ans), h };
}

const callLines = (tool, args) => [`› ${tool}`, ...Object.entries(args).map(([k, v]) => `  ${k}: ${v}`)];

// ---------------------------------------------------------------------------------------------

function hook({ t, W, H, shape, story }) {
  const L = LAYOUT[shape];
  const [bx, by, bw, bh] = L.B;
  const second = t >= 1.9;
  const arr = WRAP[second ? 'hook2' : 'hook1'][shape];
  const s = L.head;
  const blockH = arr.length * s * 1.08;
  const cy = by + bh * (second ? 0.5 : 0.36);
  const head = centred(W, cy - blockH / 2 + s * 0.8, arr, { size: s, lh: s * 1.08, spacing: -0.015 });
  let body = second ? enter(t, 1.9, head) : head; // the first frame already says it (feed thumbnail)
  if (!second) {
    // The files the agent would read one by one: the ones the trace names, in its order.
    const fs = shape === 'wide' ? 34 : 30;
    const ph = fs * 1.9;
    const gap = fs * 0.6;
    let x = bx;
    let y = cy + blockH / 2 + s * 0.4;
    const rows = [[]];
    for (const name of story.files) {
      const cw = name.length * MONO_W * fs + fs * 1.4;
      if (x + cw > bx + bw && rows.at(-1).length) {
        rows.push([]);
        x = bx;
      }
      rows.at(-1).push({ name, cw });
      x += cw + gap;
    }
    let k = 0;
    for (const row of rows) {
      const rw = row.reduce((a, c) => a + c.cw, 0) + gap * (row.length - 1);
      let cx = W / 2 - rw / 2;
      for (const { name, cw } of row) {
        const from = 0.15 + k * 0.17;
        const reading = t >= from && t < from + 0.17 ? INDIGO : INDIGO_TINT;
        body += enter(
          t,
          from,
          `<rect x="${cx}" y="${y}" width="${cw}" height="${ph}" rx="${ph / 2}" fill="none" stroke="${reading}" stroke-width="3"/>${text(cx + cw / 2, y + ph * 0.66, name, { size: fs, font: MONO, weight: 400, fill: reading, anchor: 'middle' })}`,
          { rise: 8 },
        );
        cx += cw + gap;
        k++;
      }
      y += ph + gap;
    }
  }
  return `<rect width="${W}" height="${H}" fill="${PAPER}"/>${pushIn(t, 3.6, W, H, body, 0.02)}`;
}

function bug({ t, W, H, shape, story }) {
  const L = LAYOUT[shape];
  const [_bx, by, bw, bh] = L.B;
  const start = story.shots['0-start'];
  const after = story.shots['1-bug'];
  const btn = start.at.kestrelButton;
  const row = start.at.kestrelRow;
  // The page down to the Kestrel Labs row; on the narrow cuts without the app's side bar, so the
  // page reads bigger.
  const cx0 = shape === 'wide' ? 0 : Math.max(0, row.x - 16);
  const crop = [cx0, 0, start.w - cx0, Math.min(start.h, row.y + row.height + 8)];
  const kick = WRAP.kicker[shape];
  const kTop = by + L.kick;
  const kBottom = kTop + (kick.length - 1) * L.kick * 1.2;
  const capArr = WRAP.bug[shape];
  const capH = capArr.length * L.cap * 1.18;
  const room = bh - (kBottom - by) - capH - L.cap * 1.6;
  const fw = Math.min(bw, room / (crop[3] / crop[2] + 0.05));
  const fx = W / 2 - fw / 2;
  const fy = kBottom + L.cap * 0.8;
  const shot = t < 1.05 ? start : after;
  const [px, py] = shotPoint(fx, fy, fw, start, btn.x + btn.width / 2, btn.y + btn.height / 2, crop);
  const m = easeInOut(prog(t, 0.3, 0.9));
  const o = [];
  o.push(enter(t, -1, centred(W, kTop, kick, { size: L.kick, weight: 400 })));
  o.push(enter(t, 0, browser(fx, fy, fw, shot, { crop })));
  o.push(clickRing(px, py, prog(t, 0.9, 1.45), fw * 0.018));
  if (t < 1.6) o.push(pointer(lerp(px + fw * 0.12, px, m), lerp(py + fw * 0.1, py, m), fw / 1100));
  const ob = after.at.outstanding;
  const [ox, oy, sc] = shotPoint(fx, fy, fw, after, ob.x, ob.y, crop);
  o.push(
    enter(
      t,
      1.4,
      `<rect x="${ox - 10}" y="${oy - 6}" width="${ob.width * sc + 20}" height="${ob.height * sc + 12}" rx="10" fill="none" stroke="${INDIGO}" stroke-width="5"/>`,
      { rise: 0 },
    ),
  );
  const cTop = fy + (fw / crop[2]) * crop[3] + Math.max(44, fw * 0.04) + L.cap * 1.5;
  o.push(enter(t, 1.5, centred(W, cTop, capArr, { size: L.cap, lh: L.cap * 1.18 })));
  const bottom = cTop + (capArr.length - 1) * L.cap * 1.18 + L.cap * 0.3;
  return `<rect width="${W}" height="${H}" fill="${PAPER}"/>${middle(L, bottom, o.join(''))}`;
}

function name({ t, W, H, shape, story }) {
  const L = LAYOUT[shape];
  const lw = shape === 'wide' ? 820 : 640;
  const lh = (lw / story.logoDark.w) * story.logoDark.h;
  const pay = WRAP.payoff[shape];
  const ps = shape === 'wide' ? 66 : 62;
  const total = lh + ps * 1.4 + pay.length * ps * 1.15 + 80;
  const top = H / 2 - total / 2;
  const py = top + lh + ps * 1.6;
  return `<rect width="${W}" height="${H}" fill="${INDIGO}"/>
${enter(t, 0.05, logoAt(story.logoDark, W / 2, top, lw), { rise: 10 })}
${enter(t, 0.55, centred(W, py, pay, { size: ps, lh: ps * 1.15, fill: PAPER }))}
${enter(t, 1.05, centred(W, py + pay.length * ps * 1.15 + 40, ['An MCP server for coding agents.'], { size: L.kick, fill: INDIGO_TINT, weight: 400 }))}`;
}

function moment1({ t, W, H, shape, story }) {
  const L = LAYOUT[shape];
  const [bx, by, bw, bh] = L.B;
  const s = story.one;
  const phaseB = t >= 2.8;
  const [cap, capBottom] = caption(L, 1, WRAP[phaseB ? 'cap1b' : 'cap1'][shape]);
  const top = capBottom + L.cap * 0.7;
  const avail = by + bh - top;
  let body;
  let bottom;
  if (!phaseB) {
    const call = callLines('run_action', { ...CLICK, within: `"${story.within.one}"` });
    const n = shape === 'wide' ? 60 : 40;
    const answer = [s.header, '…', ...wrap(s.request, n), s.file, ...wrap(s.getSummary, n), s.markPaid];
    const lit = [answer.findIndex((l) => l.includes('getSummary'))];
    const p = agentPanel(t, bx, top, bw, call, answer, { size: L.mono, lit, from: 0.1, maxH: avail });
    body = p.svg;
    bottom = top + p.h;
  } else {
    // The code of getSummary: lines 14, 15 and 28 ran, 16-27 did not.
    const tall = shape === 'tall';
    const rows = tall ? story.code : [...story.code.slice(0, 5), null, ...story.code.slice(12)];
    const n = tall ? 34 : shape === 'wide' ? 58 : 36;
    const textRows = rows.map((r) => (r ? `${String(r.n).padStart(2)}  ${cut(r.l, n)}` : '    ⋯'));
    const pad = L.mono;
    const size = Math.min(
      L.mono,
      fitMono(textRows, bw - pad * 2, L.mono),
      avail / ((rows.length + (shape === 'wide' ? 2.2 : 4.6)) * 1.45),
    );
    const lh = size * 1.45;
    const head = lh * 1.3;
    const h = head + rows.length * lh + pad * 0.8;
    const lit = rows.map((r, i) => (r && (r.n <= 15 || r.n === 28) ? i : -1)).filter((i) => i >= 0);
    const dim = rows.map((r, i) => (!r || (r.n >= 16 && r.n <= 27) ? i : -1)).filter((i) => i >= 0);
    const y0 = top + head;
    const first = dim[0];
    const last = dim.at(-1);
    const tag = 'not run: 16-27';
    const tw = tag.length * MONO_W * size * 1.1 + size * 1.2;
    // Wide: the tag sits on the right of the lines that did not run; narrow: under the panel,
    // where it covers no code.
    const below = shape !== 'wide';
    const tagY = below ? top + h + size * 1.6 : y0 + ((first + last + 1) / 2) * lh;
    bottom = below ? tagY + size * 0.95 : top + h;
    body = enter(
      t,
      2.8,
      `${panel(bx, top, bw, h)}${text(bx + pad, top + head * 0.72, 'server/services/ledger.ts', { size: size * 1.05, font: MONO })}
<path d="M${bx} ${top + head}H${bx + bw}" stroke="${INDIGO}" stroke-width="3"/>
${monoLines(bx + pad, y0 + pad * 0.2, bw - pad * 2, textRows, { size, lh, lit, dim })}`,
      { rise: 0 },
    );
    body += enter(
      t,
      3.4,
      `<rect x="${bx + bw - tw - pad * 0.6}" y="${tagY - size * 0.95}" width="${tw}" height="${size * 1.9}" rx="${size * 0.5}" fill="${INDIGO}"/>${text(bx + bw - tw / 2 - pad * 0.6, tagY + size * 0.38, tag, { size: size * 1.1, font: MONO, fill: PAPER, anchor: 'middle' })}`,
      { rise: 10 },
    );
  }
  return `<rect width="${W}" height="${H}" fill="${PAPER}"/>${middle(L, bottom, enter(t, phaseB ? 2.8 : -1, cap, { rise: 0 }) + pushIn(t, 5.6, W, H, body, 0.015))}`;
}

function moment2({ t, W, H, shape, story }) {
  const L = LAYOUT[shape];
  const [bx, by, bw, bh] = L.B;
  const [cap, capBottom] = caption(L, 2, WRAP.cap2[shape]);
  const top = capBottom + L.cap * 0.7;
  const wide = shape === 'wide';
  const pw = wide ? bw * 0.6 : bw;
  const n = wide ? 40 : 38;
  const call = callLines('run_action', { ...CLICK, within: `"${story.within.two}"`, compareTo: '"last"' });
  const answer = ['…', ...wrap(story.two.branches, n), ...wrap(story.two.nowRuns, n)];
  const lit = answer
    .map((_l, i) => (i >= answer.length - wrap(story.two.nowRuns, n).length ? i : -1))
    .filter((i) => i >= 0);
  const avail = by + bh - top;
  const p = agentPanel(t, bx, top, pw, call, answer, {
    size: L.mono,
    lit,
    from: 0,
    maxH: wide ? avail : avail * (shape === 'square' ? 0.54 : 0.62),
  });
  // Outstanding in the real page: with the bug, then after the fix.
  // The Outstanding card of the real page (the figure's box plus the card around it): with the
  // bug, then after the fix.
  const crops = ['1-bug', '2-fixed'].map((k) => {
    const sh = story.shots[k];
    const o = sh.at.outstanding;
    return { sh, crop: [Math.max(0, o.x - 22), Math.max(0, o.y - 43), o.width + 44, o.height + 85] };
  });
  const labels = ['with the bug', 'after the fix'];
  let right = '';
  let bottom = top + p.h;
  const cw = wide ? bw - pw - 70 : (bw - 50) / 2;
  crops.forEach(({ sh, crop }, i) => {
    const x = wide ? bx + pw + 70 : bx + i * (cw + 50);
    const ch = (cw / crop[2]) * crop[3] + Math.max(44, cw * 0.04);
    const y = wide ? top + i * (ch + L.kick * 2.4) + L.kick * 1.2 : top + p.h + L.kick * 2.2;
    bottom = Math.max(bottom, y + ch);
    right += enter(
      t,
      1.9 + i * 0.5,
      `${text(x, y - L.kick * 0.45, labels[i], { size: L.kick * 0.9, weight: 400 })}${browser(x, y, cw, sh, { crop })}`,
    );
  });
  return `<rect width="${W}" height="${H}" fill="${PAPER}"/>${middle(L, bottom, cap + pushIn(t, 4.6, W, H, p.svg + right, 0.015))}`;
}

function moment3({ t, W, H, shape, story }) {
  const L = LAYOUT[shape];
  const [bx, by, bw, bh] = L.B;
  const s = story.three;
  const [cap, capBottom] = caption(L, 3, WRAP.cap3[shape]);
  const top = capBottom + L.cap * 0.7;
  const wide = shape === 'wide';
  const n = wide ? 32 : 36;
  // Playwright MCP's call, in a light card.
  const pwCall = ['› browser_click', ...wrap(`  element: "${story.element}"`, n)];
  const cardW = wide ? bw * 0.38 : bw;
  const size = Math.min(L.mono * 0.9, fitMono(pwCall, cardW - L.mono * 2, L.mono));
  const lh = size * 1.45;
  const cardH = (pwCall.length + 1.4) * lh + L.mono * 0.8;
  const card = enter(
    t,
    0,
    `${panel(bx, top, cardW, cardH)}${text(bx + L.mono, top + lh * 1.05, 'Playwright MCP', { size: size * 1.05 })}${monoLines(bx + L.mono, top + lh * 1.5, cardW - L.mono * 2, pwCall, { size, lh })}`,
  );
  const px = wide ? bx + cardW + 50 : bx;
  const py = wide ? top : top + cardH + 40;
  const pw = wide ? bw - cardW - 50 : bw;
  const m = wide ? 52 : 40;
  const call = callLines('find_code_for_action', { action: '"Mark as paid"' });
  const answer = [s.header, '…', ...wrap(s.request, m), s.file, s.getSummary, s.markPaid];
  const lit = [answer.indexOf(s.getSummary)];
  const p = agentPanel(t, px, py, pw, call, answer, { size: L.mono, lit, from: 0.8, maxH: by + bh - py });
  const bottom = Math.max(top + cardH, py + p.h);
  return `<rect width="${W}" height="${H}" fill="${PAPER}"/>${middle(L, bottom, cap + pushIn(t, 4.2, W, H, card + p.svg, 0.015))}`;
}

function end({ t, W, H, shape, story }) {
  const wide = shape === 'wide';
  const lw = wide ? 560 : 520;
  const lh = (lw / story.logo.w) * story.logo.h;
  const cmd = 'npx @lightpath-dev/cli init';
  const cs = wide ? 72 : 50;
  const cw = cmd.length * MONO_W * cs + cs * 1.6;
  const ch = cs * 2;
  const url = 'github.com/Unknown-333/Lightpath';
  const us = wide ? 54 : 46;
  const total = lh + 90 + ch + 80 + us + 60 + 40;
  const top = H / 2 - total / 2 - (shape === 'tall' ? 60 : 0);
  const cy = top + lh + 90;
  return `<rect width="${W}" height="${H}" fill="${PAPER}"/>
${enter(t, 0.05, logoAt(story.logo, W / 2, top, lw), { rise: 10 })}
${enter(t, 0.4, `<rect x="${W / 2 - cw / 2}" y="${cy}" width="${cw}" height="${ch}" rx="${ch / 2}" fill="${INDIGO}"/>${text(W / 2, cy + ch * 0.64, cmd, { size: cs, font: MONO, fill: PAPER, anchor: 'middle' })}`)}
${enter(t, 0.75, text(W / 2, cy + ch + 80 + us * 0.4, url, { size: us, anchor: 'middle' }))}
${enter(t, 1.05, text(W / 2, cy + ch + 80 + us * 0.4 + 76, 'Free · local · MIT', { size: wide ? 40 : 36, weight: 400, anchor: 'middle' }))}`;
}

export const SCENES = [
  { name: 'hook', dur: 3.6, draw: hook },
  { name: 'bug', dur: 3.4, draw: bug },
  { name: 'name', dur: 3.0, draw: name },
  { name: 'moment-1', dur: 5.6, draw: moment1 },
  { name: 'moment-2', dur: 4.6, draw: moment2 },
  { name: 'moment-3', dur: 4.2, draw: moment3 },
  { name: 'end', dur: 4.4, draw: end },
];

export const duration = (scenes) => scenes.reduce((s, x) => s + x.dur, 0);

/** The SVG for one frame at global time T (seconds). */
export function frame(story, scenes, shape, W, H, T) {
  let t = T;
  for (const sc of scenes) {
    if (t < sc.dur || sc === scenes.at(-1)) {
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${sc.draw({ t, W, H, shape, story })}</svg>`;
    }
    t -= sc.dur;
  }
  return '';
}
