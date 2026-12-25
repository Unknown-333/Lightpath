// The v4 film. No character: the viewer's own screen is the stage, and a mouse pointer drives
// every action. Lightpath's hero look (marshmallow paper, violet/deep indigo, bubblegum pink, IBM
// Plex) with a soft violet starfield as an accent. The light is the one idea: a beam joins the
// shots, and the same light runs through the code, lit where the code ran, dim where it did not.
// Every code line, tool answer and screen comes from story.json (prepare.mjs), never typed in.
import { AbsoluteFill, random } from 'remotion';
import {
  Burst,
  Cam,
  clamp,
  DUSK,
  EXIT,
  GLIDE,
  INDIGO,
  INDIGO_TINT,
  LAND,
  lerp,
  logScale,
  MAUVE,
  MONO,
  MONO_W,
  measure,
  NIGHT,
  PAPER,
  PINK,
  PINK_TINT,
  Reveal,
  ramp,
  SANS,
  Spark,
  shake,
  Trail,
  useClock,
} from './kit.jsx';
import { pagePoint, Shot, Svg, WindowBack, WindowEdge, windowBox } from './layers.jsx';
import { CODE, HABIT, HABIT_FILES, HOOK } from './timeline.js';

const pick = (shape, wide, square, tall) => (shape === 'wide' ? wide : shape === 'square' ? square : tall);

/** On 9:16 a terminal fills the frame width: the font size that makes its longest line fit, capped. */
const fitTall = (shape, size, lines, W, u, cap = 50) =>
  shape === 'tall'
    ? Math.min(cap * u, (W - 90 * u) / (Math.max(...lines.map((l) => l.length)) * MONO_W + 1.8))
    : size;

/** A spring from 0 to 1 starting at `at`: quick, one soft overshoot, settled in ~0.4 s. */
export const pop = (t, at, freq = 2.1, damp = 9) =>
  t < at ? 0 : 1 - Math.exp(-damp * (t - at)) * Math.cos(2 * Math.PI * freq * (t - at));

// ---------------------------------------------------------------------------------------------
// The stage

/** The ground: paper (or deep violet) with a soft starfield and two slow nebula glows. */
function Ground({ t, W, H, u, dark = false, seed = 'g' }) {
  const stars = [];
  // the starfield is the night scenes' accent only; paper scenes keep just the soft glow
  for (let i = 0; i < (dark ? 90 : 0); i++) {
    const g = (j) => random(`${seed}-s-${i}-${j}`);
    const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * (1.2 + g(3) * 2) + g(4) * 6));
    stars.push(
      <circle
        key={i}
        cx={g(0) * W + t * (6 + g(5) * 14) * u}
        cy={g(1) * H}
        r={(0.8 + g(2) * 2.2) * u}
        fill={dark ? PAPER : INDIGO_TINT}
        opacity={(dark ? 0.7 : 0.55) * tw}
      />,
    );
  }
  const drift = (k) => Math.sin(t * 0.4 + k) * 40 * u;
  return (
    <g>
      <rect width={W} height={H} fill={dark ? INDIGO : PAPER} />
      <ellipse
        cx={W * 0.22 + drift(0)}
        cy={H * 0.3}
        rx={W * 0.45}
        ry={H * 0.42}
        fill={dark ? 'url(#nebPink)' : 'url(#nebViolet)'}
        opacity={dark ? 0.35 : 0.5}
      />
      <ellipse
        cx={W * 0.82 - drift(1)}
        cy={H * 0.78}
        rx={W * 0.42}
        ry={H * 0.4}
        fill="url(#nebPink)"
        opacity={dark ? 0.3 : 0.45}
      />
      {stars}
    </g>
  );
}

/** A title line risen from a mask. */
const Title = (p) => <Reveal {...p} />;

/** The step number and its caption at the top of the frame. */
function Step({ t, at = 0.05, n, text, W, u, shape, dark = false, out }) {
  const size = pick(shape, 62, 52, 60) * u;
  const y = pick(shape, 112, 108, 300) * u;
  const w = measure(text, size);
  const r = size * 0.62;
  const p = pop(t, at);
  const gone = out !== undefined && t > out ? ramp(t, out, out + 0.18, EXIT) : 0;
  return (
    <g>
      {n && p > 0 && gone < 1 ? (
        <g transform={`translate(${W / 2 - w / 2 - r * 0.8} ${y - size * 0.34}) scale(${p * (1 - gone)})`}>
          <circle r={r} fill={PINK} />
          <text
            y={size * 0.3}
            fontFamily={SANS}
            fontWeight={600}
            fontSize={size * 0.8}
            fill={NIGHT}
            textAnchor="middle"
          >
            {n}
          </text>
        </g>
      ) : null}
      <Title
        id={`st${n}-${at}`}
        t={t}
        at={at + 0.04}
        text={text}
        x={W / 2 + (n ? r * 0.9 : 0)}
        y={y}
        size={size}
        fill={dark ? PAPER : INDIGO}
        out={out}
      />
    </g>
  );
}

/** A die-cut sticker: paper edge, hard shadow, a spring on and a little roll. */
function Sticker({
  t,
  at,
  x,
  y,
  text,
  size,
  fill = INDIGO,
  ink = PAPER,
  rot = -5,
  font = MONO,
  weight = 600,
  sub = null,
}) {
  const p = pop(t, at);
  if (p <= 0) return null;
  const w = Math.max(measure(text, size, { font, weight }), sub ? measure(sub, size * 0.62) : 0) + size * 1.4;
  const h = size * (sub ? 2.9 : 1.8);
  const e = size * 0.22;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot + (1 - p) * -18}) scale(${p})`}>
      <rect
        x={-w / 2 - e + size * 0.16}
        y={-h / 2 - e + size * 0.22}
        width={w + 2 * e}
        height={h + 2 * e}
        rx={(h + 2 * e) / 2}
        fill={NIGHT}
        opacity={0.28}
      />
      <rect
        x={-w / 2 - e}
        y={-h / 2 - e}
        width={w + 2 * e}
        height={h + 2 * e}
        rx={(h + 2 * e) / 2}
        fill={PAPER}
      />
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill={fill} />
      <text
        y={sub ? -size * 0.1 : size * 0.36}
        fontFamily={font}
        fontWeight={weight}
        fontSize={size}
        fill={ink}
        textAnchor="middle"
        xmlSpace="preserve"
      >
        {text}
      </text>
      {sub ? (
        <text
          y={size * 1.0}
          fontFamily={SANS}
          fontSize={size * 0.62}
          fill={ink}
          textAnchor="middle"
          opacity={0.9}
        >
          {sub}
        </text>
      ) : null}
    </g>
  );
}

/**
 * The mouse pointer, the viewer's own hand: a classic arrow with a soft shadow. It moves on a
 * slightly curved path with a quick start and a long settle, dips when it presses, and leaves a
 * pink ripple. Returns the pointer and where its tip is.
 */
export function pointerAt(t, from, to, { start, arrive, press }) {
  const m = ramp(t, start, arrive, GLIDE);
  const bend = [-(to[1] - from[1]) * 0.18, (to[0] - from[0]) * 0.18];
  const mid = [(from[0] + to[0]) / 2 + bend[0], (from[1] + to[1]) / 2 + bend[1]];
  const x = (1 - m) ** 2 * from[0] + 2 * (1 - m) * m * mid[0] + m * m * to[0];
  const y = (1 - m) ** 2 * from[1] + 2 * (1 - m) * m * mid[1] + m * m * to[1];
  const dip = press === undefined ? 0 : Math.max(0, 1 - Math.abs(t - press) / 0.07);
  return { x, y, scale: 1 - 0.14 * dip };
}

export function Pointer({ x, y, s = 1, scale = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s * scale})`}>
      <path d="M2 4L2 36L10 28L16 41L22 38.5L16 26L27 26Z" fill={NIGHT} opacity={0.25} filter="url(#soft)" />
      <path
        d="M0 0L0 32L8 24L14 37L20 34.5L14 22L25 22Z"
        fill={INDIGO}
        stroke={PAPER}
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
    </g>
  );
}

export function Ripple({ t, at, x, y, u }) {
  const rings = [0, 0.08].map((d) => {
    const p = ramp(t, at + d, at + d + 0.45, LAND);
    if (p <= 0 || p >= 1) return null;
    return (
      <circle
        key={d}
        cx={x}
        cy={y}
        r={(16 + p * 90) * u}
        fill="none"
        stroke={PINK}
        strokeWidth={(10 * (1 - p) + 1.5) * u}
        opacity={1 - p * 0.6}
      />
    );
  });
  const flash = Math.max(0, 1 - Math.abs(t - at) / 0.08);
  return (
    <g>
      {flash > 0 ? <circle cx={x} cy={y} r={34 * u} fill="url(#flare)" opacity={flash} /> : null}
      {rings}
    </g>
  );
}

/** A terminal pane: the agent's tool call, crisp mono text. */
function Terminal({
  t,
  at,
  x,
  y,
  w,
  size,
  title,
  lines,
  dark = true,
  out = Number.POSITIVE_INFINITY,
  hl = -1,
  hlAt = 0,
}) {
  const p = pop(t, at, 2.2, 10);
  const q = t > out ? ramp(t, out, out + 0.22, EXIT) : 0;
  if (p <= 0 || q >= 1) return null;
  const lh = size * 1.48;
  const head = size * 1.7;
  const h = head + lines.length * lh + size * 0.9;
  return (
    <g
      transform={`translate(${x + w / 2} ${y + h / 2 - q * 260 * (size / 30)}) scale(${(0.8 + 0.2 * p) * (1 - q * 0.3)}) translate(${-(x + w / 2)} ${-(y + h / 2)})`}
      opacity={clamp(p * 2.5) * (1 - q)}
    >
      <rect x={x + size * 0.35} y={y + size * 0.45} width={w} height={h} rx={size * 0.55} fill={PINK_TINT} />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={size * 0.55}
        fill={dark ? INDIGO : PAPER}
        stroke={INDIGO}
        strokeWidth={size * 0.08}
      />
      {[0, 1, 2].map((k) => (
        <circle
          key={k}
          cx={x + size * (0.8 + k * 0.55)}
          cy={y + head / 2}
          r={size * 0.14}
          fill={dark ? DUSK : INDIGO_TINT}
        />
      ))}
      <text
        x={x + size * 2.6}
        y={y + head * 0.66}
        fontFamily={MONO}
        fontSize={size * 0.8}
        fill={dark ? INDIGO_TINT : MAUVE}
      >
        {title}
      </text>
      {lines.map((l, i) => {
        // one line can light up: the pink bar of a line that ran
        const lit = i === hl && t >= hlAt;
        const top = y + head + size * 0.35 + i * lh;
        return (
          <g key={`${l}-${y}`}>
            {lit ? (
              <rect
                x={x + size * 0.3}
                y={top + lh * 0.04}
                width={(w - size * 0.6) * ramp(t, hlAt, hlAt + 0.15, LAND)}
                height={lh * 0.96}
                rx={size * 0.2}
                fill={PINK}
              />
            ) : null}
            <text
              x={x + size * 0.85}
              y={top + 0.72 * lh}
              fontFamily={MONO}
              fontSize={size}
              fontWeight={lit ? 600 : 400}
              fill={lit ? NIGHT : dark ? PAPER : INDIGO}
              xmlSpace="preserve"
            >
              {l}
            </text>
          </g>
        );
      })}
    </g>
  );
}
const terminalH = (n, size) => size * 1.7 + n * size * 1.48 + size * 0.9;

// ---------------------------------------------------------------------------------------------
// The editor and its light

/** getSummary, as many rows as the frame holds: all of 14-28 on 9:16, 14-18 ⋯ 26-28 on the others. */
function summaryRows(story, shape) {
  const c = story.invoices.code;
  return shape === 'tall' ? c : [...c.slice(0, 5), null, ...c.slice(12)];
}

/** Where a label can sit on getSummary without covering code: the fold row, or else between 24 and 25 (two braces). */
function quietY(rows, e) {
  if (rows.includes(null)) return e.rowY(rows.indexOf(null));
  const i = rows.findIndex((r) => r?.n === 24);
  return (e.rowY(i) + e.rowY(i + 1)) / 2;
}

/** The editor box every code shot shares, so the cuts between them match. Panels fill ≥ 90% width on 9:16. */
function editorBox(shape, W, u) {
  const w = pick(shape, 1560, 980, W - 90 * u);
  const size = pick(shape, 44, 37, 42) * u;
  return { x: W / 2 - w / 2, y: pick(shape, 210, 175, 390) * u, w, size };
}

/** A code line broken at the last space that fits, the rest indented two more, as an editor's soft wrap. */
function softWrap(l, n) {
  // the last space that fits and still leaves a few characters to carry over (no lone brace)
  let cut = l.lastIndexOf(' ', n);
  while (cut > 0 && l.length - cut - 1 < 8) cut = l.lastIndexOf(' ', cut - 1);
  if (cut <= l.search(/\S/)) return [l];
  const indent = ' '.repeat(l.search(/\S/) + 2);
  return [l.slice(0, cut), `${indent}${l.slice(cut + 1)}`];
}

/** Shots on 1:1 and 9:16 that wrap the lines the story reads (getSummary's head and its early return). */
const wrapStory = (shape) => (row) => shape !== 'wide' && [14, 15].includes(row.n);

/**
 * A code panel seen head-on. state(row): 'plain' | 'lit' (ran) | 'dim' (did not run) | 'add'
 * (the fix). glow(row): 0..1, a flash as the light reaches the row. wrap(row): soft-wrap that row
 * when it is too long; any other long line runs to the panel's edge and is cut there, as in an
 * editor. rowY(i) is the middle of row i's first line.
 */
export function codePanel({
  x,
  y,
  w,
  size,
  title,
  rows,
  state,
  glow = () => 0,
  addP = 1,
  wrap = () => false,
}) {
  const lh = size * 1.52;
  const head = size * 1.85;
  const pad = size * 0.9;
  const n = Math.floor((w - pad * 2) / (size * MONO_W)) - 4;
  const parts = rows.map((row) =>
    row && wrap(row) && row.l.length > n ? softWrap(row.l, n) : [row?.l ?? '  ⋯'],
  );
  const first = [];
  let count = 0;
  for (const p of parts) {
    first.push(count);
    count += p.length;
  }
  const h = head + count * lh + size * 0.75;
  const rowY = (i) => y + head + size * 0.4 + first[i] * lh + lh / 2;
  const clipId = `code-${Math.round(x)}-${Math.round(y)}-${Math.round(w)}`;
  const svg = (
    <g>
      <rect x={x + size * 0.4} y={y + size * 0.5} width={w} height={h} rx={size * 0.55} fill={PINK_TINT} />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={size * 0.55}
        fill={PAPER}
        stroke={INDIGO}
        strokeWidth={size * 0.08}
      />
      <path
        d={`M${x + size * 0.55} ${y}H${x + w - size * 0.55}A${size * 0.55} ${size * 0.55} 0 0 1 ${x + w} ${y + size * 0.55}V${y + head}H${x}V${y + size * 0.55}A${size * 0.55} ${size * 0.55} 0 0 1 ${x + size * 0.55} ${y}Z`}
        fill={INDIGO}
      />
      {[0, 1, 2].map((k) => (
        <circle key={k} cx={x + pad * 0.8 + k * size * 0.6} cy={y + head / 2} r={size * 0.15} fill={DUSK} />
      ))}
      <text
        x={x + pad * 0.8 + size * 2.1}
        y={y + head * 0.65}
        fontFamily={MONO}
        fontSize={size * 0.8}
        fill={PAPER}
      >
        {title}
      </text>
      <defs>
        <clipPath id={clipId}>
          <rect x={x} y={y} width={w - size * 0.3} height={h} />
        </clipPath>
      </defs>
      {rows.map((row, i) => {
        const s = row ? state(row, i) : 'plain';
        const top = rowY(i) - lh / 2;
        const rh = parts[i].length * lh;
        const on = s === 'lit' || s === 'add';
        const g = row ? glow(row, i) : 0;
        const num = row ? String(row.n).padStart(2) : '  ';
        return (
          <g key={`r${top}`} opacity={s === 'add' ? addP : 1}>
            {on ? (
              <rect x={x + size * 0.04} y={top} width={w - size * 0.08} height={rh} fill={PINK_TINT} />
            ) : null}
            {on ? <rect x={x + size * 0.04} y={top} width={size * 0.28} height={rh} fill={PINK} /> : null}
            {g > 0 ? (
              <rect
                x={x}
                y={top - lh * 0.2}
                width={w}
                height={rh + lh * 0.4}
                fill={PINK}
                opacity={0.5 * g}
                filter="url(#soft)"
              />
            ) : null}
            <text
              x={x + pad}
              y={top + lh * 0.7}
              fontFamily={MONO}
              fontSize={size}
              fill={s === 'dim' ? INDIGO_TINT : on ? INDIGO : MAUVE}
              xmlSpace="preserve"
            >
              {s === 'add' ? '+' : ' '}
              {num}
            </text>
            {parts[i].map((part, k) => (
              <text
                key={part}
                x={x + pad + size * MONO_W * 4}
                y={top + lh * (0.7 + k)}
                fontFamily={MONO}
                fontSize={size}
                fontWeight={on ? 600 : 400}
                fill={s === 'dim' ? MAUVE : INDIGO}
                opacity={s === 'dim' ? 0.75 : 1}
                xmlSpace="preserve"
                clipPath={`url(#${clipId})`}
              >
                {part}
              </text>
            ))}
          </g>
        );
      })}
    </g>
  );
  return { svg, h, rowY, lh, head, n };
}

/**
 * The beam landing on getSummary: it arrives as a wide band of light, settles onto line 14, runs
 * 14 -> 15, leaves at the early return and comes back for 28. 16-27 stay dim.
 */
function RanLines({ t, story, W, H, u, shape, sticker = true }) {
  const iv = story.invoices;
  const ed = editorBox(shape, W, u);
  const rows = summaryRows(story, shape);
  const tline = (row) => (row.n === 14 ? CODE.l14 : row.n === 15 ? CODE.l15 : row.n === 28 ? CODE.l28 : null);
  const e = codePanel({
    ...ed,
    title: 'server/services/ledger.ts',
    rows,
    wrap: wrapStory(shape),
    state: (row) => {
      const at = tline(row);
      if (at !== null) return t >= at ? 'lit' : 'plain';
      return t >= CODE.dim ? 'dim' : 'plain';
    },
    glow: (row) => {
      const at = tline(row);
      return at === null ? 0 : Math.max(0, 1 - Math.abs(t - at) / 0.12);
    },
  });
  // the band of light coming in from the cut and narrowing onto line 14
  const land = ramp(t, -0.12, CODE.l14, LAND);
  const bandH = lerp(H * 0.5, e.lh, land);
  const bandY = lerp(H * 0.15, e.rowY(0), land);
  // the jump over 16-27: out of the gutter and back in at 28
  const gx = ed.x - ed.size * 0.4;
  const y15 = e.rowY(1);
  const y28 = e.rowY(rows.length - 1);
  const arc = `M${gx} ${y15}C${gx - ed.size * 3.2} ${y15} ${gx - ed.size * 3.2} ${y28} ${gx} ${y28}`;
  const jp = ramp(t, CODE.jump, CODE.l28, GLIDE);
  const dimTop = e.rowY(2) - e.lh / 2;
  const dimBot = e.rowY(rows.length - 2) + e.lh / 2;
  const tag = iv.one.getSummary.trim().replace(/^getSummary 14-28 ×1 /, '');
  const ss = ed.size * pick(shape, 1.15, 0.9, 1.1);
  const tagW = measure(tag, ss, { font: MONO }) + ss * 1.8;
  return (
    <g>
      {e.svg}
      {/* the dim block: what it missed */}
      {t >= CODE.dim ? (
        <rect
          x={ed.x + ed.size * 0.04}
          y={dimTop}
          width={ed.size * 0.28}
          height={(dimBot - dimTop) * ramp(t, CODE.dim, CODE.dim + 0.2)}
          fill={INDIGO_TINT}
        />
      ) : null}
      {land < 1 ? (
        <g opacity={1 - land * 0.6}>
          <rect
            x={0}
            y={bandY - bandH / 2}
            width={W}
            height={bandH}
            fill={PINK_TINT}
            opacity={0.55}
            filter="url(#bloom)"
          />
          <rect
            x={0}
            y={bandY - (bandH * 0.3) / 2}
            width={W}
            height={bandH * 0.3}
            fill={PINK}
            opacity={0.5}
          />
        </g>
      ) : null}
      <Trail d={arc} head={jp} tail={Math.max(0, jp - 0.6)} width={ed.size * 0.22} bloom={false} />
      {jp > 0 && jp < 1 ? (
        <Spark
          x={lerp(gx, gx - ed.size * 2.4, Math.sin(Math.PI * jp))}
          y={lerp(y15, y28, jp)}
          r={ed.size * 0.34}
          glow={false}
        />
      ) : null}
      {sticker ? (
        <Sticker
          t={t}
          at={CODE.tag}
          x={ed.x + ed.w - tagW / 2 - ed.size * 0.6}
          // on the fold row where there is one, so it covers no code
          y={quietY(rows, e)}
          text={tag}
          size={ss}
          rot={pick(shape, -4, -2, -4)}
        />
      ) : null}
    </g>
  );
}

// ---------------------------------------------------------------------------------------------
// 1. the hook: the click, then the code it ran

const APP_CROP = [232, 92, 1030, 290]; // Outstanding, and the Kestrel Labs row with its button

/** The page as each shape shows it: the whole width always; the taller frames show more rows. */
const appCrop = (shape) => pick(shape, APP_CROP, [232, 92, 1030, 400], [232, 92, 1030, 560]);

/** The themed invoices app in a window, the whole window inside the frame. */
function appWindow(shape, W, u, crop, y = null) {
  const bw = pick(shape, 1520 * u, W - 110 * u, W - 100 * u);
  return windowBox(W / 2 - bw / 2, y ?? pick(shape, 330, 330, 700) * u, bw, crop);
}

export function HookApp({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const crop = appCrop(shape);
  const b = appWindow(shape, W, u, crop);
  const btn = iv.kestrel.button;
  const [px, py] = pagePoint(b, crop, btn.x + btn.width * 0.55, btn.y + btn.height * 0.6);
  const cam = {
    x: W / 2,
    y: H / 2,
    // a slow push in; on the narrow frames a small one, so the whole window stays in frame
    z: logScale(1.04, pick(shape, 1.1, 1.06, 1.06), ramp(t, 0, 1.2, GLIDE)),
    deg: 0,
  };
  const ptr = pointerAt(t, [px + 420 * u, py + 300 * u], [px, py], {
    start: -0.1,
    arrive: HOOK.press - 0.05,
    press: HOOK.press,
  });
  const sh = shake(t, [{ at: HOOK.press, amp: 6, dur: 0.2 }], u);
  const head = pick(shape, 96, 80, 88) * u;
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <Ground t={t} W={W} H={H} u={u} seed="hk" />
        <Cam W={W} H={H} {...cam} sh={sh}>
          <WindowBack b={b} u={u} url="localhost:5174 · Harbor" />
        </Cam>
      </Svg>
      <Shot W={W} H={H} cam={cam} sh={sh} src={iv.shots['0-start']} x={b.x} y={b.pageY} w={b.w} crop={crop} />
      <Svg W={W} H={H} u={u}>
        <Cam W={W} H={H} {...cam} sh={sh}>
          <WindowEdge b={b} u={u} />
          <Ripple t={t} at={HOOK.press} x={px} y={py} u={u} />
          <Pointer x={ptr.x} y={ptr.y} s={1.7 * u} scale={ptr.scale} />
        </Cam>
        {/* both lines there on frame 0: the feed thumbnail says what it is */}
        <Title
          id="hk-a"
          t={t + 1}
          at={0}
          text="Your agent clicks."
          x={W / 2}
          y={pick(shape, 140, 150, 380) * u}
          size={head}
          fill={INDIGO}
        />
        <Title
          id="hk-b"
          t={t + 1}
          at={0}
          text="Lightpath shows the code."
          x={W / 2}
          y={pick(shape, 140, 150, 380) * u + head * 1.12}
          size={pick(shape, head, 64 * u, 66 * u)}
          fill={PINK}
        />
      </Svg>
    </AbsoluteFill>
  );
}

export function HookCode({ story }) {
  const { t, W, H, u, shape } = useClock();
  const size = pick(shape, 66, 54, 62) * u;
  const y = pick(shape, 112, 108, 280) * u;
  const l1 = pick(shape, 'Show your agent what actually ran.', 'What actually ran.', 'What actually ran.');
  return (
    <Svg W={W} H={H} u={u}>
      <Ground t={t + 1} W={W} H={H} u={u} seed="hc" />
      <Cam
        W={W}
        H={H}
        x={W / 2}
        y={H / 2}
        z={logScale(1.06, 1.0, ramp(t, -0.2, 0.6, LAND)) * logScale(1, 1.03, ramp(t, 0.6, 2, GLIDE))}
      >
        <RanLines t={t} story={story} W={W} H={H} u={u} shape={shape} />
      </Cam>
      <Title id="hc-a" t={t} at={0.02} text={l1} x={W / 2} y={y} size={size} fill={INDIGO} />
      <Title
        id="hc-b"
        t={t}
        at={0.75}
        text="And what it missed."
        x={W / 2}
        y={H - pick(shape, 70, 60, 250) * u}
        size={size}
        fill={PINK}
      />
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 2. the old way, as contrast

export function Habit({ story }) {
  const { t, W, H, u, shape } = useClock();
  const files = story.invoices.files;
  const fs = pick(shape, 34, 30, 34) * u;
  const head = pick(shape, 70, 58, 66) * u;
  const ty = pick(shape, 130, 120, 330) * u;
  // a readable pile: one file per row, left and right in turn, each a little askew
  const stickers = HABIT_FILES.map((at, i) => {
    const g = (j) => random(`hb-${i}-${j}`);
    const x = W * (0.32 + (i % 2) * 0.36 + (g(0) - 0.5) * 0.08);
    const y = H * (0.36 + i * pick(shape, 0.062, 0.058, 0.05));
    const name = files[i % files.length];
    return (
      <Sticker
        key={name}
        t={t}
        at={at}
        x={x}
        y={y}
        text={name}
        size={fs}
        fill={PAPER}
        ink={INDIGO}
        rot={(g(5) - 0.5) * 24}
        weight={400}
      />
    );
  });
  const bs = pick(shape, 54, 44, 50) * u;
  const ask = ['Can you click it and', 'tell me what you see?'];
  const ax = W / 2;
  const ay = H * pick(shape, 0.6, 0.62, 0.6);
  const bw = Math.max(...ask.map((l) => measure(l, bs))) + bs * 1.8;
  const bh = bs * 3.2;
  const ap = pop(t, HABIT.ask);
  return (
    <Svg W={W} H={H} u={u}>
      <Ground t={t} W={W} H={H} u={u} dark seed="hb" />
      <Title
        id="hb-a"
        t={t}
        at={0.0}
        text={pick(shape, 'Without Lightpath, your agent', 'Without Lightpath, your', 'Without Lightpath,')}
        x={W / 2}
        y={ty}
        size={head}
        fill={PAPER}
      />
      <Title
        id="hb-b"
        t={t}
        at={0.12}
        text={pick(shape, 'reads file after file.', 'agent reads file after file.', 'your agent reads')}
        x={W / 2}
        y={ty + head * 1.15}
        size={head}
        fill={PINK}
      />
      {shape === 'tall' ? (
        <Title
          id="hb-c"
          t={t}
          at={0.2}
          text="file after file."
          x={W / 2}
          y={ty + head * 2.3}
          size={head}
          fill={PINK}
        />
      ) : null}
      {stickers}
      {ap > 0 ? (
        <g transform={`translate(${ax} ${ay}) rotate(${(1 - ap) * -16 + 2}) scale(${ap})`}>
          <rect x={-bw / 2 + 10 * u} y={-bh / 2 + 14 * u} width={bw} height={bh} rx={bh * 0.32} fill={PINK} />
          <rect
            x={-bw / 2 - 8 * u}
            y={-bh / 2 - 8 * u}
            width={bw + 16 * u}
            height={bh + 16 * u}
            rx={bh * 0.36}
            fill={PAPER}
          />
          <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} rx={bh * 0.32} fill={NIGHT} />
          <path d={`M${-bw * 0.28} ${bh / 2 - 2}l${-30 * u} ${54 * u}l${70 * u} ${-54 * u}Z`} fill={NIGHT} />
          {ask.map((l, i) => (
            <text
              key={l}
              y={-bs * 0.22 + i * bs * 1.18}
              fontFamily={SANS}
              fontWeight={600}
              fontSize={bs}
              fill={i ? PINK : PAPER}
              textAnchor="middle"
            >
              {l}
            </text>
          ))}
        </g>
      ) : null}
      <Sticker
        t={t}
        at={HABIT.stamp}
        x={ax + bw * 0.4}
        y={ay - bh * 0.98}
        text="No more."
        size={pick(shape, 64, 54, 60) * u}
        fill={PINK}
        ink={NIGHT}
        rot={8}
        font={SANS}
      />
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 3. the name: the light draws the logo

const U = 5.781; // one grid unit of the logo, in the lockup's own units
const MARK = (() => {
  const pts = [
    [2 * U, 2 * U],
    [2 * U, 10 * U],
  ];
  for (let i = 1; i <= 12; i++) {
    const a = Math.PI - (i / 12) * (Math.PI / 2);
    pts.push([4 * U + Math.cos(a) * 2 * U, 10 * U + Math.sin(a) * 2 * U]);
  }
  pts.push([12 * U, 12 * U]);
  return pts;
})();
const MARK_D = `M${MARK.map((p) => p.join(' ')).join('L')}`;

function alongPts(pts, p) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(l);
    total += l;
  }
  let d = clamp(p) * total;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i] || i === seg.length - 1) {
      const k = seg[i] ? clamp(d / seg[i]) : 0;
      return { x: lerp(pts[i][0], pts[i + 1][0], k), y: lerp(pts[i][1], pts[i + 1][1], k) };
    }
    d -= seg[i];
  }
  return { x: pts.at(-1)[0], y: pts.at(-1)[1] };
}

/** The lockup: the light runs the mark (p 0..1), the end node lands, then the real wordmark. */
export function Lockup({ x, y, w, story, p, word, t, t0, dark = false }) {
  const s = w / story.lockup.w;
  const head = clamp(p);
  const body = dark ? PAPER : INDIGO;
  const sp = alongPts(MARK, head);
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path
        d={MARK_D}
        fill="none"
        stroke={body}
        strokeWidth={2 * U}
        strokeDasharray={`${head} 2`}
        pathLength={1}
      />
      <path
        d={`M${2 * U} ${2 * U}L${2 * U} ${7 * U}`}
        stroke={PINK}
        strokeWidth={2 * U}
        strokeDasharray={`${clamp(head / 0.2)} 2`}
        pathLength={1}
      />
      <g opacity={1 - ramp(t, t0, t0 + 0.5)}>
        <Trail d={MARK_D} head={head} tail={Math.max(0, head - 0.5)} width={2 * U} />
      </g>
      {head > 0 ? <circle cx={2 * U} cy={2 * U} r={2 * U} fill={PINK} /> : null}
      {head >= 1 ? <rect x={10 * U} y={10 * U} width={4 * U} height={4 * U} fill={body} /> : null}
      {head > 0 && head < 1 ? <Spark x={sp.x} y={sp.y} r={1.7 * U} /> : null}
      {word ? (
        <g>
          <clipPath id={`wm${dark ? 'd' : 'l'}`}>
            <rect x={100} y={-20} width={story.lockup.w} height={story.lockup.h + 40} />
          </clipPath>
          <g
            clipPath={`url(#wm${dark ? 'd' : 'l'})`}
            // biome-ignore lint/security/noDangerouslySetInnerHtml: the brand's own logo file, read at build time
            dangerouslySetInnerHTML={{ __html: dark ? story.lockup.dark : story.lockup.light }}
          />
        </g>
      ) : null}
    </g>
  );
}

export function Name({ story }) {
  const { t, W, H, u, shape } = useClock();
  const lw = pick(shape, 980, 800, 820) * u;
  const lh = lw * (story.lockup.h / story.lockup.w);
  const ly = H / 2 - lh * 1.0;
  const run = ramp(t, 0.0, 0.6, GLIDE);
  const land = t >= 0.6;
  const wp = ramp(t, 0.6, 0.9, LAND);
  const sh = shake(t, [{ at: 0.6, amp: 12, dur: 0.3 }], u);
  const ps = pick(shape, 62, 52, 56) * u;
  const pay = pick(
    shape,
    ['See the exact lines one click ran.'],
    ['See the exact lines', 'one click ran.'],
    ['See the exact lines', 'one click ran.'],
  );
  const py = ly + lh + ps * 2.0;
  return (
    <Svg W={W} H={H} u={u}>
      <Ground t={t + 3} W={W} H={H} u={u} seed="nm" />
      <Cam
        W={W}
        H={H}
        x={W / 2}
        y={H / 2}
        z={logScale(1.15, 1, ramp(t, -0.2, 0.9, LAND)) * logScale(1, 1.03, ramp(t, 0.9, 2, GLIDE))}
        sh={sh}
      >
        {land && t < 0.85 ? (
          <Burst
            cx={W / 2 - lw / 2 + 12 * U * (lw / story.lockup.w)}
            cy={ly + 12 * U * (lw / story.lockup.w)}
            r0={16 * u}
            r1={(50 + 300 * ramp(t, 0.6, 0.8)) * u}
            points={16}
            seed="nm"
            color={PINK_TINT}
          />
        ) : null}
        <g
          transform={`translate(${W / 2} ${ly + lh / 2}) scale(${land ? logScale(1.1, 1, wp) : 1}) translate(${-W / 2} ${-(ly + lh / 2)})`}
        >
          <Lockup x={W / 2 - lw / 2} y={ly} w={lw} story={story} p={run} word={land} t={t} t0={0.6} />
        </g>
      </Cam>
      {pay.map((row, i) => (
        <Title
          key={row}
          id={`pay${i}`}
          t={t}
          at={0.8 + i * 0.1}
          text={row}
          x={W / 2}
          y={py + i * ps * 1.2}
          size={ps}
          fill={INDIGO}
        />
      ))}
      <Title
        id="nm-k"
        t={t}
        at={1.1}
        text="Built for debugging."
        x={W / 2}
        y={py + pay.length * ps * 1.2 + ps * 0.5}
        size={ps * 0.8}
        fill={PINK}
      />
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 4. the story, step 1: the agent clicks, the total doesn't move

export function Click({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const crop = appCrop(shape);
  const b = appWindow(shape, W, u, crop, pick(shape, 400, 450, 800) * u);
  const btn = iv.kestrel.button;
  const [px, py] = pagePoint(b, crop, btn.x + btn.width * 0.55, btn.y + btn.height * 0.6);
  const ob = iv.outstanding.box;
  const [ox, oy] = pagePoint(b, crop, ob.x, ob.y);
  const clicked = t >= 0.9;
  // the agent's call, in its terminal; the pointer leaves it for the button
  const call = iv.call1.map((l, i) => (i === 0 ? `› ${l}` : l));
  const cs = fitTall(shape, pick(shape, 34, 32, 40) * u, call, W, u);
  const cw = Math.max(...call.map((l) => l.length)) * MONO_W * cs + cs * 1.8;
  const cx = pick(shape, 110 * u, 40 * u, W / 2 - cw / 2);
  const cy = pick(shape, 170, 180, 410) * u;
  const cam = { x: W / 2, y: H / 2, z: logScale(1, 1.04, ramp(t, 0, 2, GLIDE)), deg: 0 };
  const sh = shake(t, [{ at: 0.9, amp: 6, dur: 0.2 }], u);
  // the terminal is fixed to the screen; the pointer starts at its last line, in world space
  const startScreen = [cx + cw * 0.7, cy + terminalH(call.length, cs)];
  const startWorld = [startScreen[0] - W / 2 + cam.x, startScreen[1]];
  const ptr = pointerAt(t, startWorld, [px, py], { start: 0.35, arrive: 0.84, press: 0.9 });
  const ss = pick(shape, 40, 32, 40) * u;
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <Ground t={t} W={W} H={H} u={u} seed="ck" />
        <Cam W={W} H={H} {...cam} sh={sh}>
          <WindowBack b={b} u={u} url="localhost:5174 · Harbor" />
        </Cam>
      </Svg>
      <Shot
        W={W}
        H={H}
        cam={cam}
        sh={sh}
        src={clicked ? iv.shots['1-bug'] : iv.shots['0-start']}
        x={b.x}
        y={b.pageY}
        w={b.w}
        crop={crop}
      />
      <Svg W={W} H={H} u={u}>
        <Cam W={W} H={H} {...cam} sh={sh}>
          <WindowEdge b={b} u={u} />
          <Ripple t={t} at={0.9} x={px} y={py} u={u} />
          <Sticker
            t={t}
            at={1.3}
            x={ox + ob.width * b.s * 0.45}
            y={oy + ob.height * b.s + ss * 1.7}
            text={`still ${iv.outstanding.bug}`}
            size={ss}
            rot={-4}
          />
        </Cam>
        <Terminal t={t} at={0.08} x={cx} y={cy} w={cw} size={cs} title="your agent" lines={call} />
        <Cam W={W} H={H} {...cam} sh={sh}>
          {t > 0.3 ? <Pointer x={ptr.x} y={ptr.y} s={1.6 * u} scale={ptr.scale} /> : null}
        </Cam>
        <Step
          t={t}
          n="1"
          text={pick(
            shape,
            'Your agent clicks Mark as paid.',
            'It clicks Mark as paid.',
            'It clicks Mark as paid.',
          )}
          W={W}
          u={u}
          shape={shape}
          out={1.2}
        />
        <Title
          id="ck-b"
          t={t}
          at={1.3}
          text={pick(
            shape,
            'Outstanding doesn’t move.',
            'Outstanding doesn’t move.',
            'The total doesn’t move.',
          )}
          x={W / 2}
          y={pick(shape, 112, 108, 300) * u}
          size={pick(shape, 62, 52, 60) * u}
          fill={INDIGO}
        />
      </Svg>
    </AbsoluteFill>
  );
}

// 2: the code that click ran

export function Trace({ story }) {
  const { t, W, H, u, shape } = useClock();
  const one = story.invoices.one;
  // the answer the agent got, as it came back; the narrow frames drop the trace id line and the
  // timing so each line reads at phone size
  const tidy = (l) => l.replace(/^request: /, '').replace(/\s+[([][^)\]]*[)\]]$/, '');
  const lines =
    shape === 'wide'
      ? [one.header, one.request.replace(/^request: /, ''), one.file, one.getSummary, one.markPaid]
      : [tidy(one.request), one.file, one.getSummary, one.markPaid];
  const hl = lines.indexOf(one.getSummary);
  const cs = fitTall(shape, pick(shape, 44, 34, 40) * u, lines, W, u);
  const cw = Math.min(W - 60 * u, Math.max(...lines.map((l) => l.length)) * MONO_W * cs + cs * 1.8);
  const ty = H / 2 - terminalH(lines.length, cs) / 2 - pick(shape, 10, 0, 40) * u;
  return (
    <Svg W={W} H={H} u={u}>
      <Ground t={t + 5} W={W} H={H} u={u} seed="tr" />
      <Cam
        W={W}
        H={H}
        x={W / 2}
        y={H / 2}
        z={logScale(1.06, 1, ramp(t, -0.2, 0.6, LAND)) * logScale(1, 1.03, ramp(t, 0.6, 2, GLIDE))}
      >
        <Terminal
          t={t}
          at={-0.1}
          x={W / 2 - cw / 2}
          y={ty}
          w={cw}
          size={cs}
          title="run_action · the trace your agent gets"
          lines={lines}
          hl={hl}
          hlAt={0.45}
        />
      </Cam>
      <Step
        t={t}
        n="2"
        text={pick(shape, 'Lines 16-27 never ran.', 'Lines 16-27 never ran.', 'Lines 16-27 never ran.')}
        W={W}
        u={u}
        shape={shape}
      />
      <Title
        id="tr-b"
        t={t}
        at={0.9}
        text={pick(
          shape,
          'The early return skips the totals.',
          'An early return skips them.',
          'An early return.',
        )}
        x={W / 2}
        y={H - pick(shape, 70, 60, 250) * u}
        size={pick(shape, 52, 44, 54) * u}
        fill={PINK}
      />
    </Svg>
  );
}

// 3: the fix, one line in markPaid

export function Fix({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const ed = editorBox(shape, W, u);
  const all = iv.markPaidCode;
  const fixAt = all.findIndex((r) => r.fix);
  const inP = ramp(t, 0.5, 0.75, LAND);
  // until the fix lands, the rows below it sit one row up and then slide down to make room
  const e = codePanel({
    ...ed,
    title: 'server/services/ledger.ts',
    rows: all,
    state: (row) => (row.fix ? 'add' : 'plain'),
    glow: (row) => (row.fix ? Math.max(0, 1 - Math.abs(t - 0.55) / 0.15) : 0),
    addP: inP,
  });
  const slide = (1 - inP) * e.lh;
  const sh = shake(t, [{ at: 0.5, amp: 8, dur: 0.25 }], u);
  const fy = e.rowY(fixAt);
  return (
    <Svg W={W} H={H} u={u}>
      <Ground t={t + 7} W={W} H={H} u={u} seed="fx" />
      <Cam
        W={W}
        H={H}
        x={W / 2}
        y={lerp(H / 2, fy, 0.15 * ramp(t, 0.4, 1.5, GLIDE))}
        z={logScale(1, 1.05, ramp(t, 0.3, 1.5, GLIDE))}
        sh={sh}
      >
        <defs>
          <clipPath id="fx-below">
            <rect x={0} y={fy - e.lh / 2} width={W} height={H} />
          </clipPath>
          <clipPath id="fx-above">
            <rect x={0} y={0} width={W} height={fy - e.lh / 2} />
          </clipPath>
        </defs>
        <g clipPath="url(#fx-above)">{e.svg}</g>
        <g clipPath="url(#fx-below)" transform={`translate(0 ${-slide})`}>
          {e.svg}
        </g>
        {/* on the short row under the fix (return invoice;), so it covers no code */}
        <Sticker
          t={t}
          at={0.62}
          x={ed.x + ed.w - ed.size * 3.6}
          y={e.rowY(fixAt + 1)}
          text="+1 line"
          size={ed.size * 0.95}
          fill={PINK}
          ink={NIGHT}
          rot={6}
        />
      </Cam>
      <Step
        t={t}
        n="3"
        text={pick(
          shape,
          'The fix: clear the cache in markPaid.',
          'The fix: one line.',
          'The fix: one line.',
        )}
        W={W}
        u={u}
        shape={shape}
      />
    </Svg>
  );
}

// 4: run it again; the light runs every line

const OUT_CROP = [240, 100, 340, 125]; // the Outstanding card

export function Check({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  // on 16:9 the editor moves left to leave the right side to the app's card
  const ed =
    shape === 'wide' ? { ...editorBox(shape, W, u), x: 60 * u, w: 1260 * u } : editorBox(shape, W, u);
  const rows = summaryRows(story, shape);
  const sweep = ramp(t, 0.6, 1.2, (x) => x);
  const lastLit = Math.floor(sweep * (rows.length - 1) + 1e-6);
  const e = codePanel({
    ...ed,
    title: 'server/services/ledger.ts',
    rows,
    state: (_row, i) => (t >= 0.6 && i <= lastLit ? 'lit' : 'plain'),
    glow: (_row, i) => (i === lastLit && sweep < 1 ? 1 : 0),
  });
  const gx = ed.x - ed.size * 0.4;
  const gp = `M${gx} ${e.rowY(0)}L${gx} ${e.rowY(rows.length - 1)}`;
  const now = iv.two.nowRuns.trim().replace(/^server\/services\/ledger\.ts /, '');
  // small enough to sit in its row gap without covering code
  const ss = ed.size * 0.8;
  const nowW = measure(now, ss, { font: MONO }) + ss * 1.8;
  // the real Outstanding card after the fixed run, which paid Oakline Coffee ($3,860.50): right
  // of the panel on 16:9, under it on the narrow frames
  const ow = pick(shape, 520, 400, 600) * u;
  const ob = windowBox(0, 0, ow, OUT_CROP);
  const oh = OUT_CROP[3] * ob.s;
  const oxy = pick(
    shape,
    [ed.x + ed.w + 50 * u, ed.y + e.h / 2 - oh / 2 + 60 * u],
    [W / 2 - ow / 2, ed.y + e.h + 60 * u],
    [W / 2 - ow / 2, ed.y + e.h + 100 * u],
  );
  const ls = pick(shape, 30, 28, 34) * u;
  const op = pop(t, 1.6, 2, 10);
  const sh = shake(t, [{ at: 1.25, amp: 10, dur: 0.3 }], u);
  const cam = { x: W / 2, y: H / 2, z: logScale(1.05, 1, ramp(t, -0.2, 0.5, LAND)), deg: 0 };
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <Ground t={t + 9} W={W} H={H} u={u} seed="ch" />
        <Cam W={W} H={H} {...cam} sh={sh}>
          <Trail d={gp} head={sweep} tail={0} width={ed.size * 0.2} bloom={false} />
          {e.svg}
          {sweep > 0 && sweep < 1 ? (
            <Spark
              x={gx}
              y={lerp(e.rowY(0), e.rowY(rows.length - 1), sweep)}
              r={ed.size * 0.34}
              glow={false}
            />
          ) : null}
          <Sticker
            t={t}
            at={1.25}
            x={ed.x + ed.w - nowW / 2 - ed.size * 0.4}
            y={quietY(rows, e)}
            text={now}
            size={ss}
            fill={PINK}
            ink={NIGHT}
            rot={-2}
          />
        </Cam>
        {op > 0 ? (
          <text
            x={oxy[0] + ow / 2}
            y={oxy[1] - ls * 0.9}
            fontFamily={SANS}
            fontWeight={600}
            fontSize={ls}
            fill={INDIGO}
            textAnchor="middle"
            opacity={clamp(op * 2)}
          >
            Oakline Coffee marked paid
          </text>
        ) : null}
        {op > 0 ? (
          <g
            transform={`translate(${oxy[0] + ow / 2} ${oxy[1] + oh / 2}) scale(${0.7 + 0.3 * op}) rotate(${(1 - op) * 8 + 3}) translate(${-(oxy[0] + ow / 2)} ${-(oxy[1] + oh / 2)})`}
          >
            <rect
              x={oxy[0] - 10 * u}
              y={oxy[1] - 10 * u}
              width={ow + 20 * u}
              height={oh + 20 * u}
              rx={18 * u}
              fill={PAPER}
            />
            <rect x={oxy[0] + 4 * u} y={oxy[1] + 8 * u} width={ow} height={oh} rx={14 * u} fill={PINK} />
          </g>
        ) : null}
      </Svg>
      {op > 0 ? (
        <AbsoluteFill
          style={{
            transformOrigin: `${oxy[0] + ow / 2}px ${oxy[1] + oh / 2}px`,
            transform: `scale(${0.7 + 0.3 * op}) rotate(${(1 - op) * 8 + 3}deg)`,
          }}
        >
          <Shot
            W={W}
            H={H}
            src={iv.shots['2-fixed']}
            x={oxy[0]}
            y={oxy[1]}
            w={ow}
            crop={OUT_CROP}
            radius={12 * u}
          />
        </AbsoluteFill>
      ) : null}
      <Svg W={W} H={H} u={u}>
        <Step
          t={t}
          n="4"
          text={pick(shape, 'Run it again: now they run.', 'Run it again.', 'Run it again.')}
          W={W}
          u={u}
          shape={shape}
        />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// The montage: one second each, a caption of a few words, a real piece of the product

function MontageFrame({ t, W, H, u, shape, caption, dark = false, children, seed }) {
  const size = pick(shape, 76, 62, 72) * u;
  return (
    <g>
      <Ground t={t} W={W} H={H} u={u} dark={dark} seed={seed} />
      <Cam
        W={W}
        H={H}
        x={W / 2}
        y={H / 2}
        z={logScale(1.06, 1, ramp(t, -0.2, 0.4, LAND)) * logScale(1, 1.03, ramp(t, 0.4, 1, GLIDE))}
      >
        {children}
      </Cam>
      <Title
        id={`mf-${seed}`}
        t={t}
        at={-0.05}
        text={caption}
        x={W / 2}
        y={pick(shape, 150, 140, 330) * u}
        size={size}
        fill={dark ? PAPER : INDIGO}
      />
    </g>
  );
}

// the `lightpath open` page around getSummary; the narrow frames crop to the gutter and line starts
const OPEN_WIDE = [47, 166, 560, 240];
const OPEN_NARROW = [57, 214, 350, 306]; // lines 14-28 with their ran / not run marks

export function Open({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const OPEN_CROP = pick(shape, OPEN_WIDE, OPEN_NARROW, OPEN_NARROW);
  const w = pick(shape, 1400, 760, 1010) * u;
  const b = windowBox(W / 2 - w / 2, pick(shape, 330, 250, 560) * u, w, OPEN_CROP);
  const cs = pick(shape, 40, 32, 40) * u;
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <MontageFrame t={t} W={W} H={H} u={u} shape={shape} caption="Every trace as a page." seed="op">
          <WindowBack b={b} u={u} url=".lightpath/html · lightpath open" />
        </MontageFrame>
      </Svg>
      <Shot
        W={W}
        H={H}
        cam={{
          x: W / 2,
          y: H / 2,
          z: logScale(1.06, 1, ramp(t, -0.2, 0.4, LAND)) * logScale(1, 1.03, ramp(t, 0.4, 1, GLIDE)),
        }}
        src={iv.openPage}
        imgW={1280}
        x={b.x}
        y={b.pageY}
        w={b.w}
        crop={OPEN_CROP}
      />
      <Svg W={W} H={H} u={u}>
        <Cam
          W={W}
          H={H}
          x={W / 2}
          y={H / 2}
          z={logScale(1.06, 1, ramp(t, -0.2, 0.4, LAND)) * logScale(1, 1.03, ramp(t, 0.4, 1, GLIDE))}
        >
          <WindowEdge b={b} u={u} />
        </Cam>
        <Sticker
          t={t}
          at={0.3}
          x={W / 2}
          y={b.y + b.h + cs * 1.4}
          text="npx @lightpath-dev/cli open last"
          size={cs}
          rot={-3}
        />
      </Svg>
    </AbsoluteFill>
  );
}

export function Follow({ story }) {
  const { t, W, H, u, shape } = useClock();
  const f = story.invoices.follow;
  // the narrow frames drop the trailing "(node, 4 ms)" so a poll fits one row at phone size
  const lines = [f.start, ...f.polls]
    .map((l) => l.replace(/^request: /, ''))
    .map((l) => (shape === 'wide' ? l : l.replace(/\s+\([^)]*\)$/, '')));
  const cs = pick(shape, 36, 30, 40) * u;
  const n = Math.floor((pick(shape, 1500, 980, W - 90 * u) - cs * 1.8) / (cs * MONO_W));
  const shown = lines.map((l) => (l.length > n ? `${l.slice(0, n - 1)}…` : l));
  const cw = Math.min(
    pick(shape, 1500, 980, W - 90 * u),
    Math.max(...shown.map((l) => l.length)) * MONO_W * cs + cs * 1.8,
  );
  const y = pick(shape, 340, 330, 640) * u;
  return (
    <Svg W={W} H={H} u={u}>
      <MontageFrame t={t} W={W} H={H} u={u} shape={shape} caption="It follows job polls." dark seed="fo">
        <Terminal
          t={t}
          at={-0.1}
          x={W / 2 - cw / 2}
          y={y}
          w={cw}
          size={cs}
          title={'run_action · follow: "/api/exports/"'}
          lines={shown}
        />
      </MontageFrame>
      <Sticker
        t={t}
        at={0.3}
        x={W / 2}
        y={y + terminalH(shown.length, cs) + cs * 1.6}
        text="follow-up"
        size={cs * 1.1}
        fill={PINK}
        ink={NIGHT}
        rot={-4}
      />
    </Svg>
  );
}

export function Duo({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const pw = iv.pwCall.map((l, i) => (i === 0 ? `› ${l}` : l));
  const cs = fitTall(shape, pick(shape, 36, 30, 40) * u, pw, W, u);
  const cw = Math.max(...pw.map((l) => l.length)) * MONO_W * cs + cs * 1.8;
  const y = pick(shape, 300, 280, 600) * u;
  return (
    <Svg W={W} H={H} u={u}>
      <MontageFrame t={t} W={W} H={H} u={u} shape={shape} caption="Playwright MCP clicks too." seed="du">
        <Terminal
          t={t}
          at={-0.1}
          x={W / 2 - cw / 2}
          y={y}
          w={cw}
          size={cs}
          title="Playwright MCP"
          lines={pw}
        />
      </MontageFrame>
      <Sticker
        t={t}
        at={0.3}
        x={W / 2}
        y={y + terminalH(pw.length, cs) + cs * 2.2}
        text={iv.three.getSummary.trim()}
        size={cs * 1.25}
        fill={PINK}
        ink={NIGHT}
        rot={3}
        sub="traced by Lightpath"
      />
    </Svg>
  );
}

export function Login({ story }) {
  const { t, W, H, u, shape } = useClock();
  const help = story.invoices.login.replace(/^login \[url\]\s+/, '');
  const cs = pick(shape, 40, 32, 40) * u;
  const words = help.split(' ');
  // the help line set in two or three rows
  const rows = [];
  for (const w of words) {
    const last = rows.at(-1);
    if (last && `${last} ${w}`.length <= pick(shape, 44, 34, 30)) rows[rows.length - 1] = `${last} ${w}`;
    else rows.push(w);
  }
  const lines = ['$ npx @lightpath-dev/cli login', ...rows.map((r) => `  ${r}`)];
  const ls = fitTall(shape, cs, lines, W, u);
  const cw = Math.max(...lines.map((l) => l.length)) * MONO_W * ls + ls * 1.8;
  return (
    <Svg W={W} H={H} u={u}>
      <MontageFrame t={t} W={W} H={H} u={u} shape={shape} caption="Sign in once." dark seed="lg">
        <Terminal
          t={t}
          at={-0.1}
          x={W / 2 - cw / 2}
          y={pick(shape, 330, 320, 620) * u}
          w={cw}
          size={ls}
          title="terminal"
          lines={lines}
          dark={false}
        />
      </MontageFrame>
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// The claim, and the end card

export function Claim() {
  const { t, W, H, u, shape } = useClock();
  const size = pick(shape, 92, 72, 82) * u;
  const rows = pick(
    shape,
    ['Debug with the code that ran,', 'not the code you read.'],
    ['Debug with the', 'code that ran,', 'not the code', 'you read.'],
    ['Debug with the', 'code that ran,', 'not the code', 'you read.'],
  );
  const top = H / 2 - ((rows.length - 1) * size * 1.15) / 2 + size * 0.3;
  const half = Math.ceil(rows.length / 2);
  return (
    <Svg W={W} H={H} u={u}>
      <Ground t={t} W={W} H={H} u={u} dark seed="cl" />
      {rows.map((r, i) => (
        <Title
          key={r}
          id={`cl${i}`}
          t={t}
          at={0.05 + i * 0.12 + (i >= half ? 0.25 : 0)}
          text={r}
          x={W / 2}
          y={top + i * size * 1.15}
          size={size}
          fill={i < half ? PAPER : PINK}
        />
      ))}
    </Svg>
  );
}

export function End({ story }) {
  const { t, W, H, u, shape } = useClock();
  const lw = pick(shape, 760, 640, 720) * u;
  const lh = lw * (story.lockup.h / story.lockup.w);
  const top = H * pick(shape, 0.17, 0.17, 0.24);
  const run = ramp(t, 0.0, 0.6, GLIDE);
  const land = t >= 0.6;
  const wp = ramp(t, 0.6, 0.9, LAND);
  const sh = shake(t, [{ at: 0.6, amp: 10, dur: 0.3 }], u);
  const cmd = pick(
    shape,
    ['npx @lightpath-dev/cli init --agent claude-code'],
    ['npx @lightpath-dev/cli init', '--agent claude-code'],
    ['npx @lightpath-dev/cli init', '--agent claude-code'],
  );
  const cs = pick(shape, 46, 42, 46) * u;
  const cw = Math.max(...cmd.map((l) => l.length)) * MONO_W * cs + cs * 2;
  const ch = cmd.length * cs * 1.45 + cs * 1.0;
  const cy = top + lh + pick(shape, 80, 70, 110) * u;
  const cp = pop(t, 1.0, 2, 10);
  const us = pick(shape, 46, 44, 48) * u;
  const after = cy + ch + us * 1.6;
  // the pointer clicks the command box (to copy it) and leaves the frame
  const hit = [W / 2 + cw * 0.42, cy + ch * 0.9];
  const ptr =
    t < 2.2
      ? pointerAt(t, [W * 0.85, H * 0.95], hit, { start: 1.3, arrive: 1.85, press: 1.9 })
      : pointerAt(t, hit, [W * 1.08, H * 1.06], { start: 2.2, arrive: 2.7 });
  return (
    <Svg W={W} H={H} u={u}>
      <Ground t={t} W={W} H={H} u={u} seed="en" />
      <Cam W={W} H={H} x={W / 2} y={H / 2} z={logScale(1.1, 1, ramp(t, -0.2, 0.9, LAND))} sh={sh}>
        <g
          transform={`translate(${W / 2} ${top + lh / 2}) scale(${land ? logScale(1.1, 1, wp) : 1}) translate(${-W / 2} ${-(top + lh / 2)})`}
        >
          <Lockup x={W / 2 - lw / 2} y={top} w={lw} story={story} p={run} word={land} t={t} t0={0.6} />
        </g>
      </Cam>
      {cp > 0 ? (
        <g
          transform={`translate(${W / 2} ${cy + ch / 2}) scale(${0.75 + 0.25 * cp}) translate(${-W / 2} ${-(cy + ch / 2)})`}
          opacity={clamp(cp * 3)}
        >
          <rect
            x={W / 2 - cw / 2 + 10 * u}
            y={cy + 14 * u}
            width={cw}
            height={ch}
            rx={cs * 0.7}
            fill={PINK}
          />
          <rect x={W / 2 - cw / 2} y={cy} width={cw} height={ch} rx={cs * 0.7} fill={INDIGO} />
          {cmd.map((l, i) => (
            <text
              key={l}
              x={W / 2}
              y={cy + cs * 1.25 + i * cs * 1.45}
              fontFamily={MONO}
              fontSize={cs}
              fill={PAPER}
              textAnchor="middle"
            >
              {l}
            </text>
          ))}
        </g>
      ) : null}
      <Title
        id="en-a"
        t={t}
        at={1.15}
        text="or cursor · vscode · kiro"
        x={W / 2}
        y={after}
        size={us * 0.85}
        fill={INDIGO}
        font={MONO}
        weight={400}
      />
      <Title
        id="en-b"
        t={t}
        at={1.3}
        text="github.com/Unknown-333/Lightpath"
        x={W / 2}
        y={after + us * 1.45}
        size={us}
        fill={INDIGO}
      />
      <Title
        id="en-c"
        t={t}
        at={1.45}
        text="free · local · MIT"
        x={W / 2}
        y={after + us * 3.2}
        size={us * 1.5}
        fill={PINK}
      />
      <Ripple t={t} at={1.9} x={hit[0]} y={hit[1]} u={u} />
      {t > 1.3 && t < 2.7 ? <Pointer x={ptr.x} y={ptr.y} s={1.6 * u} scale={ptr.scale} /> : null}
    </Svg>
  );
}
