// server/services/ledger.ts as the editor shows it: getSummary (14-28), a fold, markPaid (38-46,
// then 38-47 once the fix is typed at line 45). A line the light reached is lit pink; a line it
// passed over fades. The code text itself is never blurred, tinted or moved off its grid.
import { HAIR, INDIGO, INDIGO_TINT, LAND, life, MONO, MOVE, MUTED, mix, PINK, ramp } from './motion.js';
import { LINE_H, lineState, lineY, T } from './scene.js';
import story from './story.json';

const KEYWORDS = new Set([
  'export', 'function', 'if', 'return', 'const', 'for', 'of', 'else', 'let', 'throw', 'new', 'class',
  'readonly', 'constructor', 'super', 'null', 'import', 'type', 'from',
]);

/** Splits a line of TypeScript into coloured runs (keywords, strings, comments, the rest). */
function tokens(src) {
  const out = [];
  const re = /(\/\/.*$)|('[^']*'|`[^`]*`)|([A-Za-z_$][\w$]*)|(\s+)|([^\sA-Za-z_$'`/]+|\/)/g;
  let m = re.exec(src);
  while (m) {
    if (m[1]) out.push([m[1], 'comment']);
    else if (m[2]) out.push([m[2], 'string']);
    else if (m[3]) out.push([m[3], KEYWORDS.has(m[3]) ? 'kw' : /^[A-Z]/.test(m[3]) ? 'type' : 'id']);
    else if (m[4]) out.push([m[4], 'ws']);
    else out.push([m[5], 'punct']);
    m = re.exec(src);
  }
  return out;
}
const STYLE = {
  kw: { color: INDIGO, fontWeight: 600 },
  type: { color: '#4b44a6' },
  id: { color: INDIGO },
  string: { color: '#6b5fb3' },
  comment: { color: INDIGO_TINT },
  punct: { color: MUTED },
  ws: {},
};

function Code({ src }) {
  return tokens(src).map(([s, k], i) => (
    <span key={i} style={STYLE[k]}>
      {s}
    </span>
  ));
}

export function CodePanel({ S, t }) {
  const { code } = S.L;
  const font = code.font;
  const inserted = ramp(t, T.insert[0], T.insert[1], MOVE);
  const typed = ramp(t, T.type[0], T.type[1], (x) => x);
  const fixText = story.code.fixLine;
  const typedN = Math.round(fixText.length * typed);
  // markPaid as the fixed file numbers it; before the fix is typed, line 45 has no height and the two lines after it show 45 and 46.
  const lines = [...story.code.getSummary, ...story.code.markPaidFixed];
  const bottom = lineY(S.L, 47, inserted) + LINE_H / 2 + 24;
  const fade = 1 - ramp(t, T.fadeApp[0], T.fadeApp[1], MOVE);
  const lane = code.lane;
  const rowW = code.w;
  const edit = life(t, T.insert[0], T.reset[0], 0.3, 0.6);
  const caret = t >= T.type[0] && t < T.wide ? (t < T.type[1] + 0.05 || Math.floor((t - T.type[1]) * 2.2) % 2 === 0 ? 1 : 0) : 0;
  return (
    <div
      style={{
        position: 'absolute',
        left: code.x,
        top: code.y,
        width: code.w,
        height: bottom - code.y,
        background: '#fffdf9',
        borderRadius: 22,
        boxShadow: '0 1px 2px rgba(43,38,132,0.06), 0 30px 70px -20px rgba(43,38,132,0.28)',
        outline: `1px solid ${HAIR}`,
        opacity: fade,
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: '0 0 auto 0',
          height: code.title,
          borderBottom: `1px solid ${HAIR}`,
          display: 'flex',
          alignItems: 'center',
          paddingLeft: code.text,
          font: `400 ${Math.round(font * 0.72)}px ${MONO}`,
          color: MUTED,
        }}
      >
        server/services/ledger.ts
      </div>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 22 }}>
        {lines.map(({ n, l }) => {
          const isFix = n === 45;
          const y = lineY(S.L, n, inserted) - code.y;
          const st = lineState(S, n, t);
          const open = isFix ? inserted : 1;
          const shown = n >= 46 && inserted < 0.5 ? n - 1 : n;
          const src = isFix ? (t < T.type[1] ? fixText.slice(0, typedN) : fixText) : l;
          return (
            <div key={n} style={{ position: 'absolute', left: 0, width: rowW, top: isFix ? lineY(S.L, 44) - code.y + LINE_H / 2 : y - LINE_H / 2, height: LINE_H * open, overflow: 'hidden' }}>
              {/* the light's wash: wipes in from the lane */}
              <div
                style={{
                  position: 'absolute',
                  left: lane,
                  right: 0,
                  top: 3,
                  bottom: 3,
                  borderRadius: '0 0 0 0',
                  background: `rgba(255,79,159,${0.13 * st.lit})`,
                  transform: `scaleX(${LAND(st.wipe)})`,
                  transformOrigin: 'left center',
                }}
              />
              {isFix ? <div style={{ position: 'absolute', left: lane, right: 0, top: 3, bottom: 3, background: `rgba(43,38,132,${0.05 * edit})` }} /> : null}
              <div
                style={{
                  position: 'absolute',
                  right: rowW - code.nums,
                  top: 0,
                  height: LINE_H,
                  lineHeight: `${LINE_H}px`,
                  font: `400 ${Math.round(font * 0.8)}px ${MONO}`,
                  color: mix(INDIGO_TINT, PINK, st.lit),
                  opacity: 1 - 0.55 * st.dim,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {shown}
              </div>
              <div
                style={{
                  position: 'absolute',
                  left: code.text,
                  right: 0,
                  top: 0,
                  height: LINE_H,
                  lineHeight: `${LINE_H}px`,
                  font: `400 ${font}px ${MONO}`,
                  whiteSpace: 'pre',
                  opacity: 1 - 0.74 * st.dim,
                  maskImage: 'linear-gradient(to right, black calc(100% - 90px), transparent calc(100% - 12px))',
                  WebkitMaskImage: 'linear-gradient(to right, black calc(100% - 90px), transparent calc(100% - 12px))',
                }}
              >
                <Code src={src} />
                {isFix && caret ? (
                  <span style={{ display: 'inline-block', width: 3, height: font * 1.15, marginLeft: 1, verticalAlign: 'middle', background: INDIGO }} />
                ) : null}
              </div>
            </div>
          );
        })}
        {/* the fold: lines 29-37 are not on screen */}
        <div
          style={{
            position: 'absolute',
            left: code.text,
            top: lineY(S.L, 28) + LINE_H / 2 - code.y,
            height: LINE_H,
            lineHeight: `${LINE_H}px`,
            font: `400 ${font}px ${MONO}`,
            color: INDIGO_TINT,
          }}
        >
          ⋯
        </div>
      </div>
    </div>
  );
}

/** The real trace line, set beside the gap: "getSummary 14-28 ×1 not run: 16-27", later the compare run's "now runs 16-27". */
export function TraceLabel({ S, t }) {
  const { code } = S.L;
  const wide = S.L.shape === 'wide';
  const size = wide ? 25 : 26;
  const [head, tail] = story.getSummary.split(/ (?=not run: )/);
  const [h2, t2] = story.after.nowRuns.split(/ (?=now runs )/);
  const one = life(t, T.label, T.reset[0], 0.7, 0.4);
  const two = life(t, T.L28b - 0.55, T.fadeApp[0], 0.4, 0.5);
  const x = code.x + (wide ? 560 : 150);
  const y = (lineY(S.L, 21) + lineY(S.L, 22)) / 2;
  const chip = (k, a, b, bColor) =>
    k > 0 ? (
      <div
        style={{
          position: 'absolute',
          left: x,
          top: y - 34 + (1 - LAND(Math.min(1, k * 1.2))) * 10,
          height: 68,
          padding: '0 26px',
          display: 'flex',
          alignItems: 'center',
          gap: size * 0.6,
          borderRadius: 16,
          background: '#fffdf9',
          boxShadow: `0 0 0 1px rgba(43,38,132,0.12), 0 18px 40px -16px rgba(43,38,132,0.35)`,
          font: `400 ${size}px ${MONO}`,
          whiteSpace: 'pre',
          opacity: k,
        }}
      >
        <span style={{ color: MUTED }}>{a}</span>
        <span style={{ color: bColor, fontWeight: 600 }}>{b}</span>
      </div>
    ) : null;
  return (
    <>
      {chip(one, head, tail, INDIGO)}
      {chip(two, h2, t2, PINK)}
    </>
  );
}
