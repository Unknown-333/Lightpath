// Layers shared by the shots: a full-frame SVG, the camera as a CSS transform for the real
// screenshots (HTML <Img>, which Remotion waits for), and the browser window drawn around them.
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { GlowDefs, INDIGO, INDIGO_TINT, MONO, PAPER } from './kit.jsx';

export function Svg({ W, H, u, children }) {
  return (
    <AbsoluteFill>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0 }}>
        <title>Lightpath promo film</title>
        <GlowDefs u={u} />
        {children}
      </svg>
    </AbsoluteFill>
  );
}

/** The SVG camera transform as CSS, so HTML layers move with the SVG world. */
export const camCss = (W, H, { x = W / 2, y = H / 2, z = 1, deg = 0 } = {}, sh = [0, 0, 0]) =>
  `translate(${W / 2 + sh[0]}px, ${H / 2 + sh[1]}px) rotate(${deg + sh[2]}deg) scale(${z}) translate(${-x}px, ${-y}px)`;

/**
 * A real screenshot placed in the world at (x, y), w wide, showing `crop` ([x, y, w, h] in the
 * image's own pixels), under the camera `cam`.
 */
export function Shot({ W, H, cam, sh, src, imgW = 1280, x, y, w, crop, radius = 0, opacity = 1 }) {
  const s = w / crop[2];
  const h = crop[3] * s;
  return (
    <AbsoluteFill style={{ transformOrigin: '0 0', transform: camCss(W, H, cam, sh), opacity }}>
      <div
        style={{
          position: 'absolute',
          left: x,
          top: y,
          width: w,
          height: h,
          overflow: 'hidden',
          borderRadius: radius,
        }}
      >
        <Img
          src={staticFile(src)}
          style={{
            position: 'absolute',
            left: -crop[0] * s,
            top: -crop[1] * s,
            width: imgW * s,
            transformOrigin: '0 0',
          }}
        />
      </div>
    </AbsoluteFill>
  );
}

/** Geometry of a browser window w wide around a crop: the bar height, the page box. */
export function windowBox(x, y, w, crop) {
  const bar = Math.max(40, w * 0.042);
  const s = w / crop[2];
  return { x, y, w, bar, s, pageY: y + bar, h: bar + crop[3] * s };
}

/** Where a point of the screenshot (px, py) lands in the world for windowBox b. */
export const pagePoint = (b, crop, px, py) => [b.x + (px - crop[0]) * b.s, b.pageY + (py - crop[1]) * b.s];

/** The window chrome behind the page: a hard offset shadow, the frame and the bar with the URL. */
export function WindowBack({ b, url, u = 1 }) {
  return (
    <g>
      <rect
        x={b.x + 18 * u}
        y={b.y + 22 * u}
        width={b.w}
        height={b.h}
        rx={24 * u}
        fill={INDIGO}
        opacity={0.55}
      />
      <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={24 * u} fill={PAPER} />
      <path
        d={`M${b.x} ${b.y + b.bar}V${b.y + 24 * u}a${24 * u} ${24 * u} 0 0 1 ${24 * u} ${-24 * u}H${b.x + b.w - 24 * u}a${24 * u} ${24 * u} 0 0 1 ${24 * u} ${24 * u}V${b.y + b.bar}Z`}
        fill={INDIGO}
      />
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          cx={b.x + b.bar * (0.55 + i * 0.42)}
          cy={b.y + b.bar / 2}
          r={b.bar * 0.11}
          fill={INDIGO_TINT}
        />
      ))}
      <text
        x={b.x + b.w / 2}
        y={b.y + b.bar * 0.66}
        fontFamily={MONO}
        fontSize={b.bar * 0.4}
        fill={PAPER}
        textAnchor="middle"
      >
        {url}
      </text>
    </g>
  );
}

/** The window's edge, drawn over the page. */
export const WindowEdge = ({ b, u = 1 }) => (
  <rect
    x={b.x}
    y={b.y}
    width={b.w}
    height={b.h}
    rx={24 * u}
    fill="none"
    stroke={INDIGO}
    strokeWidth={5 * u}
  />
);

/** A pointer arrow with its tip at (x, y). */
export const Pointer = ({ x, y, s = 1 }) => (
  <path
    transform={`translate(${x} ${y}) scale(${s})`}
    d="M0 0L0 46L12 35L21 56L30 52L21 32L37 32Z"
    fill={PAPER}
    stroke={INDIGO}
    strokeWidth={4}
    strokeLinejoin="round"
  />
);
