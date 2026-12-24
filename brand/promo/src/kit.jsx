// The film's motion kit: palette, eases, the camera, and the anime effects (focus lines, speed
// lines, impact bursts, smears, shake, the light and its trail, kinetic type). Every piece is a
// function of the frame, so any frame renders alone. Code and tool text are never blurred.
import { createContext, useContext } from 'react';
import { Easing, interpolate, random, useCurrentFrame, useVideoConfig } from 'remotion';
import { INDIGO, INDIGO_TINT, PALETTE, PAPER, PINK, PINK_TINT } from '../../src/palette.mjs';

export { INDIGO, INDIGO_TINT, PAPER, PINK, PINK_TINT };
// The brand's overprint colours: the darks of the night scenes.
export const NIGHT = PALETTE.find((p) => p.name === 'pink over indigo').hex; // #2b0c52
export const DUSK = PALETTE.find((p) => p.name === 'pink tint over indigo').hex; // #2b1b6d
export const PLUM = PALETTE.find((p) => p.name === 'pink over indigo tint').hex; // #a13187
export const MAUVE = PALETTE.find((p) => p.name === 'pink tint over indigo tint').hex; // #a16eb3

export const SANS = "'Plex Sans', sans-serif";
export const MONO = "'Plex Mono', monospace";
export const MONO_W = 0.6; // IBM Plex Mono advance, in em

/** Seconds a shot's Sequence starts before the shot itself (its beam transition lead). */
export const LeadContext = createContext(0);

/** Local time of the current shot, in seconds (negative during its incoming beam), and the frame size. */
export function useClock() {
  const frame = useCurrentFrame();
  const lead = useContext(LeadContext);
  const { fps, width: W, height: H } = useVideoConfig();
  const u = Math.min(W, H) / 1080;
  const shape = W > H ? 'wide' : W < H ? 'tall' : 'square';
  return { t: frame / fps - lead, frame, fps, W, H, u, shape };
}

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;

// Eases (RESEARCH.md, v3): a landing decelerates with a long tail, an exit accelerates, overshoot
// is rare and late.
export const LAND = Easing.bezier(0.16, 1, 0.3, 1);
export const EXIT = Easing.bezier(0.55, 0, 0.9, 0.4);
export const GLIDE = Easing.bezier(0.45, 0, 0.2, 1);
export const LEAN = Easing.bezier(0.3, 1.45, 0.4, 1); // a slow lean past the mark, then back

/** 0..1 between a and b (seconds), with an ease. */
export const ramp = (t, a, b, easing = LAND) =>
  interpolate(t, [a, b], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing });

/** Big scale changes move in log space, so they do not lurch. */
export const logScale = (s0, s1, p) => s0 * (s1 / s0) ** p;

/** Characters and effects are drawn on twos, as in TV anime (12 drawings a second); the camera moves on ones. */
export const twos = (t, n = 12) => Math.floor(t * n + 1e-6) / n;

/** Damped spring from 1 toward 0: follow-through for hair, bubbles, stamps. */
export const wobble = (t, freq = 3, damp = 6) =>
  t < 0 ? 0 : Math.exp(-damp * t) * Math.cos(2 * Math.PI * freq * t);

/** Shake after hits: [dx, dy, deg], decaying, stepped on twos. */
export function shake(t, hits, u = 1) {
  let dx = 0;
  let dy = 0;
  let r = 0;
  for (const { at, amp = 16, dur = 0.4 } of hits) {
    const k = t - at;
    if (k < 0 || k > dur) continue;
    const d = (1 - k / dur) ** 2 * amp * u;
    const s = `${at}-${Math.floor(twos(t, 24) * 24)}`;
    dx += (random(`x${s}`) * 2 - 1) * d;
    dy += (random(`y${s}`) * 2 - 1) * d;
    r += (random(`r${s}`) * 2 - 1) * d * 0.05;
  }
  return [dx, dy, r];
}

/** The camera: looks at (x, y) at zoom z, rolled by deg, plus a shake. */
export function Cam({ W, H, x = W / 2, y = H / 2, z = 1, deg = 0, sh = [0, 0, 0], children }) {
  return (
    <g
      transform={`translate(${W / 2 + sh[0]} ${H / 2 + sh[1]}) rotate(${deg + sh[2]}) scale(${z}) translate(${-x} ${-y})`}
    >
      {children}
    </g>
  );
}

/** Glow filters for the light (allowed in the film, never on code or tool text). */
export function GlowDefs({ u = 1 }) {
  return (
    <defs>
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation={10 * u} result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <filter id="bloom" x="-100%" y="-100%" width="300%" height="300%">
        <feGaussianBlur stdDeviation={34 * u} />
      </filter>
      <radialGradient id="flare">
        <stop offset="0" stopColor={PINK_TINT} stopOpacity="0.9" />
        <stop offset="0.35" stopColor={PINK} stopOpacity="0.45" />
        <stop offset="1" stopColor={PINK} stopOpacity="0" />
      </radialGradient>
      <radialGradient id="nebPink">
        <stop offset="0" stopColor={PINK_TINT} stopOpacity="0.55" />
        <stop offset="1" stopColor={PINK_TINT} stopOpacity="0" />
      </radialGradient>
      <radialGradient id="nebViolet">
        <stop offset="0" stopColor={INDIGO_TINT} stopOpacity="0.5" />
        <stop offset="1" stopColor={INDIGO_TINT} stopOpacity="0" />
      </radialGradient>
      <linearGradient id="beamX" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor={PINK} stopOpacity="0" />
        <stop offset="0.42" stopColor={PINK} stopOpacity="0.95" />
        <stop offset="0.5" stopColor={PAPER} stopOpacity="1" />
        <stop offset="0.58" stopColor={PINK} stopOpacity="0.95" />
        <stop offset="1" stopColor={PINK} stopOpacity="0" />
      </linearGradient>
      <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation={6 * u} />
      </filter>
      <radialGradient id="pool">
        <stop offset="0" stopColor={INDIGO} stopOpacity="0.85" />
        <stop offset="1" stopColor={NIGHT} stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** Focus lines (shuchusen): tapered wedges from the frame edge toward (cx, cy), redrawn on twos. */
export function FocusLines({
  t,
  cx,
  cy,
  W,
  H,
  n = 80,
  inner = 300,
  color = INDIGO,
  seed = 'f',
  opacity = 1,
}) {
  const k = Math.floor(twos(t, 15) * 15);
  const R = Math.hypot(W, H);
  let d = '';
  for (let i = 0; i < n; i++) {
    const g = (j) => random(`${seed}-${k}-${i}-${j}`);
    const a = (i / n) * Math.PI * 2 + g(0) * 0.07;
    const w = 0.003 + g(1) * 0.012;
    const r0 = inner * (0.85 + g(2) * 0.7);
    const p = (ang, r) => `${cx + Math.cos(ang) * r} ${cy + Math.sin(ang) * r}`;
    d += `M${p(a, r0)}L${p(a - w, R)}L${p(a + w, R)}Z`;
  }
  return <path d={d} fill={color} opacity={opacity} />;
}

/** Speed lines along `angle` (radians): thin streaks that fly past, for whips and runs. */
export function SpeedLines({
  t,
  W,
  H,
  angle = 0,
  n = 30,
  color = INDIGO_TINT,
  seed = 's',
  speed = 2.4,
  opacity = 1,
}) {
  const R = Math.hypot(W, H);
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const tt = twos(t);
  let d = '';
  for (let i = 0; i < n; i++) {
    const g = (j) => random(`${seed}-${i}-${j}`);
    const off = (g(0) - 0.5) * R;
    const l = R * (0.15 + g(1) * 0.4);
    const th = (1.5 + g(2) * 6) * (W / 1920 + 0.4);
    const along = ((((g(3) + tt * speed * (0.7 + g(4))) % 1) + 1) % 1) * 2.4 * R - 1.2 * R;
    const x0 = W / 2 + ca * along - sa * off;
    const y0 = H / 2 + sa * along + ca * off;
    const x1 = x0 - ca * l;
    const y1 = y0 - sa * l;
    d += `M${x0} ${y0}L${x1 - sa * th} ${y1 + ca * th}L${x1 + sa * th} ${y1 - ca * th}Z`;
  }
  return <path d={d} fill={color} opacity={opacity} />;
}

/** A jagged burst star: the shape of an impact. */
export function Burst({ cx, cy, r0, r1, points = 16, seed = 'b', color = PINK, rot = 0 }) {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i / (points * 2)) * Math.PI * 2;
    const r =
      i % 2 === 0 ? r1 * (0.7 + random(`${seed}${i}`) * 0.6) : r0 * (0.8 + random(`${seed}${i}`) * 0.4);
    d += `${i === 0 ? 'M' : 'L'}${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r}`;
  }
  return <path d={`${d}Z`} fill={color} />;
}

/**
 * An impact frame: for a few frames the picture becomes two inks, pink ground, indigo burst, the
 * subject as a paper silhouette. `on` says whether this frame is one of them.
 */
export function ImpactFrame({ W, H, cx, cy, t, at, len = 3 / 60, children, invert = false }) {
  if (t < at || t >= at + len) return null;
  const k = Math.floor((t - at) * 60);
  const R = Math.hypot(W, H);
  return (
    <g>
      <rect width={W} height={H} fill={invert ? INDIGO : PINK} />
      <Burst
        cx={cx}
        cy={cy}
        r0={R * 0.08}
        r1={R * 0.7}
        points={22}
        seed={`imp${at}${k}`}
        color={invert ? PINK : INDIGO}
      />
      <Burst
        cx={cx}
        cy={cy}
        r0={R * 0.03}
        r1={R * 0.2}
        points={12}
        seed={`imq${at}${k}`}
        color={PAPER}
        rot={0.3}
      />
      {children}
    </g>
  );
}

/**
 * The light: a pink dot with a paper core and a glow, stretched along its speed (squash and
 * stretch). vx, vy in px per second.
 */
export function Spark({ x, y, r, vx = 0, vy = 0, glow = true }) {
  const v = Math.hypot(vx, vy);
  const st = clamp(1 + v / (r * 90), 1, 2.6);
  const a = (Math.atan2(vy, vx) * 180) / Math.PI;
  return (
    <g transform={`translate(${x} ${y})`}>
      {glow ? <circle r={r * 4.2} fill="url(#flare)" /> : null}
      <g transform={`rotate(${a}) scale(${st} ${1 / Math.sqrt(st)})`}>
        <circle r={r} fill={PINK} filter={glow ? 'url(#glow)' : undefined} />
        <circle r={r * 0.46} fill={PAPER} />
      </g>
    </g>
  );
}

/**
 * The light's trail along path `d`: the lit part runs from `tail` to `head` (0..1 of the path).
 * A pink stroke with a paper core and a soft bloom under it.
 */
export function Trail({ d, head, tail = 0, width, bloom = true, color = PINK }) {
  if (head <= 0 || head <= tail) return null;
  const a = clamp(tail);
  const b = clamp(head);
  const dash = { strokeDasharray: `0 ${a} ${b - a} 3`, pathLength: 1 };
  const common = { d, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', ...dash };
  return (
    <g>
      {bloom ? (
        <path {...common} stroke={PINK} strokeWidth={width * 2.6} opacity={0.55} filter="url(#bloom)" />
      ) : null}
      <path {...common} stroke={color} strokeWidth={width} />
      <path {...common} stroke={PAPER} strokeWidth={width * 0.3} />
    </g>
  );
}

/** A point at fraction p along a polyline of [x, y], with its direction. */
export function along(pts, p) {
  const segs = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    segs.push(l);
    total += l;
  }
  let d = clamp(p) * total;
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i] || i === segs.length - 1) {
      const k = segs[i] ? clamp(d / segs[i]) : 0;
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      return { x: lerp(x0, x1, k), y: lerp(y0, y1, k), dx: x1 - x0, dy: y1 - y0, total };
    }
    d -= segs[i];
  }
  return { x: pts.at(-1)[0], y: pts.at(-1)[1], dx: 0, dy: 0, total };
}

/** A cubic Bezier sampled into points. */
export function bezier(p0, p1, p2, p3, n = 48) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const v = 1 - t;
    out.push([
      v ** 3 * p0[0] + 3 * v * v * t * p1[0] + 3 * v * t * t * p2[0] + t ** 3 * p3[0],
      v ** 3 * p0[1] + 3 * v * v * t * p1[1] + 3 * v * t * t * p2[1] + t ** 3 * p3[1],
    ]);
  }
  return out;
}
export const polyD = (pts) => `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`;

// Text width, measured with the loaded fonts (the root waits for them before frame 0).
let ctx;
export function measure(str, size, { weight = 600, font = SANS } = {}) {
  if (typeof document === 'undefined') return str.length * size * 0.55;
  ctx ??= document.createElement('canvas').getContext('2d');
  ctx.font = `${weight} ${size}px ${font}`;
  return ctx.measureText(str).width;
}

/**
 * Kinetic type: a line that lands at (x, y) at time `at`, arriving from `from` times its size (log
 * scale, ~10 frames, long tail) with a little roll. It is solid from its first frame: it arrives by
 * moving, not by fading in. It leaves at `out`, accelerating away along `outTo`.
 */
export function Slam({
  t,
  at,
  text,
  x,
  y,
  size = 96,
  fill = INDIGO,
  weight = 600,
  anchor = 'middle',
  from = 2.6,
  dur = 0.32,
  roll = -5,
  out = Number.POSITIVE_INFINITY,
  outDur = 0.24,
  outTo = [0, -1],
  font = SANS,
  bold = 0,
  edge = null,
  spacing = -0.02,
}) {
  if (t < at) return null;
  const p = ramp(t, at, at + dur, LAND);
  let s = logScale(from, 1, p);
  let r = roll * (1 - p);
  let dx = 0;
  let dy = 0;
  let op = 1;
  if (t > out) {
    const q = ramp(t, out, out + outDur, EXIT);
    if (q >= 1) return null;
    dx = outTo[0] * q * size * 14;
    dy = outTo[1] * q * size * 14;
    r += q * 20 * (outTo[0] >= 0 ? 1 : -1);
    s *= 1 + q * 0.25;
    op = 1 - q * 0.3;
  }
  const stroke = edge
    ? { stroke: edge, strokeWidth: 0.16 * size, strokeLinejoin: 'round', paintOrder: 'stroke' }
    : bold
      ? { stroke: fill, strokeWidth: bold * size, strokeLinejoin: 'round', paintOrder: 'stroke' }
      : {};
  return (
    <g transform={`translate(${x + dx} ${y + dy}) rotate(${r}) scale(${s})`} opacity={op}>
      <text
        x={0}
        y={0}
        fontFamily={font}
        fontSize={size}
        fontWeight={weight}
        fill={fill}
        textAnchor={anchor}
        letterSpacing={spacing * size}
        {...stroke}
      >
        {text}
      </text>
    </g>
  );
}

/**
 * A title line revealed from under a mask: it rises into its own line box (about 12 frames, long
 * tail) and leaves by dropping out of it. No scaling, so words never collide.
 */
export function Reveal({
  t,
  at,
  text,
  x,
  y,
  size = 64,
  fill = PAPER,
  weight = 600,
  anchor = 'middle',
  out = Number.POSITIVE_INFINITY,
  font = SANS,
  edge = null,
  id,
}) {
  if (t < at) return null;
  const p = ramp(t, at, at + 0.22, LAND);
  const q = t > out ? ramp(t, out, out + 0.18, EXIT) : 0;
  if (q >= 1) return null;
  const w = measure(text, size, { weight, font }) + size;
  const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x - size / 2;
  const dy = (1 - p) * size * 1.15 - q * size * 1.15;
  const stroke = edge
    ? { stroke: edge, strokeWidth: 0.14 * size, strokeLinejoin: 'round', paintOrder: 'stroke' }
    : {};
  return (
    <g>
      <clipPath id={id}>
        <rect x={x0} y={y - size * 1.0} width={w} height={size * 1.32} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <text
          x={x}
          y={y + dy}
          fontFamily={font}
          fontSize={size}
          fontWeight={weight}
          fill={fill}
          textAnchor={anchor}
          letterSpacing={-0.015 * size}
          {...stroke}
        >
          {text}
        </text>
      </g>
    </g>
  );
}

/** One line whose words land one after another, `gap` seconds apart, centred on cx. */
export function SlamWords({ t, at, words, cx, y, size = 96, gap = 0.05, weight = 600, ...rest }) {
  const widths = words.map((w) => measure(w, size, { weight }));
  const space = size * 0.26;
  const total = widths.reduce((a, b) => a + b, 0) + space * (words.length - 1);
  let x = cx - total / 2;
  return (
    <g>
      {words.map((w, i) => {
        const mid = x + widths[i] / 2;
        x += widths[i] + space;
        return (
          <Slam
            key={`${w}-${mid}`}
            t={t}
            at={at + i * gap}
            text={w}
            x={mid}
            y={y}
            size={size}
            weight={weight}
            roll={i % 2 ? 4 : -4}
            from={2.2}
            {...rest}
          />
        );
      })}
    </g>
  );
}

/** The night ground: the darkest brand ink, a pool of light where the action is, and grain. */
export function Night({
  t,
  W,
  H,
  cx = W / 2,
  cy = H / 2,
  r = Math.max(W, H) * 0.6,
  light = 0.8,
  grain = 0.12,
}) {
  return (
    <g>
      <rect width={W} height={H} fill={NIGHT} />
      <ellipse cx={cx} cy={cy} rx={r} ry={r * 0.8} fill="url(#pool)" opacity={light} />
      <Grain t={t} W={W} H={H} opacity={grain} />
    </g>
  );
}

/** Whether this render draws grain; Film sets it from its props before the shots render. */
export const GRAIN = { on: true };

/** Film grain: paper-coloured specks (dark: true gives indigo specks). */
export function Grain({ W, H, opacity = 0.12, dark = false }) {
  // shortcut: the grain holds still (a paper texture) because grain that changes every drawing
  // tripled the MP4 sizes past 15 MB; the GIF is rendered with none (inputProps.grain = false).
  if (!GRAIN.on) return null;
  const k = 0;
  const c = dark ? '0 0 0 0 0.17  0 0 0 0 0.15  0 0 0 0 0.52' : '0 0 0 0 0.99  0 0 0 0 0.96  0 0 0 0 0.93';
  return (
    <g>
      <filter id={`grain${k}${dark ? 'd' : ''}`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed={k % 97} />
        <feColorMatrix values={`${c}  0 0 0 1.7 -0.6`} />
      </filter>
      <rect width={W} height={H} filter={`url(#grain${k}${dark ? 'd' : ''})`} opacity={opacity} />
    </g>
  );
}
