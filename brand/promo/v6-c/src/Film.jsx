// "Under the page": the drawn invoices dashboard is the surface (what Playwright gives an agent).
// A lens opens on the Outstanding card and shows the code under the stuck number, lit where it
// ran and dark where it did not (the code layer). Every frame is a function of time, so any frame
// renders alone.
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
  PANEL,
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

const STAGE = '#f4ebe1'; // the paper the window sits on, a shade under the app's own paper

function hex(c) {
  if (c.startsWith('rgb(')) return c.slice(4, -1).split(',').map(Number);
  return [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
}
/** Mix two hex colours. */
function mix(a, b, p) {
  const [x, y] = [hex(a), hex(b)];
  return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], clamp(p)))).join(',')})`;
}

// ---------- the camera and the lens ----------

function camera(L, t) {
  const tall = L.shape === 'tall';
  const ks = tall
    ? [
        [0, [540, 960, 1.0]],
        [3.4, [540, 945, 1.03]],
        [5.8, [500, 900, 1.06]],
        [8.0, [500, 730, 1.05]],
        [15.0, [480, 800, 1.12], (p) => p * p * (3 - 2 * p)],
        [16.6, [520, 2290, 1.1]],
        [17.9, [520, 2290, 1.1]],
        [19.0, [540, 960, 0.98]],
        [21.6, [530, 940, 1.01]],
        [23.0, [520, 930, 1.04]],
      ]
    : [
        [0, [960, 540, 1.0]],
        [3.4, [945, 532, 1.05]],
        [5.8, [900, 520, 1.1]],
        [8.0, [1100, 480, 1.2]],
        [15.0, [1080, 600, 1.32], (p) => p * p * (3 - 2 * p)],
        [16.6, [1092, 1660, 1.25]],
        [17.9, [1092, 1660, 1.25]],
        [19.0, [920, 560, 0.98]],
        [21.6, [905, 548, 1.02]],
        [23.0, [880, 530, 1.06]],
      ];
  const [x, y, z] = keys(t, ks);
  return { x, y, z };
}

function lensR(L, t) {
  const tall = L.shape === 'tall';
  const small = tall ? 250 : 270;
  const full = tall ? 3200 : 2800;
  const look = tall ? 640 : 520;
  return keys(t, [
    [T.lensOpen[0], 0],
    [T.lensOpen[1], small, LAND],
    [T.lensWide[0], small],
    [T.lensWide[1], full],
    [T.back[0], full],
    [T.back[1], look],
    [T.lensClose[0], look],
    [T.lensClose[1], 0],
  ]);
}

// ---------- the page: Harbor, examples/invoices, drawn ----------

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
      <text
        x={x + w / 2}
        y={y + h / 2 + fs * 0.36}
        textAnchor="middle"
        fontFamily={SANS}
        fontWeight={600}
        fontSize={fs}
        fill={fg}
      >
        {label}
      </text>
    </g>
  );
}

/** A figure that rolls character by character from one value to another. */
function Roll({ x, y, from, to, p, fs, fill }) {
  if (from === to) return <Txt x={x} y={y} fs={fs} fill={fill} weight={600} text={from} />;
  if (from.length !== to.length) {
    const e = LAND(clamp(p / 0.7));
    return (
      <g>
        <Txt x={x} y={y - e * fs * 0.9} fs={fs} fill={fill} weight={600} text={from} opacity={1 - e} />
        <Txt x={x} y={y + (1 - e) * fs * 0.9} fs={fs} fill={fill} weight={600} text={to} opacity={e} />
      </g>
    );
  }
  // each character sits where it sits in its own string, measured with the loaded font
  const chars = [];
  for (let i = 0; i < from.length; i++) {
    const a = from[i];
    const b = to[i];
    const xa = x + measure(from.slice(0, i), fs);
    const xb = x + measure(to.slice(0, i), fs);
    const e = LAND(clamp((p - i * 0.035) / 0.6));
    const xi = lerp(xa, xb, e);
    if (a === b) chars.push(<Txt key={i} x={xi} y={y} fs={fs} fill={fill} weight={600} text={a} />);
    else
      chars.push(
        <g key={i}>
          <Txt x={xi} y={y - e * fs * 0.9} fs={fs} fill={fill} weight={600} text={a} opacity={1 - e} />
          <Txt x={xi} y={y + (1 - e) * fs * 0.9} fs={fs} fill={fill} weight={600} text={b} opacity={e} />
        </g>,
      );
  }
  return <g>{chars}</g>;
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

function Page({ L, t }) {
  const { win, card, panel, cols, btn } = L;
  const inv = story.invoices;
  const s = story.summary;
  const tall = L.shape === 'tall';
  // Kestrel Labs: Overdue -> Paid on the first click; open again after the restart with the fix;
  // Paid again on the second click
  const paidP = t < T.rowReset ? ramp(t, T.flip1, T.flip1 + 0.4) : ramp(t, T.flip2, T.flip2 + 0.4);
  const press = (t0) => {
    const k = t - t0;
    return k < 0 || k > 0.32 ? 0 : Math.sin((k / 0.32) * Math.PI);
  };
  const pr = Math.max(press(T.click1), press(T.click2));
  const fig = story.after.text;
  const rollP = ramp(t, T.roll[0], T.roll[1], (q) => q);
  const toastP = Math.min(
    ramp(t, T.toastIn, T.toastIn + 0.4),
    1 - ramp(t, T.toastOut, T.toastOut + 0.4, GLIDE),
  );
  const toast2 = Math.min(
    ramp(t, T.flip2 + 0.2, T.flip2 + 0.6),
    1 - ramp(t, T.outro[0] - 0.4, T.outro[0], GLIDE),
  );
  const toastAll = Math.max(toastP, toast2);
  const labelFs = card.label;
  return (
    <g>
      <rect x={-4000} y={-4000} width={9000} height={9000} fill={STAGE} />
      {/* soft shadow, two layers: a wide ambient one and a tight contact one */}
      <rect
        x={win.x}
        y={win.y + 30}
        width={win.w}
        height={win.h}
        rx={win.r}
        fill={INDIGO}
        opacity={0.09}
        filter="url(#shadowWide)"
      />
      <rect
        x={win.x}
        y={win.y + 3}
        width={win.w}
        height={win.h}
        rx={win.r}
        fill={INDIGO}
        opacity={0.08}
        filter="url(#shadowTight)"
      />
      <clipPath id="win">
        <rect x={win.x} y={win.y} width={win.w} height={win.h} rx={win.r} />
      </clipPath>
      <g clipPath="url(#win)">
        <rect x={win.x} y={win.y} width={win.w} height={win.h} fill={PAPER} />
        {/* window bar */}
        <rect x={win.x} y={win.y} width={win.w} height={win.bar} fill={PANEL} />
        <line
          x1={win.x}
          x2={win.x + win.w}
          y1={win.y + win.bar}
          y2={win.y + win.bar}
          stroke={LINE}
          strokeWidth={1.5}
        />
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            cx={win.x + 26 + i * 22}
            cy={win.y + win.bar / 2}
            r={6}
            fill={INDIGO_TINT}
            opacity={0.45}
          />
        ))}
        <Txt
          x={win.x + win.w / 2}
          y={win.y + win.bar / 2 + 5}
          fs={tall ? 16 : 14}
          fill={MUTED}
          font={MONO}
          anchor="middle"
          text="localhost:5174"
        />
        {/* sidebar */}
        {L.side > 0 ? (
          <g>
            <rect x={win.x} y={win.y + win.bar} width={L.side} height={win.h} fill={INDIGO} />
            <rect x={win.x + 28} y={win.y + win.bar + 30} width={34} height={34} rx={9} fill={PINK} />
            <Txt
              x={win.x + 45}
              y={win.y + win.bar + 53}
              fs={18}
              fill={PLUM}
              weight={600}
              anchor="middle"
              text="H"
            />
            <Txt x={win.x + 76} y={win.y + win.bar + 54} fs={20} fill={PAPER} weight={600} text="Harbor" />
            {['Overview', 'Invoices', 'Clients', 'Reports'].map((n, i) => {
              const y = win.y + win.bar + 110 + i * 48;
              const on = n === 'Invoices';
              return (
                <g key={n}>
                  {on ? (
                    <rect
                      x={win.x + 16}
                      y={y - 28}
                      width={L.side - 32}
                      height={42}
                      rx={9}
                      fill={PINK}
                      opacity={0.18}
                    />
                  ) : null}
                  {on ? <rect x={win.x + 16} y={y - 28} width={3} height={42} fill={PINK} /> : null}
                  <Txt
                    x={win.x + 34}
                    y={y}
                    fs={16}
                    fill={on ? PAPER : INDIGO_TINT}
                    weight={on ? 600 : 400}
                    text={n}
                  />
                </g>
              );
            })}
          </g>
        ) : null}
        {/* head */}
        <Txt
          x={L.cx0}
          y={L.title.y}
          fs={L.title.fs}
          fill={INDIGO}
          weight={600}
          spacing={-0.6}
          text="Invoices"
        />
        <Txt x={L.cx0} y={L.title.y + L.title.sub * 2} fs={L.title.sub} fill={MUTED} text="November 2026" />
        {/* cards */}
        {[
          ['Outstanding', s.outstanding, fig, INDIGO, s.openHint, story.after.openHint],
          ['Overdue', s.overdue, story.after.overdue, RED, 'Past the due date', null],
          ['Paid', s.paid, story.after.paid, GREEN, 'Last 30 days', null],
        ].map(([name, value, next, color, hint, nextHint], i) => {
          const x = L.cardX(i);
          const p = clamp(rollP * 1.15 - i * 0.08);
          return (
            <g key={name}>
              <rect
                x={x}
                y={card.y}
                width={card.w}
                height={card.h}
                rx={16}
                fill={PANEL}
                stroke={LINE}
                strokeWidth={1.5}
              />
              <Txt
                x={x + card.padX}
                y={card.y + card.h * 0.27}
                fs={labelFs}
                fill={MUTED}
                weight={600}
                spacing={1.2}
                text={name.toUpperCase()}
              />
              <Roll
                x={x + card.padX}
                y={card.y + card.h * 0.64}
                from={value}
                to={next}
                p={p}
                fs={card.fig}
                fill={color}
              />
              {nextHint ? (
                <g>
                  <Txt
                    x={x + card.padX}
                    y={card.y + card.h * 0.86}
                    fs={card.hint}
                    fill={MUTED}
                    opacity={1 - p}
                    text={hint}
                  />
                  <Txt
                    x={x + card.padX}
                    y={card.y + card.h * 0.86}
                    fs={card.hint}
                    fill={MUTED}
                    opacity={p}
                    text={nextHint}
                  />
                </g>
              ) : (
                <Txt x={x + card.padX} y={card.y + card.h * 0.86} fs={card.hint} fill={MUTED} text={hint} />
              )}
            </g>
          );
        })}
        {/* the table */}
        <rect
          x={L.cx0}
          y={panel.y}
          width={L.cx1 - L.cx0}
          height={2000}
          rx={16}
          fill={PANEL}
          stroke={LINE}
          strokeWidth={1.5}
        />
        {['All', 'Open', 'Overdue', 'Paid', 'Draft'].map((n, i) => {
          const fs = tall ? 20 : 15;
          const w = n.length * fs * 0.56 + fs * 1.6;
          const x =
            L.cx0 +
            20 +
            [0, 1, 2, 3, 4]
              .slice(0, i)
              .reduce(
                (a, j) =>
                  a + (['All', 'Open', 'Overdue', 'Paid', 'Draft'][j].length * fs * 0.56 + fs * 1.6) + 8,
                0,
              );
          const y = panel.y + (tall ? 30 : 22);
          const on = i === 0;
          return (
            <g key={n}>
              {on ? <rect x={x} y={y} width={w} height={fs * 2.1} rx={fs * 1.05} fill={INDIGO} /> : null}
              <Txt
                x={x + w / 2}
                y={y + fs * 1.42}
                fs={fs}
                fill={on ? PAPER : MUTED}
                weight={600}
                anchor="middle"
                text={n}
              />
            </g>
          );
        })}
        {(() => {
          const fs = tall ? 15 : 12;
          const y = panel.rowsY - (tall ? 22 : 16);
          const h = [
            ['CLIENT', cols.avatar - cols.avatarR, 'start'],
            ...(cols.invoice ? [['INVOICE', cols.invoice, 'start']] : []),
            ...(cols.due ? [['DUE', cols.due, 'start']] : []),
            ['AMOUNT', cols.amount, 'end'],
            ['STATUS', cols.pill, 'start'],
          ];
          return (
            <g>
              {h.map(([n, x, a]) => (
                <Txt key={n} x={x} y={y} fs={fs} fill={MUTED} weight={600} spacing={1} anchor={a} text={n} />
              ))}
              <line x1={L.cx0} x2={L.cx1} y1={panel.rowsY} y2={panel.rowsY} stroke={LINE} strokeWidth={1.5} />
            </g>
          );
        })()}
        {inv.map((r, i) => {
          const y = L.rowY(i);
          const mid = y + panel.rowH / 2;
          const kestrel = i === 0;
          const p = kestrel ? paidP : 0;
          const pillH = tall ? 34 : 26;
          const pillFs = tall ? 16 : 13;
          return (
            <g key={r.id}>
              <line
                x1={L.cx0}
                x2={L.cx1}
                y1={y + panel.rowH}
                y2={y + panel.rowH}
                stroke={LINE}
                strokeWidth={1.2}
              />
              <circle
                cx={cols.avatar}
                cy={mid}
                r={cols.avatarR}
                fill={i % 3 === 1 ? PINK_TINT : INDIGO_TINT}
              />
              <Txt
                x={cols.avatar}
                y={mid + cols.avatarR * 0.36}
                fs={cols.avatarR * 0.8}
                fill={PLUM}
                weight={600}
                anchor="middle"
                text={r.initials}
              />
              <Txt x={cols.name} y={mid - 3} fs={cols.nameFs} fill={INDIGO} weight={600} text={r.client} />
              <Txt
                x={cols.name}
                y={mid + cols.contactFs + 3}
                fs={cols.contactFs}
                fill={MUTED}
                text={r.contact}
              />
              {cols.invoice ? (
                <Txt x={cols.invoice} y={mid + 5} fs={15} fill={MUTED} font={MONO} text={r.id} />
              ) : null}
              {cols.due ? (
                <Txt
                  x={cols.due}
                  y={mid + 5}
                  fs={16}
                  fill={r.status === 'overdue' && p < 0.5 ? RED : INDIGO}
                  text={r.due}
                />
              ) : null}
              <Txt
                x={cols.amount}
                y={mid + 6}
                fs={cols.amountFs}
                fill={INDIGO}
                anchor="end"
                text={r.amount}
              />
              {kestrel ? (
                <g>
                  <Pill
                    x={cols.pill}
                    y={mid - pillH / 2}
                    w={cols.pillW}
                    h={pillH}
                    status="overdue"
                    fs={pillFs}
                    opacity={1 - p}
                  />
                  <Pill
                    x={cols.pill}
                    y={mid - pillH / 2}
                    w={cols.pillW}
                    h={pillH}
                    status="paid"
                    fs={pillFs}
                    opacity={p}
                  />
                </g>
              ) : (
                <Pill
                  x={cols.pill}
                  y={mid - pillH / 2}
                  w={cols.pillW}
                  h={pillH}
                  status={r.status}
                  fs={pillFs}
                />
              )}
              {kestrel ? (
                <g>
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
                    x={L.cx1 - 20}
                    y={mid + 6}
                    fs={tall ? 18 : 15}
                    fill={MUTED}
                    anchor="end"
                    opacity={p}
                    text={story.paidToday}
                  />
                </g>
              ) : r.status === 'open' || r.status === 'overdue' ? (
                <g>
                  <rect
                    x={L.cx1 - 20 - L.button.w}
                    y={y + (panel.rowH - L.button.h) / 2}
                    width={L.button.w}
                    height={L.button.h}
                    rx={L.button.h / 2}
                    fill={PANEL}
                    stroke={INDIGO_TINT}
                    strokeWidth={1.5}
                  />
                  <Txt
                    x={L.cx1 - 20 - L.button.w / 2}
                    y={y + panel.rowH / 2 + L.button.fs * 0.36}
                    fs={L.button.fs}
                    fill={INDIGO}
                    weight={600}
                    anchor="middle"
                    text="Mark as paid"
                  />
                </g>
              ) : r.paid ? (
                <Txt x={L.cx1 - 20} y={mid + 6} fs={tall ? 18 : 15} fill={MUTED} anchor="end" text={r.paid} />
              ) : null}
            </g>
          );
        })}
      </g>
      {/* toast (App.tsx), bottom right of what the camera sees */}
      {toastAll > 0 ? (
        <g opacity={toastAll} transform={`translate(0 ${(1 - toastAll) * 14})`}>
          {(() => {
            const fs = tall ? 22 : 16;
            const w = story.toast.length * fs * 0.56 + fs * 2.4;
            const h = fs * 2.6;
            const x = L.cx1 - w;
            const y = tall ? 1560 : 982;
            return (
              <g>
                <rect
                  x={x}
                  y={y + 8}
                  width={w}
                  height={h}
                  rx={10}
                  fill={INDIGO}
                  opacity={0.18}
                  filter="url(#shadowTight)"
                />
                <rect x={x} y={y} width={w} height={h} rx={10} fill={INDIGO} />
                <Txt
                  x={x + w / 2}
                  y={y + h / 2 + fs * 0.36}
                  fs={fs}
                  fill={PAPER}
                  weight={600}
                  anchor="middle"
                  text={story.toast}
                />
              </g>
            );
          })()}
        </g>
      ) : null}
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
    // lines the first trace does not name step back too, so the lit lines lead
    dark = 0.75 * ramp(t, T.dark[0], T.dark[1], GLIDE) * off;
  }
  return { lit, dark };
}

function Code({ L, t }) {
  const { code } = L;
  const shift = ramp(t, T.shift[0], T.shift[1], GLIDE);
  const typed = ramp(t, T.type[0], T.type[1], (q) => q);
  const fix = story.code.fix;
  const nChars = Math.round(fix.length * typed);
  const rows = [];
  const bandX = code.numRight - (L.shape === 'tall' ? 100 : 80);
  const bandW = 6000;
  for (const { n, l } of story.code.lines) {
    const moved = n >= story.code.fixAt;
    const y = L.lineY(n) + (moved ? shift * code.lh : 0);
    const shown = moved && shift > 0.5 ? n + 1 : n;
    const { lit, dark } = lineState(n, t);
    const ink = mix(mix(PAPER, INDIGO_TINT, 0.18), PAPER, lit);
    const op = lerp(lerp(0.78, 0.36, dark), 1, lit);
    rows.push(
      <g key={n}>
        {lit > 0 ? (
          <g>
            <rect
              x={bandX}
              y={y - code.fs * 1.02}
              width={bandW}
              height={code.lh}
              fill={PINK}
              opacity={0.2 * lit}
              filter="url(#glow)"
            />
            <rect
              x={bandX}
              y={y - code.fs * 1.02}
              width={bandW}
              height={code.lh}
              fill={PINK}
              opacity={0.15 * lit}
            />
            <rect x={bandX} y={y - code.fs * 1.02} width={5} height={code.lh} fill={PINK} opacity={lit} />
          </g>
        ) : null}
        <Txt
          x={code.numRight}
          y={y}
          fs={code.fs}
          fill={lit > 0.5 ? PINK_TINT : INDIGO_TINT}
          font={MONO}
          anchor="end"
          opacity={lerp(lerp(0.6, 0.3, dark), 1, lit)}
          text={String(shown)}
        />
        <Txt x={code.x} y={y} fs={code.fs} fill={ink} font={MONO} opacity={op} text={l} />
      </g>,
    );
  }
  // the fix, typed into line 45 (the demo's one-line fix)
  if (typed > 0) {
    const y = L.lineY(story.code.fixAt);
    const caret = 1 - ramp(t, T.type[1] + 0.3, T.type[1] + 0.7);
    const { lit } = lineState(20, t); // lights with the second trace (markPaid 38-47 x1)
    rows.push(
      <g key="fix">
        <rect
          x={bandX}
          y={y - code.fs * 1.02}
          width={bandW}
          height={code.lh}
          fill={INDIGO_TINT}
          opacity={0.14 * (1 - lit)}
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
        <Txt x={code.x} y={y} fs={code.fs} fill={PAPER} font={MONO} text={fix.slice(0, nChars)} />
        <rect
          x={L.charX(nChars) + 2}
          y={y - code.fs * 0.82}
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
  const gx = bandX - (L.shape === 'tall' ? -8 : 22);
  const y15 = L.lineY(15) - code.fs * 0.35;
  const y28 = L.lineY(28) - code.fs * 0.35;
  const bulge = L.shape === 'tall' ? 34 : 48;
  const d = `M ${gx + 6} ${y15} C ${gx - bulge} ${y15 + 40}, ${gx - bulge} ${y28 - 40}, ${gx + 6} ${y28}`;
  const len = (y28 - y15) * 1.15;
  // the trace's own words for the block, set straight beside it
  const l1 = ramp(t, T.label1, T.label1 + 0.8) * (1 - ramp(t, T.traceOff[0], T.traceOff[1]));
  const l2 = ramp(t, T.label2, T.label2 + 0.8) * (1 - ramp(t, T.outro[0] - 0.6, T.outro[0]));
  const tall = L.shape === 'tall';
  const lab1 = tall
    ? { x: code.x, y: L.lineY(29) + 6, fs: code.fs * 0.8 }
    : { x: L.charX(33), y: L.lineY(26), fs: code.fs };
  const nr = story.trace.two.nowRuns.replace(/^server\/services\/ledger\.ts /, '');
  const lab2 = tall
    ? { x: L.charX(4), y: L.lineY(25), fs: 32 }
    : { x: L.charX(6), y: L.lineY(25), fs: code.fs };
  return (
    <g>
      <rect x={-4000} y={-4000} width={9000} height={9000} fill={PLUM} opacity={0.9} />
      {/* the stuck number, a little clearer than the rest of the faded page */}
      <Txt
        x={L.cardX(0) + L.card.padX}
        y={L.card.y + L.card.h * 0.64}
        fs={L.card.fig}
        fill={PAPER}
        weight={600}
        opacity={0.16 * (1 - ramp(t, T.traceOff[0], T.traceOff[1]))}
        text={story.summary.outstanding}
      />
      {rows}
      {skipP > 0 ? (
        <path
          d={d}
          fill="none"
          stroke={PINK}
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeDasharray={`${len * skipP} ${len}`}
          opacity={0.95}
        />
      ) : null}
      {l1 > 0 ? (
        <g opacity={l1} transform={`translate(${(1 - l1) * -10} 0)`}>
          <Txt
            x={lab1.x}
            y={lab1.y}
            fs={lab1.fs}
            fill={PINK_TINT}
            font={MONO}
            weight={600}
            text={story.trace.one.getSummary}
          />
        </g>
      ) : null}
      {l2 > 0 ? (
        <g opacity={l2} transform={`translate(${(1 - l2) * -10} 0)`}>
          <Txt x={lab2.x} y={lab2.y} fs={lab2.fs} fill={PAPER} font={MONO} weight={600} text={nr} />
        </g>
      ) : null}
    </g>
  );
}

// ---------- the pointer ----------

function pointerAt(L, t) {
  const b = L.btn;
  const target = [b.x + b.w * 0.55, b.y + b.h * 0.6];
  const tall = L.shape === 'tall';
  const start1 = tall ? [1000, 1500] : [1640, 1020];
  const rest1 = [b.x + b.w + (tall ? 30 : 64), b.y + b.h + (tall ? 30 : 40)];
  const start2 = tall ? [1060, 1400] : [1760, 940];
  const rest2 = [b.x + b.w + (tall ? 30 : 64), b.y + b.h + (tall ? 30 : 40)];
  if (t < T.rowReset)
    return {
      xy: keys(t, [
        [0.2, start1],
        [T.click1 - 0.08, target],
        [T.click1 + 0.5, target],
        [T.click1 + 1.6, rest1],
      ]),
      o: Math.min(ramp(t, 0.15, 0.5), 1 - ramp(t, 3.2, 3.6)),
      press: t - T.click1,
    };
  return {
    xy: keys(t, [
      [T.click2 - 0.9, start2],
      [T.click2 - 0.08, target],
      [T.click2 + 0.5, target],
      [T.click2 + 1.6, rest2],
    ]),
    o: Math.min(ramp(t, T.click2 - 0.9, T.click2 - 0.6), 1 - ramp(t, T.lensClose[0], T.lensClose[0] + 0.4)),
    press: t - T.click2,
  };
}

function Pointer({ L, t, z }) {
  const { xy, o, press } = pointerAt(L, t);
  if (o <= 0) return null;
  const s = (L.shape === 'tall' ? 1.5 : 1.15) / z;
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

function End({ L, t }) {
  const { W, H } = L;
  const tall = L.shape === 'tall';
  const p = (d) => ramp(t, T.end + d, T.end + d + 0.9);
  const lw = tall ? 640 : 600;
  const lh = (lw * story.lockup.h) / story.lockup.w;
  const cy = H / 2 - (tall ? 120 : 70);
  const fsCmd = tall ? 30 : 32;
  const cmdW = story.install.length * fsCmd * 0.6 + fsCmd * 2;
  const cmdH = fsCmd * 2.3;
  const rise = (d) => {
    const q = p(d);
    return { opacity: q, transform: `translate(0 ${(1 - q) * 16})` };
  };
  return (
    <g>
      <g {...rise(0)}>
        <g
          // biome-ignore lint/security/noDangerouslySetInnerHtml: the brand's own logo file, read at build time
          dangerouslySetInnerHTML={{ __html: story.lockup.svg }}
          transform={`translate(${W / 2 - lw / 2} ${cy - lh}) scale(${lw / story.lockup.w})`}
        />
      </g>
      <g {...rise(0.25)}>
        <Txt
          x={W / 2}
          y={cy + (tall ? 110 : 92)}
          fs={tall ? 36 : 32}
          fill={MUTED}
          anchor="middle"
          text="No changes to your app."
        />
      </g>
      <g {...rise(0.5)}>
        <rect
          x={W / 2 - cmdW / 2}
          y={cy + (tall ? 170 : 140)}
          width={cmdW}
          height={cmdH}
          rx={14}
          fill={INDIGO}
        />
        <Txt
          x={W / 2}
          y={cy + (tall ? 170 : 140) + cmdH / 2 + fsCmd * 0.36}
          fs={fsCmd}
          fill={PAPER}
          font={MONO}
          anchor="middle"
          text={story.install}
        />
      </g>
      <g {...rise(0.7)}>
        <Txt
          x={W / 2}
          y={cy + (tall ? 170 : 140) + cmdH + (tall ? 70 : 62)}
          fs={tall ? 28 : 26}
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
  const soft = Math.max(18, r * 0.06);
  return (
    <AbsoluteFill style={{ background: STAGE }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0 }}>
        <title>Lightpath promo v6, concept C</title>
        <defs>
          <filter id="shadowWide" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={36} />
          </filter>
          <filter id="shadowTight" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={4} />
          </filter>
          <filter id="ptrShadow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={1.6} />
          </filter>
          <filter id="glow" x="-10%" y="-100%" width="120%" height="300%">
            <feGaussianBlur stdDeviation={14} />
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
                <Code L={L} t={t} />
              </g>
            ) : null}
            {r > 0.5 && r < 2000 ? (
              <g>
                <circle
                  cx={lx}
                  cy={ly}
                  r={r}
                  fill="none"
                  stroke={PINK}
                  strokeWidth={14 / cam.z}
                  opacity={0.32}
                  filter="url(#rimGlow)"
                />
                <circle
                  cx={lx}
                  cy={ly}
                  r={r}
                  fill="none"
                  stroke={PINK}
                  strokeWidth={2.5 / cam.z}
                  opacity={0.9}
                />
              </g>
            ) : null}
            <Pointer L={L} t={t} z={cam.z} />
          </g>
          <Words L={L} t={t} />
        </g>
        {t > T.end ? <End L={L} t={t} /> : null}
      </svg>
    </AbsoluteFill>
  );
}
