// The v5 film's shots ("I'll be the eyes"). Quiet: flat marshmallow paper, the real app screens,
// the agent's terminal and the code, hard cuts, no beams, no stickers, no grain on any screen.
// Every screen, code line and tool line comes from story.json (prepare.mjs). The LIFE shots
// (2, 4, 6, 11, 13) are stand-ins with no people; Film.jsx swaps in a phone clip when there is one.
import { AbsoluteFill } from 'remotion';
import {
  DUSK,
  INDIGO,
  INDIGO_TINT,
  LAND,
  MAUVE,
  MONO,
  MONO_W,
  measure,
  PAPER,
  PINK,
  PINK_TINT,
  ramp,
  SANS,
  useClock,
} from '../../src/kit.jsx';
import { Shot, Svg } from '../../src/layers.jsx';
import { codePanel, Lockup, Pointer, pointerAt, Ripple } from '../../src/scenes.jsx';
import { CLICKS, FIXED, HOOK, INIT, RAN } from './timeline.js';

const pick = (shape, wide, square, tall) => (shape === 'wide' ? wide : shape === 'square' ? square : tall);
const GREEN = '#1f8a5b'; // the terminal's check mark only (the app's own "paid" green)

// ---------------------------------------------------------------------------------------------
// The app: crops of the real screenshots, in CSS pixels of the 1280-wide page.

// The Outstanding card with its own shadow and a margin of the page, which is the film's paper:
// shown with no frame, the card sits on the frame as it sits on the page.
const CARD = [230, 92, 346, 130];
const WIDE_APP = [222, 88, 1046, 286]; // the cards and the Kestrel row, together
const ROW_RIGHT = [772, 322, 466, 50]; // the row's amount, status and button, inside the table's edge

/** One crop of a real screen. Framed: a hard pink-tint shadow, the page, an indigo edge. */
function AppCrop({ W, H, u, src, crop, x, y, w, frame = true }) {
  const h = (crop[3] * w) / crop[2];
  const r = (frame ? 20 : 0) * u;
  return (
    <>
      {frame ? (
        <Svg W={W} H={H} u={u}>
          <rect x={x + 12 * u} y={y + 14 * u} width={w} height={h} rx={r} fill={PINK_TINT} />
        </Svg>
      ) : null}
      <Shot W={W} H={H} src={src} x={x} y={y} w={w} crop={crop} radius={r} />
      {frame ? (
        <Svg W={W} H={H} u={u}>
          <rect x={x} y={y} width={w} height={h} rx={r} fill="none" stroke={INDIGO} strokeWidth={3 * u} />
        </Svg>
      ) : null}
    </>
  );
}

/** Where page point (px, py) of a crop drawn at (x, y, w) lands in the frame. */
const at = (crop, x, y, w, px, py) => [
  x + ((px - crop[0]) * w) / crop[2],
  y + ((py - crop[1]) * w) / crop[2],
];

/** The app as each shape shows it: one wide crop, or the card above the row's right half. */
function appLayout(shape, W, u, top) {
  if (shape === 'wide') {
    const w = 1760 * u;
    return { parts: [{ crop: WIDE_APP, x: (W - w) / 2, y: top, w }], btnPart: 0, cardPart: 0 };
  }
  const cw = pick(shape, 0, 640, 900) * u;
  const rw = pick(shape, 0, 1000, 1040) * u;
  const ch = (CARD[3] * cw) / CARD[2];
  return {
    parts: [
      { crop: CARD, x: (W - cw) / 2, y: top, w: cw, frame: false },
      { crop: ROW_RIGHT, x: (W - rw) / 2, y: top + ch + pick(shape, 0, 60, 80) * u, w: rw },
    ],
    btnPart: 1,
    cardPart: 0,
  };
}

function App({ W, H, u, layout, src }) {
  return layout.parts.map((p) => <AppCrop key={`${p.crop}`} W={W} H={H} u={u} src={src} {...p} />);
}

/** The middle of a button, in the frame, for the layout's part that shows it. */
function buttonAt(layout, b) {
  const p = layout.parts[layout.btnPart];
  return at(p.crop, p.x, p.y, p.w, b.x + b.width * 0.5, b.y + b.height * 0.55);
}

/** Under the Outstanding amount: a line drawn in pink after the click (it did not move). */
function Underline({ t, from, layout, box, u }) {
  const p = layout.parts[layout.cardPart];
  // the amount's text starts at the box's left, is about 136 px wide, and sits on the box's foot
  const [x0, y0] = at(p.crop, p.x, p.y, p.w, box.x, box.y + box.height + 3);
  const [x1] = at(p.crop, p.x, p.y, p.w, box.x + 136, 0);
  const k = ramp(t, from, from + 0.3, LAND);
  if (k <= 0 || !box) return null;
  return <rect x={x0} y={y0} width={(x1 - x0) * k} height={7 * u} rx={3.5 * u} fill={PINK} />;
}

// ---------------------------------------------------------------------------------------------
// The agent's terminal: light, in the brand's inks, large mono type.

function termSize(shape, u) {
  return pick(shape, 40, 30, 38) * u;
}

/**
 * A terminal pane. rows: [{ parts: [[text, colour, weight]], hl }] drawn top-down; once more rows
 * than fit, it scrolls. Returns the svg and its height.
 */
function Term({ x, y, w, size, title, rows, maxRows = 99, cursor = null, u }) {
  const lh = size * 1.5;
  const head = size * 1.8;
  const shown = rows.slice(Math.max(0, rows.length - maxRows));
  const n = Math.max(shown.length, 1);
  const h = head + n * lh + size * 0.9;
  return (
    <g>
      <rect x={x + 12 * u} y={y + 14 * u} width={w} height={h} rx={size * 0.55} fill={PINK_TINT} />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={size * 0.55}
        fill={PAPER}
        stroke={INDIGO}
        strokeWidth={3 * u}
      />
      <path
        d={`M${x + size * 0.55} ${y}H${x + w - size * 0.55}A${size * 0.55} ${size * 0.55} 0 0 1 ${x + w} ${y + size * 0.55}V${y + head}H${x}V${y + size * 0.55}A${size * 0.55} ${size * 0.55} 0 0 1 ${x + size * 0.55} ${y}Z`}
        fill={INDIGO}
      />
      {[0, 1, 2].map((k) => (
        <circle key={k} cx={x + size * (0.8 + k * 0.6)} cy={y + head / 2} r={size * 0.15} fill={DUSK} />
      ))}
      <text x={x + size * 2.8} y={y + head * 0.65} fontFamily={MONO} fontSize={size * 0.75} fill={PAPER}>
        {title}
      </text>
      {shown.map((r, i) => {
        const top = y + head + size * 0.45 + i * lh;
        let cx = x + size * 0.9;
        return (
          <g key={`${top}`}>
            {r.hl ? (
              <rect
                x={x + size * 0.3}
                y={top}
                width={w - size * 0.6}
                height={lh}
                rx={size * 0.2}
                fill={PINK_TINT}
              />
            ) : null}
            {r.check ? (
              <path
                d={`M${cx} ${top + lh * 0.5}l${size * 0.3} ${size * 0.3}l${size * 0.55} ${-size * 0.6}`}
                fill="none"
                stroke={GREEN}
                strokeWidth={size * 0.16}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            {r.parts.map(([text, fill = INDIGO, weight = 400], k) => {
              const x0 = cx + (r.check && k === 0 ? size * 1.3 : 0);
              cx = x0 + text.length * size * MONO_W;
              return (
                <text
                  key={`${x0}-${text}`}
                  x={x0}
                  y={top + lh * 0.72}
                  fontFamily={MONO}
                  fontSize={size}
                  fontWeight={weight}
                  fill={fill}
                  xmlSpace="preserve"
                >
                  {text}
                </text>
              );
            })}
            {cursor && i === shown.length - 1 && cursor.on ? (
              <rect
                x={cx + size * 0.1}
                y={top + lh * 0.16}
                width={size * 0.58}
                height={lh * 0.7}
                fill={INDIGO}
              />
            ) : null}
          </g>
        );
      })}
    </g>
  );
}

/** A long line cut into pieces of at most n characters, at spaces where it can be. */
function wrapText(s, n) {
  if (s.length <= n) return [s];
  const out = [];
  let rest = s;
  while (rest.length > n) {
    let cut = rest.lastIndexOf(' ', n);
    if (cut < n * 0.5) cut = n;
    out.push(rest.slice(0, cut));
    rest = `  ${rest.slice(cut).trimStart()}`;
  }
  out.push(rest);
  return out;
}

/** The pane every agent shot shares, so the cuts between shots 2-5 match. */
function agentPane(shape, W, u) {
  const w = pick(shape, 1640, 1000, 1000) * u;
  return { x: (W - w) / 2, y: pick(shape, 140, 230, 400) * u, w, size: termSize(shape, u) };
}
const maxCols = (w, size) => Math.floor((w - size * 1.8) / (size * MONO_W));

const blink = (t) => Math.floor(t * 2.2) % 2 === 0;

/** The prompt the person typed, as terminal rows. Dramatized (the person's own words). */
function promptRows(story, cols) {
  return wrapText(`> ${story.prompt}`, cols).map((l) => ({ parts: [[l, INDIGO, 600]] }));
}

// ---------------------------------------------------------------------------------------------
// Captions: the narration, burned in, two lines at most, out of the strips phone apps cover.

export function Caption({ text, from = 0 }) {
  const { t, W, H, u, shape } = useClock();
  if (!text || t < from) return null;
  const size = pick(shape, 46, 44, 54) * u;
  const maxW = W * pick(shape, 0.7, 0.86, 0.86);
  const words = text.split(' ');
  const lines = [''];
  for (const w of words) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${w}` : w;
    if (measure(next, size, { weight: 600 }) > maxW && lines.at(-1)) lines.push(w);
    else lines[lines.length - 1] = next;
  }
  const lh = size * 1.28;
  const bottom = pick(shape, 1040, 1040, 1540) * u;
  const top = bottom - lines.length * lh - size * 0.5;
  const boxW = Math.max(...lines.map((l) => measure(l, size, { weight: 600 }))) + size * 1.2;
  return (
    <Svg W={W} H={H} u={u}>
      <rect
        x={W / 2 - boxW / 2}
        y={top}
        width={boxW}
        height={bottom - top}
        rx={size * 0.35}
        fill={INDIGO}
        opacity={0.92}
      />
      {lines.map((l, i) => (
        <text
          key={l}
          x={W / 2}
          y={top + size * 0.25 + (i + 0.78) * lh}
          fontFamily={SANS}
          fontSize={size}
          fontWeight={600}
          fill={PAPER}
          textAnchor="middle"
        >
          {l}
        </text>
      ))}
    </Svg>
  );
}

const Paper = ({ W, H, u }) => (
  <Svg W={W} H={H} u={u}>
    <rect width={W} height={H} fill={PAPER} />
  </Svg>
);

// ---------------------------------------------------------------------------------------------
// 1. The hook: the click, the row flips to Paid, Outstanding stays.

export function Hook({ story }) {
  const { t, W, H, u, shape } = useClock();
  const L = appLayout(shape, W, u, pick(shape, 250, 140, 380) * u);
  const btn = buttonAt(L, story.app.kestrelButton);
  const ptr = pointerAt(t, [btn[0] + 300 * u, btn[1] + 260 * u], btn, {
    start: 0,
    arrive: HOOK.press - 0.06,
    press: HOOK.press,
  });
  const src = t < HOOK.press ? story.app.shots['0-start'] : story.app.shots['1-bug'];
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <App W={W} H={H} u={u} layout={L} src={src} />
      <Svg W={W} H={H} u={u}>
        <Underline t={t} from={HOOK.press + 0.4} layout={L} box={story.app.outstanding} u={u} />
        <Ripple t={t} at={HOOK.press} x={btn[0]} y={btn[1]} u={u} />
        <Pointer x={ptr.x} y={ptr.y} s={1.7 * u} scale={ptr.scale} />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 2 (LIFE stand-in). The prompt the person typed, the cursor waiting.

export function Asked({ story }) {
  const { t, W, H, u, shape } = useClock();
  const p = agentPane(shape, W, u);
  const rows = promptRows(story, maxCols(p.w, p.size));
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        <Term {...p} u={u} title="your agent" rows={rows} cursor={{ on: blink(t) }} />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 3. File after file: the real tool calls of an agent run without Lightpath.

function readRows(story, upTo, cols) {
  const rows = [];
  story.reads.slice(0, upTo).forEach((r) => {
    if (r.tool) {
      const s = `${r.tool}  ${r.arg}`;
      if (s.length + 2 <= cols)
        rows.push({
          parts: [
            ['● ', PINK, 600],
            [`${r.tool}  `, MAUVE],
            [r.arg, INDIGO, 600],
          ],
        });
      else
        rows.push(
          {
            parts: [
              ['● ', PINK, 600],
              [r.tool, MAUVE],
            ],
          },
          { parts: [[`  ${r.arg}`, INDIGO, 600]] },
        );
    } else rows.push({ parts: [[r.text, MAUVE]] });
  });
  return rows;
}

export function Reads({ story }) {
  const { t, W, H, u, shape } = useClock();
  const p = agentPane(shape, W, u);
  const cols = maxCols(p.w, p.size);
  const n = Math.min(story.reads.length, 1 + Math.floor(t / 0.24));
  const rows = [...promptRows(story, cols), ...readRows(story, n, cols)];
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        <Term {...p} u={u} title="your agent" rows={rows} maxRows={pick(shape, 11, 12, 18)} />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 4 (LIFE stand-in). Still reading: the same pane, a working mark, the cursor.

export function Mug({ story }) {
  const { t, W, H, u, shape } = useClock();
  const p = agentPane(shape, W, u);
  const cols = maxCols(p.w, p.size);
  const dots = '.'.repeat(1 + (Math.floor(t * 3) % 3));
  const rows = [
    ...promptRows(story, cols),
    ...readRows(story, story.reads.length, cols),
    { parts: [[`  working${dots}`, MAUVE]] },
  ];
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        <Term {...p} u={u} title="your agent" rows={rows} maxRows={pick(shape, 11, 12, 18)} />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 5. The ask, alone on screen. Dramatized: see story.ask.

export function Ask({ story }) {
  const { W, H, u, shape } = useClock();
  const size = pick(shape, 84, 70, 80) * u;
  const maxW = W * pick(shape, 0.72, 0.84, 0.86);
  const lines = [''];
  for (const w of story.ask.split(' ')) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${w}` : w;
    if (measure(next, size, { weight: 600 }) > maxW && lines.at(-1)) lines.push(w);
    else lines[lines.length - 1] = next;
  }
  const lh = size * 1.2;
  const mid = pick(shape, 470, 470, 820) * u;
  const top = mid - (lines.length * lh) / 2;
  const left = W / 2 - maxW / 2;
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        <text x={left} y={top - size * 0.55} fontFamily={MONO} fontSize={size * 0.42} fill={MAUVE}>
          your agent
        </text>
        {lines.map((l, i) => (
          <text
            key={l}
            x={left}
            y={top + (i + 0.8) * lh}
            fontFamily={SANS}
            fontSize={size}
            fontWeight={600}
            fill={INDIGO}
            letterSpacing={-0.015 * size}
          >
            {l}
          </text>
        ))}
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 6 (LIFE stand-in). The pointer resting by the button: the person about to click by hand.

export function Eyes({ story }) {
  const { t, W, H, u, shape } = useClock();
  const L = appLayout(shape, W, u, pick(shape, 250, 140, 380) * u);
  const btn = buttonAt(L, story.app.kestrelButton);
  // resting a little below and right of the button, breathing a few pixels
  const x = btn[0] + 70 * u + Math.sin(t * 1.3) * 3 * u;
  const y = btn[1] + 60 * u + Math.cos(t * 1.1) * 2 * u;
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <App W={W} H={H} u={u} layout={L} src={story.app.shots['0-start']} />
      <Svg W={W} H={H} u={u}>
        <Pointer x={x} y={y} s={1.7 * u} />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 7. init: the README's install line typed, the real output, a check.

export function Init({ story }) {
  const { t, W, H, u, shape } = useClock();
  const size = termSize(shape, u);
  const w = pick(shape, 1700, 1000, 1000) * u;
  const cols = maxCols(w, size);
  const cmd = story.init.cmd;
  const typed = cmd.slice(0, Math.round(cmd.length * ramp(t, INIT.typeFrom, INIT.typeTo, (x) => x)));
  const rows = wrapText(`$ ${typed}`, cols).map((l) => ({ parts: [[l, INDIGO, 600]] }));
  story.init.out.forEach((l, i) => {
    const last = i === story.init.out.length - 1;
    const when = last ? INIT.done : INIT.out[i];
    if (t < when) return;
    wrapText(l, cols - (last ? 3 : 0)).forEach((piece, k) => {
      rows.push({ parts: [[piece, last ? INDIGO : MAUVE, last ? 600 : 400]], check: last && k === 0 });
    });
  });
  const lines = rows.length;
  const h = size * 1.8 + lines * size * 1.5 + size * 0.9;
  const y = pick(shape, 470, 430, 820) * u - h / 2;
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        <Term
          x={(W - w) / 2}
          y={y}
          w={w}
          size={size}
          u={u}
          title="terminal"
          rows={rows}
          cursor={{ on: t < INIT.enter || blink(t) }}
        />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 8. The agent clicks: its real run_action call; the pointer goes to the button by itself.

export function Clicks({ story }) {
  const { t, W, H, u, shape } = useClock();
  const size = pick(shape, 32, 30, 40) * u;
  const tw = pick(shape, 800, 800, 1000) * u;
  const tx = pick(shape, 80 * u, (W - tw) / 2, (W - tw) / 2);
  const ty = pick(shape, 60, 50, 240) * u;
  const rows = story.call1.map((l, i) => ({ parts: [[l, i === 0 ? PINK : INDIGO, 600]] }));
  const th = size * 1.8 + rows.length * size * 1.5 + size * 0.9;
  const L = appLayout(shape, W, u, ty + th + pick(shape, 70, 50, 90) * u);
  const btn = buttonAt(L, story.app.kestrelButton);
  // the pointer comes in from off the frame by itself
  const ptr = pointerAt(t, [W * 1.04, H * pick(shape, 1.04, 1.04, 0.8)], btn, {
    start: 0.35,
    arrive: CLICKS.press - 0.08,
    press: CLICKS.press,
  });
  const src = t < CLICKS.press ? story.app.shots['0-start'] : story.app.shots['1-bug'];
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        <Term x={tx} y={ty} w={tw} size={size} u={u} title="your agent" rows={rows} />
      </Svg>
      <App W={W} H={H} u={u} layout={L} src={src} />
      <Svg W={W} H={H} u={u}>
        <Ripple t={t} at={CLICKS.press} x={btn[0]} y={btn[1]} u={u} />
        <Pointer x={ptr.x} y={ptr.y} s={1.7 * u} scale={ptr.scale} />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 9-10. The code: the lines that ran, then tight on the ones that didn't.

function fitCode(shape, W, u, nRows, maxSize, top, bottom) {
  const w = pick(shape, 1640, 1000, 1000) * u;
  const size = Math.min(maxSize * u, (bottom - top) / (nRows * 1.52 + 2.6));
  return { x: (W - w) / 2, y: top, w, size };
}

export function Ran({ story }) {
  const { t, W, H, u, shape } = useClock();
  const rows = story.code;
  const box = fitCode(
    shape,
    W,
    u,
    rows.length,
    pick(shape, 40, 32, 36),
    pick(shape, 40, 50, 300) * u,
    pick(shape, 930, 930, 1430) * u,
  );
  const litAt = { 14: RAN.l14, 15: RAN.l15, 28: RAN.l28 };
  const e = codePanel({
    ...box,
    title: 'server/services/ledger.ts',
    rows,
    state: (row) => (litAt[row.n] !== undefined && t >= litAt[row.n] ? 'lit' : 'plain'),
  });
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        {e.svg}
      </Svg>
    </AbsoluteFill>
  );
}

export function Missed({ story }) {
  const { t, W, H, u, shape } = useClock();
  const rows = story.code.filter((r) => r.n >= 15 && r.n <= 27);
  const size = pick(shape, 46, 38, 44) * u;
  const w = pick(shape, 1760, 1040, 1040) * u;
  // tight: the panel's title bar sits above the frame, row 15 is the first line we see
  const head = size * 1.85;
  const y = pick(shape, 36, 40, 300) * u - head - size * 0.4;
  const e = codePanel({
    x: (W - w) / 2,
    y,
    w,
    size,
    title: 'server/services/ledger.ts',
    rows,
    state: (row) => (row.n === 15 ? 'lit' : 'dim'),
  });
  const ts = size * 1.05;
  const tagW = measure(story.notRun, ts, { font: MONO, weight: 600 }) + ts * 1.4;
  const tx = (W + w) / 2 - tagW - size * 0.8;
  const ty = e.rowY(9); // line 24, a lone brace: the tag covers no code
  const tagOn = t >= 0.25;
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        {e.svg}
        <rect
          x={(W - w) / 2 + size * 0.04}
          y={e.rowY(1) - e.lh / 2}
          width={size * 0.28}
          height={e.lh * 12}
          fill={INDIGO_TINT}
        />
        {tagOn ? (
          <g>
            <rect x={tx} y={ty - ts * 0.95} width={tagW} height={ts * 1.9} rx={ts * 0.4} fill={INDIGO} />
            <text
              x={tx + tagW / 2}
              y={ty + ts * 0.35}
              fontFamily={MONO}
              fontSize={ts}
              fontWeight={600}
              fill={PAPER}
              textAnchor="middle"
            >
              {story.notRun}
            </text>
          </g>
        ) : null}
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 11 (LIFE stand-in). The early return, alone.

export function Aside({ story }) {
  const { W, H, u, shape } = useClock();
  const row = story.code.find((r) => r.n === 15);
  const text = row.l.trim();
  const size = Math.min(pick(shape, 64, 44, 44) * u, (W * 0.86) / ((text.length + 4) * MONO_W));
  const w = (text.length + 5.5) * size * MONO_W;
  const x = (W - w) / 2;
  const y = pick(shape, 470, 470, 820) * u;
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        <rect x={x} y={y - size * 1.05} width={w} height={size * 1.6} rx={size * 0.2} fill={PINK_TINT} />
        <rect x={x} y={y - size * 1.05} width={size * 0.28} height={size * 1.6} fill={PINK} />
        <text x={x + size * 0.8} y={y} fontFamily={MONO} fontSize={size} fill={MAUVE} xmlSpace="preserve">
          15
        </text>
        <text
          x={x + size * 0.8 + size * MONO_W * 3.5}
          y={y}
          fontFamily={MONO}
          fontSize={size}
          fontWeight={600}
          fill={INDIGO}
          xmlSpace="preserve"
        >
          {text}
        </text>
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 12. After the fix: click again, Outstanding moves, every line of getSummary lights.

/** The fix: the one line markPaid gains, as an editor shows an added line. */
function fixPanel(story, x, y, w, size) {
  return codePanel({
    x,
    y,
    w,
    size,
    title: 'ledger.ts · markPaid · the fix',
    rows: [story.fix],
    state: () => 'add',
  });
}

export function Fixed({ story }) {
  const { t, W, H, u, shape } = useClock();
  const ds = pick(shape, 40, 28, 36) * u;
  const fs = pick(shape, 36, 30, 38) * u;
  const fixW = pick(shape, 680, 960, 1000) * u;
  const fixX = pick(shape, 1180 * u, (W - fixW) / 2, (W - fixW) / 2);
  const fixY = pick(shape, 60, 40, 130) * u;
  const fixH = fixPanel(story, fixX, fixY, fixW, fs).h;
  const cardW = pick(shape, 560, 440, 600) * u;
  const cardH = (CARD[3] * cardW) / CARD[2];
  const cardX = pick(shape, fixX, 60 * u, (W - cardW) / 2);
  const cardY = fixY + fixH + pick(shape, 60, 30, 40) * u;
  // the fix on top, then the click's result, then the code it ran
  const codeTop = pick(shape, 60, cardY + cardH + 40 * u, cardY + cardH + ds * 3.4 + 70 * u);
  const codeW = pick(shape, 1040, 960, 1000) * u;
  const codeX = pick(shape, 80 * u, (W - codeW) / 2, (W - codeW) / 2);
  const bottom = pick(shape, 930, 940, 1380) * u;
  const size = Math.min(pick(shape, 34, 26, 30) * u, (bottom - codeTop) / (15 * 1.52 + 2.6));
  const lit = (n) => n < 16 || n > 27 || t >= FIXED.cascade + (n - 16) * FIXED.step;
  const e = codePanel({
    x: codeX,
    y: codeTop,
    w: codeW,
    size,
    title: 'server/services/ledger.ts',
    rows: story.code,
    state: (row) => (lit(row.n) ? 'lit' : 'dim'),
  });
  const src = t < FIXED.press ? story.app.shots['2-reloaded'] : story.app.shots['2-fixed'];
  // the real diff line of compareTo "last"
  const [path, ...rest] = story.nowRuns.split(' ');
  const what = rest.join(' ');
  const dw = Math.max(path.length, what.length) * ds * MONO_W + ds * 1.6;
  const dx = pick(shape, cardX, 1080 * u - dw - 40 * u, (W - dw) / 2);
  const dy = pick(shape, cardY + cardH + 60 * u, cardY + (cardH - ds * 3.4) / 2, cardY + cardH + 30 * u);
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        {e.svg}
        {fixPanel(story, fixX, fixY, fixW, fs).svg}
      </Svg>
      <AppCrop W={W} H={H} u={u} src={src} crop={CARD} x={cardX} y={cardY} w={cardW} frame={false} />
      <Svg W={W} H={H} u={u}>
        {t >= FIXED.diff ? (
          <g>
            <rect x={dx} y={dy} width={dw} height={ds * 3.4} rx={ds * 0.4} fill={INDIGO} />
            <text
              x={dx + ds * 0.8}
              y={dy + ds * 1.35}
              fontFamily={MONO}
              fontSize={ds * 0.8}
              fill={INDIGO_TINT}
            >
              {path}
            </text>
            <text
              x={dx + ds * 0.8}
              y={dy + ds * 2.65}
              fontFamily={MONO}
              fontSize={ds}
              fontWeight={600}
              fill={PINK}
            >
              {what}
            </text>
          </g>
        ) : null}
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 13 (LIFE stand-in). Lightpath running on this machine: the real lines of `lightpath dev`.

export function LeanBack({ story }) {
  const { t, W, H, u, shape } = useClock();
  const size = termSize(shape, u);
  const w = pick(shape, 1700, 1000, 1000) * u;
  const cols = maxCols(w, size);
  const rows = story.dev.flatMap((l, i) =>
    wrapText(l, cols).map((piece) => ({ parts: [[piece, i === 0 ? MAUVE : INDIGO, i === 0 ? 400 : 600]] })),
  );
  const h = size * 1.8 + rows.length * size * 1.5 + size * 0.9;
  const y = pick(shape, 470, 430, 820) * u - h / 2;
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        <Term
          x={(W - w) / 2}
          y={y}
          w={w}
          size={size}
          u={u}
          title="terminal"
          rows={rows}
          cursor={{ on: blink(t) }}
        />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 14-15. The end card, then the logo held.

function StillLockup({ story, x, y, w }) {
  return <Lockup x={x} y={y} w={w} story={story} p={1} word t={10} t0={0} />;
}

export function End({ story }) {
  const { W, H, u, shape } = useClock();
  const lw = pick(shape, 640, 560, 640) * u;
  const lh = lw * (story.lockup.h / story.lockup.w);
  const top = pick(shape, 150, 170, 430) * u;
  const cmd = pick(
    shape,
    [story.init.cmd],
    ['npx @lightpath-dev/cli init', '--agent claude-code'],
    ['npx @lightpath-dev/cli init', '--agent claude-code'],
  );
  const cs = pick(shape, 44, 42, 46) * u;
  const cw = Math.max(...cmd.map((l) => l.length)) * MONO_W * cs + cs * 2;
  const ch = cmd.length * cs * 1.45 + cs * 1.0;
  const cy = top + lh + pick(shape, 80, 70, 100) * u;
  const us = pick(shape, 40, 38, 50) * u;
  const after = cy + ch + us * 1.9;
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        <StillLockup story={story} x={W / 2 - lw / 2} y={top} w={lw} />
        <rect
          x={W / 2 - cw / 2 + 10 * u}
          y={cy + 12 * u}
          width={cw}
          height={ch}
          rx={cs * 0.6}
          fill={PINK_TINT}
        />
        <rect x={W / 2 - cw / 2} y={cy} width={cw} height={ch} rx={cs * 0.6} fill={INDIGO} />
        {cmd.map((l, i) => (
          <text
            key={l}
            x={W / 2}
            y={cy + cs * 1.22 + i * cs * 1.45}
            fontFamily={MONO}
            fontSize={cs}
            fill={PAPER}
            textAnchor="middle"
          >
            {l}
          </text>
        ))}
        <text
          x={W / 2}
          y={after}
          fontFamily={SANS}
          fontSize={us}
          fontWeight={600}
          fill={INDIGO}
          textAnchor="middle"
        >
          github.com/Unknown-333/Lightpath
        </text>
        <text
          x={W / 2}
          y={after + us * 1.55}
          fontFamily={SANS}
          fontSize={us * 0.8}
          fill={MAUVE}
          textAnchor="middle"
        >
          Claude Code · Cursor · VS Code · Kiro
        </text>
      </Svg>
    </AbsoluteFill>
  );
}

export function Logo({ story }) {
  const { W, H, u, shape } = useClock();
  const lw = pick(shape, 820, 720, 760) * u;
  const lh = lw * (story.lockup.h / story.lockup.w);
  return (
    <AbsoluteFill>
      <Paper W={W} H={H} u={u} />
      <Svg W={W} H={H} u={u}>
        <StillLockup story={story} x={W / 2 - lw / 2} y={H / 2 - lh / 2} w={lw} />
      </Svg>
    </AbsoluteFill>
  );
}
