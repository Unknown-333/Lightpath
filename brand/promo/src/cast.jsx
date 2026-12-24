// The film's one character: "your agent", an original chibi drawn in vector with cel shading
// (hard-edged shadow shapes, no soft gradients on the body). Head centre at (0, 0), head about
// 240 px wide at scale 1. Every pose is a prop, so a scene animates it on twos.
import { DUSK, INDIGO, INDIGO_TINT, MAUVE, NIGHT, PAPER, PINK } from './kit.jsx';

const OUT = INDIGO; // line colour
const LW = 7; // line weight

function Eyes({ eyes, look, lookY, blink, spin }) {
  const ex = look * 26;
  const ey = 12 + lookY * 10;
  return [-44, 44].map((x0) => {
    const cx = x0 + ex;
    const k = `${x0}`;
    if (eyes === 'swirl') {
      let d = '';
      for (let i = 0; i <= 40; i++) {
        const a = spin + i * 0.42 * (x0 < 0 ? 1 : -1);
        const r = 2 + i * 0.62;
        d += `${i ? 'L' : 'M'}${cx + Math.cos(a) * r} ${ey + Math.sin(a) * r}`;
      }
      return (
        <g key={k}>
          <circle cx={cx} cy={ey} r={27} fill={PAPER} stroke={OUT} strokeWidth={5} />
          <path d={d} fill="none" stroke={OUT} strokeWidth={4.5} strokeLinecap="round" />
        </g>
      );
    }
    if (eyes === 'happy') {
      return (
        <path
          key={k}
          d={`M${cx - 22} ${ey + 6}Q${cx} ${ey - 22} ${cx + 22} ${ey + 6}`}
          fill="none"
          stroke={OUT}
          strokeWidth={8}
          strokeLinecap="round"
        />
      );
    }
    const ry = 30 * (1 - blink);
    if (ry < 4) {
      return (
        <path key={k} d={`M${cx - 20} ${ey}H${cx + 20}`} stroke={OUT} strokeWidth={7} strokeLinecap="round" />
      );
    }
    const wide = eyes === 'wide';
    return (
      <g key={k}>
        <ellipse cx={cx} cy={ey} rx={wide ? 26 : 22} ry={wide ? ry * 1.12 : ry} fill={OUT} />
        {/* iris tint at the bottom of the eye: cel-shaded, one hard shape */}
        <ellipse cx={cx} cy={ey + ry * 0.42} rx={wide ? 17 : 14} ry={ry * 0.34} fill={INDIGO_TINT} />
        <circle cx={cx - 7} cy={ey - ry * 0.38} r={wide ? 10 : 8.5} fill={PAPER} />
        <circle cx={cx + 8} cy={ey + ry * 0.18} r={4} fill={PAPER} />
        {wide ? <circle cx={cx} cy={ey} r={6} fill={NIGHT} /> : null}
        {/* the upper lash: one heavy stroke with a flick at the outer corner */}
        <path
          d={
            x0 < 0
              ? `M${cx + 26} ${ey - ry * 0.8}Q${cx} ${ey - ry * 1.32} ${cx - 26} ${ey - ry * 0.74}L${cx - 36} ${ey - ry * 0.98}`
              : `M${cx - 26} ${ey - ry * 0.8}Q${cx} ${ey - ry * 1.32} ${cx + 26} ${ey - ry * 0.74}L${cx + 36} ${ey - ry * 0.98}`
          }
          fill="none"
          stroke={OUT}
          strokeWidth={9}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    );
  });
}

function Mouth({ mouth, look }) {
  const mx = look * 18;
  const my = 62;
  switch (mouth) {
    case 'o':
      return <ellipse cx={mx} cy={my + 2} rx={11} ry={14} fill={OUT} />;
    case 'open':
      return (
        <g>
          <path d={`M${mx - 20} ${my - 4}Q${mx} ${my + 30} ${mx + 20} ${my - 4}Z`} fill={OUT} />
          <path d={`M${mx - 9} ${my + 11}Q${mx} ${my + 4} ${mx + 9} ${my + 11}`} fill={PINK} />
        </g>
      );
    case 'smile':
      return (
        <path
          d={`M${mx - 22} ${my - 4}Q${mx} ${my + 20} ${mx + 22} ${my - 4}`}
          fill="none"
          stroke={OUT}
          strokeWidth={6}
          strokeLinecap="round"
        />
      );
    case 'wobble':
      return (
        <path
          d={`M${mx - 22} ${my}l7 -6l7 6l7 -6l7 6l7 -6`}
          fill="none"
          stroke={OUT}
          strokeWidth={5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    default:
      return <path d={`M${mx - 12} ${my}H${mx + 12}`} stroke={OUT} strokeWidth={6} strokeLinecap="round" />;
  }
}

function Brows({ brow, look }) {
  const bx = look * 24;
  const tilt = { up: [4, -4, -20], worried: [8, -8, -10], flat: [0, 0, -12], cross: [-10, 10, -6] }[brow] ?? [
    0, 0, -12,
  ];
  return [-1, 1].map((s) => {
    const cx = s * 46 + bx;
    const y = -30 + tilt[2];
    const dy = s < 0 ? tilt[0] : tilt[1];
    return (
      <path
        key={s}
        d={`M${cx - 18} ${y + dy}L${cx + 18} ${y - dy}`}
        stroke={OUT}
        strokeWidth={7}
        strokeLinecap="round"
      />
    );
  });
}

/**
 * The agent. look: -1..1 left/right; lookY: -1..1; tilt: degrees; hair: [dx, dy] lag for
 * follow-through; eyes: open | wide | swirl | happy; mouth: flat | o | open | smile | wobble;
 * brow: flat | up | worried | cross; blink 0..1; sweat 0..1; body: draw the hoodie; lit: the
 * screen light on the face, 0..1.
 */
export function Agent({
  look = 0,
  lookY = 0,
  tilt = 0,
  hair = [0, 0],
  eyes = 'open',
  mouth = 'flat',
  brow = 'flat',
  blink = 0,
  sweat = 0,
  spin = 0,
  body = true,
  lit = 0,
  blush = false,
  stress = 0,
  id = 'a',
}) {
  const hx = hair[0];
  const hy = hair[1];
  const faceX = look * 10;
  return (
    <g>
      <defs>
        <clipPath id={`${id}-face`}>
          <ellipse cx={faceX} cy={6} rx={112} ry={104} />
        </clipPath>
        <clipPath id={`${id}-body`}>
          <path d="M-178 330C-170 190 -112 120 0 120C112 120 170 190 178 330Z" />
        </clipPath>
      </defs>
      {body ? (
        <g>
          {/* hoodie: base, a hard cel shadow on the far side, the drawstrings */}
          <path
            d="M-178 330C-170 190 -112 120 0 120C112 120 170 190 178 330Z"
            fill={INDIGO_TINT}
            stroke={OUT}
            strokeWidth={LW}
          />
          <g clipPath={`url(#${id}-body)`}>
            <path d="M40 110C110 140 150 200 170 340H260V100Z" fill={MAUVE} />
            <path d="M-60 140Q0 190 60 140" fill="none" stroke={OUT} strokeWidth={LW} strokeLinecap="round" />
          </g>
          <path d="M-22 168V232M22 168V226" stroke={PAPER} strokeWidth={6} strokeLinecap="round" />
          <circle cx={-22} cy={236} r={7} fill={PAPER} stroke={OUT} strokeWidth={4} />
          <circle cx={22} cy={230} r={7} fill={PAPER} stroke={OUT} strokeWidth={4} />
        </g>
      ) : null}
      <g transform={`rotate(${tilt} 0 60)`}>
        {/* hood, behind the head */}
        <path
          d={`M-158 70C-176 -110 -90 -186 ${hx * 0.3} -186C90 -186 176 -110 158 70C130 132 -130 132 -158 70Z`}
          fill={INDIGO}
          stroke={OUT}
          strokeWidth={LW}
        />
        {/* face */}
        <ellipse cx={faceX} cy={6} rx={112} ry={104} fill={PAPER} stroke={OUT} strokeWidth={LW} />
        <g clipPath={`url(#${id}-face)`}>
          {/* cel shadow: one hard crescent on the side away from the light */}
          <path
            d={`M${faceX + 30} -120C${faceX + 140} -60 ${faceX + 140} 80 ${faceX + 40} 140H${faceX + 160}V-120Z`}
            fill={MAUVE}
            opacity={0.55}
          />
          {lit > 0 ? (
            <ellipse cx={faceX} cy={120} rx={150} ry={90} fill={INDIGO_TINT} opacity={0.25 * lit} />
          ) : null}
        </g>
        {blush ? (
          <g>
            <ellipse cx={faceX - 70 + look * 10} cy={44} rx={16} ry={8} fill={PINK} opacity={0.35} />
            <ellipse cx={faceX + 70 + look * 10} cy={44} rx={16} ry={8} fill={PINK} opacity={0.35} />
          </g>
        ) : null}
        {stress > 0 ? (
          <g stroke={OUT} strokeWidth={6} strokeLinecap="round" opacity={stress}>
            <path d="M-150 -60l-34 -14M-156 -20l-40 0M-150 20l-34 14" />
            <path d="M150 -60l34 -14M156 -20l40 0M150 20l34 14" />
          </g>
        ) : null}
        <g transform={`translate(${faceX} 0)`}>
          <Eyes eyes={eyes} look={look} lookY={lookY} blink={blink} spin={spin} />
          <Brows brow={brow} look={look} />
          <Mouth mouth={mouth} look={look} />
        </g>
        {/* bangs: spikes that lag behind the head (follow-through) */}
        <path
          d={`M-124 -14L${-104 + hx} ${-70 + hy}L-82 -36L${-58 + hx} ${-96 + hy}L-30 -46L${-2 + hx} ${-110 + hy}L26 -48L${56 + hx} ${-98 + hy}L78 -38L${104 + hx} ${-74 + hy}L124 -14C120 -120 70 -160 0 -160C-70 -160 -120 -120 -124 -14Z`}
          fill={INDIGO}
          stroke={OUT}
          strokeWidth={LW}
          strokeLinejoin="round"
        />
        {/* a highlight band on the hair: one hard shape */}
        <path
          d="M-70 -128Q-20 -146 40 -132"
          fill="none"
          stroke={DUSK === INDIGO ? PAPER : INDIGO_TINT}
          strokeWidth={9}
          strokeLinecap="round"
          opacity={0.7}
        />
        {/* hood rim */}
        <path
          d="M-150 74C-150 -150 150 -150 150 74"
          fill="none"
          stroke={INDIGO_TINT}
          strokeWidth={10}
          strokeLinecap="round"
          opacity={0.5}
        />
        {sweat > 0 ? (
          <g transform={`translate(${126} ${-56 + (1 - sweat) * -20}) scale(${sweat})`}>
            <path
              d="M0 -26C10 -8 18 4 18 14A18 18 0 0 1 -18 14C-18 4 -10 -8 0 -26Z"
              fill={INDIGO_TINT}
              stroke={OUT}
              strokeWidth={5}
            />
            <circle cx={-6} cy={12} r={4} fill={PAPER} />
          </g>
        ) : null}
      </g>
    </g>
  );
}

/** The back of a laptop lid, the side the camera sees; its screen faces the agent. */
export function Laptop({ w = 420 }) {
  const h = w * 0.62;
  return (
    <g>
      <rect x={-w / 2} y={-h} width={w} height={h} rx={22} fill={INDIGO} stroke={OUT} strokeWidth={LW} />
      <rect
        x={-w / 2 + 14}
        y={-h + 14}
        width={w - 28}
        height={h - 28}
        rx={14}
        fill="none"
        stroke={DUSK}
        strokeWidth={6}
      />
      <rect
        x={-w / 2 - 40}
        y={-6}
        width={w + 80}
        height={26}
        rx={13}
        fill={INDIGO_TINT}
        stroke={OUT}
        strokeWidth={LW}
      />
    </g>
  );
}

/** A hand resting on the laptop. */
export const Hand = ({ x, y }) => (
  <ellipse cx={x} cy={y} rx={30} ry={24} fill={PAPER} stroke={OUT} strokeWidth={LW} />
);
