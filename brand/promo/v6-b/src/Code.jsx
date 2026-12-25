// server/services/ledger.ts as the editor shows it: getSummary (14-28), a fold, markPaid (38-46,
// then 38-47 once the fix is typed at line 45). A line the light reached is lit pink; a line it
// passed over fades. The code text itself is never blurred, tinted or moved off its grid.
import {
  HAIR,
  INDIGO,
  INDIGO_TINT,
  LAND,
  lerp,
  life,
  MONO,
  MOVE,
  MUTED,
  mix,
  PAPER,
  PINK,
  PINK_TINT,
  ramp,
} from './motion.js';
import { lineBox, lineState, T } from './scene.js';
import story from './story.json';

const KEYWORDS = new Set([
  'export',
  'function',
  'if',
  'return',
  'const',
  'for',
  'of',
  'else',
  'let',
  'throw',
  'new',
  'class',
  'readonly',
  'constructor',
  'super',
  'null',
  'import',
  'type',
  'from',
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

/** Where each wrapped row's text sits in the original line, as [start, end) character ranges. */
function rowRanges(line, rows) {
  const out = [];
  let at = 0;
  for (const r of rows) {
    const body = r.trimStart();
    const s = line.indexOf(body, at);
    out.push([s, s + body.length, r.length - body.length]);
    at = s + body.length;
  }
  return out;
}

/** One code line, coloured by its own tokens, drawn as its wrapped rows (hanging indent), up to `limit` characters. */
function CodeRows({ line, rows, rowH, limit = Infinity }) {
  const toks = [];
  let p = 0;
  for (const [s, k] of tokens(line)) {
    toks.push([p, p + s.length, s, k]);
    p += s.length;
  }
  return rowRanges(line, rows).map(([s, e, pad], i) => {
    const end = Math.min(e, limit);
    return (
      <div
        // biome-ignore lint/suspicious/noArrayIndexKey: the rows of one wrapped line, fixed order
        key={i}
        style={{ height: rowH, lineHeight: `${rowH}px`, whiteSpace: 'pre' }}
      >
        {i > 0 ? ' '.repeat(pad) : line.slice(0, Math.min(s, limit))}
        {toks
          .filter(([a, b]) => b > s && a < end)
          .map(([a, , str, k]) => (
            <span key={a} style={STYLE[k]}>
              {str.slice(Math.max(0, s - a), Math.min(str.length, end - a))}
            </span>
          ))}
      </div>
    );
  });
}

export function CodePanel({ S, t }) {
  const { L } = S;
  const { code } = L;
  const font = code.font;
  const rowH = code.rowH;
  const inserted = ramp(t, T.insert[0], T.insert[1], MOVE);
  const typed = ramp(t, T.type[0], T.type[1], (x) => x);
  const fixText = story.code.fixLine;
  const typedN = Math.round(fixText.length * typed);
  // markPaid as the fixed file numbers it; before the fix is typed, line 45 has no height and the
  // two lines after it show 45 and 46. Until the camera goes to the fix, only getSummary is on
  // screen; then the panel opens down to markPaid.
  const lines = [...story.code.getSummary, ...story.code.markPaidFixed];
  const open = ramp(t, T.toFix, T.toFix + 0.7, MOVE);
  const mpIn = ramp(t, T.toFix + 0.2, T.toFix + 0.8);
  const end28 = lineBox(L, 28);
  const short = end28.top + end28.h + 22;
  const full = lineBox(L, 'end', inserted).top + 22;
  const bottom = lerp(short, full, open);
  const fade = 1 - ramp(t, T.fadeApp[0], T.fadeApp[1], MOVE);
  const lane = code.lane;
  const rowW = code.w;
  const edit = life(t, T.insert[0], T.reset[0], 0.3, 0.6);
  const caret =
    t >= T.type[0] && t < T.wide
      ? t < T.type[1] + 0.05 || Math.floor((t - T.type[1]) * 2.2) % 2 === 0
        ? 1
        : 0
      : 0;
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
          const box = lineBox(L, n, inserted);
          const st = lineState(S, n, t);
          const shown = n >= 46 && inserted < 0.5 ? n - 1 : n;
          const src = isFix ? fixText : l;
          return (
            <div
              key={n}
              style={{
                position: 'absolute',
                left: 0,
                width: rowW,
                top: box.top - code.y,
                height: box.h,
                overflow: 'hidden',
                opacity: n >= 38 ? mpIn : 1,
              }}
            >
              {/* the light's wash: wipes in from the lane, one solid band per line */}
              <div
                style={{
                  position: 'absolute',
                  left: lane,
                  right: 0,
                  top: 0,
                  bottom: 0,
                  background: `rgba(255,79,159,${0.13 * st.lit})`,
                  transform: `scaleX(${LAND(st.wipe)})`,
                  transformOrigin: 'left center',
                }}
              />
              {isFix ? (
                <div
                  style={{
                    position: 'absolute',
                    left: lane,
                    right: 0,
                    top: 0,
                    bottom: 0,
                    background: `rgba(43,38,132,${0.05 * edit})`,
                  }}
                />
              ) : null}
              <div
                style={{
                  position: 'absolute',
                  right: rowW - code.nums,
                  top: 0,
                  height: rowH,
                  lineHeight: `${rowH}px`,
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
                  font: `400 ${font}px ${MONO}`,
                  opacity: 1 - 0.74 * st.dim,
                }}
              >
                <CodeRows
                  line={src}
                  rows={L.rows[n]}
                  rowH={rowH}
                  limit={isFix && t < T.type[1] ? typedN : Infinity}
                />
                {isFix && caret ? (
                  <span
                    style={{
                      position: 'absolute',
                      ...caretAt(src, L.rows[n], typedN, rowH, font, t < T.type[1]),
                      width: 3,
                      height: font * 1.15,
                      background: INDIGO,
                    }}
                  />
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
            top: lineBox(L, 'fold').top - code.y,
            height: rowH,
            lineHeight: `${rowH}px`,
            font: `400 ${font}px ${MONO}`,
            color: INDIGO_TINT,
            opacity: mpIn,
          }}
        >
          ⋯
        </div>
      </div>
    </div>
  );
}

/** Where the caret sits after `n` typed characters of a wrapped line. */
function caretAt(line, rows, n, rowH, font, typing) {
  const ranges = rowRanges(line, rows);
  const at = typing ? n : line.length;
  let i = ranges.findIndex(([, e]) => at <= e);
  if (i < 0) i = ranges.length - 1;
  const [s, , pad] = ranges[i];
  const col = (i > 0 ? pad : s) + Math.max(0, at - s);
  return { left: col * font * 0.6 + 1, top: i * rowH + (rowH - font * 1.15) / 2 };
}

/** The real trace line, set as a solid chip beside the dim block: "getSummary 14-28 ×1 not run: 16-27", later "getSummary: now runs 16-27". */
export function TraceLabel({ S, t }) {
  const { L } = S;
  const { code } = L;
  const wide = L.shape === 'wide';
  const size = wide ? 25 : 22;
  const [head, tail] = story.getSummary.split(/ (?=not run: )/);
  const [h2, t2] = story.after.nowRuns.split(/ (?=now runs )/);
  const one = life(t, T.label, T.reset[0], 0.7, 0.4);
  const two = life(t, T.L28b - 0.55, T.fadeApp[0], 0.4, 0.5);
  // beside the short lines at the foot of the block (25-26 wide, 24-25 tall): it covers no code text
  const a = lineBox(L, wide ? 25 : 24);
  const b = lineBox(L, wide ? 26 : 25);
  const x = code.x + (wide ? 600 : code.text + 7 * code.font * 0.6);
  const y = (a.top + b.top + b.h) / 2;
  const chip = (k, p, q, qColor) =>
    k > 0 ? (
      <div
        style={{
          position: 'absolute',
          left: x,
          top: y - size * 1.2 + (1 - LAND(Math.min(1, k * 1.2))) * 8,
          height: size * 2.4,
          padding: `0 ${size * 0.8}px`,
          display: 'flex',
          alignItems: 'center',
          gap: size * 0.6,
          borderRadius: size * 0.55,
          background: INDIGO,
          boxShadow: '0 10px 24px -12px rgba(43,38,132,0.6)',
          font: `400 ${size}px ${MONO}`,
          whiteSpace: 'pre',
          opacity: k,
        }}
      >
        <span style={{ color: INDIGO_TINT }}>{p}</span>
        <span style={{ color: qColor, fontWeight: 600 }}>{q}</span>
      </div>
    ) : null;
  return (
    <>
      {chip(one, head, tail, PAPER)}
      {chip(two, h2, t2, PINK_TINT)}
    </>
  );
}
