// Gathers every line of code and trace text the film shows, from files already in the repo, and
// stops if one is missing or has changed. Writes src/story.json and copies the fonts into public/.
// Nothing that looks like code or tool output is typed into the scenes; it all comes through here.
//
// Sources:
//   examples/invoices/server/services/ledger.ts   the code (with the demo bug planted = fix line removed)
//   examples/invoices/server/data.ts              the dashboard's clients, ids, amounts, dates
//   real/1-run_action-kestrel.txt                 the trace of the click on Kestrel Labs, bug planted
//   real/2-compare-kestrel.txt                    the click again after the fix ("now runs 16-27")
//   real/capture-kestrel.json                     the cards before and after, and the Paid date
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const pub = join(here, 'public');
const read = (f) => readFileSync(f, 'utf8').replace(/\r/g, '');

function line(arr, re, where) {
  const hit = arr.find((l) => re.test(l));
  if (hit === undefined) throw new Error(`${where} has no line matching ${re}`);
  return hit;
}

function money(cents) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}
function shortDate(iso) {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}
const initials = (name) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** The seed invoices, parsed from data.ts (the app's own made-up clients). */
function invoices() {
  const src = read(join(repo, 'examples/invoices/server/data.ts'));
  const out = [];
  for (const m of src.matchAll(
    /\{\s*id: '([^']+)',\s*client: '([^']+)',\s*contact: '([^']+)',\s*issued: '([^']+)',\s*due: '([^']+)',\s*amountCents: ([\d_]+),\s*status: '([^']+)',(?:\s*paidAt: '([^']+)',)?/g,
  )) {
    const [, id, client, contact, , due, amount, status, paidAt] = m;
    const cents = Number(amount.replace(/_/g, ''));
    out.push({
      id,
      client,
      contact,
      initials: initials(client),
      due: shortDate(due),
      cents,
      amount: money(cents),
      status,
      paid: paidAt ? `Paid ${shortDate(paidAt)}` : null,
    });
  }
  if (out.length !== 7 || out[0].client !== 'Kestrel Labs' || out[0].id !== 'INV-2041')
    throw new Error('data.ts: the seed invoices changed');
  return out;
}

/** The three cards as getSummary computes them on the seed data. */
function summary(list) {
  const s = { outstanding: 0, overdue: 0, paid: 0, open: 0 };
  for (const inv of list) {
    if (inv.status === 'paid') s.paid += inv.cents;
    else if (inv.status === 'open' || inv.status === 'overdue') {
      s.outstanding += inv.cents;
      s.open += 1;
      if (inv.status === 'overdue') s.overdue += inv.cents;
    }
  }
  return {
    outstanding: money(s.outstanding),
    overdue: money(s.overdue),
    paid: money(s.paid),
    openHint: `${s.open} open invoices`,
    // Kestrel Labs (overdue) paid: what getSummary returns once the cache is cleared
    afterKestrel: {
      outstanding: money(s.outstanding - list[0].cents),
      overdue: money(s.overdue - list[0].cents),
      paid: money(s.paid + list[0].cents),
      openHint: `${s.open - 1} open invoices`,
    },
  };
}

function code() {
  const FIX_LINE = '  summaryCache = null; // the totals changed';
  const fixed = read(join(repo, 'examples/invoices/server/services/ledger.ts')).split('\n');
  const at = fixed.indexOf(FIX_LINE);
  if (at !== 44) throw new Error('ledger.ts: the fix line is no longer line 45');
  // the file as the first trace ran it: the demo plants the bug by leaving the fix line out
  const buggy = fixed.filter((_, i) => i !== at);
  if (!buggy[13].startsWith('export function getSummary') || buggy[27] !== '}')
    throw new Error('ledger.ts: getSummary is no longer lines 14-28');
  if (!buggy[37].startsWith('export function markPaid') || buggy[45] !== '}')
    throw new Error('ledger.ts: markPaid (bug planted) is no longer lines 38-46');
  // lines 14-47 of the buggy file, numbered as the buggy file numbers them
  return {
    lines: buggy.slice(13, 46).map((l, i) => ({ n: 14 + i, l })),
    fix: FIX_LINE,
    fixAt: 45,
  };
}

// The real Kestrel Labs runs (real/, recorded by brand/promo/v6-b/capture-kestrel.mjs; README.txt
// there says how). V6_REAL can point at another copy of the same files.
const realDir = process.env.V6_REAL ?? join(here, 'real');
const realFile = (f) => join(realDir, f);

function traces() {
  const m1 = read(realFile('1-run_action-kestrel.txt')).split('\n');
  const node = m1.slice(m1.findIndex((l) => /^POST \/api\/invoices\/INV-2041\/pay /.test(l)));
  const one = {
    action: line(
      m1,
      /^action: click button "Mark as paid" within "Kestrel Labs"/,
      '1-run_action-kestrel.txt',
    ),
    getSummary: line(node, /^ {4}getSummary 14-28 \S+1 not run: 16-27$/, '1-run_action-kestrel.txt').trim(),
    markPaid: line(node, /^ {4}markPaid 38-46 \S+1$/, '1-run_action-kestrel.txt').trim(),
  };
  const m2 = read(realFile('2-compare-kestrel.txt')).split('\n');
  line(m2, /^action: click button "Mark as paid" within "Kestrel Labs"/, '2-compare-kestrel.txt');
  const diff = m2.slice(m2.findLastIndex((l) => /^Trace t_[a-z0-9]{12} \(button: Mark as paid\) /.test(l)));
  const two = {
    nowRuns: line(
      diff,
      /^ {2}server\/services\/ledger\.ts getSummary: now runs 16-27$/,
      '2-compare-kestrel.txt',
    ).trim(),
    getSummary: line(m2, /^ {4}getSummary 14-28 \S+1$/, '2-compare-kestrel.txt').trim(),
    markPaid: line(m2, /^ {4}markPaid 38-47 \S+1$/, '2-compare-kestrel.txt').trim(),
  };
  return { one, two };
}

/**
 * The page in the real runs: the cards before and after the fix and the Paid date, from
 * capture-kestrel.json. The film's seed-data sums must agree with it, or the build stops.
 */
function capture(sum) {
  const meta = JSON.parse(read(realFile('capture-kestrel.json')));
  if (!meta.ok || !meta.ledgerRestored) throw new Error('capture-kestrel.json: the capture did not finish');
  const { start, bug, after } = meta;
  const want = [
    [start.outstanding, sum.outstanding],
    [start.overdue, sum.overdue],
    [start.paid, sum.paid],
    [start.open, sum.openHint],
    [bug.outstanding, sum.outstanding],
    [after.outstanding, sum.afterKestrel.outstanding],
    [after.overdue, sum.afterKestrel.overdue],
    [after.paid, sum.afterKestrel.paid],
    [after.open, sum.afterKestrel.openHint],
    [bug.kestrel, after.paidOn],
  ];
  for (const [a, b] of want)
    if (a !== b) throw new Error(`capture-kestrel.json says ${a}, the film says ${b}`);
  return {
    paidOn: after.paidOn,
    after: {
      text: after.outstanding,
      overdue: after.overdue,
      paid: after.paid,
      openHint: after.open,
      todo: false,
      from: `real/capture-kestrel.json (${meta.date})`,
    },
  };
}

function lockup() {
  const svg = (f) => read(join(repo, 'brand/logo/svg', f));
  const s = svg('lightpath-lockup-horizontal-colour.svg');
  const vb = /viewBox="([^"]+)"/.exec(s)[1].split(/\s+/).map(Number);
  const inner = s
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<title>[\s\S]*?<\/title>/, '');
  return { w: vb[2], h: vb[3], svg: inner };
}

function install() {
  const readme = read(join(repo, 'README.md'));
  const cmd = /^npx @lightpath-dev\/cli init --agent claude-code(?=\s)/m.exec(readme)?.[0];
  if (!cmd) throw new Error('README.md: the install line changed');
  return cmd;
}

export function prepare() {
  mkdirSync(join(pub, 'fonts'), { recursive: true });
  for (const f of [
    'ibm-plex-sans-latin-400-normal.woff2',
    'ibm-plex-sans-latin-600-normal.woff2',
    'ibm-plex-mono-latin-400-normal.woff2',
    'ibm-plex-mono-latin-600-normal.woff2',
  ])
    copyFileSync(join(repo, 'site/src/fonts', f), join(pub, 'fonts', f));
  const list = invoices();
  const sum = summary(list);
  const real = capture(sum);
  const story = {
    invoices: list,
    summary: sum,
    code: code(),
    trace: traces(),
    paidToday: real.paidOn,
    after: real.after,
    lockup: lockup(),
    install: install(),
    repo: 'github.com/Unknown-333/Lightpath',
  };
  writeFileSync(join(here, 'src/story.json'), `${JSON.stringify(story, null, 2)}\n`);
  return story;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = prepare();
  console.log(
    `story.json: ${s.invoices.length} invoices, ${s.code.lines.length} ledger lines, after-fix ${s.after.text} (${s.after.from})`,
  );
  console.log(s.trace.one.getSummary, '|', s.trace.two.nowRuns);
}
