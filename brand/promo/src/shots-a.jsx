// Shots 1-5: the old habit, the ask, the real app and its bug, then the name.
import { AbsoluteFill, random } from 'remotion';
import { Agent, Hand, Laptop } from './cast.jsx';
import {
  Burst,
  Cam,
  clamp,
  DUSK,
  EXIT,
  FocusLines,
  GLIDE,
  Grain,
  ImpactFrame,
  INDIGO,
  INDIGO_TINT,
  LAND,
  LEAN,
  lerp,
  logScale,
  MONO,
  MONO_W,
  measure,
  NIGHT,
  Night,
  PAPER,
  PINK,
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
import { HOOK_FALL, HOOK_TICKS } from './timeline.js';

const pick = (shape, wide, square, tall) => (shape === 'wide' ? wide : shape === 'square' ? square : tall);

// ---------------------------------------------------------------------------------------------
// 1. hook (0-4 s): the agent opens file after file; they pile on its head and fall.

const PILE_FROM = 4; // cards from this one on land on the agent's head

function FileCard({ name, x, y, s, rot, opacity = 1, size }) {
  const w = name.length * MONO_W * size + size * 2.6;
  const h = size * 2.1;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} opacity={opacity}>
      <rect x={-w / 2 + 8} y={-h / 2 + 10} width={w} height={h} rx={h * 0.22} fill={INDIGO} />
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={h * 0.22}
        fill={PAPER}
        stroke={INDIGO}
        strokeWidth={4}
      />
      <path
        d={`M${-w / 2 + size * 0.7} ${-size * 0.55}h${size * 0.55}l${size * 0.3} ${size * 0.3}v${size * 0.8}h${-size * 0.85}Z`}
        fill={INDIGO_TINT}
        stroke={INDIGO}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <text x={-w / 2 + size * 1.95} y={size * 0.36} fontFamily={MONO} fontSize={size} fill={INDIGO}>
        {name}
      </text>
    </g>
  );
}

export function Hook({ story }) {
  const { t, W, H, u, shape } = useClock();
  const S = u * pick(shape, 1.25, 1.05, 1.22);
  const ax = W / 2;
  const ay = H * pick(shape, 0.56, 0.6, 0.6);
  const files = story.tududi.files;
  const fs = 30 * S;
  const tw = twos(t);
  // camera: already moving on frame 0; a punch on each beat; a hard hit when the pile falls
  const punch = (at) => 0.045 * Math.exp(-Math.max(0, t - at) * 9) * (t >= at ? 1 : 0);
  const cam = {
    x: W / 2 + Math.sin(t * 1.3) * 20 * u,
    y: H / 2 + 30 * u,
    z: logScale(1.32, 1.08, ramp(t, 0, 1.9, GLIDE)) + punch(0.5) + punch(1.0) + punch(1.5),
    deg: lerp(-3, 1.5, ramp(t, 0, 1.9, GLIDE)),
  };
  const sh = shake(
    t,
    [
      { at: 0.02, amp: 10, dur: 0.25 },
      ...HOOK_TICKS.slice(PILE_FROM).map((at) => ({ at: at + 0.1, amp: 6, dur: 0.15 })),
      { at: HOOK_FALL, amp: 30, dur: 0.6 },
    ],
    u,
  );

  // the cards
  const cards = [];
  let pileH = 0;
  let readSide = -1;
  HOOK_TICKS.forEach((at0, i) => {
    const at = at0 - 0.12; // the first card is already in the air on frame 0
    const name = files[i % files.length];
    const side = i % 2 ? 1 : -1;
    const g = (j) => random(`card-${i}-${j}`);
    const lid = [ax + (g(0) - 0.5) * 120 * S, ay + 150 * S];
    if (tw < at) return;
    if (i < PILE_FROM) {
      // up beside the head, a beat to be read, then at the camera and away
      const read = [ax + side * pick(shape, 380, 300, 250) * S, ay - (130 + g(1) * 70) * S];
      const hold = 0.14;
      const up = ramp(tw, at, at + 0.1, LAND);
      const fly = ramp(tw, at + 0.1 + hold, at + 0.1 + hold + 0.22, EXIT);
      if (fly >= 1) return;
      if (fly === 0) readSide = side;
      const out = [read[0] + side * W * 0.9, read[1] + (g(2) - 0.6) * H * 0.9];
      const x = lerp(lerp(lid[0], read[0], up), out[0], fly);
      const y = lerp(lerp(lid[1], read[1], up), out[1], fly);
      const s = logScale(0.3, 1.15, up) * logScale(1, 3.6, fly);
      const rot = (g(3) - 0.5) * 16 + side * fly * 30;
      if (fly > 0.05) {
        for (const [k, o] of [
          [0.1, 0.25],
          [0.05, 0.45],
        ]) {
          const fl = ramp(tw - k * 0.3, at + 0.1 + hold, at + 0.1 + hold + 0.22, EXIT);
          cards.push(
            <FileCard
              key={`c${at0}g${k}`}
              name={name}
              size={fs}
              x={lerp(read[0], out[0], fl)}
              y={lerp(read[1], out[1], fl)}
              s={1.15 * logScale(1, 3.6, fl)}
              rot={rot}
              opacity={o}
            />,
          );
        }
      }
      cards.push(<FileCard key={`c${at0}`} name={name} size={fs} x={x} y={y} s={s} rot={rot} />);
    } else {
      // slam onto the pile on the head, squash, then sway with it
      const k = i - PILE_FROM;
      const land = ramp(tw, at, at + 0.1, EXIT);
      const top = ay - 190 * S - k * fs * 1.75;
      const x0 = ax + side * W * 0.5;
      const x = lerp(x0, ax + (g(4) - 0.5) * 50 * S, land);
      const y = lerp(top - H * 0.5, top, land);
      const squash = 1 - 0.2 * wobble(tw - at - 0.1, 4, 9) * (land >= 1 ? 1 : 0);
      cards.push(
        <g
          key={`p${at0}`}
          transform={`translate(${x} ${y}) scale(${1 / Math.sqrt(squash)} ${squash}) translate(${-x} ${-y})`}
        >
          <FileCard name={name} size={fs} x={x} y={y} s={0.95} rot={(g(5) - 0.5) * 12} />
        </g>,
      );
      if (land > 0.9) pileH = k + 1;
    }
  });

  // the pile sways more as it grows, then falls
  const sway = Math.sin(t * 9) * pileH * 1.0 + Math.sin(t * 15) * pileH * 0.35;
  const fall = ramp(t, HOOK_FALL, HOOK_FALL + 0.4, EXIT);
  const pivot = [ax, ay - 160 * S];
  const reading = t < 0.75;
  const strained = t >= 0.75 && t < HOOK_FALL;
  const look = reading ? readSide * 0.75 : Math.sin(tw * 40) * 0.25;
  const hit = t >= HOOK_FALL;
  const agent = (
    <Agent
      id="hook"
      look={look}
      lookY={reading ? -0.5 : -0.2 - pileH * 0.05}
      tilt={strained ? Math.sin(tw * 9) * pileH * 0.8 : hit ? -10 * (1 - fall) : 0}
      hair={[Math.sin(tw * 9) * 6, 0]}
      eyes={strained || hit ? 'wide' : 'open'}
      mouth={strained ? 'wobble' : hit ? 'open' : 'flat'}
      brow={strained || hit ? 'worried' : 'flat'}
      stress={strained ? 1 : 0}
      sweat={ramp(t, 1.1, 1.25)}
      lit={1}
    />
  );
  const headline = pick(shape, 108, 86, 96) * u;
  const ty = pick(shape, 150, 150, 330) * u;
  const rows = pick(
    shape,
    ['Your agent reads', 'file after file.'],
    ['Your agent reads', 'file after file.'],
    ['Your agent reads', 'file after file.'],
  );
  return (
    <Svg W={W} H={H} u={u}>
      <Night t={t} W={W} H={H} cx={ax} cy={ay} r={700 * S} />
      {t < 0.5 || hit ? (
        <SpeedLines
          t={t}
          W={W}
          H={H}
          angle={hit ? Math.PI / 2 : -Math.PI / 2}
          n={26}
          color={DUSK}
          seed="hk"
          speed={3}
        />
      ) : null}
      <Cam W={W} H={H} {...cam} sh={sh}>
        {/* the screen's light, spilling up over the agent from behind the lid */}
        <ellipse
          cx={ax}
          cy={ay + 250 * S}
          rx={520 * S}
          ry={360 * S}
          fill="url(#flare)"
          opacity={0.42 + 0.08 * Math.sin(t * 20)}
        />
        <g transform={`translate(${ax} ${ay}) scale(${S})`}>{agent}</g>
        <g
          transform={`rotate(${sway * (1 - fall) - 80 * fall} ${pivot[0]} ${pivot[1]}) translate(0 ${fall * fall * 900 * S})`}
        >
          {cards}
        </g>
        <g transform={`translate(${ax} ${ay + 400 * S}) scale(${S})`}>
          <Laptop w={400} />
          <Hand x={-150} y={-10} />
          <Hand x={150} y={-10} />
        </g>
      </Cam>
      {/* the first line is there on frame 0 (the feed thumbnail); the second lands on the beat */}
      <Reveal
        t={t + 1}
        at={0}
        text={rows[0]}
        x={W / 2}
        y={ty}
        size={headline}
        fill={PAPER}
        out={1.0 + 0.85}
        edge={NIGHT}
        id="hk-r0"
      />
      <Reveal
        t={t}
        at={0.25}
        text={rows[1]}
        x={W / 2}
        y={ty + headline * 1.12}
        size={headline}
        fill={PINK}
        out={0.85}
        edge={NIGHT}
        id="hk-r1"
      />
      <ImpactFrame W={W} H={H} cx={ax} cy={ay - 200 * S} t={t} at={HOOK_FALL} len={4 / 60} />
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 2. ask: close-up; the agent turns to you and asks.

export function Ask() {
  const { t, W, H, u, shape } = useClock();
  const S = u * pick(shape, 1.55, 1.35, 1.6);
  const ax = W * pick(shape, 0.3, 0.32, 0.5);
  const ay = H * pick(shape, 0.62, 0.7, 0.7);
  const tw = twos(t);
  const dip = ramp(tw, 0.0, 0.08, LAND);
  const turn = ramp(tw, 0.08, 0.25, LAND);
  const settle = wobble(tw - 0.25, 2.6, 5);
  const look = lerp(-0.7, 0, turn);
  const lookY = lerp(0.6, 0, turn) + dip * 0.4 * (1 - turn);
  const tilt = lerp(5, -4, turn) + dip * 6 * (1 - turn) + settle * 3;
  const talking = t > 0.2 && t < 1.3;
  const mouth = talking ? (Math.floor(tw * 6) % 2 ? 'open' : 'o') : 'flat';
  const whip = ramp(t, 1.82, 2.0, EXIT);
  // push in all the way, a snap onto the bubble on the beat, then the whip out
  const snap = ramp(t, 1.0, 1.14, LAND);
  const bx = pick(shape, W * 0.7, W * 0.6, W / 2);
  const by = pick(shape, H * 0.38, H * 0.27, H * 0.27);
  const cam = {
    x: lerp(W / 2, lerp(W / 2, bx, 0.25), snap) + whip * W * 1.1,
    y: lerp(H / 2, lerp(H / 2, by, 0.2), snap),
    z:
      logScale(1.25, 1.0, ramp(t, 0, 0.3, LAND)) *
      logScale(1, 1.08, ramp(t, 0.3, 1.8, GLIDE)) *
      logScale(1, 1.1, snap),
    deg: lerp(-3, 0, ramp(t, 0, 0.4)) + snap * 1.5,
  };
  const sh = shake(
    t,
    [
      { at: 0, amp: 18, dur: 0.3 },
      { at: 1.0, amp: 8, dur: 0.2 },
    ],
    u,
  );
  const bs = pick(shape, 70, 62, 66) * u;
  const lines = [
    ['Can you click it and', PAPER],
    ['tell me what you see?', PINK],
  ];
  const bw = Math.max(...lines.map(([l]) => measure(l, bs))) + bs * 1.6;
  const bh = bs * 3.2;
  const pop = ramp(t, 0.12, 0.36, LEAN);
  const bscale = 0.4 + 0.6 * pop;
  const tail = pick(
    shape,
    [bx - bw / 2 + 40 * u, by + bh * 0.1, ax + 150 * u, ay - 120 * u],
    [bx - bw * 0.3, by + bh / 2 - 6, ax + 60 * u, ay - 220 * u],
    [bx - bw * 0.15, by + bh / 2 - 6, ax, ay - 250 * u],
  );
  return (
    <Svg W={W} H={H} u={u}>
      <rect width={W} height={H} fill={PAPER} />
      <Cam W={W} H={H} {...cam} sh={sh}>
        <FocusLines
          t={t}
          cx={ax}
          cy={ay - 40 * S}
          W={W * 2.4}
          H={H}
          inner={260 * S}
          color={INDIGO_TINT}
          seed="ask"
          n={120}
        />
        <g transform={`translate(${ax} ${ay}) scale(${S})`}>
          <Agent
            id="ask"
            look={look}
            lookY={lookY}
            tilt={tilt}
            hair={[-settle * 14 - (1 - turn) * 10, settle * 4]}
            eyes="wide"
            mouth={mouth}
            brow={t > 0.25 ? 'up' : 'flat'}
            blink={Math.abs(t - 1.55) < 0.04 ? 1 : 0}
          />
        </g>
        {pop > 0 ? (
          <g
            transform={`translate(${bx} ${by}) scale(${bscale}) rotate(${(1 - pop) * -6}) translate(${-bx} ${-by})`}
          >
            <path
              d={`M${tail[0] - 30 * u} ${tail[1]}L${tail[2]} ${tail[3]}L${tail[0] + 40 * u} ${tail[1]}Z`}
              fill={INDIGO}
              stroke={INDIGO}
              strokeWidth={6 * u}
              strokeLinejoin="round"
            />
            <rect
              x={bx - bw / 2 + 14 * u}
              y={by - bh / 2 + 16 * u}
              width={bw}
              height={bh}
              rx={bh / 2}
              fill={PINK}
            />
            <rect x={bx - bw / 2} y={by - bh / 2} width={bw} height={bh} rx={bh / 2} fill={INDIGO} />
            {lines.map(([l, c], i) => (
              <text
                key={l}
                x={bx}
                y={by - bs * 0.25 + i * bs * 1.15}
                fontFamily={SANS}
                fontWeight={600}
                fontSize={bs}
                fill={c}
                textAnchor="middle"
              >
                {l}
              </text>
            ))}
          </g>
        ) : null}
      </Cam>
      <Grain t={t} W={W} H={H} opacity={0.1} dark />
      {whip > 0 ? (
        <SpeedLines t={t} W={W} H={H} angle={Math.PI} n={40} color={INDIGO} opacity={whip} seed="whip" />
      ) : null}
      <ImpactFrame W={W} H={H} cx={ax} cy={ay - 60 * S} t={t} at={0} len={3 / 60} invert>
        <g transform={`translate(${ax} ${ay}) scale(${S})`}>
          <ellipse cx={0} cy={6} rx={112} ry={104} fill={PAPER} />
          <path d="M-158 70C-176 -110 -90 -186 0 -186C90 -186 176 -110 158 70Z" fill={PAPER} />
        </g>
      </ImpactFrame>
    </Svg>
  );
}

// ---------------------------------------------------------------------------------------------
// 3-4. app + bug (6-10 s): the audience line, the real tududi page, the click, the wrong order.

const T_CROP = [330, 66, 930, 560]; // tududi's main column (its own logo, in the side bar, is left out)
const P_CROP = [330, 66, 930, 400];

function useAppWorld(shape, W, _H, u) {
  const w = pick(shape, 1040, 900, 980) * u;
  const x = W / 2 - w / 2;
  const y = pick(shape, 310, 330, 600) * u;
  return windowBox(x, y, w, T_CROP);
}

export function App({ story }) {
  const { t, W, H, u, shape } = useClock();
  const b = useAppWorld(shape, W, H, u);
  const td = story.tududi;
  const btn = td.button;
  const [px, py] = pagePoint(b, T_CROP, btn.x + btn.w / 2, btn.y + btn.h / 2);
  const arrive = ramp(t, 0, 0.42, LAND);
  const dx = (1 - arrive) * W * 1.1;
  // the push waits until the audience line has left, so the window never runs under it; a slow
  // drift keeps the shot moving before that
  const push = ramp(t, 1.45, 2.0, GLIDE);
  const drift = ramp(t, 0.4, 1.45, GLIDE);
  const cam = {
    x: lerp(W / 2, px, push * 0.35) + dx - drift * 30 * u,
    y: lerp(H / 2 + 40 * u, py, push * 0.3) + drift * 10 * u,
    z:
      logScale(1, 1.03, drift) *
      logScale(1, pick(shape, 1.14, 1.1, 1.05), push) *
      logScale(1, 1.08, ramp(t, 2.0, 2.4, LAND)),
    deg: lerp(1.5, 0.5, drift) - push,
  };
  const sh = shake(t, [{ at: 2.0, amp: 20, dur: 0.4 }], u);
  const clicked = t >= 2.0;
  // the pointer: in, a pull back (anticipation), the strike
  const m = ramp(t, 0.8, 1.65, GLIDE);
  const pull = ramp(t, 1.72, 1.94, LAND) * (1 - ramp(t, 1.94, 2.0, EXIT));
  const ptr = [lerp(px + 380 * u, px, m) + pull * 26 * u, lerp(py + 300 * u, py, m) + pull * 20 * u];
  const ps = (1 + pull * 0.12 - (t >= 1.94 && t < 2.1 ? 0.12 : 0)) * u * 1.25;
  const head = pick(shape, 68, 58, 64) * u;
  const capY = pick(shape, 140, 130, 330) * u;
  const capLines = pick(
    shape,
    ['You use Claude Code or Cursor', 'on a React + Node app.'],
    ['You use Claude Code or Cursor', 'on a React + Node app.'],
    ['You use Claude Code', 'or Cursor on a', 'React + Node app.'],
  );
  const ring = ramp(t, 2.0, 2.45, LAND);
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <Night t={t} W={W} H={H} cx={W / 2} cy={H * 0.6} />
        {arrive < 1 ? (
          <SpeedLines
            t={t}
            W={W}
            H={H}
            angle={Math.PI}
            n={36}
            color={INDIGO}
            opacity={1 - arrive}
            seed="arr"
          />
        ) : null}
        <Cam W={W} H={H} {...cam} sh={sh}>
          <WindowBack b={b} u={u} url="tududi · localhost:8412/today" />
        </Cam>
      </Svg>
      <Shot
        W={W}
        H={H}
        cam={cam}
        sh={sh}
        src={clicked ? td.shots.plan : td.shots.today}
        x={b.x}
        y={b.pageY}
        w={b.w}
        crop={T_CROP}
      />
      <Svg W={W} H={H} u={u}>
        <Cam W={W} H={H} {...cam} sh={sh}>
          <WindowEdge b={b} u={u} />
          {!clicked ? null : (
            <g opacity={1 - ring}>
              <circle
                cx={px}
                cy={py}
                r={30 * u + ring * 110 * u}
                fill="none"
                stroke={PINK}
                strokeWidth={14 * u * (1 - ring) + 2}
              />
            </g>
          )}
          {t < 2.5 ? <Pointer x={ptr[0]} y={ptr[1]} s={ps} /> : null}
        </Cam>
        {capLines.map((row, i) => (
          <Reveal
            key={row}
            id={`app-c${i}`}
            t={t}
            at={0.1 + i * 0.2}
            text={row}
            x={W / 2}
            y={capY + i * head * 1.15}
            size={head}
            fill={i === capLines.length - 1 ? PINK : PAPER}
            out={1.45 + i * 0.05}
            edge={NIGHT}
          />
        ))}
        <ImpactFrame
          W={W}
          H={H}
          cx={W / 2 + (px - cam.x) * cam.z}
          cy={H / 2 + (py - cam.y) * cam.z}
          t={t}
          at={2.0}
          len={3 / 60}
        >
          <g
            transform={`translate(${W / 2 + (px - cam.x) * cam.z} ${H / 2 + (py - cam.y) * cam.z}) scale(${3 * u})`}
          >
            <path d="M0 0L0 46L12 35L21 56L30 52L21 32L37 32Z" fill={INDIGO} />
          </g>
        </ImpactFrame>
      </Svg>
    </AbsoluteFill>
  );
}

const PRI = ['low', 'medium', 'high'];

export function Bug({ story }) {
  const { t, W, H, u, shape } = useClock();
  const td = story.tududi;
  const b0 = useAppWorld(shape, W, H, u);
  const b = { ...b0, h: b0.bar + P_CROP[3] * b0.s };
  // keep the camera where the app shot left it, then push in to the list
  const btn = td.button;
  const [px, py] = pagePoint(b, T_CROP, btn.x + btn.w / 2, btn.y + btn.h / 2);
  const list = td.rows.plan;
  const [lx, ly] = pagePoint(b, P_CROP, 560, (list[0].y + list.at(-1).y) / 2);
  const go = ramp(t, 0, 0.5, LAND);
  const out = ramp(t, 1.15, 1.5, EXIT);
  // where the app shot's camera ended
  const cam0 = {
    x: lerp(W / 2, px, 0.35) - 30 * u,
    y: lerp(H / 2 + 40 * u, py, 0.3) + 10 * u,
    z: 1.03 * pick(shape, 1.14, 1.1, 1.05) * 1.08,
    deg: -0.5,
  };
  const zt = pick(shape, 1.55, 1.5, 1.45);
  const cam = {
    x: lerp(cam0.x, lx + pick(shape, 140, 120, 60) * u, go),
    y: lerp(cam0.y, ly - pick(shape, 20, 60, 90) * u, go),
    z: logScale(cam0.z, zt, go) * logScale(1, 0.35, out),
    deg: lerp(-0.5, 1, go) + out * 12,
  };
  const sh = shake(t, [{ at: 0.5, amp: 10, dur: 0.3 }], u);
  const tags = list.map((r, i) => {
    const [rx, ry] = pagePoint(b, P_CROP, 748, r.y - 4);
    const k = ramp(t, 0.15 + i * 0.05, 0.4 + i * 0.05, LAND);
    if (k <= 0) return null;
    const label = PRI[r.priority];
    const high = r.priority === 2;
    const fs = 15 * u;
    const w = measure(label, fs) + fs * 1.4;
    return (
      <g key={r.name} transform={`translate(${rx + (1 - k) * 60 * u} ${ry})`}>
        <rect
          x={0}
          y={-fs * 0.95}
          width={w}
          height={fs * 1.9}
          rx={fs * 0.95}
          fill={high ? INDIGO : PAPER}
          stroke={INDIGO}
          strokeWidth={2.5 * u}
        />
        <text
          x={w / 2}
          y={fs * 0.36}
          fontFamily={SANS}
          fontWeight={600}
          fontSize={fs}
          fill={high ? PAPER : INDIGO}
          textAnchor="middle"
        >
          {label}
        </text>
      </g>
    );
  });
  const last = list.at(-1);
  const [qx, qy] = pagePoint(b, P_CROP, 372, last.y - 22);
  const ringP = ramp(t, 0.5, 0.75, LAND);
  const head = pick(shape, 92, 78, 84) * u;
  const capY = H - pick(shape, 90, 90, 430) * u - (shape === 'tall' ? head * 1.12 : 0);
  return (
    <AbsoluteFill>
      <Svg W={W} H={H} u={u}>
        <Night t={t} W={W} H={H} cx={W / 2} cy={H * 0.55} />
        <Cam W={W} H={H} {...cam} sh={sh}>
          <WindowBack b={b} u={u} url="tududi · localhost:8412/today/plan" />
        </Cam>
      </Svg>
      <Shot W={W} H={H} cam={cam} sh={sh} src={td.shots.plan} x={b.x} y={b.pageY} w={b.w} crop={P_CROP} />
      <Svg W={W} H={H} u={u}>
        <Cam W={W} H={H} {...cam} sh={sh}>
          <WindowEdge b={b} u={u} />
          {tags}
          {ringP > 0 ? (
            <rect
              x={qx - 12 * u}
              y={qy - 6 * u}
              width={390 * b.s * ringP}
              height={46 * b.s}
              rx={10 * u}
              fill="none"
              stroke={INDIGO}
              strokeWidth={7 * u}
            />
          ) : null}
        </Cam>
        <Slam
          t={t}
          at={0.0}
          text={pick(shape, 'High priority comes last.', 'High priority comes last.', 'High priority')}
          x={W / 2}
          y={capY}
          size={head}
          fill={PAPER}
          edge={NIGHT}
          from={2.2}
        />
        {shape === 'tall' ? (
          <Slam
            t={t}
            at={0.08}
            text="comes last."
            x={W / 2}
            y={capY + head * 1.12}
            size={head}
            fill={PINK}
            edge={NIGHT}
            from={2.2}
          />
        ) : null}
        {out > 0 ? (
          <SpeedLines
            t={t}
            W={W}
            H={H}
            angle={Math.PI / 2}
            n={40}
            color={INDIGO_TINT}
            seed="bugout"
            opacity={out}
            speed={4}
          />
        ) : null}
      </Svg>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------------------------
// 5. name (10-13 s): the light runs the path of the logo; the name lands; the payoff.

// The mark's centre line in the lockup's own units (one grid unit = 5.781): the dot, down, the
// bend, across to the end node. Same geometry as brand/logo.
const U = 5.781;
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

/** The lockup, drawn: the light runs the mark (p 0..1), the node lands, the wordmark is the real outline. */
export function Lockup({ x, y, w, story, p, word, t, settle = 1, dark = true }) {
  const s = w / story.lockup.w;
  const head = clamp(p);
  const at = (q) => {
    // a point along MARK
    let total = 0;
    const seg = [];
    for (let i = 1; i < MARK.length; i++) {
      const l = Math.hypot(MARK[i][0] - MARK[i - 1][0], MARK[i][1] - MARK[i - 1][1]);
      seg.push(l);
      total += l;
    }
    let d = q * total;
    for (let i = 0; i < seg.length; i++) {
      if (d <= seg[i]) {
        const k = d / seg[i];
        return [lerp(MARK[i][0], MARK[i + 1][0], k), lerp(MARK[i][1], MARK[i + 1][1], k)];
      }
      d -= seg[i];
    }
    return MARK.at(-1);
  };
  const [sx, sy] = at(head);
  const body = dark ? PAPER : INDIGO;
  const node = head >= 1;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {/* the lit path while the light runs; it settles into the mark's own two colours */}
      <path
        d={MARK_D}
        fill="none"
        stroke={body}
        strokeWidth={2 * U}
        strokeDasharray={`${head} 2`}
        pathLength={1}
        opacity={settle}
      />
      <path
        d={`M${2 * U} ${2 * U}L${2 * U} ${7 * U}`}
        stroke={PINK}
        strokeWidth={2 * U}
        strokeDasharray={`${clamp(head / 0.2)} 2`}
        pathLength={1}
      />
      <g opacity={1 - ramp(t, 1.0, 1.7)}>
        <Trail d={MARK_D} head={head} tail={Math.max(0, head - 0.5)} width={2 * U} bloom color={PINK} />
      </g>
      {head > 0 ? <circle cx={2 * U} cy={2 * U} r={2 * U} fill={PINK} /> : null}
      {node ? <rect x={10 * U} y={10 * U} width={4 * U} height={4 * U} fill={body} /> : null}
      {head > 0 && head < 1 ? <Spark x={sx} y={sy} r={1.6 * U} /> : null}
      {word ? (
        <g>
          <clipPath id="wm">
            <rect x={100} y={-20} width={story.lockup.w} height={story.lockup.h + 40} />
          </clipPath>
          <g
            clipPath="url(#wm)"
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
  const lw = pick(shape, 1040, 800, 820) * u;
  const lh = lw * (story.lockup.h / story.lockup.w);
  const lx = W / 2 - lw / 2;
  const ly = H / 2 - lh * pick(shape, 0.9, 0.9, 1.1);
  const run = ramp(t, 0.02, 1.0, Easing2);
  const s = lw / story.lockup.w;
  // the camera rides with the light, then pulls back as the node lands
  const zIn = pick(shape, 3.0, 2.6, 2.6);
  const pull = ramp(t, 1.0, 1.7, LAND);
  const follow = (() => {
    const q = clamp(run);
    const i = Math.min(MARK.length - 1, Math.floor(q * (MARK.length - 1)));
    return MARK[i];
  })();
  const fx = lx + follow[0] * s;
  const fy = ly + follow[1] * s;
  const cam = {
    x: lerp(fx, W / 2, pull),
    y: lerp(fy, H / 2, pull),
    z: logScale(zIn, 1, pull) * logScale(1, 1.04, ramp(t, 1.7, 3.0, GLIDE)),
    deg: lerp(-6, 0, pull),
  };
  const sh = shake(t, [{ at: 1.0, amp: 22, dur: 0.45 }], u);
  const word = t >= 1.0;
  const wp = ramp(t, 1.0, 1.32, LAND);
  const ps = pick(shape, 66, 56, 60) * u;
  const py = ly + lh + ps * 2.2;
  const pay = pick(
    shape,
    [['See', 'the', 'exact', 'lines', 'one', 'click', 'ran.']],
    [
      ['See', 'the', 'exact', 'lines'],
      ['one', 'click', 'ran.'],
    ],
    [
      ['See', 'the', 'exact', 'lines'],
      ['one', 'click', 'ran.'],
    ],
  );
  return (
    <Svg W={W} H={H} u={u}>
      <Night t={t} W={W} H={H} cx={W / 2} cy={ly + lh / 2} light={0.6 + 0.4 * ramp(t, 1.0, 1.4)} />
      {t >= 1.0 ? (
        <g transform={`rotate(${(t - 1) * 6} ${W / 2} ${ly + lh / 2})`} opacity={1 - ramp(t, 1.0, 2.4) * 0.6}>
          <FocusLines
            t={t}
            cx={W / 2}
            cy={ly + lh / 2}
            W={W}
            H={H}
            inner={lw * 0.62 + (1 - ramp(t, 1.0, 1.3)) * 400 * u}
            color={DUSK}
            seed="nmf"
            n={90}
          />
        </g>
      ) : null}
      {t < 1.0 ? (
        <SpeedLines
          t={t}
          W={W}
          H={H}
          angle={run < 0.55 ? Math.PI / 2 : 0}
          n={34}
          color={DUSK}
          seed="nm2"
          speed={3}
        />
      ) : null}
      <Cam W={W} H={H} {...cam} sh={sh}>
        {t >= 1.0 && t < 1.5 ? (
          <Burst
            cx={lx + 12 * U * s}
            cy={ly + 12 * U * s}
            r0={30 * u}
            r1={(80 + 500 * ramp(t, 1.0, 1.3)) * u}
            points={18}
            seed="node"
            color={PINK}
          />
        ) : null}
        <g
          transform={`translate(${W / 2} ${ly + lh / 2}) scale(${word ? logScale(1.08, 1, wp) : 1}) translate(${-W / 2} ${-(ly + lh / 2)})`}
        >
          <Lockup x={lx} y={ly} w={lw} story={story} p={run} word={word} t={t} />
        </g>
      </Cam>
      {pay.map((row, i) => (
        <Reveal
          key={row.join(' ')}
          id={`pay${i}`}
          t={t}
          at={1.45 + i * 0.15}
          text={row.join(' ')}
          x={W / 2}
          y={py + i * ps * 1.2}
          size={ps}
          fill={PAPER}
        />
      ))}
      <ImpactFrame W={W} H={H} cx={W / 2} cy={H / 2} t={t} at={1.0} len={3 / 60} invert />
    </Svg>
  );
}

// the light's run along the mark: quick down the stem, slower round the bend, quick across
function Easing2(x) {
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

export { P_CROP, pick, T_CROP };
