// The light-beam transition: a pink beam streaks across the frame ("shoom") and the next shot is
// revealed behind it, so the light joins one slide to the next. The same light runs through the
// code in the shots (lit lines = what ran). Motion blur is on the beam only: earlier positions of
// the beam drawn fainter behind it. Everything else in the frame stays crisp.
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { PAPER, PINK, PINK_TINT } from './kit.jsx';
import { Svg } from './layers.jsx';
import { TRANSITION } from './timeline.js';

// quick through the middle, soft at both ends
const SHOOM = Easing.bezier(0.75, 0, 0.25, 1);

/** Where the beam's line is at progress p: its offset along the travel direction d. */
export function beamGeometry(W, H, deg, p) {
  const a = (deg * Math.PI) / 180;
  const d = [Math.cos(a), Math.sin(a)];
  const corners = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ];
  const proj = corners.map(([x, y]) => x * d[0] + y * d[1]);
  const pad = Math.max(W, H) * 0.08;
  const lo = Math.min(...proj) - pad;
  const hi = Math.max(...proj) + pad;
  const e = SHOOM(Math.min(1, Math.max(0, p)));
  return { d, s: lo + (hi - lo) * e, corners };
}

/** The part of the frame the beam has passed: the frame clipped to dot(P, d) <= s. CSS polygon. */
export function revealPolygon(W, H, deg, p) {
  const { d, s, corners } = beamGeometry(W, H, deg, p);
  const f = ([x, y]) => x * d[0] + y * d[1] - s;
  const out = [];
  for (let i = 0; i < 4; i++) {
    const A = corners[i];
    const B = corners[(i + 1) % 4];
    const fa = f(A);
    const fb = f(B);
    if (fa <= 0) out.push(A);
    if (fa * fb < 0) {
      const k = fa / (fa - fb);
      out.push([A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k]);
    }
  }
  if (out.length < 3) return 'polygon(0 0, 0 0, 0 0)';
  return `polygon(${out.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')})`;
}

/** The beam itself, drawn over both shots for the length of the transition. */
export function Beam({ deg }) {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const u = Math.min(W, H) / 1080;
  const t = frame / fps;
  const p = t / TRANSITION;
  const R = Math.hypot(W, H);
  const band = (q, k) => {
    const { d, s } = beamGeometry(W, H, deg, q);
    // a point on the beam's line, level with the frame centre
    const n = [-d[1], d[0]];
    const c = (W / 2) * n[0] + (H / 2) * n[1];
    const cx = d[0] * s + n[0] * c;
    const cy = d[1] * s + n[1] * c;
    return { cx, cy, rot: deg, k };
  };
  const now = band(p, 1);
  // motion blur: the beam a few frames back, fainter
  const trail = [0.05, 0.1, 0.16, 0.24].map((dq, i) => band(p - dq, 0.5 - i * 0.11));
  const fade = interpolate(p, [0, 0.15, 0.85, 1], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const w = 70 * u;
  const flareY = H * 0.5;
  return (
    <Svg W={W} H={H} u={u}>
      <g opacity={fade}>
        {trail.map((b) => (
          <g key={b.k} transform={`translate(${b.cx} ${b.cy}) rotate(${b.rot})`} opacity={b.k}>
            <rect x={-w * 1.6} y={-R} width={w * 3.2} height={R * 2} fill="url(#beamX)" opacity={0.55} />
          </g>
        ))}
        <g transform={`translate(${now.cx} ${now.cy}) rotate(${now.rot})`}>
          <rect
            x={-w * 3}
            y={-R}
            width={w * 6}
            height={R * 2}
            fill={PINK_TINT}
            opacity={0.45}
            filter="url(#bloom)"
          />
          <rect x={-w} y={-R} width={w * 2} height={R * 2} fill="url(#beamX)" />
          <rect x={-3 * u} y={-R} width={6 * u} height={R * 2} fill={PAPER} />
          {/* the lens flare where the beam crosses the middle of the frame, with an anamorphic streak */}
          <g transform={`rotate(${-now.rot})`}>
            <circle r={120 * u} fill="url(#flare)" />
            <ellipse rx={W * 0.45} ry={5 * u} fill={PINK_TINT} opacity={0.7} filter="url(#soft)" />
            <ellipse rx={W * 0.22} ry={2 * u} fill={PAPER} opacity={0.9} />
            <circle r={14 * u} fill={PAPER} />
          </g>
        </g>
        {/* a few specks thrown off the beam */}
        {[0.2, 0.45, 0.7].map((f) => (
          <circle
            key={f}
            cx={
              now.cx +
              Math.cos(((now.rot + 90) * Math.PI) / 180) * (f - 0.5) * H -
              Math.cos((now.rot * Math.PI) / 180) * 60 * u * f
            }
            cy={flareY + (f - 0.5) * H * 0.9}
            r={(3 + f * 3) * u}
            fill={PINK}
          />
        ))}
      </g>
    </Svg>
  );
}
