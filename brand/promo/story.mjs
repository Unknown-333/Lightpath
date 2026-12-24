// The promo story: seven scenes on one timeline, each drawn for three frame shapes.
// Every trace line and code line comes from files in the repo (see loadStory); nothing is typed in.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  agent,
  at,
  bubble,
  clamp,
  easeInOut,
  easeOut,
  esc,
  INDIGO,
  INDIGO_TINT,
  laptop,
  lerp,
  MONO,
  MONO_W,
  mascot,
  PAPER,
  PINK,
  PINK_TINT,
  PLUM,
  paperBackground,
  place,
  pop,
  prog,
  rng,
  speedLines,
  streaks,
  svgInner,
  text,
  twos,
} from './art.mjs';

/** Lines picked from a file by exact match; the build fails if the file no longer has them. */
function pick(lines, wanted, file) {
  return wanted.map((w) => {
    const hit = lines.find((l) => l === w);
    if (hit === undefined) throw new Error(`${file} has no line ${JSON.stringify(w)}`);
    return hit;
  });
}

export function loadStory(repo) {
  const traceFile = 'docs/media/case-study/d1/run_action.txt';
  const trace = readFileSync(join(repo, traceFile), 'utf8').replace(/\r/g, '').split('\n');
  // The server half of the real trace, as one unbroken block of lines.
  const start = trace.findIndex((l) => l.startsWith('POST /api/invoices/INV-2041/pay'));
  if (start < 0) throw new Error(`${traceFile}: no server block`);
  const block = trace.slice(start, start + 9);
  if (!block[7]?.includes('getSummary 14-28') || !block[7].includes('not run: 16-27')) {
    throw new Error(`${traceFile}: getSummary line moved`);
  }
  const [header] = pick(trace, ['Trace t_ra0uz9kfihbo: button: Mark as paid'], traceFile);
  const action = trace.find((l) => l.startsWith('action: click button "Mark as paid"'));
  const request = trace.find((l) => l.startsWith('request: POST /api/invoices/INV-2041/pay'));
  if (!action || !request) throw new Error(`${traceFile}: action or request line missing`);

  // The ledger the trace ran against: examples/invoices with the demo bug planted (D-136).
  const codeFile = 'docs/media/case-study/planted-ledger.ts';
  const code = readFileSync(join(repo, codeFile), 'utf8').replace(/\r/g, '').split('\n');
  if (!code[13].startsWith('export function getSummary') || code[27] !== '}') {
    throw new Error(`${codeFile}: getSummary is no longer lines 14-28`);
  }
  // The total the user saw, quoted from the case-study prompt.
  const lk = readFileSync(join(repo, 'docs/media/case-study/lk.mjs'), 'utf8');
  const amount = /Outstanding at the top stays at (\$[\d,.]+\d)/.exec(lk)?.[1];
  if (!amount) throw new Error('lk.mjs: Outstanding amount not found');

  const logo = svgInner(
    readFileSync(join(repo, 'brand/logo/svg/lightpath-lockup-horizontal-colour.svg'), 'utf8'),
  );
  const logoDark = svgInner(
    readFileSync(join(repo, 'brand/logo/svg/lightpath-lockup-horizontal-reversed.svg'), 'utf8'),
  );
  return {
    header,
    block,
    clickLabel: /click button "Mark as paid"/.exec(action)[0],
    requestLabel: /POST \/api\/invoices\/INV-2041\/pay \S+ 200/.exec(request)[0],
    code: code.slice(13, 28).map((l, i) => ({ n: i + 14, l })),
    amount,
    files: [
      'src/App.tsx',
      'src/api.ts',
      'src/InvoiceTable.tsx',
      'src/SummaryCards.tsx',
      'src/format.ts',
      'server/data.ts',
      'server/routes/invoices.ts',
      'server/services/ledger.ts',
    ],
    logo,
    logoDark,
  };
}

// Text and art regions per frame shape: A = characters, B = words.
const REGIONS = {
  wide: { A: [60, 90, 820, 900], B: [900, 90, 960, 900] },
  square: { B: [50, 40, 980, 560], A: [50, 610, 980, 430] },
  tall: { B: [50, 150, 980, 940], A: [50, 1120, 980, 700] },
};

const shake = (T, amt, seed = 3) => {
  if (amt <= 0) return [0, 0];
  const r = rng(Math.floor(T * 30) * 7 + seed);
  return [(r() - 0.5) * amt * 2, (r() - 0.5) * amt * 2];
};
const blink = (T, every = 2.6, off = 0) => (T + off) % every < 0.07;
const talk = (T, from, len) => (T > from && T < from + len && Math.floor(T * 8) % 2 === 0 ? 'open' : null);

// ---------------------------------------------------------------------------------------------

function title({ t, W, H, shape }) {
  const T = twos(t);
  const lines = shape === 'wide' ? ['The click', 'that did nothing'] : ['The click', 'that did', 'nothing'];
  const size = shape === 'wide' ? 150 : 140;
  const [sx, sy] = shake(t, t > 0.45 && t < 0.7 ? 14 : t < 0.25 ? 10 : 0);
  const lh = size * 1.12;
  const top = H / 2 - ((lines.length - 1) * lh) / 2 + size * 0.34;
  const words = lines
    .map((l, i) => {
      const p = pop(prog(t, 0.08 + i * 0.3, 0.38 + i * 0.3));
      if (p <= 0) return '';
      const y = top + i * lh;
      return `<g transform="translate(${W / 2} ${y}) scale(${p}) skewX(-8)">${text(8, 8, l, { size, fill: INDIGO, anchor: 'middle' })}${text(0, 0, l, { size, fill: PAPER, anchor: 'middle' })}</g>`;
    })
    .join('');
  const z = 1 + t * 0.03;
  return `<rect width="${W}" height="${H}" fill="${INDIGO}"/>
<g transform="translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2} ${-H / 2})">${speedLines(W, H, W / 2, H / 2, { seed: Math.floor(T * 15) + 1, color: PLUM, inner: 0.28 })}</g>
<g transform="translate(${sx} ${sy})">${words}</g>
${text(W / 2, H - (shape === 'tall' ? 220 : 90), 'a Lightpath short', { size: 40, fill: INDIGO_TINT, anchor: 'middle' })}`;
}

function invoiceCard(t, story) {
  // a drawing of the example app's card, not a screenshot
  const press = t > 1.15 && t < 1.35 ? 6 : 0;
  const [qx, qy] = shake(t, t > 1.8 && t < 2.2 ? 6 : 0, 9);
  const o = [];
  o.push(`<rect x="18" y="18" width="900" height="600" rx="26" fill="${INDIGO_TINT}"/>`);
  o.push(`<rect width="900" height="600" rx="26" fill="${PAPER}" stroke="${INDIGO}" stroke-width="10"/>`);
  o.push(text(56, 92, 'Outstanding', { size: 44, fill: INDIGO, weight: 400 }));
  o.push(`<g transform="translate(${qx} ${qy})">${text(56, 182, story.amount, { size: 84 })}</g>`);
  o.push(`<path d="M40 232H860" stroke="${INDIGO_TINT}" stroke-width="6"/>`);
  o.push(`<circle cx="104" cy="320" r="46" fill="${INDIGO_TINT}" stroke="${INDIGO}" stroke-width="6"/>`);
  o.push(text(104, 336, 'KL', { size: 40, anchor: 'middle' }));
  o.push(text(178, 314, 'Kestrel Labs', { size: 50 }));
  o.push(text(178, 362, 'INV-2041', { size: 36, font: MONO, weight: 400 }));
  o.push(
    `<g transform="translate(0 ${press})"><rect x="420" y="438" width="440" height="110" rx="20" fill="${INDIGO}"/>${text(640, 508, 'Mark as paid', { size: 50, fill: PAPER, anchor: 'middle' })}</g>`,
  );
  // the "?!" when the total does not move
  const q = pop(prog(t, 1.75, 2.05));
  if (q > 0) {
    o.push(
      `<g transform="translate(650 150) scale(${q}) rotate(12)">${text(0, 0, '?!', { size: 120, fill: INDIGO })}</g>`,
    );
    o.push(
      `<path d="M610 80L638 106M612 160L642 150M740 50L730 86" stroke="${INDIGO}" stroke-width="9" stroke-linecap="round" opacity="${q}"/>`,
    );
  }
  // cursor flies in, clicks (the click is lit: pink)
  const c = easeInOut(prog(t, 0.2, 1.05));
  const cx = lerp(880, 650, c);
  const cy = lerp(720, 500, c);
  const burst = prog(t, 1.15, 1.6);
  if (burst > 0 && burst < 1) {
    const r = 20 + burst * 110;
    o.push(
      `<circle cx="650" cy="500" r="${r}" fill="none" stroke="${PINK}" stroke-width="${16 * (1 - burst) + 4}"/>`,
    );
    let d = '';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      d += `M${650 + Math.cos(a) * (r + 14)} ${500 + Math.sin(a) * (r + 14)}L${650 + Math.cos(a) * (r + 48)} ${500 + Math.sin(a) * (r + 48)}`;
    }
    o.push(`<path d="${d}" stroke="${PINK}" stroke-width="12" stroke-linecap="round"/>`);
  }
  o.push(
    `<path transform="translate(${cx} ${cy}) scale(1.6)" d="M0 0L0 46L12 35L21 56L30 52L21 32L37 32Z" fill="${PAPER}" stroke="${INDIGO}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  return o.join('');
}

function user({ t, W, H, shape, story }) {
  const R = REGIONS[shape];
  const b = pop(prog(t, 2.15, 2.45));
  const lines = ['I click Mark as paid', 'and nothing changes'];
  return `${paperBackground(W, H)}
${place(940, 640, R.A, invoiceCard(t, story))}
${b > 0 ? place(900, 380, R.B, bubble(20, 60, 860, 280, lines, { size: 62, scale: b, who: 'you', tail: [120, 380] })) : ''}`;
}

function fileCards(t, files) {
  const o = [];
  const every = 0.36;
  files.forEach((name, i) => {
    const t0 = 0.1 + i * every;
    const p = prog(t, t0, t0 + every * 2.4);
    if (p <= 0 || p >= 1) return;
    // in fast, linger in the middle, out fast
    const x =
      p < 0.35
        ? lerp(1100, 470, easeOut(p / 0.35))
        : p < 0.65
          ? 470 - (p - 0.35) * 160
          : lerp(422, -700, easeOut((p - 0.65) / 0.35) ** 2);
    const y = 60 + (i % 3) * 120;
    const w = name.length * 40 * MONO_W + 90;
    o.push(`<g transform="translate(${x - w / 2} ${y}) rotate(${i % 2 ? -3 : 2})">`);
    o.push(`<rect x="12" y="12" width="${w}" height="96" rx="14" fill="${INDIGO}"/>`);
    o.push(`<rect width="${w}" height="96" rx="14" fill="${PAPER}" stroke="${INDIGO}" stroke-width="7"/>`);
    o.push(`<path d="M28 26h26l12 12v34h-38z" fill="${INDIGO_TINT}" stroke="${INDIGO}" stroke-width="4"/>`);
    o.push(text(80, 62, name, { size: 40, font: MONO, weight: 600 }));
    o.push('</g>');
  });
  return `${streaks(-100, 1000, 40, 460, { seed: Math.floor(twos(t) * 15) + 40, n: 16, color: INDIGO_TINT })}${o.join('')}`;
}

function agentScene({ t, W, H, shape, story }) {
  const R = REGIONS[shape];
  const T = twos(t);
  const reading = t < 3.3;
  const b = pop(prog(t, 3.3, 3.6));
  const art = `<g transform="translate(350 230)">${agent({
    eyes: reading ? 'spiral' : blink(T, 2.2) ? 'closed' : 'open',
    brows: 'worried',
    mouth: talk(T, 3.4, 1.4) ?? (reading ? 'wobble' : 'flat'),
    sweat: true,
    bob: Math.sin(T * 9) * 4,
    look: [-8, 0],
  })}${laptop()}</g>`;
  const words = `${fileCards(t, story.files)}
${text(20, 520, reading ? 'the agent reads file after file' : '', { size: 40, fill: INDIGO, weight: 400 })}
${b > 0 ? bubble(20, 560, 900, 300, ['can you click it and', 'tell me what you see?'], { size: 60, scale: b, who: 'agent', tail: shape === 'wide' ? [-60, 760] : [200, 960] }) : ''}`;
  return `${paperBackground(W, H)}
${place(700, 760, R.A, art)}
${place(940, 900, R.B, words)}`;
}

// Diagram geometry for the light run, per shape (full-frame coordinates).
const DIAGRAM = {
  wide: {
    browser: [130, 150, 700, 430],
    server: [1160, 560, 640, 360],
    path: [
      [480, 580],
      [480, 740],
      [1160, 740],
    ],
  },
  square: {
    browser: [70, 140, 600, 360],
    server: [440, 640, 580, 330],
    path: [
      [250, 500],
      [250, 805],
      [440, 805],
    ],
  },
  tall: {
    browser: [90, 280, 900, 560],
    server: [90, 1280, 900, 460],
    path: [
      [300, 840],
      [300, 1060],
      [700, 1060],
      [700, 1280],
    ],
  },
};

function along(pts, p) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(l);
    total += l;
  }
  let d = p * total;
  const done = [pts[0]];
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i]) {
      const k = d / seg[i];
      const pt = [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)];
      done.push(pt);
      return { pt, done, dir: [Math.sign(pts[i + 1][0] - pts[i][0]), Math.sign(pts[i + 1][1] - pts[i][1])] };
    }
    d -= seg[i];
    done.push(pts[i + 1]);
  }
  const n = pts.length - 1;
  return {
    pt: pts[n],
    done,
    dir: [Math.sign(pts[n][0] - pts[n - 1][0]), Math.sign(pts[n][1] - pts[n - 1][1])],
  };
}

const poly = (pts) => `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`;

function head(x, y, s, eyes = 'determined') {
  // only the mascot's head (the pink click dot), used as the light that runs
  const m = mascot({ eyes, mouth: 'open' });
  const cut = m.indexOf('<g transform="scale(');
  return at(x, y, s, m.slice(cut));
}

function lightpathScene({ t, W, H, shape, story }) {
  const T = twos(t);
  if (t < 0.24) {
    // impact frame: inverted ink, the mascot as a paper silhouette
    return `<rect width="${W}" height="${H}" fill="${PLUM}"/>${speedLines(W, H, W / 2, H / 2, { seed: 77, color: PAPER, inner: 0.22, n: 110 })}
${at(W / 2 - 120, H / 2 - 190, Math.min(W, H) / 900, mascot({ eyes: 'determined', mouth: 'open', inverse: true }))}`;
  }
  if (t < 1.7) {
    const p = pop(prog(t, 0.24, 0.6));
    const s = (Math.min(W, H) / 1000) * (0.4 + 0.6 * p);
    const [sx, sy] = shake(t, t < 0.5 ? 12 : 0);
    const cap = shape === 'wide' ? ['Lightpath clicks it.'] : ['Lightpath', 'clicks it.'];
    const size = shape === 'wide' ? 112 : 110;
    const cy = shape === 'wide' ? H - 150 : H - (shape === 'tall' ? 520 : 250);
    const words = cap
      .map((l, i) => {
        const q = pop(prog(t, 0.55 + i * 0.18, 0.85 + i * 0.18));
        return q > 0
          ? `<g transform="translate(${W / 2} ${cy + i * size * 1.1}) scale(${q}) skewX(-8)">${text(7, 7, l, { size, fill: INDIGO_TINT, anchor: 'middle' })}${text(0, 0, l, { size, anchor: 'middle' })}</g>`
          : '';
      })
      .join('');
    const my = shape === 'wide' ? H * 0.36 : H * 0.3;
    return `<rect width="${W}" height="${H}" fill="${PAPER}"/>${speedLines(W, H, W / 2, my, { seed: Math.floor(T * 15) + 5, color: INDIGO, inner: 0.3, n: 70 })}
<g transform="translate(${sx} ${sy})">${at(W / 2 - 168 * s, my - 168 * s, s, mascot({ eyes: blink(T, 3) ? 'closed' : 'determined', mouth: 'open', glow: 0 }))}</g>${words}`;
  }
  // the run: browser -> server
  const D = DIAGRAM[shape];
  const lt = t - 1.7;
  const o = [paperBackground(W, H)];
  const box = ([x, y, w, h], label, lit) => {
    o.push(`<rect x="${x + 16}" y="${y + 16}" width="${w}" height="${h}" rx="22" fill="${INDIGO_TINT}"/>`);
    o.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="22" fill="${PAPER}" stroke="${INDIGO}" stroke-width="10"/>`,
    );
    o.push(
      `<rect x="${x}" y="${y}" width="${w}" height="70" rx="22" fill="${INDIGO}"/><rect x="${x}" y="${y + 40}" width="${w}" height="30" fill="${INDIGO}"/>`,
    );
    o.push(text(x + 34, y + 50, label, { size: 42, fill: PAPER }));
    for (let i = 0; i < 3; i++)
      o.push(
        `<circle cx="${x + w - 40 - i * 36}" cy="${y + 35}" r="11" fill="${lit ? PINK : INDIGO_TINT}"/>`,
      );
  };
  const [bx, by, bw] = D.browser;
  const [vx, vy, vw, vh] = D.server;
  const travel = easeInOut(prog(lt, 0.75, 2.0));
  const arrived = lt > 2.0;
  box(D.browser, 'browser', lt > 0.55);
  box(D.server, 'server', arrived);
  // browser content: the button
  const btnW = Math.min(bw - 120, 440);
  const btnX = bx + (bw - btnW) / 2;
  const btnY = by + 120;
  o.push(`<rect x="${btnX}" y="${btnY}" width="${btnW}" height="100" rx="20" fill="${INDIGO}"/>`);
  o.push(text(btnX + btnW / 2, btnY + 66, 'Mark as paid', { size: 46, fill: PAPER, anchor: 'middle' }));
  o.push(
    text(bx + bw / 2, btnY + 190, story.clickLabel, {
      size: Math.min(36, (bw - 60) / (story.clickLabel.length * MONO_W)),
      font: MONO,
      weight: 400,
      anchor: 'middle',
    }),
  );
  // server content: request line and rack rows
  const reqSize = Math.min(36, (vw - 60) / (story.requestLabel.length * MONO_W));
  o.push(
    text(vx + vw / 2, vy + 140, story.requestLabel, {
      size: reqSize,
      font: MONO,
      weight: arrived ? 600 : 400,
      fill: INDIGO,
      anchor: 'middle',
    }),
  );
  for (let i = 0; i < 3; i++) {
    const ry = vy + 190 + i * 52;
    if (ry + 36 > vy + vh - 20) break;
    o.push(
      `<rect x="${vx + 40}" y="${ry}" width="${vw - 80}" height="36" rx="8" fill="${arrived && i === 1 ? PINK_TINT : INDIGO_TINT}"/>`,
    );
    o.push(`<circle cx="${vx + 70}" cy="${ry + 18}" r="8" fill="${arrived ? PINK : INDIGO}"/>`);
  }
  // the wire, then the light running along it
  o.push(
    `<path d="${poly(D.path)}" fill="none" stroke="${INDIGO}" stroke-width="30" stroke-linejoin="round" stroke-dasharray="2 34" stroke-linecap="round"/>`,
  );
  if (travel > 0) {
    const { pt, done, dir } = along(D.path, travel);
    o.push(
      `<path d="${poly(done)}" fill="none" stroke="${INDIGO}" stroke-width="44" stroke-linejoin="round" stroke-linecap="round"/>`,
    );
    o.push(
      `<path d="${poly(done)}" fill="none" stroke="${PINK}" stroke-width="26" stroke-linejoin="round" stroke-linecap="round"/>`,
    );
    if (!arrived) {
      const r = rng(Math.floor(T * 15) + 9);
      let d = '';
      for (let i = 0; i < 6; i++) {
        const off = (r() - 0.5) * 80;
        const len = 60 + r() * 120;
        const [ox, oy] = dir[0] ? [0, off] : [off, 0];
        d += `M${pt[0] - dir[0] * 50 + ox} ${pt[1] - dir[1] * 50 + oy}L${pt[0] - dir[0] * (50 + len) + ox} ${pt[1] - dir[1] * (50 + len) + oy}`;
      }
      o.push(`<path d="${d}" stroke="${INDIGO}" stroke-width="8" stroke-linecap="round"/>`);
    }
    o.push(head(pt[0], pt[1], 0.62));
  } else {
    // the mascot dives into the button
    const dive = easeOut(prog(lt, 0.0, 0.5));
    const hx = lerp(btnX + btnW + 60, btnX + btnW / 2, dive);
    const hy = lerp(btnY - 200, btnY + 50, dive);
    if (lt > 0.5) {
      const burst = prog(lt, 0.5, 0.75);
      o.push(
        `<circle cx="${btnX + btnW / 2}" cy="${btnY + 50}" r="${40 + burst * 120}" fill="none" stroke="${PINK}" stroke-width="${18 * (1 - burst) + 4}"/>`,
      );
    }
    o.push(head(hx, hy, 0.62));
  }
  if (arrived) {
    const q = pop(prog(lt, 2.0, 2.3));
    o.push(
      `<circle cx="${vx}" cy="${D.path.at(-1)[1]}" r="${30 + q * 60}" fill="none" stroke="${PINK}" stroke-width="${10 * (1 - prog(lt, 2.0, 2.6)) + 2}"/>`,
    );
  }
  const [sx, sy] = shake(lt, lt > 0.5 && lt < 0.7 ? 10 : lt > 2.0 && lt < 2.2 ? 8 : 0);
  return `<g transform="translate(${sx} ${sy})">${o.join('')}</g>`;
}

/** A code-ish panel with a title bar. Lines: [{ s, kind }] with kind 'gap' for the omitted-lines marker. */
function panel(w, titleText, rows, fs, revealAt, t) {
  const pad = 44;
  const lh = fs * 1.36;
  const h = 86 + pad + rows.length * lh + pad / 2;
  const o = [];
  o.push(`<rect x="16" y="16" width="${w}" height="${h}" rx="24" fill="${INDIGO_TINT}"/>`);
  o.push(`<rect width="${w}" height="${h}" rx="24" fill="${PAPER}" stroke="${INDIGO}" stroke-width="10"/>`);
  o.push(`<path d="M0 86V24A24 24 0 0 1 24 0H${w - 24}A24 24 0 0 1 ${w} 24V86Z" fill="${INDIGO}"/>`);
  o.push(text(34, 58, titleText, { size: 38, fill: PAPER, font: MONO, weight: 600 }));
  rows.forEach((row, i) => {
    const y = 86 + pad + i * lh;
    const t0 = revealAt(i);
    if (t < t0) return;
    const n = Math.ceil(clamp((t - t0) / 0.22) * row.s.length);
    if (row.bg)
      o.push(`<rect x="12" y="${y - fs * 1.02}" width="${w - 24}" height="${lh}" fill="${row.bg}"/>`);
    if (row.bar) o.push(`<rect x="12" y="${y - fs * 1.02}" width="14" height="${lh}" fill="${row.bar}"/>`);
    o.push(
      text(pad, y, row.s.slice(0, n), {
        size: fs,
        font: MONO,
        weight: row.weight ?? 400,
        fill: row.fill ?? INDIGO,
      }),
    );
  });
  return { svg: o.join(''), h, lh, pad };
}

function traceScene({ t, W, H, shape, story }) {
  const T = twos(t);
  const rows = [
    { s: story.header, weight: 600 },
    { s: '…', fill: INDIGO_TINT },
    ...story.block.map((s) => ({ s })),
  ];
  const hot = rows.length - 2; // the getSummary line
  const maxChars = Math.max(...rows.map((r) => r.s.length));
  const w = shape === 'wide' ? 1720 : 1000;
  const fs = Math.min(40, (w - 88) / (maxChars * MONO_W));
  const lit = t > 2.9;
  if (lit) rows[hot] = { ...rows[hot], weight: 600, bg: PINK_TINT, bar: PINK };
  const p = panel(w, 'run_action → trace', rows, fs, (i) => 0.15 + i * 0.24, t);
  const o = [paperBackground(W, H)];
  const px = (W - w) / 2;
  const py = shape === 'wide' ? 50 : shape === 'tall' ? 150 : 40;
  o.push(`<g transform="translate(${px} ${py})">${p.svg}</g>`);
  // call-out: the one line, big
  const q = pop(prog(t, 3.2, 3.55));
  if (q > 0) {
    const line = story.block[7].trim();
    const cw = shape === 'wide' ? 1500 : 980;
    const cfs = Math.min(60, (cw - 80) / (line.length * MONO_W));
    const ch = cfs * 2.2;
    const cx = W / 2;
    const cy = shape === 'wide' ? py + p.h + 40 + ch / 2 : py + p.h + 70 + ch / 2;
    const split = line.indexOf('not run');
    const ranPart = line.slice(0, split).trimEnd();
    const notPart = line.slice(split);
    const x0 = cx - cw / 2 + 40;
    const [sx, sy] = shake(t, t < 3.5 ? 10 : 0);
    o.push(
      `<g transform="translate(${sx} ${sy})"><g transform="translate(${cx} ${cy}) scale(${q}) rotate(-1.5) translate(${-cx} ${-cy})">`,
    );
    o.push(
      `<rect x="${cx - cw / 2 + 16}" y="${cy - ch / 2 + 16}" width="${cw}" height="${ch}" rx="18" fill="${INDIGO}"/>`,
    );
    o.push(
      `<rect x="${cx - cw / 2}" y="${cy - ch / 2}" width="${cw}" height="${ch}" rx="18" fill="${PAPER}" stroke="${INDIGO}" stroke-width="10"/>`,
    );
    const ranW = ranPart.length * cfs * MONO_W;
    o.push(
      `<rect x="${x0 - 8}" y="${cy - cfs * 0.78}" width="${ranW + 16}" height="${cfs * 1.18}" fill="${PINK}"/>`,
    );
    o.push(text(x0, cy + cfs * 0.34, ranPart, { size: cfs, font: MONO, weight: 600, fill: INDIGO }));
    o.push(
      text(x0 + split * cfs * MONO_W, cy + cfs * 0.34, notPart, {
        size: cfs,
        font: MONO,
        weight: 600,
        fill: INDIGO,
      }),
    );
    o.push(
      `<path d="M${x0 + split * cfs * MONO_W} ${cy + cfs * 0.6}h${notPart.length * cfs * MONO_W}" stroke="${INDIGO}" stroke-width="7" stroke-dasharray="14 10"/>`,
    );
    o.push('</g></g>');
    if (shape !== 'wide') {
      const my = cy + ch / 2 + 60;
      const room = H - my - 40;
      if (room > 200) {
        const s = Math.min(room / 420, 0.9);
        o.push(
          at(
            W / 2 - 168 * s,
            my + 30 * s,
            s,
            mascot({ eyes: blink(T, 2.4) ? 'closed' : 'open', mouth: 'smile', look: [0, -6] }),
          ),
        );
      }
    }
  }
  return o.join('');
}

function foundScene({ t, W, H, shape, story }) {
  const T = twos(t);
  const maxChars = shape === 'wide' ? 46 : 38;
  const rows = story.code.map(({ n, l }) => {
    const s = l.length > maxChars ? `${l.slice(0, maxChars - 1)}…` : l;
    return { s: `${String(n).padStart(2)}  ${s}`, n };
  });
  const lit = t > 0.7;
  const ran = (n) => n === 14 || n === 15 || n === 28;
  for (const r of rows) {
    if (lit && ran(r.n)) Object.assign(r, { bg: PINK_TINT, bar: PINK, weight: 600 });
    else if (lit) r.fill = INDIGO;
  }
  const w = 1000;
  const fs = (w - 88) / ((maxChars + 4) * MONO_W);
  const p = panel(w, 'server/services/ledger.ts', rows, fs, () => 0.0, t + 1);
  // the block that never ran: 16-27, glowing in cel-style indigo rings, with the trace's own words
  let glow = '';
  if (t > 1.1) {
    const y0 = 86 + p.pad + 2 * p.lh - fs * 1.02;
    const hgt = 12 * p.lh;
    const pulse = Math.floor(T * 15) % 4 < 2 ? 1 : 0;
    // brackets just outside the panel edges, so the lit rows 15 and 28 stay uncovered
    for (const [x, dir] of [
      [-14, -1],
      [w + 14, 1],
    ]) {
      const gx = x + dir * pulse * 8;
      glow += `<path d="M${gx - dir * 0} ${y0 + 6}h${dir * 16}v${hgt - 12}h${-dir * 16}" fill="none" stroke="${INDIGO_TINT}" stroke-width="${12 + pulse * 6}" stroke-linejoin="round"/>`;
    }
    glow += `<rect x="6" y="${y0 + 3}" width="${w - 12}" height="${hgt - 6}" fill="none" stroke="${INDIGO}" stroke-width="6" stroke-dasharray="22 12"/>`;
    const tag = 'not run: 16-27';
    const tq = pop(prog(t, 1.1, 1.4));
    const tw = tag.length * 40 * MONO_W + 50;
    glow += `<g transform="translate(${w - tw - 30} ${y0 + 8 * p.lh + 4}) scale(${tq})"><rect width="${tw}" height="76" rx="14" fill="${INDIGO}"/>${text(25, 52, tag, { size: 40, font: MONO, weight: 600, fill: PAPER })}</g>`;
  }
  const codeSvg = `${p.svg}${glow}`;
  const L = {
    wide: { code: [800, 60, 1060, 960], agent: [40, 300, 740, 760], bub: [70, 70, 640, 260] },
    square: { code: [40, 30, 1000, 640], agent: [30, 640, 520, 430], bub: [540, 740, 500, 280] },
    tall: { code: [40, 120, 1000, 1000], agent: [40, 1180, 1000, 720], bub: [520, 1100, 520, 300] },
  }[shape];
  const showAgent = t > 1.6;
  const found = t > 2.3;
  const o = [paperBackground(W, H)];
  if (found) {
    const [ax, ay, aw, ah] = L.agent;
    o.push(
      `<g opacity="1">${speedLines(W, H, ax + aw / 2, ay + ah / 2, { seed: Math.floor(T * 15) + 31, color: INDIGO_TINT, inner: 0.25, n: 60 })}</g>`,
    );
  }
  o.push(place(1030, p.h + 40, L.code, codeSvg));
  if (showAgent) {
    const s = pop(prog(t, 1.6, 1.9));
    const [sx, sy] = shake(t, t > 2.3 && t < 2.55 ? 12 : 0);
    const face = agent({
      eyes: blink(T, 2.5, 0.7) ? 'closed' : 'lit',
      brows: 'sharp',
      mouth: talk(T, 2.3, 0.9) ?? 'grin',
      look: [-10, -4],
    });
    o.push(
      `<g transform="translate(${sx} ${sy})">${place(620, 640, L.agent, `<g transform="translate(310 ${360 - 60 * (1 - s)}) scale(${s})">${face}</g>`)}</g>`,
    );
  }
  if (found) {
    const q = pop(prog(t, 2.3, 2.55));
    o.push(
      place(520, 300, L.bub, bubble(40, 50, 440, 200, ['found it'], { kind: 'shout', size: 78, scale: q })),
    );
  }
  return o.join('');
}

function endCard({ t, W, H, shape, story }) {
  const T = twos(t);
  const o = [paperBackground(W, H)];
  const cx = W / 2;
  const wide = shape === 'wide';
  const logoW = wide ? 940 : 880;
  const ls = logoW / story.logo.w;
  const lq = pop(prog(t, 0.05, 0.4));
  const ly = wide ? 150 : shape === 'tall' ? 360 : 110;
  o.push(
    `<g transform="translate(${cx} ${ly + (story.logo.h * ls) / 2}) scale(${lq}) translate(${-logoW / 2} ${(-story.logo.h * ls) / 2}) scale(${ls})">${story.logo.inner}</g>`,
  );
  const head = wide ? ['See the exact lines one click ran.'] : ['See the exact lines', 'one click ran.'];
  const hs = wide ? 86 : shape === 'tall' ? 96 : 84;
  let y = ly + story.logo.h * ls + (wide ? 150 : 170);
  head.forEach((l, i) => {
    const q = pop(prog(t, 0.45 + i * 0.15, 0.75 + i * 0.15));
    if (q > 0)
      o.push(
        `<g transform="translate(${cx} ${y}) scale(${q})">${text(0, 0, l, { size: hs, anchor: 'middle' })}</g>`,
      );
    y += hs * 1.2;
  });
  const url = 'github.com/Unknown-333/Lightpath';
  const us = wide ? 52 : 48;
  const uq = prog(t, 1.1, 1.3);
  y += wide ? 30 : 50;
  if (uq > 0)
    o.push(
      text(cx, y, url.slice(0, Math.ceil(uq * url.length)), {
        size: us,
        font: MONO,
        weight: 600,
        anchor: 'middle',
      }),
    );
  const tag = 'free · local · MIT';
  const ts = wide ? 48 : 50;
  const tw = tag.length * ts * 0.56 + 80;
  const tq = pop(prog(t, 1.5, 1.8));
  y += wide ? 70 : 90;
  if (tq > 0) {
    o.push(`<g transform="translate(${cx} ${y + 45}) scale(${tq}) translate(${-tw / 2} -45)">`);
    o.push(
      `<rect x="12" y="12" width="${tw}" height="90" rx="45" fill="${INDIGO_TINT}"/><rect width="${tw}" height="90" rx="45" fill="${INDIGO}"/>`,
    );
    o.push(text(tw / 2, 62, tag, { size: ts, fill: PAPER, anchor: 'middle' }));
    o.push('</g>');
  }
  // the mascot, happy, bouncing on twos
  const mq = pop(prog(t, 0.8, 1.15));
  if (mq > 0) {
    const bounce = Math.abs(Math.sin(T * 5)) * 18;
    const s = wide ? 0.62 : shape === 'tall' ? 0.8 : 0.42;
    const mx = wide ? W - 330 : shape === 'tall' ? cx - 168 * s : W - 210;
    const my = wide ? H - 330 : shape === 'tall' ? H - 470 : H - 210;
    o.push(at(mx, my - bounce, s * mq, mascot({ eyes: blink(T, 2.2) ? 'closed' : 'happy', mouth: 'open' })));
  }
  return o.join('');
}

export const SCENES = [
  { name: 'title', dur: 2.4, draw: title },
  { name: 'user', dur: 4.2, draw: user },
  { name: 'agent', dur: 5.2, draw: agentScene },
  { name: 'lightpath', dur: 5.8, draw: lightpathScene },
  { name: 'trace', dur: 5.6, draw: traceScene },
  { name: 'found', dur: 5.0, draw: foundScene },
  { name: 'end', dur: 5.0, draw: endCard },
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

export { esc };
