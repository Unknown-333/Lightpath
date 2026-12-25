// The light: one pink thread with a bright head. It is the only thing in the film with a glow.
import { clamp, INDIGO, LAND, life, MOVE, PAPER, PINK, ramp } from './motion.js';
import { lockupPlace, MARK, T } from './scene.js';
import story from './story.json';

export function LightDefs() {
  return (
    <defs>
      <filter id="lp-soft" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="7" />
      </filter>
      <radialGradient id="lp-bloom">
        <stop offset="0" stopColor={PINK} stopOpacity="0.55" />
        <stop offset="0.45" stopColor={PINK} stopOpacity="0.18" />
        <stop offset="1" stopColor={PINK} stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** One run of the light: the trail it has drawn so far and its head. */
export function Thread({ run, t, born, opacity = 1, pulse = 1, width = 4 }) {
  if (t < born || opacity <= 0) return null;
  const s = run.s(t);
  const [x, y] = run.route.point(s);
  const grow = ramp(t, born, born + 0.35);
  const moving = t > run.t0 && t < run.t1;
  // at rest the head breathes, slowly
  const breathe = moving ? 1 : 0.85 + 0.15 * Math.cos(((t - run.t1) * 2 * Math.PI) / 2.6);
  const d = run.route.d(0, s);
  return (
    <g opacity={opacity}>
      {d ? (
        <>
          <path
            d={d}
            fill="none"
            stroke={PINK}
            strokeWidth={width * 3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.32 * pulse}
            filter="url(#lp-soft)"
          />
          <path
            d={d}
            fill="none"
            stroke={PINK}
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : null}
      <circle cx={x} cy={y} r={34 * grow * breathe} fill="url(#lp-bloom)" />
      <circle cx={x} cy={y} r={7.5 * grow} fill={PAPER} stroke={PINK} strokeWidth={4} />
    </g>
  );
}

/** The light draws the Lightpath mark (pink dot and stem, then the indigo bend, bar and square), then the lockup sets in. */
export function EndMark({ S, t }) {
  const lock = lockupPlace(S.L);
  const { k } = lock;
  const p = ramp(t, T.draw[0], T.draw[1], MOVE);
  const swap = ramp(t, T.draw[1], T.draw[1] + 0.25);
  const word = ramp(t, T.wordmark, T.wordmark + 0.9, LAND);
  if (t < T.dot - 0.05) return null;
  const [dx, dy] = MARK.dot;
  const r = MARK.width / 2;
  // the centre line, in lockup units: dot -> down the stem -> the bend -> the bar
  const pinkLen = MARK.pinkTo - dy;
  const stemLen = MARK.stem - MARK.pinkTo;
  const arcLen = (Math.PI / 2) * (MARK.bend[0] - dx);
  const barLen = MARK.barTo - MARK.bend[0];
  const total = pinkLen + stemLen + arcLen + barLen;
  const L = p * total;
  const pinkD = `M${dx} ${dy}L${dx} ${MARK.pinkTo + 0.6}`;
  const indigoD = `M${dx} ${MARK.pinkTo}L${dx} ${MARK.stem}A${MARK.bend[0] - dx} ${MARK.bend[0] - dx} 0 0 0 ${MARK.bend[0]} ${MARK.bend[1]}L${MARK.barTo} ${MARK.bend[1]}`;
  const sq = MARK.sq;
  const sqK = ramp(t, T.draw[1] - 0.12, T.draw[1] + 0.3, LAND);
  const dotK = ramp(t, T.dot - 0.05, T.dot + 0.3, LAND);
  const markWidth = 92;
  return (
    <g transform={`translate(${lock.x} ${lock.y}) scale(${k})`}>
      <defs>
        <clipPath id="lp-mark">
          <rect x={-10} y={-10} width={markWidth + 10} height={120} />
        </clipPath>
        <clipPath id="lp-word">
          <rect x={markWidth} y={-10} width={(519.463 - markWidth + 10) * word} height={120} />
        </clipPath>
      </defs>
      <g opacity={1 - swap}>
        <circle cx={dx} cy={dy} r={r * dotK} fill={PINK} />
        <path
          d={pinkD}
          fill="none"
          stroke={PINK}
          strokeWidth={MARK.width}
          strokeDasharray={`${pinkLen + 0.6} 999`}
          strokeDashoffset={pinkLen + 0.6 - clamp(L, 0, pinkLen + 0.6)}
        />
        <path
          d={indigoD}
          fill="none"
          stroke={INDIGO}
          strokeWidth={MARK.width}
          strokeDasharray={`${total - pinkLen} 999`}
          strokeDashoffset={total - pinkLen - clamp(L - pinkLen, 0, total - pinkLen)}
        />
        <rect
          x={sq[0] + (sq[2] * (1 - sqK)) / 2}
          y={sq[1] + (sq[2] * (1 - sqK)) / 2}
          width={sq[2] * sqK}
          height={sq[2] * sqK}
          fill={INDIGO}
        />
      </g>
      <g clipPath="url(#lp-mark)" opacity={swap}>
        {story.lockup.paths.map((pp) => (
          <path key={pp.fill} d={pp.d} fill={pp.fill} />
        ))}
      </g>
      <g clipPath="url(#lp-word)">
        {story.lockup.paths.map((pp) => (
          <path key={pp.fill} d={pp.d} fill={pp.fill} />
        ))}
      </g>
    </g>
  );
}

/** The light's head while it draws the mark, riding the centre line. */
export function MarkHead({ S, t }) {
  if (t < T.dot || t > T.draw[1] + 0.3) return null;
  const lock = lockupPlace(S.L);
  const p = ramp(t, T.draw[0], T.draw[1], MOVE);
  const [dx, dy] = MARK.dot;
  const pinkLen = MARK.pinkTo - dy;
  const stemLen = MARK.stem - MARK.pinkTo;
  const rr = MARK.bend[0] - dx;
  const arcLen = (Math.PI / 2) * rr;
  const barLen = MARK.barTo - MARK.bend[0];
  const total = pinkLen + stemLen + arcLen + barLen;
  let L = p * total;
  let x = dx;
  let y = dy;
  if (L <= pinkLen + stemLen) y = dy + L;
  else {
    L -= pinkLen + stemLen;
    if (L <= arcLen) {
      const a = L / rr;
      x = MARK.bend[0] - rr * Math.cos(a);
      y = MARK.stem + rr * Math.sin(a);
    } else {
      L -= arcLen;
      x = MARK.bend[0] + L;
      y = MARK.bend[1];
    }
  }
  const fade = 1 - ramp(t, T.draw[1], T.draw[1] + 0.3);
  const wx = lock.x + x * lock.k;
  const wy = lock.y + y * lock.k;
  return (
    <g opacity={fade * life(t, T.dot, 99, 0.1)}>
      <circle cx={wx} cy={wy} r={30} fill="url(#lp-bloom)" />
      <circle cx={wx} cy={wy} r={6} fill={PAPER} stroke={PINK} strokeWidth={3.5} />
    </g>
  );
}
