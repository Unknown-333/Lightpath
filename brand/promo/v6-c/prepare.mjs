// Gathers every line of code and trace text the film shows, from files already in the repo, and
// stops if one is missing or has changed. Writes src/story.json and copies the fonts into public/.
// Nothing that looks like code or tool output is typed into the scenes; it all comes through here.
//
// Sources:
//   examples/invoices/server/services/ledger.ts   the code (with the demo bug planted = fix line removed)
//   examples/invoices/server/data.ts              the dashboard's clients, ids, amounts, dates
//   brand/promo/real/1-run_action.txt             the trace of the click on Kestrel Labs
//   brand/promo/real/2-compare.txt                the compare after the fix ("now runs 16-27")
//   $V6_REAL/ (optional)                          the re-capture of the compare on Kestrel Labs
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

function traces() {
  const m1 = read(join(repo, 'brand/promo/real/1-run_action.txt')).split('\n');
  const node = m1.slice(m1.findIndex((l) => /^POST \/api\/invoices\/INV-2041\/pay /.test(l)));
  const one = {
    action: line(m1, /^action: click button "Mark as paid" within "Kestrel Labs"/, '1-run_action.txt'),
    request: line(m1, /^request: POST \/api\/invoices\/INV-2041\/pay /, '1-run_action.txt').replace(
      /^request: /,
      '',
    ),
    getSummary: line(node, /^ {4}getSummary 14-28 \S+1 not run: 16-27$/, '1-run_action.txt').trim(),
    markPaid: line(node, /^ {4}markPaid 38-46 \S+1$/, '1-run_action.txt').trim(),
  };
  // The compare after the fix. The lead's re-capture on Kestrel Labs (V6_REAL) wins when it exists.
  const v6 = process.env.V6_REAL;
  const cmpFile =
    v6 && existsSync(join(v6, '2-compare.txt'))
      ? join(v6, '2-compare.txt')
      : join(repo, 'brand/promo/real/2-compare.txt');
  const m2 = read(cmpFile).split('\n');
  const diff = m2.slice(m2.findLastIndex((l) => /^Trace t_[a-z0-9]{12} \(button: Mark as paid\) /.test(l)));
  const two = {
    from: cmpFile.startsWith(repo)
      ? cmpFile.slice(repo.length + 1).replace(/\\/g, '/')
      : 'V6_REAL/2-compare.txt',
    nowRuns: line(
      diff,
      /^ {2}server\/services\/ledger\.ts getSummary: now runs 16-27$/,
      '2-compare.txt',
    ).trim(),
    getSummary: line(m2, /^ {4}getSummary 14-28 \S+1$/, '2-compare.txt').trim(),
  };
  return { one, two };
}

/**
 * The cards after the fix, on Kestrel Labs: Outstanding from the re-capture when it exists, and a
 * marked placeholder until then. The other cards follow from the same seed data.
 */
function afterFix(after) {
  const v6 = process.env.V6_REAL;
  const f = v6 && join(v6, 'capture.json');
  if (f && existsSync(f)) {
    const meta = JSON.parse(read(f));
    const text = meta?.screenshots?.['2-fixed']?.text;
    if (typeof text === 'string' && /^\$[\d,]+\.\d\d$/.test(text)) {
      if (text !== after.outstanding)
        throw new Error(
          `V6_REAL capture says ${text}, the seed data says ${after.outstanding}: check the capture`,
        );
      return { ...after, text, todo: false, from: 'V6_REAL/capture.json' };
    }
  }
  // TODO(v6): replace with the real Kestrel re-capture the lead names (v6/real/). Until then this is
  // getSummary's own sum on the seed data with Kestrel Labs paid, marked as a placeholder.
  return { ...after, text: after.outstanding, todo: true, from: 'placeholder (TODO: v6/real re-capture)' };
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
  const story = {
    invoices: list,
    summary: sum,
    paidToday: 'Paid Dec 24', // the capture date of 1-run_action.txt (capture.json: 2026-12-24)
    toast: `${list[0].id} marked as paid`, // App.tsx's toast text
    code: code(),
    trace: traces(),
    after: afterFix(sum.afterKestrel),
    lockup: lockup(),
    install: install(),
    repo: 'github.com/Unknown-333/Lightpath',
  };
  const meta = JSON.parse(read(join(repo, 'brand/promo/real/capture.json')));
  if (!meta.date.startsWith('2026-12-24'))
    throw new Error('capture.json: the capture date changed; fix paidToday');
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
