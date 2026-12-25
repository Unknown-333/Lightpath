// "Under the page": a drawn invoices dashboard is the surface (what Playwright gives an agent).
// A lens opens on the Outstanding card. Inside it the page is gone, except that card, and the
// code under it shows lit where it ran and dark where it did not. Every frame is a function of
// time, so any frame renders alone.
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { layout } from './layout.js';
import {
  AMBER,
  AMBER_SOFT,
  BRAND_SOFT,
  clamp,
  GLIDE,
  GREEN,
  GREEN_SOFT,
  INDIGO,
  INDIGO_TINT,
  keys,
  LAND,
  LINE,
  lerp,
  MONO,
  MUTED,
  PAPER,
  PINK,
  PINK_TINT,
  PLUM,
  RED,
  RED_SOFT,
  ramp,
  SANS,
} from './look.js';
import story from './story.json';
import { T } from './timeline.js';

// IBM Plex (SIL OFL), loaded before frame 0 so text measures right.
const FONTS = [
  ['Plex Sans', 400, 'ibm-plex-sans-latin-400-normal.woff2'],
  ['Plex Sans', 600, 'ibm-plex-sans-latin-600-normal.woff2'],
  ['Plex Mono', 400, 'ibm-plex-mono-latin-400-normal.woff2'],
  ['Plex Mono', 600, 'ibm-plex-mono-latin-600-normal.woff2'],
];
if (typeof document !== 'undefined' && !document.getElementById('lp-fonts')) {
  const handle = delayRender('fonts');
  const style = document.createElement('style');
  style.id = 'lp-fonts';
  style.textContent = FONTS.map(
    ([fam, w, file]) =>
      `@font-face{font-family:'${fam}';font-weight:${w};src:url(${staticFile(`fonts/${file}`)}) format('woff2')}`,
  ).join('');
  document.head.appendChild(style);
  Promise.all(FONTS.map(([fam, w]) => document.fonts.load(`${w} 40px '${fam}'`))).then(() =>
    continueRender(handle),
  );
}

let ctx = null;
/** Width of a string in Plex Sans 600 (the fonts are loaded before frame 0). */
function measure(str, fs) {
  if (!str) return 0;
  if (!ctx) ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `600 ${fs}px 'Plex Sans'`;
  return ctx.measureText(str).width;
}

const STAGE = '#f3eae0'; // the table the window sits on, a shade under the app's paper
const SURFACE = '#fffdf9'; // cards and the table panel, lifted off the paper

function hex(c) {
  if (c.startsWith('rgb(')) return c.slice(4, -1).split(',').map(Number);
  return [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
}
/** Mix two colours. */
function mix(a, b, p) {
  const [x, y] = [hex(a), hex(b)];
  return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], clamp(p)))).join(',')})`;
}

function Txt({ x, y, fs, fill, weight = 400, text, font = SANS, anchor = 'start', opacity = 1, spacing }) {
  return (
    <text
      x={x}
      y={y}
      fontFamily={font}
      fontWeight={weight}
      fontSize={fs}
      fill={fill}
      textAnchor={anchor}
      opacity={opacity}
      letterSpacing={spacing}
      xmlSpace="preserve"
    >
      {text}
    </text>
  );
}

/** A figure that rolls character by character from one value to another. */
function Roll({ x, y, from, to, p, fs, fill, spacing = 0 }) {
  const at = (s, i) => x + measure(s.slice(0, i), fs) + i * spacing;
  if (from === to || p <= 0)
    return <Txt x={x} y={y} fs={fs} fill={fill} weight={600} spacing={spacing} text={p >= 1 ? to : from} />;
  if (from.length !== to.length) {
    const e = LAND(clamp(p / 0.7));
    return (
      <g>
        <Txt
          x={x}
          y={y - e * fs * 0.9}
          fs={fs}
          fill={fill}
          weight={600}
          spacing={spacing}
          text={from}
          opacity={1 - e}
        />
        <Txt
          x={x}
          y={y + (1 - e) * fs * 0.9}
          fs={fs}
          fill={fill}
          weight={600}
          spacing={spacing}
          text={to}
          opacity={e}
        />
      </g>
    );
  }
  const chars = [];
  for (let i = 0; i < from.length; i++) {
    const a = from[i];
    const b = to[i];
    const e = LAND(clamp((p - i * 0.035) / 0.6));
    const xi = lerp(at(from, i), at(to, i), e);
    if (a === b) chars.push(<Txt key={`c${i}`} x={xi} y={y} fs={fs} fill={fill} weight={600} text={a} />);
    else
      chars.push(
        <g key={`c${i}`}>
          <Txt x={xi} y={y - e * fs * 0.9} fs={fs} fill={fill} weight={600} text={a} opacity={1 - e} />
          <Txt x={xi} y={y + (1 - e) * fs * 0.9} fs={fs} fill={fill} weight={600} text={b} opacity={e} />
        </g>,
      );
  }
  return <g>{chars}</g>;
}

/** A lifted surface: soft two-layer shadow, no border. */
function Surface({ x, y, w, h, r, fill = SURFACE, depth = 1 }) {
  return (
    <g>
      <rect
        x={x}
        y={y + 14 * depth}
        width={w}
        height={h}
        rx={r}
        fill={INDIGO}
        opacity={0.07}
        filter="url(#shadowWide)"
      />
      <rect
        x={x}
        y={y + 1.5}
        width={w}
        height={h}
        rx={r}
        fill={INDIGO}
        opacity={0.06}
        filter="url(#shadowTight)"
      />
      <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} />
    </g>
  );
}

const PILL = {
  overdue: ['Overdue', RED_SOFT, RED],
  open: ['Open', BRAND_SOFT, INDIGO],
  paid: ['Paid', GREEN_SOFT, GREEN],
  draft: ['Draft', AMBER_SOFT, AMBER],
};

function Pill({ x, y, w, h, status, fs, opacity = 1 }) {
  const [label, bg, fg] = PILL[status];
  return (
    <g opacity={opacity}>
      <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={bg} />
      <Txt
        x={x + w / 2}
        y={y + h / 2 + fs * 0.36}
        fs={fs}
        fill={fg}
        weight={600}
        anchor="middle"
        text={label}
      />
    </g>
  );
}

// ---------- the cards: drawn on the page, and the Outstanding card again over the code ----------

/** 0..1: how far the cards have moved to the after-fix totals (the second click). */
const rollAt = (t) => ramp(t, T.roll[0], T.roll[1], (q) => q);

/** The pink outline on the card that did not change, from the first click until the second. */
const stuckAt = (t) =>
  ramp(t, T.flip1 + 0.35, T.flip1 + 0.95) * (1 - ramp(t, T.roll[0] - 0.2, T.roll[0] + 0.3));

function cardBoxes(L) {
  if (L.stacked) return L.cards;
  return [0, 1, 2].map((i) => ({ x: L.cardX(i), y: L.card.y, w: L.card.w, h: L.card.h, fig: L.card.fig }));
}

function Card({ L, t, i }) {
  const s = story.summary;
  const a = story.after;
  const spec = [
    ['Outstanding', s.outstanding, a.text, INDIGO, s.openHint, a.openHint],
    ['Overdue', s.overdue, a.overdue, RED, 'Past the due date', null],
    ['Paid', s.paid, a.paid, GREEN, 'Last 30 days', null],
  ][i];
  const [name, value, next, color, hint, nextHint] = spec;
  const b = cardBoxes(L)[i];
  const { card } = L;
  const p = clamp(rollAt(t) * 1.15 - i * 0.08);
  const stuck = i === 0 ? stuckAt(t) : 0;
  const r = L.ui.cardR;
  const figY = b.y + b.h * 0.62;
  return (
    <g>
      <Surface x={b.x} y={b.y} w={b.w} h={b.h} r={r} />
      {stuck > 0 ? (
        <rect
          x={b.x - 1.5}
          y={b.y - 1.5}
          width={b.w + 3}
          height={b.h + 3}
          rx={r + 1.5}
          fill="none"
          stroke={PINK}
          strokeWidth={3}
          opacity={stuck}
        />
      ) : null}
      <Txt
        x={b.x + card.padX}
        y={b.y + b.h * 0.27}
        fs={card.label}
        fill={MUTED}
        weight={600}
        spacing={1.4}
        text={name.toUpperCase()}
      />
      <Roll
        x={b.x + card.padX}
        y={figY}
        from={value}
        to={next}
        p={p}
        fs={b.fig}
        fill={color}
        spacing={-b.fig * 0.02}
      />
      {nextHint ? (
        <g>
          <Txt
            x={b.x + card.padX}
            y={b.y + b.h * 0.84}
            fs={card.hint}
            fill={MUTED}
            opacity={1 - p}
            text={hint}
          />
          <Txt
            x={b.x + card.padX}
            y={b.y + b.h * 0.84}
            fs={card.hint}
            fill={MUTED}
            opacity={p}
            text={nextHint}
          />
        </g>
      ) : (
        <Txt x={b.x + card.padX} y={b.y + b.h * 0.84} fs={card.hint} fill={MUTED} text={hint} />
      )}
    </g>
  );
}

// ---------- the page: Harbor (examples/invoices), redrawn as a premium dashboard ----------

function Page({ L, t }) {
  const { win, panel, cols, btn } = L;
  const tall = L.stacked;
  const rows = story.invoices.slice(0, 3); // Kestrel Labs, Oakline Coffee, Mira Health
  // Kestrel Labs: Overdue -> Paid on the first click; open again after the restart with the fix;
  // Paid again on the second click
  const paidP = t < T.rowReset ? ramp(t, T.flip1, T.flip1 + 0.4) : ramp(t, T.flip2, T.flip2 + 0.4);
  const press = (t0) => {
    const k = t - t0;
    return k < 0 || k > 0.32 ? 0 : Math.sin((k / 0.32) * Math.PI);
  };
  const pr = Math.max(press(T.click1), press(T.click2));
  const headFs = L.ui.headFs;
  return (
    <g>
      <rect x={-4000} y={-4000} width={9000} height={9000} fill={STAGE} />
      <rect
        x={win.x}
        y={win.y + 40}
        width={win.w}
        height={win.h}
        rx={win.r}
        fill={INDIGO}
        opacity={0.1}
        filter="url(#shadowDeep)"
      />
      <rect
        x={win.x}
        y={win.y + 2}
        width={win.w}
        height={win.h}
        rx={win.r}
        fill={INDIGO}
        opacity={0.06}
        filter="url(#shadowTight)"
      />
      <clipPath id="win">
        <rect x={win.x} y={win.y} width={win.w} height={win.h} rx={win.r} />
      </clipPath>
      <g clipPath="url(#win)">
        <rect x={win.x} y={win.y} width={win.w} height={win.h} fill={PAPER} />
        <rect x={win.x} y={win.y} width={win.w} height={win.bar} fill={SURFACE} />
        <line
          x1={win.x}
          x2={win.x + win.w}
          y1={win.y + win.bar}
          y2={win.y + win.bar}
          stroke={LINE}
          strokeWidth={1}
        />
        {[0, 1, 2].map((i) => (
          <circle
            key={`dot${i}`}
            cx={win.x + 28 + i * 22}
            cy={win.y + win.bar / 2}
            r={6}
            fill={INDIGO_TINT}
            opacity={0.4}
          />
        ))}
        <Txt
          x={win.x + win.w / 2}
          y={win.y + win.bar / 2 + 5}
          fs={L.ui.urlFs}
          fill={MUTED}
          font={MONO}
          anchor="middle"
          text="localhost:5174"
        />
        {L.side > 0 ? <Sidebar L={L} /> : null}
        <Txt
          x={L.cx0}
          y={L.title.y}
          fs={L.title.fs}
          fill={INDIGO}
          weight={600}
          spacing={-L.title.fs * 0.025}
          text="Invoices"
        />
        <Txt x={L.cx0} y={L.title.y + L.title.sub * 1.9} fs={L.title.sub} fill={MUTED} text="November 2026" />
        <Card L={L} t={t} i={0} />
        <Card L={L} t={t} i={1} />
        <Card L={L} t={t} i={2} />
        <Surface x={L.cx0} y={panel.y} w={L.cx1 - L.cx0} h={panel.h} r={L.ui.cardR} />
        {(tall
          ? [
              ['CLIENT', cols.avatar - cols.avatarR, 'start'],
              ['STATUS', cols.pill, 'start'],
            ]
          : [
              ['CLIENT', cols.avatar - cols.avatarR, 'start'],
              ['INVOICE', cols.invoice, 'start'],
              ['DUE', cols.due, 'start'],
              ['AMOUNT', cols.amount, 'end'],
              ['STATUS', cols.pill, 'start'],
            ]
        ).map(([n, x, a]) => (
          <Txt
            key={n}
            x={x}
            y={panel.headY}
            fs={headFs}
            fill={MUTED}
            weight={600}
            spacing={1.2}
            anchor={a}
            text={n}
          />
        ))}
        {rows.map((r, i) => {
          const y = L.rowY(i);
          const mid = y + panel.rowH / 2;
          const kestrel = i === 0;
          const p = kestrel ? paidP : 0;
          const pillY = mid - cols.pillH / 2;
          const bx = L.cx1 - L.btnPad - L.button.w;
          const by = y + (panel.rowH - L.button.h) / 2;
          return (
            <g key={r.id}>
              <line x1={L.cx0 + 24} x2={L.cx1 - 24} y1={y} y2={y} stroke={LINE} strokeWidth={1} />
              <circle
                cx={cols.avatar}
                cy={mid}
                r={cols.avatarR}
                fill={i === 1 ? PINK_TINT : INDIGO_TINT}
                opacity={0.85}
              />
              <Txt
                x={cols.avatar}
                y={mid + cols.avatarR * 0.34}
                fs={cols.avatarR * 0.78}
                fill={PLUM}
                weight={600}
                anchor="middle"
                text={r.initials}
              />
              <Txt
                x={cols.name}
                y={mid - L.ui.nameDy}
                fs={cols.nameFs}
                fill={INDIGO}
                weight={600}
                spacing={-0.2}
                text={r.client}
              />
              <Txt
                x={cols.name}
                y={mid + cols.contactFs + L.ui.contactDy}
                fs={cols.contactFs}
                fill={MUTED}
                text={tall ? `${r.id}  ·  ${r.amount}` : r.contact}
              />
              {tall ? null : (
                <g>
                  <Txt x={cols.invoice} y={mid + 5} fs={15} fill={MUTED} font={MONO} text={r.id} />
                  <Txt
                    x={cols.due}
                    y={mid + 6}
                    fs={16}
                    fill={r.status === 'overdue' && p < 0.5 ? RED : INDIGO}
                    text={r.due}
                  />
                  <Txt
                    x={cols.amount}
                    y={mid + 6}
                    fs={cols.amountFs}
                    fill={INDIGO}
                    weight={600}
                    anchor="end"
                    text={r.amount}
                  />
                </g>
              )}
              {kestrel ? (
                <g>
                  <Pill
                    x={cols.pill}
                    y={pillY}
                    w={cols.pillW}
                    h={cols.pillH}
                    status="overdue"
                    fs={cols.pillFs}
                    opacity={1 - p}
                  />
                  <Pill
                    x={cols.pill}
                    y={pillY}
                    w={cols.pillW}
                    h={cols.pillH}
                    status="paid"
                    fs={cols.pillFs}
                    opacity={p}
                  />
                  <g
                    opacity={1 - p}
                    transform={`translate(${btn.x + btn.w / 2} ${btn.y + btn.h / 2}) scale(${1 - 0.04 * pr}) translate(${-btn.x - btn.w / 2} ${-btn.y - btn.h / 2})`}
                  >
                    <rect
                      x={btn.x}
                      y={btn.y}
                      width={btn.w}
                      height={btn.h}
                      rx={btn.h / 2}
                      fill={mix(INDIGO, PLUM, pr)}
                    />
                    <Txt
                      x={btn.x + btn.w / 2}
                      y={btn.y + btn.h / 2 + L.button.fs * 0.36}
                      fs={L.button.fs}
                      fill={PAPER}
                      weight={600}
                      anchor="middle"
                      text="Mark as paid"
                    />
                  </g>
                  <Txt
                    x={L.cx1 - L.btnPad}
                    y={mid + 6}
                    fs={L.ui.paidFs}
                    fill={MUTED}
                    anchor="end"
                    opacity={p}
                    text={story.paidToday}
                  />
                </g>
              ) : (
                <g>
                  <Pill
                    x={cols.pill}
                    y={pillY}
                    w={cols.pillW}
                    h={cols.pillH}
                    status={r.status}
                    fs={cols.pillFs}
                  />
                  <rect
                    x={bx}
                    y={by}
                    width={L.button.w}
                    height={L.button.h}
                    rx={L.button.h / 2}
                    fill="none"
                    stroke={INDIGO_TINT}
                    strokeWidth={1.5}
                  />
                  <Txt
                    x={bx + L.button.w / 2}
                    y={by + L.button.h / 2 + L.button.fs * 0.36}
                    fs={L.button.fs}
                    fill={INDIGO}
                    weight={600}
                    anchor="middle"
                    text="Mark as paid"
                  />
                </g>
              )}
            </g>
          );
        })}
      </g>
    </g>
  );
}

function Sidebar({ L }) {
  const { win } = L;
  const top = win.y + win.bar;
  return (
    <g>
      <rect x={win.x} y={top} width={L.side} height={win.h} fill={INDIGO} />
      <rect x={win.x + 30} y={top + 34} width={36} height={36} rx={10} fill={PINK} />
      <Txt x={win.x + 48} y={top + 58} fs={18} fill={PLUM} weight={600} anchor="middle" text="H" />
      <Txt x={win.x + 80} y={top + 59} fs={20} fill={PAPER} weight={600} spacing={-0.3} text="Harbor" />
      {['Overview', 'Invoices', 'Clients', 'Reports'].map((n, i) => {
        const y = top + 128 + i * 50;
        const on = n === 'Invoices';
        return (
          <g key={n}>
            {on ? (
              <rect
                x={win.x + 18}
                y={y - 28}
                width={L.side - 36}
                height={42}
                rx={12}
                fill={PINK}
                opacity={0.16}
              />
            ) : null}
            <Txt
              x={win.x + 36}
              y={y}
              fs={16}
              fill={on ? PAPER : INDIGO_TINT}
              weight={on ? 600 : 400}
              text={n}
            />
          </g>
        );
      })}
      {/* the workspace, as App.tsx names it */}
      <circle cx={win.x + 48} cy={win.y + win.h - 52} r={18} fill={PLUM} />
      <Txt
        x={win.x + 48}
        y={win.y + win.h - 47}
        fs={13}
        fill={PINK_TINT}
        weight={600}
        anchor="middle"
        text="JL"
      />
      <Txt x={win.x + 76} y={win.y + win.h - 56} fs={15} fill={PAPER} weight={600} text="Jo Lindqvist" />
      <Txt x={win.x + 76} y={win.y + win.h - 36} fs={13} fill={INDIGO_TINT} text="Studio North" />
    </g>
  );
}

// ---------- under the page: getSummary and markPaid, lit where they ran ----------

function lineState(n, t) {
  // first trace (1-run_action.txt): getSummary 14-28 x1 not run: 16-27
  const off = 1 - ramp(t, T.traceOff[0], T.traceOff[1], GLIDE);
  let lit = 0;
  let dark = 0;
  if (n >= 14 && n <= 28) {
    if (n === 14) lit = ramp(t, T.lit14, T.lit14 + 0.5);
    else if (n === 15) lit = ramp(t, T.lit15, T.lit15 + 0.5);
    else if (n === 28) lit = ramp(t, T.lit28, T.lit28 + 0.5);
    else dark = ramp(t, T.dark[0], T.dark[1], GLIDE);
    lit *= off;
    dark *= off;
    // second trace (2-compare.txt): getSummary 14-28 x1, every line, top to bottom
    const span = T.relight[1] - T.relight[0];
    const at = T.relight[0] + ((n - 14) / 14) * (span - 0.35);
    lit = Math.max(lit, ramp(t, at, at + 0.45));
  } else {
    dark = 0.7 * ramp(t, T.dark[0], T.dark[1], GLIDE) * off;
  }
  return { lit, dark };
}

/** One code line, drawn as its soft-wrapped rows (a row's place in the line is its identity). */
function CodeRows({ x, y, rows, fs, lh, fill, opacity }) {
  return rows.map((r, k) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: rows never reorder; the row number is the key
    <Txt key={`r${k}`} x={x} y={y + k * lh} fs={fs} fill={fill} font={MONO} opacity={opacity} text={r} />
  ));
}

function Code({ L, t, codeVis }) {
  const { code } = L;
  const shift = ramp(t, T.shift[0], T.shift[1], GLIDE) * L.fixRows.length * code.lh;
  const typed = ramp(t, T.type[0], T.type[1], (q) => q);
  const fix = story.code.fix;
  const nChars = Math.round(fix.length * typed);
  const bandX = code.numRight - L.ui.bandOff;
  const bandW = 6000;
  const top = (y) => y - code.fs * 0.98;
  const out = [];
  for (const { n } of L.shown) {
    const moved = n >= story.code.fixAt;
    const { y: y0, rows } = L.pos[n];
    const y = y0 + (moved ? shift : 0);
    const shown = moved && shift > 0 ? n + 1 : n;
    const { lit, dark } = lineState(n, t);
    const ink = mix(mix(PAPER, INDIGO_TINT, 0.2), PAPER, lit);
    const op = lerp(lerp(0.8, 0.24, dark), 1, lit);
    const h = rows.length * code.lh;
    out.push(
      <g key={`l${n}`}>
        {lit > 0 ? (
          <g>
            <rect
              x={bandX}
              y={top(y)}
              width={bandW}
              height={h}
              fill={PINK}
              opacity={0.2 * lit}
              filter="url(#glow)"
            />
            <rect x={bandX} y={top(y)} width={bandW} height={h} fill={PINK} opacity={0.15 * lit} />
            <rect x={bandX} y={top(y)} width={5} height={h} fill={PINK} opacity={lit} />
          </g>
        ) : null}
        <Txt
          x={code.numRight}
          y={y}
          fs={code.fs}
          fill={lit > 0.5 ? PINK_TINT : INDIGO_TINT}
          font={MONO}
          anchor="end"
          opacity={lerp(lerp(0.6, 0.28, dark), 1, lit)}
          text={String(shown)}
        />
        <CodeRows x={code.x} y={y} rows={rows} fs={code.fs} lh={code.lh} fill={ink} opacity={op} />
      </g>,
    );
  }
  // the fix, typed into line 45 (the demo's one-line fix), soft-wrapped like any other line
  if (typed > 0) {
    const y = L.lineY(story.code.fixAt);
    const caret = 1 - ramp(t, T.type[1] + 0.3, T.type[1] + 0.7);
    // reveal the wrapped rows in typing order: row k shows the typed part of its own slice
    let start = 0;
    const rows = L.fixRows.map((r, k) => {
      const content = k === 0 ? r : r.trimStart();
      const pad = r.slice(0, r.length - content.length);
      const visible = clamp(nChars - start, 0, content.length);
      start += content.length + 1;
      return visible > 0 ? pad + content.slice(0, visible) : '';
    });
    const lastRow = Math.max(
      0,
      rows.findLastIndex((r) => r.length > 0),
    );
    out.push(
      <g key="fix">
        <rect
          x={bandX}
          y={top(y)}
          width={bandW}
          height={L.fixRows.length * code.lh}
          fill={INDIGO_TINT}
          opacity={0.14}
        />
        <Txt
          x={code.numRight}
          y={y}
          fs={code.fs}
          fill={PINK_TINT}
          font={MONO}
          anchor="end"
          text={String(story.code.fixAt)}
        />
        <CodeRows x={code.x} y={y} rows={rows} fs={code.fs} lh={code.lh} fill={PAPER} opacity={1} />
        <rect
          x={L.charX(rows[lastRow].length) + 2}
          y={y + lastRow * code.lh - code.fs * 0.82}
          width={3}
          height={code.fs * 1.05}
          fill={PINK}
          opacity={caret}
        />
      </g>,
    );
  }
  // the skip: the light leaves 15 and lands on 28
  const skipP = ramp(t, T.skip[0], T.skip[1], GLIDE) * (1 - ramp(t, T.traceOff[0], T.traceOff[1]));
  const gx = bandX + L.ui.arcX;
  const y15 = L.lineY(15) - code.fs * 0.35;
  const y28 = L.lineY(28) - code.fs * 0.35;
  const bulge = L.ui.bulge;
  const d = `M ${gx + 6} ${y15} C ${gx - bulge} ${y15 + 40}, ${gx - bulge} ${y28 - 40}, ${gx + 6} ${y28}`;
  const len = (y28 - y15) * 1.15;
  return (
    <g>
      {/* under the lens the page is gone: flat plum ink, nothing shows through */}
      <rect x={-4000} y={-4000} width={9000} height={9000} fill={PLUM} />
      {/* the code shows only once the lens is wide, so its edge never slices through a line */}
      <g opacity={codeVis}>{out}</g>
      {skipP > 0 ? (
        <path
          d={d}
          fill="none"
          stroke={PINK}
          strokeWidth={7}
          strokeLinecap="round"
          strokeDasharray={`${len * skipP} ${len}`}
          opacity={0.95}
        />
      ) : null}
      {/* the one part of the page that stays: the card with the number, in its own place above the code */}
      <Card L={L} t={t} i={0} />
    </g>
  );
}

/** One line of the agent's tool output, on its own flat paper chip, set straight. */
function Chip({ x, y, fs, text, q }) {
  if (q <= 0) return null;
  const w = text.length * fs * 0.6 + fs * 1.3;
  const h = fs * 1.75;
  return (
    <g opacity={q} transform={`translate(${(1 - q) * -10} 0)`}>
      <rect x={x} y={y - h * 0.68} width={w} height={h} rx={10} fill={PAPER} />
      <rect x={x} y={y - h * 0.68} width={6} height={h} rx={3} fill={PINK} />
      <Txt x={x + fs * 0.75} y={y} fs={fs} fill={INDIGO} font={MONO} weight={600} text={text} />
    </g>
  );
}

/** The trace's own lines for the block, on the short lines 24-25, never over long code. */
function Labels({ L, t }) {
  const l1 = ramp(t, T.label1, T.label1 + 0.8) * (1 - ramp(t, T.traceOff[0], T.traceOff[1]));
  // it leaves with the lens: it belongs to the code layer, not the page
  const l2 = ramp(t, T.label2, T.label2 + 0.8) * (1 - ramp(t, T.lensClose[0] - 0.1, T.lensClose[0] + 0.4));
  const nr = story.trace.two.nowRuns.replace(/^server\/services\/ledger\.ts /, '');
  const at = { x: L.charX(6), y: L.lineY(25) - L.ui.chipDy, fs: L.ui.chipFs };
  return (
    <g>
      <Chip {...at} q={l1} text={story.trace.one.getSummary} />
      <Chip {...at} q={l2} text={nr} />
    </g>
  );
}

// ---------- the camera and the lens ----------

function camera(L, t) {
  const c = L.ui.cam;
  const P = c.P;
  const H = [L.hero.x, L.hero.y, 1.0];
  const H2 = [L.hero.x, L.hero.y + c.H2dy, c.H2z];
  const F = [L.fixAt.x, L.fixAt.y, 1.0];
  const near = c.near;
  const card = c.card;
  const [x, y, z] = keys(t, [
    [0, P],
    [0.9, P],
    [2.9, near],
    [4.6, card],
    [T.lensWide[1], H],
    [T.traceOff[0], H2, (p) => p * p * (3 - 2 * p)],
    [T.toFix[1], F],
    [T.close1[0], F],
    [T.close1[1], P],
    [T.reopen[0], P],
    [T.reopen[1], H],
    [T.lensClose[0], H],
    [T.lensClose[1], near],
    [T.outro[0], card],
  ]);
  return { x, y, z };
}

// The lens opens just past the card, below the two lines of words (on 9:16 the card is full
// width, so the lens is just wide enough to hold all of it).
const lensSmall = (L) => L.ui.lensSmall;

function lensR(L, t) {
  const small = lensSmall(L);
  const full = 3200;
  return keys(t, [
    [T.lensOpen[0], 0],
    [T.lensOpen[1], small, LAND],
    [T.lensWide[0], small],
    [T.lensWide[1], full],
    [T.close1[0], full],
    [T.close1[1], 0],
    [T.reopen[0], 0],
    [T.reopen[1], full],
    [T.lensClose[0], full],
    [T.lensClose[1], 0],
  ]);
}

// ---------- the pointer ----------

function pointerAt(L, t) {
  const b = L.btn;
  const target = [b.x + b.w * 0.56, b.y + b.h * 0.62];
  const { start1, start2 } = L.ui.ptr;
  // after the press the pointer stays on the button it pressed, then fades
  const rest = [target[0] + 4, target[1] + 6];
  if (t < T.rowReset)
    return {
      xy: keys(t, [
        [0.05, start1],
        [T.click1 - 0.08, target],
        [T.click1 + 0.5, rest],
      ]),
      o: Math.min(ramp(t, 0, 0.25), 1 - ramp(t, 2.5, 2.9)),
      press: t - T.click1,
    };
  return {
    xy: keys(t, [
      [T.click2 - 0.9, start2],
      [T.click2 - 0.08, target],
      [T.click2 + 0.5, rest],
    ]),
    o: Math.min(ramp(t, T.click2 - 0.9, T.click2 - 0.6), 1 - ramp(t, T.reopen[0], T.reopen[0] + 0.3)),
    press: t - T.click2,
  };
}

function Pointer({ L, t, z }) {
  const { xy, o, press } = pointerAt(L, t);
  if (o <= 0) return null;
  const s = L.ui.ptr.scale / z;
  const k = press >= 0 && press < 0.3 ? 1 - 0.12 * Math.sin((press / 0.3) * Math.PI) : 1;
  return (
    <g opacity={o} transform={`translate(${xy[0]} ${xy[1]}) scale(${s * k})`}>
      <path
        d="M0 0 L0 26 L6.5 20 L11 30 L15 28.2 L10.6 18.6 L19 18.6 Z"
        fill={INDIGO}
        opacity={0.22}
        transform="translate(1.5 3)"
        filter="url(#ptrShadow)"
      />
      <path
        d="M0 0 L0 26 L6.5 20 L11 30 L15 28.2 L10.6 18.6 L19 18.6 Z"
        fill={PLUM}
        stroke={PAPER}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    </g>
  );
}

// ---------- words, on the frame ----------

function Words({ L, t }) {
  const { W } = L;
  const w = L.words;
  const out = 1 - ramp(t, T.wordsOut[0], T.wordsOut[1], GLIDE);
  const a = ramp(t, T.words1, T.words1 + 0.8) * out;
  const b = ramp(t, T.words2, T.words2 + 0.8) * out;
  if (a <= 0 && b <= 0) return null;
  return (
    <g>
      <g opacity={a} transform={`translate(0 ${(1 - a) * 12})`}>
        <Txt
          x={W / 2}
          y={w.y1}
          fs={w.fs}
          fill={INDIGO}
          weight={600}
          anchor="middle"
          spacing={-w.fs * 0.02}
          text="Playwright shows your agent the page."
        />
      </g>
      <g opacity={b} transform={`translate(0 ${(1 - b) * 12})`}>
        <text
          x={W / 2}
          y={w.y2}
          fontFamily={SANS}
          fontWeight={600}
          fontSize={w.fs}
          textAnchor="middle"
          letterSpacing={-w.fs * 0.02}
          fill={INDIGO}
        >
          Lightpath shows it <tspan fill={PINK}>the code that ran.</tspan>
        </text>
      </g>
    </g>
  );
}

// ---------- the end card ----------

// The Lightpath mark's centre line, in lockup units (brand/logo/svg/lightpath-lockup-horizontal-colour.svg,
// viewBox 0 0 519.463 98.669): the pink dot and stem, the bend, the bar, the square.
const MARK = {
  dot: [11.563, 11.563],
  pinkTo: 40.469,
  stem: 57.813,
  bend: [23.125, 69.375],
  barTo: 58.391,
  sq: [57.813, 57.813, 23.125],
  width: 11.563,
  right: 92, // the mark ends here; the wordmark starts after it
};
const LOCK_W = 519.463;

/** Where the light's head is on the mark's centre line, 0..1 along it, in lockup units. */
function markPoint(p) {
  const [dx, dy] = MARK.dot;
  const rr = MARK.bend[0] - dx;
  const straight = MARK.stem - dy;
  const arc = (Math.PI / 2) * rr;
  const bar = MARK.barTo - MARK.bend[0];
  let d = p * (straight + arc + bar);
  if (d <= straight) return [dx, dy + d];
  d -= straight;
  if (d <= arc) {
    const a = d / rr;
    return [MARK.bend[0] - rr * Math.cos(a), MARK.stem + rr * Math.sin(a)];
  }
  return [MARK.bend[0] + d - arc, MARK.bend[1]];
}

/**
 * The light draws the mark (the pink dot, the stem, then the indigo bend and bar, then the
 * square), the drawn strokes hand over to the real logo file, and the wordmark wipes in after it.
 */
function EndMark({ x, y, k, t }) {
  const [dx, dy] = MARK.dot;
  const pinkLen = MARK.pinkTo - dy;
  const rr = MARK.bend[0] - dx;
  const total = MARK.stem - dy + (Math.PI / 2) * rr + (MARK.barTo - MARK.bend[0]);
  const p = ramp(t, T.draw[0], T.draw[1], GLIDE);
  const len = p * total;
  const dotK = ramp(t, T.dot - 0.05, T.dot + 0.3);
  const sqK = ramp(t, T.draw[1] - 0.12, T.draw[1] + 0.3);
  const swap = ramp(t, T.draw[1], T.draw[1] + 0.25);
  const word = ramp(t, T.wordmark, T.wordmark + 0.9);
  const head = 1 - ramp(t, T.draw[1], T.draw[1] + 0.3);
  const [hx, hy] = markPoint(p);
  const pinkD = `M${dx} ${dy}L${dx} ${MARK.pinkTo + 0.6}`;
  const indigoD = `M${dx} ${MARK.pinkTo}L${dx} ${MARK.stem}A${rr} ${rr} 0 0 0 ${MARK.bend[0]} ${MARK.bend[1]}L${MARK.barTo} ${MARK.bend[1]}`;
  const sq = MARK.sq;
  const rest = total - pinkLen;
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <defs>
        <clipPath id="end-mark">
          <rect x={-10} y={-10} width={MARK.right + 10} height={120} />
        </clipPath>
        <clipPath id="end-word">
          <rect x={MARK.right} y={-10} width={(LOCK_W - MARK.right + 10) * word} height={120} />
        </clipPath>
      </defs>
      <g opacity={1 - swap}>
        <circle cx={dx} cy={dy} r={(MARK.width / 2) * dotK} fill={PINK} />
        <path
          d={pinkD}
          fill="none"
          stroke={PINK}
          strokeWidth={MARK.width}
          strokeDasharray={`${pinkLen + 0.6} 999`}
          strokeDashoffset={pinkLen + 0.6 - clamp(len, 0, pinkLen + 0.6)}
        />
        <path
          d={indigoD}
          fill="none"
          stroke={INDIGO}
          strokeWidth={MARK.width}
          strokeDasharray={`${rest} 999`}
          strokeDashoffset={rest - clamp(len - pinkLen, 0, rest)}
        />
        <rect
          x={sq[0] + (sq[2] * (1 - sqK)) / 2}
          y={sq[1] + (sq[2] * (1 - sqK)) / 2}
          width={sq[2] * sqK}
          height={sq[2] * sqK}
          fill={INDIGO}
        />
      </g>
      <g
        clipPath="url(#end-mark)"
        opacity={swap}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: the brand's own logo file, read at build time
        dangerouslySetInnerHTML={{ __html: story.lockup.svg }}
      />
      <g
        clipPath="url(#end-word)"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: the brand's own logo file, read at build time
        dangerouslySetInnerHTML={{ __html: story.lockup.svg }}
      />
      {head > 0 && t >= T.dot ? (
        <g opacity={head}>
          <circle cx={hx} cy={hy} r={9} fill={PINK} opacity={0.35} filter="url(#headGlow)" />
          <circle cx={hx} cy={hy} r={3.2} fill={PAPER} stroke={PINK} strokeWidth={1.8} />
        </g>
      ) : null}
    </g>
  );
}

function End({ L, t }) {
  const { W, H } = L;
  const e = L.ui.end;
  const lw = e.lw;
  const k = lw / LOCK_W;
  const lh = (lw * story.lockup.h) / story.lockup.w;
  const cy = H / 2 - e.cyOff;
  const fsCmd = e.fsCmd;
  const cmdW = story.install.length * fsCmd * 0.6 + fsCmd * 1.6;
  const cmdH = fsCmd * 2.2;
  const cmdY = cy + e.cmdOff;
  const rise = (at) => {
    const q = ramp(t, at, at + 0.7);
    return { opacity: q, transform: `translate(0 ${(1 - q) * 18})` };
  };
  // the command's panel opens from its centre, then the text sets in a beat later
  const open = ramp(t, T.cmd, T.cmd + 0.45);
  const txt = ramp(t, T.cmd + 0.15, T.cmd + 0.75);
  return (
    <g>
      <EndMark x={W / 2 - lw / 2} y={cy - lh} k={k} t={t} />
      <g {...rise(T.tag)}>
        <Txt
          x={W / 2}
          y={cy + e.tagOff}
          fs={e.tagFs}
          fill={INDIGO}
          anchor="middle"
          text="No changes to your app."
        />
      </g>
      {open > 0 ? (
        <g>
          <rect
            x={W / 2 - (cmdW * (0.92 + 0.08 * open)) / 2}
            y={cmdY}
            width={cmdW * (0.92 + 0.08 * open)}
            height={cmdH}
            rx={14}
            fill={INDIGO}
            opacity={open}
          />
          <g opacity={txt} transform={`translate(0 ${(1 - txt) * 8})`}>
            <Txt
              x={W / 2}
              y={cmdY + cmdH / 2 + fsCmd * 0.36}
              fs={fsCmd}
              fill={PAPER}
              font={MONO}
              anchor="middle"
              text={story.install}
            />
          </g>
        </g>
      ) : null}
      <g {...rise(T.repo)}>
        <Txt
          x={W / 2}
          y={cmdY + cmdH + e.repoOff}
          fs={e.repoFs}
          fill={INDIGO}
          font={MONO}
          anchor="middle"
          text={story.repo}
        />
      </g>
    </g>
  );
}

// ---------- the film ----------

export function Film({ shape }) {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const L = { ...layout(shape), W, H };
  const cam = camera(L, t);
  const r = lensR(L, t);
  const out = ramp(t, T.outro[0], T.outro[1], GLIDE);
  const camT = `translate(${W / 2} ${H / 2}) scale(${cam.z}) translate(${-cam.x} ${-cam.y})`;
  const { x: lx, y: ly } = L.lens;
  const soft = Math.max(14, r * 0.04);
  return (
    <AbsoluteFill style={{ background: STAGE }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0 }}>
        <title>Lightpath promo v6, concept C</title>
        <defs>
          <filter id="shadowDeep" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={48} />
          </filter>
          <filter id="shadowWide" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation={18} />
          </filter>
          <filter id="shadowTight" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={2.5} />
          </filter>
          <filter id="ptrShadow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={1.6} />
          </filter>
          <filter id="glow" x="-10%" y="-100%" width="120%" height="300%">
            <feGaussianBlur stdDeviation={14} />
          </filter>
          <filter id="headGlow" x="-200%" y="-200%" width="500%" height="500%">
            <feGaussianBlur stdDeviation={6} />
          </filter>
          <filter id="rimGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={10} />
          </filter>
          <radialGradient id="lensFill" gradientUnits="userSpaceOnUse" cx={lx} cy={ly} r={Math.max(1, r)}>
            <stop offset={clamp(1 - soft / Math.max(1, r))} stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </radialGradient>
          <mask id="lens" maskUnits="userSpaceOnUse" x={-4000} y={-4000} width={9000} height={9000}>
            <circle cx={lx} cy={ly} r={Math.max(0, r)} fill="url(#lensFill)" />
          </mask>
        </defs>
        <g
          opacity={1 - out}
          transform={`translate(${W / 2} ${H / 2}) scale(${1 - 0.02 * out}) translate(${-W / 2} ${-H / 2})`}
        >
          <g transform={camT}>
            <Page L={L} t={t} />
            {r > 0.5 ? (
              <g mask="url(#lens)">
                <Code L={L} t={t} codeVis={clamp((r - lensSmall(L) * 1.15) / 600)} />
              </g>
            ) : null}
            {r > 0.5 && r < 2400 ? (
              <g>
                <circle
                  cx={lx}
                  cy={ly}
                  r={r}
                  fill="none"
                  stroke={PINK}
                  strokeWidth={10 / cam.z}
                  opacity={0.12}
                  filter="url(#rimGlow)"
                />
                <circle
                  cx={lx}
                  cy={ly}
                  r={r}
                  fill="none"
                  stroke={PINK}
                  strokeWidth={2.5 / cam.z}
                  opacity={0.95}
                />
              </g>
            ) : null}
            <Labels L={L} t={t} />
            <Pointer L={L} t={t} z={cam.z} />
          </g>
          <Words L={L} t={t} />
        </g>
        {t > T.end ? <End L={L} t={t} /> : null}
      </svg>
    </AbsoluteFill>
  );
}
