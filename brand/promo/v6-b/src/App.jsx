// examples/invoices ("Harbor"), drawn as an illustration in Lightpath's inks: the same clients,
// invoice numbers, amounts and labels as the real app (from server/data.ts, via story.json), laid
// out with more room and fewer rows so it reads on a phone.
import {
  HAIR,
  INDIGO,
  INDIGO_TINT,
  LAND,
  life,
  MONO,
  MOVE,
  MUTED,
  mix,
  PANEL,
  PAPER,
  PINK,
  ramp,
  SANS,
} from './motion.js';
import { T } from './scene.js';
import story from './story.json';

const card = (extra) => ({
  position: 'absolute',
  background: '#fffefc',
  border: `1px solid ${HAIR}`,
  borderRadius: 18,
  boxShadow: '0 1px 2px rgba(43,38,132,0.05), 0 8px 24px -14px rgba(43,38,132,0.18)',
  ...extra,
});

/** A figure that rolls to a new value one character at a time, right to left. */
function Roll({ from, to, k, size, all = false }) {
  const n = Math.max(from.length, to.length);
  const a = from.padStart(n, ' ');
  const b = to.padStart(n, ' ');
  return (
    <span
      style={{
        display: 'inline-flex',
        overflow: 'hidden',
        height: size * 1.2,
        lineHeight: `${size * 1.2}px`,
      }}
    >
      {[...b].map((ch, i) => {
        // biome-ignore lint/suspicious/noArrayIndexKey: a figure's character places, fixed order
        if (a[i] === ch && (!all || /[^0-9]/.test(ch))) return <span key={i}>{ch === ' ' ? '' : ch}</span>;
        const delay = (n - 1 - i) * 0.035;
        const p = LAND(Math.min(1, Math.max(0, (k * 0.6 - delay) / 0.4)));
        // a leading place the new value does not have closes up as it rolls away
        const w = ch === ' ' ? `${(1 - p) * 0.62}em` : undefined;
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a figure's character places, fixed order
            key={i}
            style={{ position: 'relative', display: 'inline-block', width: w }}
          >
            <span style={{ visibility: 'hidden' }}>{ch === ' ' ? '' : ch}</span>
            <span style={{ position: 'absolute', left: 0, top: -p * size * 1.2, opacity: 1 - p }}>
              {a[i]}
            </span>
            <span style={{ position: 'absolute', left: 0, top: (1 - p) * size * 1.2, opacity: p }}>{ch}</span>
          </span>
        );
      })}
    </span>
  );
}

function Pill({ status, x, y, opacity }) {
  const label = { open: 'Open', overdue: 'Overdue', paid: 'Paid', draft: 'Draft' }[status];
  const style = {
    overdue: { background: 'rgba(43,38,132,0.09)', color: INDIGO },
    open: { background: 'transparent', color: MUTED, boxShadow: `inset 0 0 0 1px ${HAIR}` },
    paid: { background: 'rgba(43,38,132,0.04)', color: MUTED },
  }[status];
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y - 15,
        height: 30,
        padding: '0 13px',
        borderRadius: 15,
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        font: `600 15px ${SANS}`,
        opacity,
        ...style,
      }}
    >
      {status === 'overdue' ? (
        <span style={{ width: 7, height: 7, borderRadius: 4, background: INDIGO }} />
      ) : null}
      {status === 'paid' ? (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M2 6.5l2.6 2.6L10 3.4"
            fill="none"
            stroke={MUTED}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
      {label}
    </div>
  );
}

export function App({ S, t }) {
  const { app } = S.L;
  const wide = app.wide;
  const rows = story.rows;
  const [mainL, mainR] = app.main;
  const rowC = (i) => app.rows.y + app.rows.h * i + app.rows.h / 2;

  // Kestrel Labs: paid after each click; back to Overdue when the server restarts with the fix.
  const paid1 = ramp(t, T.paid, T.paid + 0.45) * (1 - ramp(t, T.rowReset, T.rowReset + 0.45));
  const paid2 = ramp(t, T.paid2, T.paid2 + 0.45);
  const paidK = Math.max(paid1, paid2);
  const busy = Math.max(life(t, T.press + 0.1, T.paid, 0.1, 0.2), life(t, T.press2 + 0.1, T.paid2, 0.1, 0.2));
  const flash = Math.max(
    life(t, T.press, T.press + 0.1, 0.05, 0.45),
    life(t, T.press2, T.press2 + 0.1, 0.05, 0.45),
  );
  const press = Math.max(
    life(t, T.press, T.press + 0.08, 0.06, 0.16),
    life(t, T.press2, T.press2 + 0.08, 0.06, 0.16),
  );
  const tick = ramp(t, T.tick[0], T.tick[1], MOVE);
  // after the first click the page takes the response's summary and Outstanding is the same: a quiet ring says look here
  const look = life(t, T.paid + 0.15, T.lift + 0.1, 0.3, 0.5);
  const glow = life(t, T.card - 0.05, T.card + 0.35, 0.15, 0.9);
  const toast = Math.max(life(t, ...T.toast), life(t, ...T.toast2));
  const toastIn =
    t < T.toast2[0] ? ramp(t, T.toast[0], T.toast[0] + 0.5) : ramp(t, T.toast2[0], T.toast2[0] + 0.5);
  const fade = 1 - ramp(t, T.fadeApp[0], T.fadeApp[1], MOVE);
  const b = story.before;
  const a = story.after;
  const figs = [
    ['Outstanding', b.outstanding, a.outstanding, b.open, a.open],
    ['Overdue', b.overdue, a.overdue, 'Past the due date', 'Past the due date'],
    ['Paid', b.paid, a.paid, 'Last 30 days', 'Last 30 days'],
  ];
  const btn = app.button;
  const cols = wide
    ? { name: mainL + 56, invoice: 640, due: 790, amount: 1020, status: 1070 }
    : { name: mainL + 58, amount: 468, status: 490 };

  return (
    <div
      style={{
        position: 'absolute',
        left: app.x,
        top: app.y,
        width: app.w,
        height: app.h,
        background: PANEL,
        borderRadius: 26,
        overflow: 'hidden',
        opacity: fade,
        boxShadow: '0 1px 2px rgba(43,38,132,0.06), 0 30px 70px -18px rgba(43,38,132,0.26)',
        outline: `1px solid ${HAIR}`,
        color: INDIGO,
        fontFamily: SANS,
      }}
    >
      {/* the browser's top bar: the page Playwright shows */}
      <div
        style={{
          position: 'absolute',
          inset: `0 0 auto 0`,
          height: app.bar,
          borderBottom: `1px solid ${HAIR}`,
        }}
      >
        {[22, 42, 62].map((x) => (
          <span
            key={x}
            style={{
              position: 'absolute',
              left: x - 6,
              top: app.bar / 2 - 6,
              width: 12,
              height: 12,
              borderRadius: 6,
              background: 'rgba(43,38,132,0.13)',
            }}
          />
        ))}
        <div
          style={{
            position: 'absolute',
            left: app.w / 2 - 130,
            top: app.bar / 2 - 15,
            width: 260,
            height: 30,
            borderRadius: 9,
            background: 'rgba(43,38,132,0.05)',
            font: `400 15px ${SANS}`,
            color: MUTED,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {story.page}
        </div>
      </div>

      {wide ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: app.bar,
            width: app.side,
            bottom: 0,
            background: 'rgba(43,38,132,0.028)',
            borderRight: `1px solid ${HAIR}`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 28,
              top: 30,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              font: `600 21px ${SANS}`,
            }}
          >
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: 9,
                background: INDIGO,
                color: PAPER,
                display: 'grid',
                placeItems: 'center',
                fontSize: 17,
              }}
            >
              H
            </span>
            Harbor
          </div>
          {['Overview', 'Invoices', 'Clients', 'Reports'].map((n, i) => (
            <div
              key={n}
              style={{
                position: 'absolute',
                left: 16,
                right: 16,
                top: 100 + i * 48,
                height: 40,
                borderRadius: 10,
                paddingLeft: 18,
                display: 'flex',
                alignItems: 'center',
                font: `${n === 'Invoices' ? 600 : 400} 17px ${SANS}`,
                color: n === 'Invoices' ? INDIGO : MUTED,
                background: n === 'Invoices' ? 'rgba(43,38,132,0.07)' : 'transparent',
              }}
            >
              {n}
            </div>
          ))}
          <div
            style={{
              position: 'absolute',
              left: 28,
              bottom: 30,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <span
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                background: 'rgba(43,38,132,0.1)',
                display: 'grid',
                placeItems: 'center',
                font: `600 14px ${SANS}`,
              }}
            >
              JL
            </span>
            <span style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ font: `600 16px ${SANS}` }}>Jo Lindqvist</span>
              <span style={{ font: `400 14px ${SANS}`, color: MUTED }}>Studio North</span>
            </span>
          </div>
        </div>
      ) : null}

      <div
        style={{
          position: 'absolute',
          left: mainL,
          top: 88,
          font: `600 40px ${SANS}`,
          letterSpacing: '-0.02em',
        }}
      >
        Invoices
      </div>
      <div style={{ position: 'absolute', left: mainL, top: 142, font: `400 18px ${SANS}`, color: MUTED }}>
        November 2026
      </div>

      {figs.map(([label, f0, f1, h0, h1], i) => {
        const x = app.cards.xs[i];
        const size = app.cards.fig;
        const isOut = i === 0;
        return (
          <div
            key={label}
            style={card({
              left: x,
              top: app.cards.y,
              width: app.cards.w,
              height: app.cards.h,
              boxShadow:
                isOut && glow > 0
                  ? `0 0 0 ${2 * glow}px ${PINK}, 0 0 ${40 * glow}px ${10 * glow}px rgba(255,79,159,${0.25 * glow}), 0 1px 2px rgba(43,38,132,0.05)`
                  : isOut && look > 0
                    ? `0 0 0 ${2 * look}px rgba(255,79,159,${0.6 * look}), 0 0 ${26 * look}px rgba(255,79,159,${0.2 * look}), 0 1px 2px rgba(43,38,132,0.05)`
                    : card({}).boxShadow,
            })}
          >
            <div
              style={{
                position: 'absolute',
                left: 24,
                top: 22,
                font: `400 ${wide ? 17 : 19}px ${SANS}`,
                color: MUTED,
              }}
            >
              {label}
            </div>
            <div
              data-testid={isOut ? 'outstanding' : undefined}
              style={{
                position: 'absolute',
                left: 24,
                top: wide ? 54 : 56,
                font: `600 ${size}px ${SANS}`,
                letterSpacing: '-0.02em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {tick > 0 ? <Roll from={f0} to={f1} k={tick} size={size} /> : f0}
            </div>
            <div
              style={{
                position: 'absolute',
                left: 24,
                bottom: 20,
                font: `400 ${wide ? 15 : 17}px ${SANS}`,
                color: MUTED,
              }}
            >
              <span style={{ opacity: 1 - tick }}>{h0}</span>
              <span style={{ position: 'absolute', left: 0, opacity: tick, whiteSpace: 'nowrap' }}>{h1}</span>
            </div>
          </div>
        );
      })}

      {/* the table */}
      <div
        style={{
          position: 'absolute',
          top: app.head,
          left: 0,
          right: 0,
          font: `400 ${wide ? 15 : 17}px ${SANS}`,
          color: MUTED,
        }}
      >
        <span style={{ position: 'absolute', left: mainL }}>Client</span>
        {wide ? <span style={{ position: 'absolute', left: cols.invoice }}>Invoice</span> : null}
        {wide ? <span style={{ position: 'absolute', left: cols.due }}>Due</span> : null}
        <span style={{ position: 'absolute', right: app.w - cols.amount }}>Amount</span>
        <span style={{ position: 'absolute', left: cols.status }}>Status</span>
      </div>
      {rows.map((r, i) => {
        const c = rowC(i);
        const k = i === 0 ? paidK : 0;
        const status = r.status;
        const payable = status === 'open' || status === 'overdue';
        return (
          <div key={r.id}>
            <div
              style={{
                position: 'absolute',
                left: mainL,
                right: app.w - mainR,
                top: c - app.rows.h / 2,
                height: 1,
                background: HAIR,
              }}
            />
            <span
              style={{
                position: 'absolute',
                left: mainL,
                top: c - 21,
                width: 42,
                height: 42,
                borderRadius: 21,
                background: i % 3 === 1 ? 'rgba(255,79,159,0.0)' : 'rgba(43,38,132,0.09)',
                boxShadow: i % 3 === 1 ? `inset 0 0 0 1px ${HAIR}` : 'none',
                display: 'grid',
                placeItems: 'center',
                font: `600 14px ${SANS}`,
                color: INDIGO,
              }}
            >
              {r.initials}
            </span>
            <span
              style={{
                position: 'absolute',
                left: cols.name,
                top: c - (wide ? 24 : 27),
                font: `600 ${wide ? 17 : 20}px ${SANS}`,
              }}
            >
              {r.client}
            </span>
            <span
              style={{
                position: 'absolute',
                left: cols.name,
                top: c + 3,
                font: wide ? `400 14px ${SANS}` : `400 17px ${MONO}`,
                color: MUTED,
              }}
            >
              {wide ? r.contact : r.id}
            </span>
            {wide ? (
              <span
                style={{
                  position: 'absolute',
                  left: cols.invoice,
                  top: c - 11,
                  font: `400 16px ${MONO}`,
                  color: MUTED,
                }}
              >
                {r.id}
              </span>
            ) : null}
            {wide ? (
              <span
                style={{
                  position: 'absolute',
                  left: cols.due,
                  top: c - 11,
                  font: `${status === 'overdue' && k < 0.5 ? 600 : 400} 16px ${SANS}`,
                }}
              >
                {r.due}
              </span>
            ) : null}
            <span
              style={{
                position: 'absolute',
                right: app.w - cols.amount,
                top: c - 12,
                font: `400 ${wide ? 17 : 19}px ${SANS}`,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {r.amount}
            </span>
            <Pill status={status} x={cols.status} y={c} opacity={1 - k} />
            {k > 0 ? <Pill status="paid" x={cols.status} y={c} opacity={k} /> : null}
            {payable ? (
              <div
                style={{
                  position: 'absolute',
                  left: btn.right - btn.w,
                  top: c - btn.h / 2,
                  width: btn.w,
                  height: btn.h,
                  borderRadius: 12,
                  background: i === 0 ? mix(INDIGO, PINK, flash) : INDIGO,
                  color: PAPER,
                  display: 'grid',
                  placeItems: 'center',
                  font: `600 16px ${SANS}`,
                  opacity: 1 - k,
                  transform: `scale(${(i === 0 ? 1 - 0.04 * press : 1) * (1 - 0.06 * k)})`,
                  boxShadow: '0 1px 2px rgba(43,38,132,0.2)',
                }}
              >
                <span style={{ opacity: i === 0 ? 1 - 0.45 * busy : 1 }}>Mark as paid</span>
              </div>
            ) : null}
            {r.paid || (i === 0 && k > 0) ? (
              <span
                style={{
                  position: 'absolute',
                  right: app.w - btn.right,
                  top: c - 11,
                  font: `400 ${wide ? 15 : 17}px ${SANS}`,
                  color: MUTED,
                  opacity: i === 0 ? k : 1,
                }}
              >
                {i === 0 ? (t >= T.rowReset ? story.after.paidOn : story.before.paidOn) : r.paid}
              </span>
            ) : null}
          </div>
        );
      })}

      {toast > 0 ? (
        <div
          role="status"
          style={{
            position: 'absolute',
            left: app.toast.x,
            top: app.toast.y,
            transform: `translate(-50%, ${(1 - toastIn) * 14 - 22}px)`,
            height: 44,
            padding: '0 22px',
            borderRadius: 22,
            background: INDIGO,
            color: PAPER,
            display: 'flex',
            alignItems: 'center',
            font: `400 16px ${SANS}`,
            opacity: toast,
            boxShadow: '0 10px 30px -10px rgba(43,38,132,0.5)',
            whiteSpace: 'nowrap',
          }}
        >
          {rows[0].id} marked as paid
        </div>
      ) : null}
    </div>
  );
}

/** World position of the Kestrel Labs "Mark as paid" button's centre. */
export function buttonAt(S) {
  const { app } = S.L;
  return [app.x + app.button.right - app.button.w / 2, app.y + app.rows.y + app.rows.h / 2];
}

export { INDIGO_TINT };
