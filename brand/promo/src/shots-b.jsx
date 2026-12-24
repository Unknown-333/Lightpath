// Shots 6-10: the three working moments (real runs), then the install line.
import { AbsoluteFill } from 'remotion';
import { Agent } from './cast.jsx';
import {
  along,
  Burst,
  bezier,
  Cam,
  clamp,
  DUSK,
  EXIT,
  FocusLines,
  GLIDE,
  ImpactFrame,
  INDIGO,
  INDIGO_TINT,
  LAND,
  LEAN,
  lerp,
  logScale,
  MAUVE,
  MONO,
  MONO_W,
  measure,
  NIGHT,
  Night,
  PAPER,
  PINK,
  PINK_TINT,
  polyD,
  Reveal,
  ramp,
  SANS,
  Slam,
  Spark,
  SpeedLines,
  shake,
  Trail,
  twos,
  useClock,
  wobble,
} from './kit.jsx';
import { Pointer, pagePoint, Shot, Svg, WindowBack, WindowEdge, windowBox } from './layers.jsx';
import { Lockup, pick } from './shots-a.jsx';

const cut = (l, n) => (l.length > n ? `${l.slice(0, n - 1)}…` : l);
/** A terminal-style soft wrap at a space; the rest is indented 4 more than the line. */
function wrap(l, n, pad = /^ */.exec(l)[0].length + 4) {
  if (l.length <= n) return [l];
  const at = l.lastIndexOf(' ', n);
  if (at > pad) return [l.slice(0, at), ...wrap(`${' '.repeat(pad)}${l.slice(at + 1)}`, n, pad)];
  // a path with no space in reach: break after a slash, the way a terminal reader would
  const sl = l.lastIndexOf('/', n - 1);
  if (sl > pad) return [l.slice(0, sl + 1), ...wrap(`${' '.repeat(pad)}${l.slice(sl + 1)}`, n, pad)];
  return [cut(l, n)];
}

/** The moment's number and its one line, landing at the top of the frame. */
function Caption({ t, n, rows, W, u, shape, at = 0.08, out = Number.POSITIVE_INFINITY }) {
  const size = pick(shape, 62, 54, 60) * u;
  const y0 = pick(shape, 110, 110, 290) * u;
  const r = size * 0.62;
  const first = rows[0].join(' ');
  const w0 = measure(first, size);
  const pop = ramp(t, at, at + 0.28, LEAN);
  // the rows leave by dropping out of their masks (Reveal); the number leaves with them
  const gone = t > out ? ramp(t, out, out + 0.18, EXIT) : 0;
  if (gone >= 1) return null;
  return (
    <g>
      {n && pop > 0 ? (
        <g
          transform={`translate(${W / 2 - w0 / 2 - r * 1.7} ${y0 - size * 0.34}) scale(${pop * (1 - gone)})`}
        >
          <circle r={r} fill={PINK} />
          <text
            y={size * 0.3}
            fontFamily={SANS}
            fontWeight={600}
            fontSize={size * 0.82}
            fill={NIGHT}
            textAnchor="middle"
          >
            {n}
          </text>
        </g>
      ) : null}
      {rows.map((row, i) => (
        <Reveal
          key={row.join(' ')}
          id={`cap-${n}-${at}-${i}`}
          t={t}
          at={at + i * 0.12}
          out={out}
          text={row.join(' ')}
          x={W / 2 + (n && i === 0 ? r * 0.9 : 0)}
          y={y0 + i * size * 1.18}
          size={size}
          fill={PAPER}
          edge={NIGHT}
        />
      ))}
    </g>
  );
}

/** A dark tool panel with mono lines: lit lines get a pink-tint bar; dim parts are drawn in the tint. */
function Panel({
  x,
  y,
  w,
  lines,
  size,
  lit = [],
  dim = [],
  shown = lines.length,
  title,
  light = false,
  litP = 1,
}) {
  const lh = size * 1.5;
  const pad = size * 0.9;
  const head = title ? lh * 1.2 : 0;
  const h = head + lines.length * lh + pad * 1.2;
  return (
    <g>
      <rect
        x={x + 16}
        y={y + 18}
        width={w}
        height={h}
        rx={size * 0.7}
        fill={light ? INDIGO : NIGHT}
        opacity={0.6}
      />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={size * 0.7}
        fill={light ? PAPER : INDIGO}
        stroke={light ? INDIGO : DUSK}
        strokeWidth={4}
      />
      {title ? (
        <g>
          <text
            x={x + pad}
            y={y + head * 0.72}
            fontFamily={MONO}
            fontWeight={600}
            fontSize={size * 0.95}
            fill={light ? INDIGO : INDIGO_TINT}
          >
            {title}
          </text>
          <path d={`M${x} ${y + head}H${x + w}`} stroke={light ? INDIGO : DUSK} strokeWidth={3} />
        </g>
      ) : null}
      {lines.map((l, i) => {
        if (i >= shown) return null;
        const top = y + head + pad * 0.6 + i * lh;
        const on = lit.includes(i);
        const off = dim.includes(i);
        return (
          <g key={`row${top}`}>
            {on ? (
              <g>
                <rect x={x + 4} y={top} width={(w - 8) * litP} height={lh} fill={PINK_TINT} />
                <rect x={x + 4} y={top} width={size * 0.3} height={lh} fill={PINK} />
              </g>
            ) : null}
            <text
              x={x + pad}
              y={top + lh * 0.7}
              fontFamily={MONO}
              fontSize={size}
              fontWeight={on ? 600 : 400}
              fill={
                on && (light || litP > 0.4)
                  ? INDIGO
                  : off
                    ? light
                      ? MAUVE // lines that did not run: dimmed, still readable (about 3.6:1 on paper)
                      : INDIGO_TINT
                    : light
                      ? INDIGO
                      : PAPER
              }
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
const panelH = (n, size, title) => (title ? size * 1.5 * 1.2 : 0) + n * size * 1.5 + size * 0.9 * 1.2;

// ---------------------------------------------------------------------------------------------
// 6. run (13-15.5 s): moment 1 starts. run_action clicks "Plan your day"; the light runs to the server.

const BTN_CROP = [480, 230, 680, 380];

export function Run({ story }) {
  const { t, W, H, u, shape } = useClock();
  const td = story.tududi;
  const bw = pick(shape, 760, 600, 820) * u;
  const b = windowBox(pick(shape, 110, 60, 130) * u, pick(shape, 400, 360, 620) * u, bw, BTN_CROP);
  const [bx, by] = pagePoint(b, BTN_CROP, td.button.x + td.button.w / 2, td.button.y + td.button.h / 2);
  const sw = pick(shape, 820, 620, 860) * u;
  const sx = pick(shape, W - 110 * u - sw, W - 60 * u - sw, W / 2 - sw / 2);
  const sy = pick(shape, 700, 720, 1260) * u;
  const req = td.request.replace(/^request: /, '');
  const reqRows = wrap(req, pick(shape, 34, 26, 36), 0);
  const rs = Math.min(
    pick(shape, 46, 38, 42) * u,
    (sw * 0.88) / (Math.max(...reqRows.map((l) => l.length)) * MONO_W),
  );
  const sh = panelH(reqRows.length + 1, rs, null);
  const target = [sx + sw * 0.12, sy + sh * 0.5];
  const path = pick(
    shape,
    bezier([bx, by], [bx + 300 * u, by + 420 * u], [target[0] - 420 * u, target[1] - 260 * u], target),
    bezier([bx, by], [bx + 120 * u, by + 360 * u], [target[0] - 300 * u, target[1] - 200 * u], target),
    bezier([bx, by], [bx + 420 * u, by + 260 * u], [target[0] - 420 * u, target[1] - 420 * u], target),
  );
  const run = ramp(t, 0.6, 1.6, GLIDE);
  const p = along(path, run);
  const p2 = along(path, ramp(t - 1 / 60, 0.6, 1.6, GLIDE));
  const vx = (p.x - p2.x) * 60;
  const vy = (p.y - p2.y) * 60;
  const follow = ramp(t, 0.4, 1.7, GLIDE);
  const dive = ramp(t, 2.15, 2.5, EXIT);
  const cam = {
    x: lerp(W / 2 - 60 * u, lerp(W / 2, target[0] + sw * 0.35, 0.45), follow),
    y: lerp(H / 2, lerp(H / 2, target[1], 0.4), follow),
    z: logScale(1.08, 1.0, ramp(t, 0, 0.6)) * logScale(1, 1.06, follow) * logScale(1, 6, dive),
    deg: lerp(-2, 1.5, follow),
  };
  const shk = shake(t, [{ at: 1.6, amp: 18, dur: 0.4 }], u);
  const cs = pick(shape, 42, 36, 40) * u;
  const call = td.call;
  const cw = Math.max(...call.map((l) => l.length)) * MONO_W * cs + cs * 2.2;
  const cx = pick(shape, W / 2 - cw / 2, W / 2 - cw / 2, W / 2 - cw / 2);
  const cy = pick(shape, 190, 190, 420) * u;
  const ring = ramp(t, 0.55, 0.95, LAND);
  const hit = t >= 1.6;
  const angle = Math.atan2(vy, vx);
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <Night t={t} W={W} H={H} cx={p.x} cy={p.y} r={900 * u} />
        {run > 0 && run < 1 ? (
          <SpeedLines t={t} W={W} H={H} angle={angle} n={30} color={DUSK} seed="run2" speed={3.4} />
        ) : null}
        <Cam W={W} H={H} {...cam} sh={shk}>
          <WindowBack b={b} u={u} url="tududi · /today" />
        </Cam>
      </Svg>
      <Shot W={W} H={H} cam={cam} sh={shk} src={td.shots.today} x={b.x} y={b.pageY} w={b.w} crop={BTN_CROP} />
      <Svg W={W} H={H} u={u}>
        <Cam W={W} H={H} {...cam} sh={shk}>
          <WindowEdge b={b} u={u} />
          {ring > 0 && ring < 1 ? (
            <circle
              cx={bx}
              cy={by}
              r={20 * u + ring * 80 * u}
              fill="none"
              stroke={PINK}
              strokeWidth={12 * u * (1 - ring) + 2}
            />
          ) : null}
          {/* the light and its hit sit behind the server panel, so they never cover its text */}
          <Trail d={polyD(path)} head={run} tail={Math.max(0, run - 0.45)} width={12 * u} />
          {hit && t < 1.9 ? (
            <Burst
              cx={target[0]}
              cy={target[1]}
              r0={20 * u}
              r1={(60 + 260 * ramp(t, 1.6, 1.8)) * u}
              points={14}
              seed="srv"
              color={PINK}
            />
          ) : null}
          {/* the server */}
          <g
            transform={`translate(${sx + sw / 2} ${sy + sh / 2}) scale(${hit ? 1 + 0.06 * wobble(t - 1.6, 3, 6) : 1}) translate(${-(sx + sw / 2)} ${-(sy + sh / 2)})`}
          >
            <Panel
              x={sx}
              y={sy}
              w={sw}
              size={rs}
              title="node · the server"
              lines={hit ? reqRows : reqRows.map(() => '')}
              lit={hit ? [0] : []}
              litP={ramp(t, 1.6, 1.8)}
            />
          </g>
          {run > 0 && run < 1 ? <Spark x={p.x} y={p.y} r={16 * u} vx={vx} vy={vy} /> : null}
        </Cam>
        {/* the call the agent made */}
        <g transform={`translate(${(1 - ramp(t, 0.05, 0.4, LAND)) * -W * 0.8} 0)`}>
          <Panel x={cx} y={cy} w={cw} size={cs} lines={call.map((l, i) => (i === 0 ? `› ${l}` : l))} />
        </g>
        <Caption
          t={t}
          n="1"
          rows={[
            pick(
              shape,
              ['Your', 'agent', 'clicks', 'it.'],
              ['Your', 'agent', 'clicks', 'it.'],
              ['Your', 'agent', 'clicks', 'it.'],
            ),
          ]}
          W={W}
          u={u}
          shape={shape}
          at={0.02}
        />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 7. fix (15.5-20 s): the trace, the one-line fix, the list after the fix.

const A_CROP = [352, 132, 420, 320]; // the list card

export function Fix({ story }) {
  const { t, W, H, u, shape } = useClock();
  const td = story.tududi;
  const tw = twos(t);
  // A: the trace (0 - 1.55)
  const n = pick(shape, 52, 40, 36);
  // the request, the file, and the function the agent then fixed (the trace lists more; "…")
  const traceRows = [td.server, td.file, '    …', td.orderCandidates].flatMap((l) => wrap(l, n));
  const ts = Math.min(pick(shape, 50, 40, 42) * u, (W - 160 * u) / (n * MONO_W + 2));
  const tpw = Math.max(...traceRows.map((l) => l.length)) * MONO_W * ts + ts * 2;
  const tph = panelH(traceRows.length, ts, 'run_action → trace');
  const tpx = W / 2 - tpw / 2;
  const tpy = H / 2 - tph / 2 + pick(shape, 50, 40, 20) * u;
  const litRow = traceRows.length - 1;
  const shown = Math.floor(tw / 0.05) + 1;
  const lit = t >= 0.4;
  const rowY = tpy + ts * 1.8 + ts * 0.54 + litRow * ts * 1.5 + ts * 0.75;
  const camA = {
    x: W / 2,
    y: lerp(H / 2, rowY, ramp(t, 0.4, 1.5, GLIDE) * 0.45),
    z: logScale(1, Math.min(1.18, (W - 60 * u) / tpw), ramp(t, 0.4, 1.5, GLIDE)),
    deg: lerp(1.5, -1, ramp(t, 0, 1.5, GLIDE)),
  };
  const shA = shake(t, [{ at: 0.4, amp: 14, dur: 0.3 }], u);
  const dropT = ramp(t, 0.1, 0.4, EXIT);
  const sparkA = [tpx + ts * 0.6, lerp(tpy - 400 * u, rowY, dropT)];

  // B: the fix (1.5 - 3.1)
  const ds = pick(shape, 50, 40, 40) * u;
  const dn = pick(shape, 46, 38, 36);
  const minusRows = wrap(`- ${td.fix.minus}`, dn, 4);
  const plusRows = wrap(`+ ${td.fix.plus}`, dn, 4);
  const diffRows = [...minusRows, ...plusRows];
  const dpw = Math.max(...diffRows.map((l) => l.length)) * MONO_W * ds + ds * 2.2;
  const fname = td.file.trim().split('/').at(-1);
  const dph = panelH(diffRows.length, ds, `${fname} · orderCandidates`);
  const dpx = W / 2 - dpw / 2;
  const dpy = H / 2 - dph / 2 + 40 * u;
  const inB = ramp(t, 1.5, 1.85, LAND);
  const plusIn = t >= 2.0;
  const camB = {
    x: W / 2,
    y: H / 2,
    z: logScale(1.12, 1, inB) * logScale(1, 1.05, ramp(t, 1.85, 3.1, GLIDE)),
    deg: lerp(-2, 0.5, ramp(t, 1.5, 3.1, GLIDE)),
  };
  const shB = shake(t, [{ at: 2.0, amp: 16, dur: 0.35 }], u);

  // C: after the fix (3.1 - 4.5)
  const aw = pick(shape, 1000, 860, 940) * u;
  const ab = windowBox(W / 2 - aw / 2, pick(shape, 230, 260, 560) * u, aw, A_CROP);
  const inC = ramp(t, 3.1, 3.45, LAND);
  const first = td.rows.after[0];
  const [fx, fy] = pagePoint(ab, A_CROP, 372, first.y - 22);
  const camC = {
    x: W / 2 - (1 - inC) * W,
    y: H / 2 + 40 * u,
    z: logScale(1, 1.08, ramp(t, 3.45, 4.5, GLIDE)),
    deg: lerp(1, -0.5, ramp(t, 3.1, 4.5, GLIDE)),
  };
  const phase = t < 1.5 ? 'A' : t < 3.1 ? 'B' : 'C';
  const outA = ramp(t, 1.3, 1.55, EXIT);
  const PRI = ['low', 'medium', 'high'];
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <Night t={t} W={W} H={H} />
        {phase === 'A' ? (
          <Cam W={W} H={H} {...camA} sh={shA} y={camA.y - outA * H * 1.2}>
            <Panel
              x={tpx}
              y={tpy}
              w={tpw}
              size={ts}
              title="run_action → trace"
              lines={traceRows}
              shown={shown}
              lit={lit ? [litRow] : []}
              dim={[]}
              litP={ramp(t, 0.4, 0.55)}
            />
            {t < 0.42 ? <Spark x={sparkA[0]} y={sparkA[1]} r={14 * u} vy={2000} /> : null}
            {lit && t < 0.6 ? (
              <Burst
                cx={sparkA[0]}
                cy={rowY}
                r0={14 * u}
                r1={(40 + 200 * ramp(t, 0.4, 0.55)) * u}
                seed="oc"
                color={PINK}
              />
            ) : null}
          </Cam>
        ) : null}
        {phase === 'B' ? (
          <Cam W={W} H={H} {...camB} sh={shB}>
            <g transform={`translate(0 ${(1 - inB) * H * 0.9})`}>
              <Panel
                x={dpx}
                y={dpy}
                w={dpw}
                size={ds}
                light
                title={`${fname} · orderCandidates`}
                lines={plusIn ? diffRows : minusRows}
                lit={plusIn ? plusRows.map((_, i) => minusRows.length + i) : []}
                dim={minusRows.map((_, i) => i)}
                litP={ramp(t, 2.0, 2.2)}
              />
              {plusIn
                ? minusRows.map((row, i) => {
                    // strike the removed line, every wrapped row of it
                    const from = i === 0 ? 2 : /^ */.exec(row)[0].length;
                    const y = dpy + ds * 1.8 + ds * 0.54 + i * ds * 1.5 + ds * 0.75;
                    const len = (row.length - from) * MONO_W * ds * ramp(t, 2.0 + i * 0.05, 2.15 + i * 0.05);
                    return (
                      <path
                        key={row}
                        d={`M${dpx + ds * 0.9 + from * MONO_W * ds} ${y}h${len}`}
                        stroke={MAUVE}
                        strokeWidth={3.5 * u}
                      />
                    );
                  })
                : null}
            </g>
          </Cam>
        ) : null}
        {phase === 'C' ? (
          <Cam W={W} H={H} {...camC}>
            <WindowBack
              b={{ ...ab, h: ab.bar + A_CROP[3] * ab.s }}
              u={u}
              url="tududi · /today/plan · after the fix"
            />
          </Cam>
        ) : null}
      </Svg>
      {phase === 'C' ? (
        <Shot W={W} H={H} cam={camC} src={td.shots.after} x={ab.x} y={ab.pageY} w={ab.w} crop={A_CROP} />
      ) : null}
      <Svg W={W} H={H} u={u}>
        {phase === 'C' ? (
          <Cam W={W} H={H} {...camC}>
            <WindowEdge b={{ ...ab, h: ab.bar + A_CROP[3] * ab.s }} u={u} />
            {td.rows.after.map((r, i) => {
              const [rx, ry] = pagePoint(ab, A_CROP, 690, r.y - 4);
              const k = ramp(t, 3.3 + i * 0.05, 3.55 + i * 0.05, LAND);
              const fs = 14 * ab.s;
              const label = PRI[r.priority];
              const high = r.priority === 2;
              const w = measure(label, fs) + fs * 1.4;
              return k > 0 ? (
                <g key={r.name} transform={`translate(${rx + (1 - k) * 60 * u} ${ry})`}>
                  <rect
                    y={-fs * 0.95}
                    width={w}
                    height={fs * 1.9}
                    rx={fs * 0.95}
                    fill={high ? PINK : PAPER}
                    stroke={INDIGO}
                    strokeWidth={2.5 * u}
                  />
                  <text
                    x={w / 2}
                    y={fs * 0.36}
                    fontFamily={SANS}
                    fontWeight={600}
                    fontSize={fs}
                    fill={INDIGO}
                    textAnchor="middle"
                  >
                    {label}
                  </text>
                </g>
              ) : null;
            })}
            {t > 3.6 ? (
              <rect
                x={fx - 12 * u}
                y={fy - 6 * u}
                width={300 * ab.s * ramp(t, 3.6, 3.85)}
                height={44 * ab.s}
                rx={10 * u}
                fill="none"
                stroke={PINK}
                strokeWidth={6 * u}
              />
            ) : null}
          </Cam>
        ) : null}
        {phase === 'A' ? (
          <Caption
            t={t}
            rows={[
              pick(
                shape,
                ['The', 'trace', 'names', 'what', 'ran.'],
                ['The', 'trace', 'names', 'what', 'ran.'],
                ['The', 'trace', 'names', 'what', 'ran.'],
              ),
            ]}
            W={W}
            u={u}
            shape={shape}
            at={0.05}
            out={1.3}
          />
        ) : null}
        {phase === 'B' ? (
          <Caption
            t={t}
            rows={[
              pick(
                shape,
                ['The', 'agent', 'fixes', 'one', 'line.'],
                ['The', 'agent', 'fixes', 'one', 'line.'],
                ['The', 'agent', 'fixes', 'one', 'line.'],
              ),
            ]}
            W={W}
            u={u}
            shape={shape}
            at={1.6}
            out={2.95}
          />
        ) : null}
        {phase === 'C' ? (
          <Caption
            t={t}
            rows={pick(
              shape,
              [['After', 'the', 'fix:', 'high', 'priority', 'first.']],
              [
                ['After', 'the', 'fix:'],
                ['high', 'priority', 'first.'],
              ],
              [
                ['After', 'the', 'fix:'],
                ['high', 'priority', 'first.'],
              ],
            )}
            W={W}
            u={u}
            shape={shape}
            at={3.2}
          />
        ) : null}
        {phase !== 'A' && t < 1.75 ? (
          <SpeedLines
            t={t}
            W={W}
            H={H}
            angle={-Math.PI / 2}
            n={34}
            color={INDIGO}
            seed="fxb"
            opacity={1 - inB}
          />
        ) : null}
        {phase === 'C' && inC < 1 ? (
          <SpeedLines t={t} W={W} H={H} angle={0} n={34} color={INDIGO} seed="fxc" opacity={1 - inC} />
        ) : null}
        <ImpactFrame W={W} H={H} cx={W / 2} cy={H / 2} t={t} at={2.0} len={2 / 60} invert />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 8. compare (20-24.5 s): moment 2. getSummary returned early: 16-27 never ran. After the fix,
// compareTo "last" says what changed.

export function Compare({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const code = iv.code;
  const rows = [...code.slice(0, 5), null, ...code.slice(12)];
  const n = pick(shape, 58, 40, 35);
  const text = rows.map((r) => (r ? `${String(r.n).padStart(2)}  ${cut(r.l, n)}` : '    ⋯'));
  const size = Math.min(
    pick(shape, 44, 38, 42) * u,
    (W - pick(shape, 160, 80, 70) * u) / ((n + 4) * MONO_W + 2),
  );
  const pw = Math.max(...text.map((l) => l.length)) * MONO_W * size + size * 2;
  const title = shape === 'wide' ? 'server/services/ledger.ts' : 'ledger.ts';
  const ph = panelH(text.length, size, title);
  const px = W / 2 - pw / 2;
  const py = pick(shape, H / 2 - ph / 2 + 100 * u, H / 2 - ph / 2 + 80 * u, H / 2 - ph / 2 + 60 * u);
  const lh = size * 1.5;
  const rowY = (i) => py + size * 1.8 + size * 0.54 + i * lh + lh * 0.5;
  const x0 = px + size * 0.6;
  const after = t >= 1.9;
  // with the bug: 14 -> 15 -> (early return) -> 28
  const iEnd = rows.length - 1;
  const bugPath = [
    [px - 200 * u, rowY(0)],
    [x0, rowY(0)],
    [x0, rowY(1)],
    // the early return: out of the function to the left, round the outside, back in at 28
    ...bezier(
      [x0, rowY(1)],
      [px - 220 * u, rowY(1) + 10 * u],
      [px - 220 * u, rowY(iEnd) - 10 * u],
      [x0, rowY(iEnd)],
      40,
    ),
    [px - 200 * u, rowY(iEnd) + 80 * u],
  ];
  const fixPath = [
    [px - 200 * u, rowY(0)],
    [x0, rowY(0)],
    [x0, rowY(iEnd)],
    [px - 200 * u, rowY(iEnd) + 80 * u],
  ];
  const run1 = ramp(t, 0.35, 1.15, GLIDE);
  const run2 = ramp(t, 2.15, 3.2, (x) => x);
  const path = after ? fixPath : bugPath;
  const runP = after ? run2 : run1;
  const p = along(path, runP);
  const pp = along(path, after ? ramp(t - 1 / 60, 2.15, 3.2, (x) => x) : ramp(t - 1 / 60, 0.35, 1.15, GLIDE));
  // which rows the light has passed
  const litRows = [];
  rows.forEach((r, i) => {
    if (!r) {
      if (after && p.y >= rowY(i) - 2) litRows.push(i);
      return;
    }
    const ran = after || r.n <= 15 || r.n === 28;
    if (
      ran &&
      p.y >= rowY(i) - lh * 0.5 &&
      (after ? runP > 0 : runP > 0) &&
      (r.n !== 28 || runP > 0.85 || after)
    )
      litRows.push(i);
  });
  const dimRows = after
    ? []
    : rows.map((r, i) => (!r || (r.n >= 16 && r.n <= 27) ? i : -1)).filter((i) => i >= 0);
  const stamp = !after && t >= 1.2;
  const sp = ramp(t, 1.2, 1.42, LAND);
  const tag = iv.one.getSummary.trim().replace(/^getSummary 14-28 ×1 /, '');
  const nowRuns = iv.two.nowRuns.trim();
  const cam = {
    x: W / 2,
    y: H / 2 + 20 * u + ramp(t, 3.1, 3.4, LAND) * pick(shape, 110, 90, 80) * u,
    z:
      logScale(1.1, 1, ramp(t, 0, 0.4)) *
      logScale(1, 1.05, ramp(t, 0.4, 1.8, GLIDE)) *
      (after ? logScale(1.05, 1, ramp(t, 1.9, 2.2)) : 1),
    deg: after ? lerp(1, -1, ramp(t, 1.9, 4.5, GLIDE)) : lerp(-1.5, 1, ramp(t, 0, 1.9, GLIDE)),
  };
  const sh = shake(
    t,
    [
      { at: 1.2, amp: 18, dur: 0.35 },
      { at: 3.3, amp: 22, dur: 0.45 },
    ],
    u,
  );
  const chip = after
    ? shape === 'wide'
      ? 'after the fix · compareTo: "last"'
      : 'compareTo: "last"'
    : 'with the bug';
  const cs = pick(shape, 40, 34, 36) * u;
  const cw = measure(chip, cs, { font: MONO, weight: 400 }) + cs * 1.6;
  const chipIn = after ? ramp(t, 1.9, 2.15, LAND) : ramp(t, 0.1, 0.35, LAND);
  const nrs = pick(shape, 52, 40, 44) * u;
  const nrRows =
    shape === 'wide'
      ? [nowRuns]
      : ['server/services/ledger.ts', nowRuns.replace('server/services/ledger.ts ', '')];
  const nrY = py + ph + nrs * 1.7;
  return (
    <Svg W={W} H={H} u={u}>
      <Night t={t} W={W} H={H} />
      {t < 0.3 ? (
        <SpeedLines
          t={t}
          W={W}
          H={H}
          angle={Math.PI / 2}
          n={30}
          color={INDIGO}
          seed="cmpw"
          opacity={1 - t / 0.3}
        />
      ) : null}
      <Cam W={W} H={H} {...cam} sh={sh}>
        <Panel
          x={px}
          y={py}
          w={pw}
          size={size}
          light
          title={title}
          lines={text}
          lit={litRows}
          dim={dimRows}
        />
        <g
          transform={`translate(${px + pw - cw - size * 0.4} ${py + (size * 1.8 - cs * 1.7) / 2 + (1 - chipIn) * 30 * u})`}
          opacity={chipIn}
        >
          <rect width={cw} height={cs * 1.7} rx={cs * 0.85} fill={after ? PINK : PAPER} />
          <text x={cw / 2} y={cs * 1.18} fontFamily={MONO} fontSize={cs} fill={INDIGO} textAnchor="middle">
            {chip}
          </text>
        </g>
        <Trail d={polyD(path)} head={runP} tail={Math.max(0, runP - (after ? 0.35 : 0.3))} width={10 * u} />
        {runP > 0 && runP < 1 ? (
          <Spark x={p.x} y={p.y} r={14 * u} vx={(p.x - pp.x) * 60} vy={(p.y - pp.y) * 60} />
        ) : null}
        {stamp ? (
          <g
            transform={`translate(${px + pw - tag.length * MONO_W * size * 0.62 - size * 0.9} ${rowY(5)}) rotate(${-4 + wobble(t - 1.42, 3, 7) * 3}) scale(${logScale(2.4, 1, sp)})`}
          >
            <rect
              x={-tag.length * MONO_W * size * 0.62 - size * 0.6}
              y={-size * 0.82}
              width={tag.length * MONO_W * size * 1.24 + size * 1.2}
              height={size * 1.64}
              rx={size * 0.4}
              fill={INDIGO}
              stroke={PAPER}
              strokeWidth={4 * u}
            />
            <text
              y={size * 0.42}
              fontFamily={MONO}
              fontWeight={600}
              fontSize={size * 1.2}
              fill={PAPER}
              textAnchor="middle"
            >
              {tag}
            </text>
          </g>
        ) : null}
      </Cam>
      {after ? (
        <Caption
          t={t}
          n="2"
          rows={pick(
            shape,
            [['After', 'the', 'fix,', 'it', 'shows', 'what', 'changed.']],
            [
              ['After', 'the', 'fix,', 'it', 'shows'],
              ['what', 'changed.'],
            ],
            [['After', 'the', 'fix,'], ['it', 'shows', 'what'], ['changed.']],
          )}
          W={W}
          u={u}
          shape={shape}
          at={1.95}
        />
      ) : (
        <Caption
          t={t}
          n="2"
          rows={pick(
            shape,
            [['An', 'early', 'return:', 'lines', '16-27', 'never', 'ran.']],
            [
              ['An', 'early', 'return:'],
              ['lines', '16-27', 'never', 'ran.'],
            ],
            [
              ['An', 'early', 'return:'],
              ['lines', '16-27'],
              ['never', 'ran.'],
            ],
          )}
          W={W}
          u={u}
          shape={shape}
          at={0.05}
          out={1.75}
        />
      )}
      {t >= 3.3
        ? nrRows.map((r, i) => (
            <Slam
              key={r}
              t={t}
              at={3.3 + i * 0.06}
              text={r}
              x={W / 2}
              y={Math.min(nrY, H - pick(shape, 70, 70, 420) * u) + i * nrs * 1.2}
              size={nrs}
              font={MONO}
              weight={600}
              fill={PINK}
              edge={NIGHT}
              from={2.4}
              spacing={0}
            />
          ))
        : null}
      <ImpactFrame W={W} H={H} cx={W / 2} cy={H / 2} t={t} at={3.3} len={2 / 60} />
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 9. duo (24.5-27.5 s): moment 3. Playwright MCP clicks; Lightpath traces that click.

const litIdxOf = (rows, l) => Math.max(0, rows.indexOf(l));
const M_CROP = [560, 405, 700, 110]; // the Mira Health row: amount, status, the button

export function Duo({ story }) {
  const { t, W, H, u, shape } = useClock();
  const iv = story.invoices;
  const s3 = iv.three;
  // Playwright's call
  const ps = pick(shape, 36, 26, 36) * u;
  const pwRows = iv.pwCall.map((l, i) => (i === 0 ? `› ${l}` : l));
  const pww = Math.max(...pwRows.map((l) => l.length)) * MONO_W * ps + ps * 2;
  const pwh = panelH(pwRows.length, ps, 'Playwright MCP');
  // the real page, the Mira Health row
  const sw = pick(shape, 740, 620, 940) * u;
  const b = windowBox(0, 0, sw, M_CROP);
  // the trace
  const n = pick(shape, 46, 44, 40);
  const tr = [s3.header, s3.request, s3.file, s3.getSummary, s3.markPaid].flatMap((l) => wrap(l, n));
  const ts = Math.min(pick(shape, 33, 27, 34) * u, (W - 140 * u) / (n * MONO_W + 2));
  const tw0 = Math.max(...tr.map((l) => l.length)) * MONO_W * ts + ts * 2;
  const _th = panelH(tr.length, ts, 'Lightpath · find_code_for_action');
  // layout
  const L = pick(
    shape,
    { pw: [100 * u, 260 * u], sh: [100 * u, 260 * u + pwh + 80 * u], tr: [W - 100 * u - tw0, 360 * u] },
    {
      pw: [60 * u, 215 * u],
      sh: [60 * u, 215 * u + pwh + 30 * u],
      tr: [W - 60 * u - tw0, 215 * u + pwh + 30 * u + (sw / M_CROP[2]) * M_CROP[3] + 70 * u],
    },
    {
      pw: [70 * u, 480 * u],
      sh: [70 * u, 480 * u + pwh + 50 * u],
      tr: [70 * u, 480 * u + pwh + 50 * u + 280 * u],
    },
  );
  const bb = { ...b, x: L.sh[0], y: L.sh[1], pageY: L.sh[1] + b.bar };
  const btn = iv.mira;
  const [bx, by] = pagePoint(bb, M_CROP, btn.x + btn.width / 2, btn.y + btn.height / 2);
  const m = ramp(t, 0.2, 0.62, GLIDE);
  const press = t >= 0.7;
  const target = [
    L.tr[0] + 6 * u,
    L.tr[1] + ts * 1.8 + ts * 0.54 + (litIdxOf(tr, s3.getSummary) + 0.5) * ts * 1.5,
  ];
  const path = bezier(
    [bx, by],
    [bx + 200 * u, by + 260 * u],
    [target[0] - 300 * u, target[1] + 200 * u],
    target,
  );
  const run = ramp(t, 0.8, 1.5, GLIDE);
  const p = along(path, run);
  const pp = along(path, ramp(t - 1 / 60, 0.8, 1.5, GLIDE));
  const hit = t >= 1.5;
  const litIdx = tr.indexOf(s3.getSummary);
  const cam = {
    x: W / 2,
    y: H / 2,
    z: logScale(1.08, 1, ramp(t, 0, 0.5)) * logScale(1, 1.05, ramp(t, 0.5, 3, GLIDE)),
    deg: lerp(-1, 1, ramp(t, 0, 3, GLIDE)),
  };
  const sh = shake(
    t,
    [
      { at: 0.7, amp: 10, dur: 0.25 },
      { at: 1.5, amp: 16, dur: 0.35 },
    ],
    u,
  );
  const inP = ramp(t, 0, 0.3, LAND);
  const out = ramp(t, 2.75, 3.0, EXIT);
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <Night t={t} W={W} H={H} />
        <Cam W={W} H={H} {...cam} sh={sh} y={cam.y + out * H}>
          <g transform={`translate(${(1 - inP) * -W * 0.6} 0)`}>
            <Panel x={L.pw[0]} y={L.pw[1]} w={pww} size={ps} light title="Playwright MCP" lines={pwRows} />
          </g>
          <WindowBack b={{ ...bb, h: bb.bar + M_CROP[3] * bb.s }} u={u} url="localhost:5174 · invoices" />
        </Cam>
      </Svg>
      <Shot
        W={W}
        H={H}
        cam={{ ...cam, y: cam.y + out * H }}
        sh={sh}
        src={iv.shots['3-before']}
        x={bb.x}
        y={bb.pageY}
        w={bb.w}
        crop={M_CROP}
      />
      <Svg W={W} H={H} u={u}>
        <Cam W={W} H={H} {...cam} sh={sh} y={cam.y + out * H}>
          <WindowEdge b={{ ...bb, h: bb.bar + M_CROP[3] * bb.s }} u={u} />
          {press && t < 1.1 ? (
            <circle
              cx={bx}
              cy={by}
              r={16 * u + ramp(t, 0.7, 1.05) * 70 * u}
              fill="none"
              stroke={PINK}
              strokeWidth={10 * u * (1 - ramp(t, 0.7, 1.05)) + 2}
            />
          ) : null}
          {t < 1.2 ? (
            <Pointer
              x={lerp(bx + 240 * u, bx, m)}
              y={lerp(by + 160 * u, by, m)}
              s={u * (press && t < 0.8 ? 1.05 : 1.2)}
            />
          ) : null}
          <Trail d={polyD(path)} head={run} tail={Math.max(0, run - 0.4)} width={10 * u} />
          {hit && t < 1.75 ? (
            <Burst
              cx={target[0]}
              cy={target[1]}
              r0={14 * u}
              r1={(40 + 200 * ramp(t, 1.5, 1.7)) * u}
              seed="duo"
              color={PINK}
            />
          ) : null}
          <g
            transform={`translate(0 ${(1 - ramp(t, 0.8, 1.15, LAND)) * 140 * u})`}
            opacity={ramp(t, 0.8, 0.9)}
          >
            <Panel
              x={L.tr[0]}
              y={L.tr[1]}
              w={tw0}
              size={ts}
              title="Lightpath · find_code_for_action"
              lines={tr}
              lit={hit ? [litIdx] : []}
              shown={hit ? tr.length : 1}
              litP={ramp(t, 1.5, 1.7)}
            />
          </g>
          {run > 0 && run < 1 ? (
            <Spark x={p.x} y={p.y} r={14 * u} vx={(p.x - pp.x) * 60} vy={(p.y - pp.y) * 60} />
          ) : null}
        </Cam>
        <Caption
          t={t}
          n="3"
          rows={pick(
            shape,
            [['Playwright', 'MCP', 'clicks.', 'Lightpath', 'traces', 'it.']],
            [
              ['Playwright', 'MCP', 'clicks.'],
              ['Lightpath', 'traces', 'it.'],
            ],
            [
              ['Playwright', 'MCP'],
              ['clicks.', 'Lightpath'],
              ['traces', 'it.'],
            ],
          )}
          W={W}
          u={u}
          shape={shape}
          at={0.05}
          out={2.75}
        />
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 10. end (27.5-30.5 s): the light draws the logo once more; the install line; the repo.

export function End({ story }) {
  const { t, W, H, u, shape } = useClock();
  const lw = pick(shape, 820, 700, 760) * u;
  const lh = lw * (story.lockup.h / story.lockup.w);
  const top = H * pick(shape, 0.2, 0.2, 0.25);
  const run = ramp(t, 0.05, 0.7, (x) => x * x * (3 - 2 * x));
  const land = t >= 0.7;
  const wp = ramp(t, 0.7, 1.0, LAND);
  const cmd = 'npx @lightpath-dev/cli init';
  const cs = pick(shape, 62, 44, 46) * u;
  const cw = cmd.length * MONO_W * cs + cs * 1.8;
  const ch = cs * 2;
  const cy = top + lh + pick(shape, 90, 80, 110) * u;
  const cIn = ramp(t, 1.1, 1.4, LAND);
  const url = 'github.com/Unknown-333/Lightpath';
  const us = pick(shape, 48, 40, 44) * u;
  const uy = cy + ch + us * 1.9;
  const sh = shake(t, [{ at: 0.7, amp: 20, dur: 0.4 }], u);
  const cam = {
    x: W / 2,
    y: H / 2,
    z: logScale(1.25, 1, ramp(t, 0, 1.0, LAND)) * logScale(1, 1.03, ramp(t, 1, 3, GLIDE)),
    deg: lerp(-3, 0, ramp(t, 0, 1, LAND)),
  };
  const agentY = H - pick(shape, 160, 150, 470) * u + (1 - ramp(t, 0.0, 0.35, LEAN)) * 400 * u;
  const as = pick(shape, 0.9, 0.75, 0.9) * u;
  const ax = pick(shape, W - 260 * u, W - 170 * u, W / 2);
  return (
    <Svg W={W} H={H} u={u}>
      <rect width={W} height={H} fill={PAPER} />
      {/* the light is coming: focus lines on the spot where the mark starts, until it lands */}
      <g opacity={1 - ramp(t, 0.7, 1.4)}>
        <FocusLines
          t={t}
          cx={W / 2 - lw / 2 + 2 * 5.781 * (lw / story.lockup.w)}
          cy={top + 2 * 5.781 * (lw / story.lockup.w)}
          W={W}
          H={H}
          inner={(420 - 300 * ramp(t, 0, 0.7)) * u}
          color={PINK_TINT}
          seed="endf"
          n={90}
        />
      </g>
      <Cam W={W} H={H} {...cam} sh={sh}>
        {land && t < 1.0 ? (
          <Burst
            cx={W / 2 - lw / 2 + 12 * 5.781 * (lw / story.lockup.w)}
            cy={top + 12 * 5.781 * (lw / story.lockup.w)}
            r0={20 * u}
            r1={(60 + 600 * ramp(t, 0.7, 0.95)) * u}
            points={18}
            seed="end"
            color={PINK_TINT}
          />
        ) : null}
        <g
          transform={`translate(${W / 2} ${top + lh / 2}) scale(${land ? logScale(1.1, 1, wp) : 1}) translate(${-W / 2} ${-(top + lh / 2)})`}
        >
          <Lockup
            x={W / 2 - lw / 2}
            y={top}
            w={lw}
            story={story}
            p={run}
            word={land}
            t={t + 0.3}
            dark={false}
          />
        </g>
      </Cam>
      {cIn > 0 ? (
        <g
          transform={`translate(${W / 2} ${cy + ch / 2}) scale(${logScale(1.6, 1, cIn)}) translate(${-W / 2} ${-(cy + ch / 2)})`}
        >
          <rect x={W / 2 - cw / 2 + 12 * u} y={cy + 14 * u} width={cw} height={ch} rx={ch / 2} fill={PINK} />
          <rect x={W / 2 - cw / 2} y={cy} width={cw} height={ch} rx={ch / 2} fill={INDIGO} />
          <text x={W / 2} y={cy + ch * 0.66} fontFamily={MONO} fontSize={cs} fill={PAPER} textAnchor="middle">
            {cmd}
          </text>
        </g>
      ) : null}
      <Slam t={t} at={1.35} text={url} x={W / 2} y={uy} size={us} fill={INDIGO} from={1.8} />
      <Slam
        t={t}
        at={1.55}
        text="Free · local · MIT"
        x={W / 2}
        y={uy + us * 1.45}
        size={us * 0.9}
        weight={400}
        fill={INDIGO}
        from={1.6}
      />
      <g transform={`translate(${ax} ${agentY}) scale(${as})`}>
        <Agent
          id="end"
          eyes="happy"
          blush
          mouth="smile"
          brow="up"
          tilt={wobble(t - 0.35, 2, 4) * 6 - 4}
          hair={[wobble(t - 0.35, 2, 4) * 12, 0]}
          body={false}
        />
        {t > 0.35 ? (
          <Spark x={0} y={-200 - Math.abs(Math.sin((t - 0.35) * 5)) * 30 * (1 - ramp(t, 0.35, 2.5))} r={22} />
        ) : null}
      </g>
      <ImpactFrame W={W} H={H} cx={W / 2} cy={top + lh / 2} t={t} at={0.7} len={2 / 60} invert />
    </Svg>
  );
}

export { clamp, DUSK };
