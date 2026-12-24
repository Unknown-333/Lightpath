// The v4 film: no character. The viewer's own screen is the stage: the browser, the editor, the
// agent's tool answers. Flat "hero section" motion graphics in the brand inks, with stickers that
// pop on with a spring and blow away, light/dark contrast between shots, and wipes and match cuts.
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
  SpeedLines,
  shake,
  Trail,
  useClock,
} from './kit.jsx';
import { Pointer, pagePoint, Shot, Svg, WindowBack, WindowEdge, windowBox } from './layers.jsx';
import { CHECK, HABIT, HABIT_FILES, HOOK } from './timeline.js';

const pick = (shape, wide, square, tall) => (shape === 'wide' ? wide : shape === 'square' ? square : tall);

/** A spring from 0 to 1 that starts at `at`: quick, with one soft overshoot (the sticker pop). */
export const pop = (t, at, freq = 2.1, damp = 9) =>
  t < at ? 0 : 1 - Math.exp(-damp * (t - at)) * Math.cos(2 * Math.PI * freq * (t - at));

// ---------------------------------------------------------------------------------------------
// Pieces

/**
 * A die-cut sticker: a pill with a thick paper edge and a hard shadow, popping on with a spring
 * from `at`. Text is set flat (never blurred).
 */
function Sticker({
  t,
  at,
  x,
  y,
  text,
  size,
  fill = INDIGO,
  ink = PAPER,
  rot = -6,
  font = MONO,
  weight = 600,
  shadow = NIGHT,
  sub = null,
}) {
  const p = pop(t, at);
  if (p <= 0) return null;
  const w = measure(text, size, { font, weight }) + size * 1.3;
  const h = size * (sub ? 2.9 : 1.75);
  const e = size * 0.2;
  const r = h / 2;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot + (1 - p) * -24}) scale(${p})`}>
      <rect
        x={-w / 2 - e + size * 0.18}
        y={-h / 2 - e + size * 0.24}
        width={w + 2 * e}
        height={h + 2 * e}
        rx={r + e}
        fill={shadow}
        opacity={0.55}
      />
      <rect x={-w / 2 - e} y={-h / 2 - e} width={w + 2 * e} height={h + 2 * e} rx={r + e} fill={PAPER} />
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={r} fill={fill} />
      <text
        x={0}
        y={sub ? -size * 0.12 : size * 0.36}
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
          x={0}
          y={size * 1.05}
          fontFamily={SANS}
          fontWeight={400}
          fontSize={size * 0.62}
          fill={ink}
          textAnchor="middle"
          opacity={0.85}
        >
          {sub}
        </text>
      ) : null}
    </g>
  );
}

/** A title line in the frame's own ink, risen from a mask. */
const Title = (p) => <Reveal {...p} />;

/** The moment number: a pink dot that pops on, with the caption beside it. */
function Moment({ t, at = 0.05, n, text, W, u, shape, dark, out }) {
  const size = pick(shape, 64, 54, 62) * u;
  const y = pick(shape, 118, 112, 300) * u;
  const w = measure(text, size);
  const r = size * 0.64;
  const cx = W / 2 - w / 2 - r * 1.5;
  const p = pop(t, at);
  const gone = t > out ? ramp(t, out, out + 0.18, EXIT) : 0;
  return (
    <g>
      {p > 0 && gone < 1 ? (
        <g transform={`translate(${cx + r * 0.7} ${y - size * 0.34}) scale(${p * (1 - gone)})`}>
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
        id={`m${n}-${at}`}
        t={t}
        at={at + 0.04}
        text={text}
        x={W / 2 + r * 0.9}
        y={y}
        size={size}
        fill={dark ? PAPER : INDIGO}
        out={out}
      />
    </g>
  );
}

/**
 * The editor: a code panel seen head-on, the viewer's own editor. rows: [{ n, l }] or null for a
 * fold. state(i, row): 'plain' | 'lit' (ran) | 'dim' (did not run) | 'add' (the fix). Lines longer
 * than the panel are clipped by its edge, as an editor does. Returns the SVG and the geometry.
 */
function codePanel({ id, x, y, w, size, title, rows, state, add = 1 }) {
  const lh = size * 1.52;
  const head = size * 1.9;
  const pad = size * 0.9;
  const h = head + rows.length * lh + size * 0.7;
  const rowY = (i) => y + head + size * 0.35 + i * lh + lh / 2;
  const svg = (
    <g>
      <defs>
        <clipPath id={`${id}-clip`}>
          <rect x={x} y={y} width={w} height={h} rx={size * 0.6} />
        </clipPath>
      </defs>
      <rect x={x + size * 0.45} y={y + size * 0.55} width={w} height={h} rx={size * 0.6} fill={INDIGO} />
      <rect x={x} y={y} width={w} height={h} rx={size * 0.6} fill={PAPER} />
      <g clipPath={`url(#${id}-clip)`}>
        <rect x={x} y={y} width={w} height={head} fill={INDIGO} />
        {[0, 1, 2].map((k) => (
          <circle
            key={k}
            cx={x + pad * 0.7 + k * size * 0.62}
            cy={y + head / 2}
            r={size * 0.16}
            fill={INDIGO_TINT}
          />
        ))}
        <text
          x={x + pad * 0.7 + size * 2.2}
          y={y + head * 0.66}
          fontFamily={MONO}
          fontSize={size * 0.82}
          fill={PAPER}
        >
          {title}
        </text>
        {rows.map((row, i) => {
          const s = row ? state(i, row) : 'plain';
          const top = rowY(i) - lh / 2;
          const on = s === 'lit' || s === 'add';
          const text = row ? `${String(row.n).padStart(2)}  ${row.l}` : '    ⋯';
          return (
            <g key={`r${top}`}>
              {on ? (
                <g opacity={s === 'add' ? add : 1}>
                  <rect x={x} y={top} width={w} height={lh} fill={PINK_TINT} />
                  <rect x={x} y={top} width={size * 0.3} height={lh} fill={PINK} />
                </g>
              ) : null}
              <text
                x={x + pad}
                y={top + lh * 0.7}
                fontFamily={MONO}
                fontSize={size}
                fontWeight={on ? 600 : 400}
                fill={s === 'dim' ? MAUVE : INDIGO}
                xmlSpace="preserve"
              >
                {s === 'add' ? `+${text.slice(1)}` : text}
              </text>
            </g>
          );
        })}
      </g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={size * 0.6}
        fill="none"
        stroke={INDIGO}
        strokeWidth={size * 0.12}
      />
    </g>
  );
  return { svg, h, rowY, lh, pad };
}

/** getSummary as rows: all of 14-28 on 9:16, folded to 14-18 ⋯ 26-28 on the wider cuts. */
function summaryRows(story, shape) {
  const c = story.invoices.code;
  return shape === 'tall' ? c : [...c.slice(0, 5), null, ...c.slice(12)];
}

/** The editor layout shared by every getSummary shot, so the cuts between them match. */
function editorBox(shape, W, _H, u) {
  const w = pick(shape, 1560, 1000, 1000) * u;
  const size = pick(shape, 46, 38, 42) * u;
  return { x: W / 2 - w / 2, y: pick(shape, 220, 210, 470) * u, w, size };
}

/** A circle wipe of `color` growing from (cx, cy) over [a, b]. */
function Iris({ t, a, b, cx, cy, W, H, color }) {
  const p = ramp(t, a, b, EXIT);
  if (p <= 0) return null;
  return <circle cx={cx} cy={cy} r={Math.hypot(W, H) * 1.05 * p} fill={color} />;
}

/** A slanted bar wipe of `color` across the frame over [a, b] (in: covers; it leaves in the next shot). */
function BarWipe({ t, a, b, W, H, color, out = false }) {
  const p = out ? ramp(t, a, b, LAND) : ramp(t, a, b, EXIT);
  if ((!out && p <= 0) || (out && p >= 1)) return null;
  const k = H * 0.35;
  const x0 = out ? lerp(-k, W + k, p) : -k - W;
  const x1 = out ? W + 2 * k : lerp(-k, W + 2 * k, p);
  return <path d={`M${x0} 0H${x1}L${x1 - k} ${H}H${x0 - k}Z`} fill={color} />;
}

/** The light's run down the editor gutter. With the bug it leaves at line 15 and comes back at 28. */
function gutterPath(e, ed, rows, bug) {
  const gx = ed.x + e.size * 0.15;
  const iEnd = rows.length - 1;
  if (!bug)
    return [
      [gx, e.rowY(0) - e.lh * 0.5],
      [gx, e.rowY(iEnd)],
    ];
  const out = ed.x - e.size * 3.2;
  return [
    [gx, e.rowY(0) - e.lh * 0.5],
    [gx, e.rowY(1)],
    [out, e.rowY(1) + e.lh * 0.6],
    [out, e.rowY(iEnd) - e.lh * 0.6],
    [gx, e.rowY(iEnd)],
  ];
}

// ---------------------------------------------------------------------------------------------
// 1. hook: the payoff first

export function Hook({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const ed = editorBox(shape, W, H, u);
  const rows = summaryRows(story, shape);
  // the page behind: the real invoices app, the Kestrel Labs row and its Mark as paid button
  const crop = [700, 300, 560, 110];
  const bw = pick(shape, 1100, 900, 1000) * u;
  const b = windowBox(W / 2 - bw / 2, pick(shape, 360, 380, 760) * u, bw, crop);
  const btn = iv.kestrel.button;
  const [px, py] = pagePoint(b, crop, btn.x + btn.width / 2, btn.y + btn.height / 2);
  const panelIn = ramp(t, HOOK.panel, HOOK.panel + 0.28, LAND);
  const pageOut = ramp(t, HOOK.panel, HOOK.panel + 0.3, EXIT);
  const cam = {
    x: W / 2,
    y: H / 2,
    z: logScale(1.06, 1, ramp(t, 0, 0.3)) * logScale(1, 1.03, ramp(t, 0.6, 2, GLIDE)),
    deg: 0,
  };
  const sh = shake(t, [{ at: HOOK.sticker, amp: 12, dur: 0.3 }], u);
  const pressed = t >= HOOK.press && t < HOOK.press + 0.12;
  const ring = ramp(t, HOOK.press, HOOK.press + 0.35, LAND);
  // the editor's rows light up as the light passes
  const lit = (_i, row) => {
    if (row.n === 14) return t >= HOOK.lines[0] ? 'lit' : 'plain';
    if (row.n === 15) return t >= HOOK.lines[1] ? 'lit' : 'plain';
    if (row.n === 28) return t >= HOOK.last ? 'lit' : 'plain';
    return t >= HOOK.dim ? 'dim' : 'plain';
  };
  const dx = (1 - panelIn) * W * 1.1;
  const e = codePanel({
    id: 'hk',
    ...ed,
    x: ed.x + dx,
    title: 'server/services/ledger.ts',
    rows,
    state: lit,
  });
  const gp = gutterPath(e, { ...ed, x: ed.x + dx }, rows, true);
  const run = ramp(t, HOOK.lines[0] - 0.08, HOOK.last, (x) => x);
  const sp = gp.length ? alongPts(gp, run) : null;
  const dimMid = (e.rowY(2) + e.rowY(rows.length - 2)) / 2;
  const tag = iv.one.getSummary.trim().replace(/^getSummary 14-28 ×1 /, '');
  const head = pick(shape, 92, 76, 84) * u;
  const ty = pick(shape, 140, 130, 330) * u;
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <rect width={W} height={H} fill={PAPER} />
        <Cam W={W} H={H} {...cam} sh={sh} x={cam.x + pageOut * 260 * u}>
          {pageOut < 1 ? <WindowBack b={b} u={u} url="localhost:5174 · invoices" /> : null}
        </Cam>
      </Svg>
      {pageOut < 1 ? (
        <Shot
          W={W}
          H={H}
          cam={{ ...cam, x: cam.x + pageOut * 260 * u }}
          sh={sh}
          src={iv.shots['0-start']}
          x={b.x}
          y={b.pageY}
          w={b.w}
          crop={crop}
          opacity={1 - pageOut * 0.6}
        />
      ) : null}
      <Svg W={W} H={H} u={u}>
        <Cam W={W} H={H} {...cam} sh={sh} x={cam.x + pageOut * 260 * u}>
          {pageOut < 1 ? <WindowEdge b={b} u={u} /> : null}
          {ring > 0 && ring < 1 ? (
            <circle
              cx={px}
              cy={py}
              r={(24 + ring * 90) * u}
              fill="none"
              stroke={PINK}
              strokeWidth={(14 * (1 - ring) + 2) * u}
            />
          ) : null}
          {t < HOOK.panel + 0.1 ? <Pointer x={px} y={py} s={u * 1.5 * (pressed ? 0.86 : 1)} /> : null}
        </Cam>
        {panelIn > 0 ? (
          <Cam W={W} H={H} {...cam} sh={sh}>
            {panelIn < 1 ? (
              <SpeedLines
                t={t}
                W={W}
                H={H}
                angle={Math.PI}
                n={26}
                color={INDIGO_TINT}
                seed="hkp"
                opacity={1 - panelIn}
              />
            ) : null}
            <Trail
              d={`M${gp.map((p) => p.join(' ')).join('L')}`}
              head={run}
              tail={0}
              width={e.size * 0.22}
              bloom={false}
            />
            {e.svg}
            {run > 0 && run < 1 && sp ? <Spark x={sp.x} y={sp.y} r={e.size * 0.32} glow={false} /> : null}
            <Sticker
              t={t}
              at={HOOK.sticker}
              x={ed.x + ed.w - measure(tag, ed.size * 1.15, { font: MONO }) * 0.62 - ed.size}
              y={dimMid}
              text={tag}
              size={ed.size * 1.15}
            />
          </Cam>
        ) : null}
        {/* frame 0 already says it (the feed thumbnail); then the payoff */}
        <Title
          id="hk-a"
          t={t + 1}
          at={0}
          text="One click."
          x={W / 2}
          y={ty}
          size={head}
          fill={INDIGO}
          out={1 + HOOK.sticker - 0.1}
        />
        <Title
          id="hk-b"
          t={t}
          at={HOOK.sticker}
          text={pick(shape, 'The exact lines it ran.', 'The exact lines it ran.', 'The lines it ran.')}
          x={W / 2}
          y={ty}
          size={head}
          fill={INDIGO}
        />
        <Iris t={t} a={1.84} b={2.0} cx={ed.x + ed.w * 0.7} cy={dimMid} W={W} H={H} color={NIGHT} />
      </Svg>
    </AbsoluteFill>
  );
}

/** A point at fraction p along a polyline. */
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

// ---------------------------------------------------------------------------------------------
// 2. habit: the old way, as contrast

export function Habit({ story }) {
  const { t, W, H, u, shape } = useClock();
  const files = story.invoices.files;
  const fs = pick(shape, 34, 30, 34) * u;
  const head = pick(shape, 72, 60, 68) * u;
  const ty = pick(shape, 130, 120, 330) * u;
  const blow = (k) => ramp(t, HABIT.blow + k, HABIT.blow + k + 0.42, EXIT);
  const stickers = HABIT_FILES.map((at, i) => {
    const g = (j) => random(`hb-${i}-${j}`);
    const x = W * (0.16 + g(0) * 0.68);
    const y = H * pick(shape, 0.36, 0.34, 0.34) + g(1) * H * pick(shape, 0.44, 0.42, 0.34);
    const name = files[i % files.length];
    const k = blow(g(2) * 0.12);
    if (k >= 1) return null;
    const bx = x - k * k * W * 1.5;
    const by = y - k * H * 0.25 * (g(3) - 0.3);
    return (
      <g
        key={name}
        transform={`translate(${bx} ${by}) rotate(${k * (200 + g(4) * 160)}) scale(${Math.cos(k * Math.PI * 1.3) * 0.4 + 0.6} 1) translate(${-bx} ${-by})`}
      >
        <Sticker
          t={t}
          at={at}
          x={bx}
          y={by}
          text={name}
          size={fs}
          fill={PAPER}
          ink={INDIGO}
          rot={(g(5) - 0.5) * 24}
          weight={400}
        />
      </g>
    );
  });
  const bs = pick(shape, 52, 44, 50) * u;
  const ask = ['Can you click it and', 'tell me what you see?'];
  const bk = blow(0.05);
  const askX = W / 2 - bk * bk * W * 1.6;
  const askY = H * pick(shape, 0.6, 0.62, 0.6);
  const bw = Math.max(...ask.map((l) => measure(l, bs))) + bs * 1.8;
  const bh = bs * 3.2;
  const ap = pop(t, HABIT.ask);
  return (
    <Svg W={W} H={H} u={u}>
      <rect width={W} height={H} fill={NIGHT} />
      {t > HABIT.blow - 0.1 ? (
        <SpeedLines t={t} W={W} H={H} angle={Math.PI} n={40} color={DUSK} seed="blow" speed={4} />
      ) : null}
      <Title
        id="hb-a"
        t={t}
        at={0.0}
        text={pick(shape, 'Without it, your agent reads', 'Without it, your agent', 'Without it, your')}
        x={W / 2}
        y={ty}
        size={head}
        fill={PAPER}
        out={HABIT.blow}
      />
      <Title
        id="hb-b"
        t={t}
        at={0.18}
        text={pick(shape, 'file after file.', 'reads file after file.', 'agent reads file')}
        x={W / 2}
        y={ty + head * 1.15}
        size={head}
        fill={PINK}
        out={HABIT.blow}
      />
      {shape === 'tall' ? (
        <Title
          id="hb-c"
          t={t}
          at={0.3}
          text="after file."
          x={W / 2}
          y={ty + head * 2.3}
          size={head}
          fill={PINK}
          out={HABIT.blow}
        />
      ) : null}
      {stickers}
      {ap > 0 && bk < 1 ? (
        <g transform={`translate(${askX} ${askY}) rotate(${(1 - ap) * -20 + 3 + bk * 160}) scale(${ap})`}>
          <rect x={-bw / 2 + 10 * u} y={-bh / 2 + 14 * u} width={bw} height={bh} rx={bh * 0.32} fill={PINK} />
          <rect
            x={-bw / 2 - 8 * u}
            y={-bh / 2 - 8 * u}
            width={bw + 16 * u}
            height={bh + 16 * u}
            rx={bh * 0.36}
            fill={PAPER}
          />
          <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} rx={bh * 0.32} fill={INDIGO} />
          <path d={`M${-bw * 0.28} ${bh / 2 - 2}l${-30 * u} ${54 * u}l${70 * u} ${-54 * u}Z`} fill={INDIGO} />
          <text
            x={-bw / 2 + bs * 0.9}
            y={-bh / 2 - bs * 0.5}
            fontFamily={SANS}
            fontSize={bs * 0.6}
            fill={INDIGO_TINT}
          >
            your agent
          </text>
          {ask.map((l, i) => (
            <text
              key={l}
              x={0}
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
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 3. name: the light draws the logo; the payoff

const U = 5.781; // one grid unit of the logo in the lockup's own units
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

/** The lockup: the light runs the mark (p 0..1), the node lands, then the real wordmark outline. */
function Lockup({ x, y, w, story, p, word, t0, t, dark = true }) {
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
        <Trail d={MARK_D} head={head} tail={Math.max(0, head - 0.5)} width={2 * U} bloom={false} />
      </g>
      {head > 0 ? <circle cx={2 * U} cy={2 * U} r={2 * U} fill={PINK} /> : null}
      {head >= 1 ? <rect x={10 * U} y={10 * U} width={4 * U} height={4 * U} fill={body} /> : null}
      {head > 0 && head < 1 ? <Spark x={sp.x} y={sp.y} r={1.6 * U} glow={false} /> : null}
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
  const lw = pick(shape, 1000, 800, 820) * u;
  const lh = lw * (story.lockup.h / story.lockup.w);
  const ly = H / 2 - lh * 0.95;
  const run = ramp(t, 0.0, 0.6, GLIDE);
  const land = t >= 0.6;
  const wp = ramp(t, 0.6, 0.9, LAND);
  const sh = shake(t, [{ at: 0.6, amp: 16, dur: 0.35 }], u);
  const ps = pick(shape, 64, 54, 58) * u;
  const pay = pick(
    shape,
    ['See the exact lines one click ran.'],
    ['See the exact lines', 'one click ran.'],
    ['See the exact lines', 'one click ran.'],
  );
  const disc = pop(t, 0.6, 1.6, 7);
  return (
    <Svg W={W} H={H} u={u}>
      <rect width={W} height={H} fill={INDIGO} />
      {disc > 0 ? <circle cx={W / 2} cy={ly + lh / 2} r={Math.max(W, H) * 0.42 * disc} fill={DUSK} /> : null}
      {land && t < 0.85 ? (
        <Burst
          cx={W / 2 - lw / 2 + 12 * U * (lw / story.lockup.w)}
          cy={ly + 12 * U * (lw / story.lockup.w)}
          r0={20 * u}
          r1={(60 + 420 * ramp(t, 0.6, 0.8)) * u}
          points={16}
          seed="nm"
          color={PINK}
        />
      ) : null}
      <Cam W={W} H={H} x={W / 2} y={H / 2} z={logScale(1.18, 1, ramp(t, 0, 0.9, LAND))} sh={sh}>
        <g
          transform={`translate(${W / 2} ${ly + lh / 2}) scale(${land ? logScale(1.12, 1, wp) : 1}) translate(${-W / 2} ${-(ly + lh / 2)})`}
        >
          <Lockup x={W / 2 - lw / 2} y={ly} w={lw} story={story} p={run} word={land} t0={0.6} t={t} />
        </g>
      </Cam>
      {pay.map((row, i) => (
        <Title
          key={row}
          id={`pay${i}`}
          t={t}
          at={0.82 + i * 0.1}
          text={row}
          x={W / 2}
          y={ly + lh + ps * 2.1 + i * ps * 1.2}
          size={ps}
          fill={PAPER}
        />
      ))}
      <BarWipe t={t} a={1.82} b={2.0} W={W} H={H} color={PAPER} />
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 4. click: the bug as a user sees it

const C_CROP = [230, 110, 1030, 290]; // Outstanding and the Kestrel Labs row

export function Click({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  // 9:16: the page is wider than the frame, so the camera starts on the button and pans to the total
  const bw = pick(shape, 1500, 1000, 2000) * u;
  const b = windowBox(W / 2 - bw / 2, pick(shape, 250, 250, 640) * u, bw, C_CROP);
  const btn = iv.kestrel.button;
  const [px, py] = pagePoint(b, C_CROP, btn.x + btn.width / 2, btn.y + btn.height / 2);
  const ob = iv.outstanding.box;
  const [ox, oy] = pagePoint(b, C_CROP, ob.x, ob.y);
  const pan = shape === 'tall' ? ramp(t, 0.85, 1.15, GLIDE) : 0;
  const camX = shape === 'tall' ? lerp(px - 220 * u, ox + ob.width * b.s * 0.5 + 60 * u, pan) : W / 2;
  const clicked = t >= 0.72;
  const m = ramp(t, 0.15, 0.62, GLIDE);
  const pull = ramp(t, 0.55, 0.66, LAND) * (1 - ramp(t, 0.66, 0.72, EXIT));
  const ptr = [lerp(px + 260 * u, px, m) + pull * 18 * u, lerp(py + 200 * u, py, m) + pull * 14 * u];
  const cam = { x: camX, y: H / 2, z: logScale(1, 1.05, ramp(t, 0, 2, GLIDE)), deg: 0 };
  const sh = shake(t, [{ at: 0.72, amp: 10, dur: 0.25 }], u);
  const ring = ramp(t, 0.72, 1.05, LAND);
  const ss = pick(shape, 40, 32, 38) * u;
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <rect width={W} height={H} fill={PAPER} />
        <BarWipe t={t} a={0} b={0.2} W={W} H={H} color={INDIGO} out />
        <Cam W={W} H={H} {...cam} sh={sh}>
          <WindowBack b={b} u={u} url="localhost:5174 · invoices" />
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
        crop={C_CROP}
      />
      <Svg W={W} H={H} u={u}>
        <Cam W={W} H={H} {...cam} sh={sh}>
          <WindowEdge b={b} u={u} />
          {ring > 0 && ring < 1 ? (
            <circle
              cx={px}
              cy={py}
              r={(22 + ring * 80) * u}
              fill="none"
              stroke={PINK}
              strokeWidth={(12 * (1 - ring) + 2) * u}
            />
          ) : null}
          {t < 1.3 ? <Pointer x={ptr[0]} y={ptr[1]} s={u * 1.4 * (t >= 0.66 && t < 0.8 ? 0.86 : 1)} /> : null}
          <Sticker
            t={t}
            at={1.1}
            x={ox + ob.width * b.s * 0.5}
            y={oy + ob.height * b.s + ss * 1.6}
            text={`still ${iv.outstanding.bug}`}
            size={ss}
            rot={-4}
            fill={INDIGO}
          />
        </Cam>
        <Moment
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
          out={1.05}
        />
        <Title
          id="ck-b"
          t={t}
          at={1.15}
          text={pick(
            shape,
            'Outstanding doesn’t move.',
            'Outstanding doesn’t move.',
            'The total doesn’t move.',
          )}
          x={W / 2}
          y={pick(shape, 118, 112, 300) * u}
          size={pick(shape, 64, 54, 62) * u}
          fill={INDIGO}
        />
        <BarWipe t={t} a={1.82} b={2.0} W={W} H={H} color={INDIGO} />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 5. trace: what the click ran

function ToolCard({ t, at, x, y, w, size, lines, dark = false, title }) {
  const p = pop(t, at, 2.2, 10);
  if (p <= 0) return null;
  const lh = size * 1.5;
  const h = (title ? lh * 1.1 : 0) + lines.length * lh + size * 1.1;
  return (
    <g
      transform={`translate(${x + w / 2} ${y + h / 2}) scale(${0.6 + 0.4 * p}) rotate(${(1 - p) * -8}) translate(${-(x + w / 2)} ${-(y + h / 2)})`}
      opacity={clamp(p * 3)}
    >
      <rect
        x={x + size * 0.4}
        y={y + size * 0.5}
        width={w}
        height={h}
        rx={size * 0.6}
        fill={dark ? NIGHT : INDIGO}
        opacity={0.6}
      />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={size * 0.6}
        fill={dark ? NIGHT : PAPER}
        stroke={dark ? DUSK : INDIGO}
        strokeWidth={size * 0.1}
      />
      {title ? (
        <text
          x={x + size * 0.8}
          y={y + lh * 0.95}
          fontFamily={MONO}
          fontWeight={600}
          fontSize={size * 0.9}
          fill={dark ? INDIGO_TINT : INDIGO}
        >
          {title}
        </text>
      ) : null}
      {lines.map((l, i) => (
        <text
          key={`${l}${y}`}
          x={x + size * 0.8}
          y={y + (title ? lh * 1.1 : 0) + size * 0.55 + (i + 0.72) * lh}
          fontFamily={MONO}
          fontSize={size}
          fill={dark ? PAPER : INDIGO}
          xmlSpace="preserve"
        >
          {l}
        </text>
      ))}
    </g>
  );
}

export function TraceShot({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const one = iv.one;
  const cs = pick(shape, 40, 32, 38) * u;
  const call = iv.call1.map((l, i) => (i === 0 ? `› ${l}` : l));
  const cw = Math.max(...call.map((l) => l.length)) * MONO_W * cs + cs * 1.8;
  const ts = pick(shape, 44, 34, 38) * u;
  const n = pick(shape, 52, 40, 40);
  const tr = [one.header, one.request, one.file, one.getSummary, one.markPaid].flatMap((l) => softWrap(l, n));
  const tw = Math.min(W - 80 * u, Math.max(...tr.map((l) => l.length)) * MONO_W * ts + ts * 2);
  const tx = W / 2 - tw / 2;
  const cy = pick(shape, 210, 190, 450) * u;
  const ty = cy + call.length * cs * 1.5 + cs * 2.6;
  const litIdx = tr.indexOf(one.getSummary);
  const litRowY = ty + ts * 0.55 + (litIdx + 0.25) * ts * 1.5;
  const cut = t >= 1.3;
  // B: the match cut into the editor, the same layout as the hook
  const ed = editorBox(shape, W, H, u);
  const rows = summaryRows(story, shape);
  const e = codePanel({
    id: 'tr',
    ...ed,
    title: 'server/services/ledger.ts',
    rows,
    state: (_i, row) => (row.n <= 15 || row.n === 28 ? 'lit' : 'dim'),
  });
  const dimMid = (e.rowY(2) + e.rowY(rows.length - 2)) / 2;
  const tag = one.getSummary.trim().replace(/^getSummary 14-28 ×1 /, '');
  const zin = ramp(t, 1.3, 1.55, LAND);
  const camA = { x: W / 2, y: H / 2, z: logScale(1, 1.04, ramp(t, 0, 1.3, GLIDE)), deg: 0 };
  const sh = shake(
    t,
    [
      { at: 0.9, amp: 10, dur: 0.25 },
      { at: 1.7, amp: 12, dur: 0.3 },
    ],
    u,
  );
  return (
    <Svg W={W} H={H} u={u}>
      <rect width={W} height={H} fill={INDIGO} />
      {!cut ? (
        <Cam W={W} H={H} {...camA} sh={sh}>
          <ToolCard t={t} at={0.08} x={W / 2 - cw / 2} y={cy} w={cw} size={cs} lines={call} />
          {t >= 0.5 ? (
            <g
              transform={`translate(0 ${(1 - ramp(t, 0.5, 0.75, LAND)) * 120 * u})`}
              opacity={ramp(t, 0.5, 0.6)}
            >
              <rect
                x={tx}
                y={ty - ts * 0.4}
                width={tw}
                height={tr.length * ts * 1.5 + ts * 1.2}
                rx={ts * 0.6}
                fill={NIGHT}
              />
              {t >= 0.9 ? (
                <rect
                  x={tx}
                  y={litRowY - ts * 1.02}
                  width={tw * ramp(t, 0.9, 1.0)}
                  height={ts * 1.5}
                  fill={PINK_TINT}
                />
              ) : null}
              {tr.map((l, i) => (
                <text
                  key={`t${l}`}
                  x={tx + ts}
                  y={ty + ts * 0.55 + (i + 0.25) * ts * 1.5}
                  fontFamily={MONO}
                  fontSize={ts}
                  fontWeight={i === litIdx && t >= 0.95 ? 600 : 400}
                  fill={i === litIdx && t >= 0.95 ? INDIGO : PAPER}
                  xmlSpace="preserve"
                >
                  {l}
                </text>
              ))}
            </g>
          ) : null}
        </Cam>
      ) : (
        <Cam W={W} H={H} x={W / 2} y={H / 2} z={logScale(1.3, 1, zin)} sh={sh}>
          <rect width={W} height={H} fill={PAPER} />
          {e.svg}
          <Sticker
            t={t}
            at={1.7}
            x={ed.x + ed.w - measure(tag, ed.size * 1.15, { font: MONO }) * 0.62 - ed.size}
            y={dimMid}
            text={tag}
            size={ed.size * 1.15}
          />
        </Cam>
      )}
      <Moment
        t={t}
        n="2"
        text={pick(
          shape,
          'The trace: lines 16-27 never ran.',
          'Lines 16-27 never ran.',
          'Lines 16-27 never ran.',
        )}
        W={W}
        u={u}
        shape={shape}
        dark={!cut}
        out={1.25}
      />
      {cut ? (
        <Title
          id="tr-b"
          t={t}
          at={1.35}
          text={pick(shape, 'The early return skips the totals.', 'It returns early.', 'It returns early.')}
          x={W / 2}
          y={pick(shape, 118, 112, 300) * u}
          size={pick(shape, 64, 54, 62) * u}
          fill={INDIGO}
        />
      ) : null}
      <BarWipe t={t} a={2.32} b={2.5} W={W} H={H} color={PAPER} />
    </Svg>
  );
}

/** A terminal-style soft wrap at a space, or after a slash; the rest indented 4 more. */
function softWrap(l, n, pad = /^ */.exec(l)[0].length + 4) {
  if (l.length <= n) return [l];
  let at = l.lastIndexOf(' ', n);
  if (at <= pad) at = l.lastIndexOf('/', n - 1) + 1;
  if (at <= pad) return [l.slice(0, n)];
  const keep = l[at - 1] === '/' ? at : at;
  return [l.slice(0, keep).trimEnd(), ...softWrap(`${' '.repeat(pad)}${l.slice(keep).trimStart()}`, n, pad)];
}

// ---------------------------------------------------------------------------------------------
// 6. fix: one line in markPaid

export function Fix({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const ed = editorBox(shape, W, H, u);
  const all = iv.markPaidCode;
  const fixAt = all.findIndex((r) => r.fix);
  const inP = ramp(t, 0.6, 0.85, LAND);
  // before the fix line lands, the rows below it sit one row up; they slide down to make room
  const rows = t < 0.6 ? all.filter((r) => !r.fix) : all;
  const e = codePanel({
    id: 'fx',
    ...ed,
    y: ed.y + pick(shape, 40, 40, 100) * u,
    title: 'server/services/ledger.ts · markPaid',
    rows,
    state: (_i, row) => (row.fix ? 'add' : 'plain'),
    add: inP,
  });
  const fy = e.rowY(fixAt);
  const sh = shake(t, [{ at: 0.6, amp: 12, dur: 0.3 }], u);
  const cam = {
    x: W / 2,
    y: lerp(H / 2, fy, 0.2 * ramp(t, 0.5, 2, GLIDE)),
    z: logScale(1, 1.06, ramp(t, 0.5, 2, GLIDE)),
    deg: 0,
  };
  return (
    <Svg W={W} H={H} u={u}>
      <rect width={W} height={H} fill={PAPER} />
      <BarWipe t={t} a={0} b={0.2} W={W} H={H} color={PAPER} out />
      <Cam W={W} H={H} {...cam} sh={sh}>
        <g transform={`translate(${(1 - ramp(t, 0, 0.3, LAND)) * W} 0)`}>{e.svg}</g>
        <Sticker
          t={t}
          at={0.75}
          x={ed.x + ed.w - ed.size * 3.2}
          y={ed.y + pick(shape, 40, 40, 100) * u}
          text="+1 line"
          size={ed.size * 1.1}
          fill={PINK}
          ink={NIGHT}
          rot={6}
        />
      </Cam>
      <Moment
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
      <Iris t={t} a={1.84} b={2.0} cx={ed.x + ed.w - ed.size * 4.5} cy={fy} W={W} H={H} color={INDIGO} />
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 7. check: run it again; the lines run

export function Check({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const cs = pick(shape, 40, 32, 38) * u;
  const call = iv.call2.map((l, i) => (i === 0 ? `› ${l}` : l));
  const cw = Math.max(...call.map((l) => l.length)) * MONO_W * cs + cs * 1.8;
  const now = iv.two.nowRuns.trim().replace(/^server\/services\/ledger\.ts /, '');
  const ed = editorBox(shape, W, H, u);
  const rows = summaryRows(story, shape);
  const inEd = t >= CHECK.sweep - 0.15;
  const sweep = ramp(t, CHECK.sweep, CHECK.sweepEnd, (x) => x);
  const e = codePanel({
    id: 'ck',
    ...ed,
    title: 'server/services/ledger.ts',
    rows,
    state: (i) => (i / (rows.length - 1) <= sweep + 1e-6 ? 'lit' : 'plain'),
  });
  const gp = gutterPath(e, ed, rows, false);
  const sp = alongPts(gp, sweep);
  const sh = shake(
    t,
    [
      { at: CHECK.answer, amp: 16, dur: 0.35 },
      { at: CHECK.sweepEnd, amp: 12, dur: 0.3 },
    ],
    u,
  );
  const ss = pick(shape, 60, 46, 52) * u;
  const dimMid = (e.rowY(2) + e.rowY(rows.length - 2)) / 2;
  const ms = pick(shape, 40, 32, 38) * u;
  return (
    <Svg W={W} H={H} u={u}>
      <rect width={W} height={H} fill={inEd ? PAPER : INDIGO} />
      {!inEd ? <Iris t={-t} a={-0.2} b={0} cx={W / 2} cy={H / 2} W={W} H={H} color={INDIGO} /> : null}
      {!inEd ? (
        <Cam W={W} H={H} x={W / 2} y={H / 2} z={logScale(1, 1.04, ramp(t, 0, 1, GLIDE))} sh={sh}>
          <ToolCard
            t={t}
            at={0.08}
            x={W / 2 - cw / 2}
            y={pick(shape, 230, 200, 470) * u}
            w={cw}
            size={cs}
            lines={call}
          />
          <Sticker
            t={t}
            at={CHECK.answer}
            x={W / 2}
            y={H * pick(shape, 0.72, 0.72, 0.62)}
            text={now}
            size={ss}
            fill={PINK}
            ink={NIGHT}
            rot={-3}
          />
        </Cam>
      ) : (
        <Cam
          W={W}
          H={H}
          x={W / 2}
          y={H / 2}
          z={logScale(1.2, 1, ramp(t, CHECK.sweep - 0.15, CHECK.sweep + 0.1, LAND))}
          sh={sh}
        >
          <Trail
            d={`M${gp.map((p) => p.join(' ')).join('L')}`}
            head={sweep}
            tail={0}
            width={e.size * 0.22}
            bloom={false}
          />
          {e.svg}
          {sweep > 0 && sweep < 1 ? <Spark x={sp.x} y={sp.y} r={e.size * 0.32} glow={false} /> : null}
          <Sticker
            t={t}
            at={CHECK.sweepEnd}
            x={ed.x + ed.w - measure(now, ed.size * 1.1, { font: MONO }) * 0.6 - ed.size}
            y={dimMid}
            text={now}
            size={ed.size * 1.1}
            fill={PINK}
            ink={NIGHT}
            rot={-5}
          />
          <Sticker
            t={t}
            at={CHECK.money}
            x={ed.x + ed.w * 0.3}
            y={e.rowY(rows.length - 1) + e.lh * 2.6}
            text={`Outstanding ${iv.outstanding.fixed}`}
            size={ms}
            fill={INDIGO}
            rot={4}
            sub={`was ${iv.outstanding.bug}`}
          />
        </Cam>
      )}
      <Moment
        t={t}
        n="4"
        text={pick(shape, 'Run it again: they run now.', 'Run it again: they run.', 'Run it again.')}
        W={W}
        u={u}
        shape={shape}
        dark={!inEd}
      />
      <BarWipe t={t} a={3.32} b={3.5} W={W} H={H} color={PAPER} />
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 8. montage: a real app, and Playwright MCP

const TD_CROP = [352, 132, 420, 320];

export function Montage({ story }) {
  const { t, W, H, u, shape } = useClock();
  const td = story.tududi;
  const iv = story.invoices;
  const second = t >= 1.5;
  const k = second ? t - 1.5 : t;
  const head = pick(shape, 64, 54, 62) * u;
  const ty = pick(shape, 118, 112, 300) * u;
  if (!second) {
    const bw = pick(shape, 900, 760, 940) * u;
    const b = windowBox(
      W / 2 - bw / 2 - pick(shape, 200, 0, 0) * u,
      pick(shape, 230, 220, 520) * u,
      bw,
      TD_CROP,
    );
    const cam = {
      x: W / 2,
      y: H / 2,
      z: logScale(1.08, 1, ramp(k, 0, 0.3, LAND)) * logScale(1, 1.04, ramp(k, 0.3, 1.5, GLIDE)),
      deg: 0,
    };
    const line = td.orderCandidates.trim();
    const ss = pick(shape, 44, 34, 40) * u;
    return (
      <AbsoluteFill>
        <Svg W={W} H={H} u={u}>
          <rect width={W} height={H} fill={PAPER} />
          <BarWipe t={t} a={0} b={0.2} W={W} H={H} color={PAPER} out />
          <Cam W={W} H={H} {...cam}>
            <WindowBack b={b} u={u} url="tududi · /today/plan" />
          </Cam>
        </Svg>
        <Shot W={W} H={H} cam={cam} src={td.shots.plan} x={b.x} y={b.pageY} w={b.w} crop={TD_CROP} />
        <Svg W={W} H={H} u={u}>
          <Cam W={W} H={H} {...cam}>
            <WindowEdge b={b} u={u} />
            <Sticker
              t={k}
              at={0.45}
              x={pick(shape, W * 0.66, W / 2, W / 2)}
              y={b.pageY + TD_CROP[3] * b.s * pick(shape, 0.5, 0.92, 0.92)}
              text={line}
              size={ss}
              fill={INDIGO}
              rot={-5}
              sub="ranking.js, from the real trace"
            />
          </Cam>
          <Title
            id="mt-a"
            t={k}
            at={0.05}
            text={pick(
              shape,
              'A real app: tududi (React + Express).',
              'A real app: tududi.',
              'A real app: tududi.',
            )}
            x={W / 2}
            y={ty}
            size={head}
            fill={INDIGO}
          />
          <BarWipe t={t} a={1.32} b={1.5} W={W} H={H} color={NIGHT} />
        </Svg>
      </AbsoluteFill>
    );
  }
  const cs = pick(shape, 40, 32, 38) * u;
  const pw = iv.pwCall.map((l, i) => (i === 0 ? `› ${l}` : l));
  const cw = Math.max(...pw.map((l) => l.length)) * MONO_W * cs + cs * 1.8;
  const ss = pick(shape, 48, 38, 44) * u;
  return (
    <Svg W={W} H={H} u={u}>
      <rect width={W} height={H} fill={NIGHT} />
      <BarWipe t={k} a={0} b={0.2} W={W} H={H} color={NIGHT} out />
      <Cam W={W} H={H} x={W / 2} y={H / 2} z={logScale(1.06, 1, ramp(k, 0, 0.3, LAND))}>
        <ToolCard
          t={k}
          at={0.08}
          x={W / 2 - cw / 2}
          y={pick(shape, 260, 230, 500) * u}
          w={cw}
          size={cs}
          lines={pw}
          title="Playwright MCP"
        />
        <Sticker
          t={k}
          at={0.45}
          x={W / 2}
          y={H * pick(shape, 0.74, 0.74, 0.62)}
          text={iv.three.getSummary.trim()}
          size={ss}
          fill={PINK}
          ink={NIGHT}
          rot={4}
          sub="Lightpath traced its click"
        />
      </Cam>
      <Title
        id="mt-b"
        t={k}
        at={0.05}
        text={pick(
          shape,
          'Playwright MCP clicks? Traced too.',
          'Playwright MCP? Traced too.',
          'Playwright MCP?',
        )}
        x={W / 2}
        y={ty}
        size={head}
        fill={PAPER}
      />
      {shape === 'tall' ? (
        <Title
          id="mt-c"
          t={k}
          at={0.15}
          text="Traced too."
          x={W / 2}
          y={ty + head * 1.15}
          size={head}
          fill={PINK}
        />
      ) : null}
      <Iris t={k} a={1.34} b={1.5} cx={W / 2} cy={H / 2} W={W} H={H} color={PAPER} />
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 9. end: one next step

export function End({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const lw = pick(shape, 760, 640, 720) * u;
  const lh = lw * (story.lockup.h / story.lockup.w);
  const top = H * pick(shape, 0.17, 0.17, 0.24);
  const run = ramp(t, 0.0, 0.6, GLIDE);
  const land = t >= 0.6;
  const wp = ramp(t, 0.6, 0.9, LAND);
  const sh = shake(t, [{ at: 0.6, amp: 14, dur: 0.35 }], u);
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
  const us = pick(shape, 44, 38, 42) * u;
  const after = cy + ch + us * 1.5;
  const floaty = (i) => Math.sin(t * 2.2 + i * 1.7) * 6 * u;
  const tag = iv.one.getSummary.trim().replace(/^getSummary 14-28 ×1 /, '');
  const now = iv.two.nowRuns.trim().replace(/^server\/services\/ledger\.ts getSummary: /, '');
  const fs = pick(shape, 40, 32, 38) * u;
  const sy = pick(shape, H - 130 * u, H - 110 * u, H - 470 * u);
  return (
    <Svg W={W} H={H} u={u}>
      <rect width={W} height={H} fill={PAPER} />
      {land && t < 0.85 ? (
        <Burst
          cx={W / 2 - lw / 2 + 12 * U * (lw / story.lockup.w)}
          cy={top + 12 * U * (lw / story.lockup.w)}
          r0={20 * u}
          r1={(60 + 380 * ramp(t, 0.6, 0.8)) * u}
          points={16}
          seed="end"
          color={PINK_TINT}
        />
      ) : null}
      <Cam W={W} H={H} x={W / 2} y={H / 2} z={logScale(1.12, 1, ramp(t, 0, 0.9, LAND))} sh={sh}>
        <g
          transform={`translate(${W / 2} ${top + lh / 2}) scale(${land ? logScale(1.12, 1, wp) : 1}) translate(${-W / 2} ${-(top + lh / 2)})`}
        >
          <Lockup
            x={W / 2 - lw / 2}
            y={top}
            w={lw}
            story={story}
            p={run}
            word={land}
            t0={0.6}
            t={t}
            dark={false}
          />
        </g>
      </Cam>
      {cp > 0 ? (
        <g
          transform={`translate(${W / 2} ${cy + ch / 2}) scale(${0.7 + 0.3 * cp}) translate(${-W / 2} ${-(cy + ch / 2)})`}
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
        at={1.25}
        text="or cursor · vscode · kiro"
        x={W / 2}
        y={after}
        size={us * 0.72}
        fill={INDIGO}
        weight={400}
        font={MONO}
      />
      <Title
        id="en-b"
        t={t}
        at={1.45}
        text="github.com/Unknown-333/Lightpath"
        x={W / 2}
        y={after + us * 1.4}
        size={us}
        fill={INDIGO}
      />
      <Title
        id="en-c"
        t={t}
        at={1.6}
        text="free · local · MIT"
        x={W / 2}
        y={after + us * 2.55}
        size={us * 0.82}
        fill={INDIGO}
        weight={400}
      />
      <g transform={`translate(0 ${floaty(0)})`}>
        <Sticker
          t={t}
          at={1.0}
          x={W * pick(shape, 0.14, 0.2, 0.24)}
          y={sy}
          text={tag}
          size={fs}
          fill={INDIGO}
          rot={-8}
        />
      </g>
      <g transform={`translate(0 ${floaty(1)})`}>
        <Sticker
          t={t}
          at={1.25}
          x={W * pick(shape, 0.86, 0.8, 0.76)}
          y={sy - pick(shape, 40, 70, 90) * u}
          text={now}
          size={fs}
          fill={PINK}
          ink={NIGHT}
          rot={7}
        />
      </g>
    </Svg>
  );
}
