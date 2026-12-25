// Gathers everything the v6-B film ("Follow the light") shows, from files already in the repo, and
// stops if a line it needs is missing or has changed. Writes src/story.json and copies the fonts
// into public/. Nothing that looks like code, tool output or the app's content is typed into the
// scenes: the code is examples/invoices/server/services/ledger.ts, the trace lines come from the
// real runs in brand/promo/real/ (made by brand/promo/capture.mjs), the app's rows from
// examples/invoices/server/data.ts.
//
// The after-fix numbers come from a re-capture of the compare run on Kestrel Labs
// (capture-kestrel.mjs). Until that file exists, story.after.todo is true and the film marks the
// frame "TODO" so a placeholder can never ship.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const pub = join(here, 'public');
const realDir = join(repo, 'brand', 'promo', 'real');
// the Kestrel Labs re-capture (capture-kestrel.mjs), copied into the repo from its --out folder
const KESTREL = process.env.V6_REAL ?? join(here, 'real');

const read = (f) => readFileSync(f, 'utf8').replace(/\r/g, '');
function line(arr, re, where) {
  const hit = arr.find((l) => re.test(l));
  if (hit === undefined) throw new Error(`${where} has no line matching ${re}`);
  return hit;
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const money = (cents) => usd.format(cents / 100);
const shortDate = (iso) => day.format(new Date(`${iso}T00:00:00Z`));
const initials = (name) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** The summary getSummary computes for a list of invoices (the same loop as ledger.ts). */
function summarize(list) {
  const s = { outstandingCents: 0, overdueCents: 0, paidCents: 0, openCount: 0 };
  for (const inv of list) {
    if (inv.status === 'paid') s.paidCents += inv.amountCents;
    else if (inv.status === 'open' || inv.status === 'overdue') {
      s.outstandingCents += inv.amountCents;
      s.openCount += 1;
      if (inv.status === 'overdue') s.overdueCents += inv.amountCents;
    }
  }
  return {
    outstanding: money(s.outstandingCents),
    overdue: money(s.overdueCents),
    paid: money(s.paidCents),
    open: `${s.openCount} open ${s.openCount === 1 ? 'invoice' : 'invoices'}`,
  };
}

export async function prepare() {
  // 1. The first run: the demo bug planted, "Mark as paid" in the Kestrel Labs row. The Kestrel
  // re-capture's own first run when present (so both runs are from one session), else the v4 run.
  const k1 = join(KESTREL, '1-run_action-kestrel.txt');
  const m1 = read(existsSync(k1) ? k1 : join(realDir, '1-run_action.txt')).split('\n');
  const meta = JSON.parse(read(join(realDir, 'capture.json')));
  if (!meta.ok || !meta.ledgerRestored)
    throw new Error('brand/promo/real/capture.json: the capture did not finish');
  line(m1, /^action: click button "Mark as paid" within "Kestrel Labs"/, '1-run_action.txt');
  const b1 = m1.slice(m1.findIndex((l) => /^POST \/api\/invoices\/INV-2041\/pay /.test(l)));
  const request = line(m1, /^request: POST \/api\/invoices\/INV-2041\/pay → 200/, '1-run_action.txt')
    .replace(/^request: /, '')
    .replace(/ \(.*\)$/, ''); // "POST /api/invoices/INV-2041/pay → 200"
  const getSummary = line(b1, /^ {4}getSummary 14-28 ×1 not run: 16-27$/, '1-run_action.txt').trim();
  const bugText = meta.screenshots['1-bug'].text;
  if (meta.screenshots['0-start'].text !== bugText)
    throw new Error('capture: Outstanding moved with the bug');

  // 2. The fixed run. Kestrel Labs re-capture when present, else the Oakline run (TODO).
  const kFile = join(KESTREL, '2-compare-kestrel.txt');
  const kMeta = join(KESTREL, 'capture-kestrel.json');
  let after;
  if (existsSync(kFile) && existsSync(kMeta)) {
    const m2 = read(kFile).split('\n');
    const km = JSON.parse(read(kMeta));
    if (!km.ok || !km.ledgerRestored) throw new Error(`${kMeta}: the capture did not finish`);
    line(m2, /^action: click button "Mark as paid" within "Kestrel Labs"/, '2-compare-kestrel.txt');
    const nowRuns = line(
      m2,
      /^ {2}server\/services\/ledger\.ts getSummary: now runs 16-27$/,
      '2-compare-kestrel.txt',
    );
    if (km.bug.outstanding !== bugText)
      throw new Error(`${kMeta}: Outstanding with the bug is ${km.bug.outstanding}`);
    after = {
      todo: false,
      nowRuns: nowRuns.trim().replace(/^server\/services\/ledger\.ts /, ''),
      ...km.after,
      bugPaidOn: km.bug.kestrel,
    };
  } else {
    const m2 = read(join(realDir, '2-compare.txt')).split('\n');
    const nowRuns = line(
      m2,
      /^ {2}server\/services\/ledger\.ts getSummary: now runs 16-27$/,
      '2-compare.txt',
    );
    after = { todo: true, nowRuns: nowRuns.trim().replace(/^server\/services\/ledger\.ts /, '') };
  }

  // 3. The code: ledger.ts with the demo bug planted (the file the first trace ran), and as it is
  // in the repo (the fix at line 45).
  const FIX_LINE = '  summaryCache = null; // the totals changed\n';
  const ledger = read(join(repo, 'examples/invoices/server/services/ledger.ts'));
  if (!ledger.includes(FIX_LINE)) throw new Error('ledger.ts: the fix line moved');
  const bug = ledger.replace(FIX_LINE, '').split('\n');
  const fixed = ledger.split('\n');
  if (!bug[13].startsWith('export function getSummary') || bug[27] !== '}')
    throw new Error('ledger.ts: getSummary is no longer lines 14-28');
  if (!fixed[37].startsWith('export function markPaid') || fixed[46] !== '}' || `${fixed[44]}\n` !== FIX_LINE)
    throw new Error('ledger.ts: markPaid is no longer lines 38-47 with the fix at 45');
  const markPaidLine = line(b1, /^ {4}markPaid 38-46 ×1$/, '1-run_action.txt').trim();

  // 4. The app's rows, from examples/invoices' own data (Node strips the types).
  const data = await import(pathToFileURL(join(repo, 'examples/invoices/server/data.ts')).href);
  const rows = data.invoices.slice(0, 4).map((inv) => ({
    id: inv.id,
    client: inv.client,
    contact: inv.contact,
    initials: initials(inv.client),
    due: shortDate(inv.due),
    amount: money(inv.amountCents),
    status: inv.status,
    paid: inv.paidAt ? `Paid ${shortDate(inv.paidAt)}` : null,
  }));
  if (rows[0].client !== 'Kestrel Labs' || rows[0].id !== 'INV-2041')
    throw new Error('data.ts: Kestrel Labs is not first');
  const start = summarize(data.invoices);
  if (start.outstanding !== bugText)
    throw new Error(`data.ts sums to ${start.outstanding}, the capture shows ${bugText}`);
  // the day the capture marked INV-2041 paid, as the page showed it
  const paidOn = after.bugPaidOn ?? `Paid ${shortDate(meta.date.slice(0, 10))}`;
  if (after.todo) {
    // shortcut: a placeholder computed from data.ts until capture-kestrel.mjs has run; the film
    // draws a TODO mark on every frame while this is true.
    const list = data.invoices.map((inv) => (inv.id === 'INV-2041' ? { ...inv, status: 'paid' } : inv));
    after = { ...after, ...summarize(list), paidOn };
  }

  mkdirSync(join(pub, 'fonts'), { recursive: true });
  for (const f of [
    'ibm-plex-sans-latin-400-normal.woff2',
    'ibm-plex-sans-latin-600-normal.woff2',
    'ibm-plex-mono-latin-400-normal.woff2',
    'ibm-plex-mono-latin-600-normal.woff2',
  ])
    copyFileSync(join(repo, 'site/src/fonts', f), join(pub, 'fonts', f));

  const svg = (f) => read(join(repo, 'brand/logo/svg', f));
  const lockup = svg('lightpath-lockup-horizontal-colour.svg');
  const story = {
    request,
    getSummary,
    markPaidLine,
    after,
    page: 'localhost:5174',
    before: { ...start, paidOn },
    rows,
    code: {
      getSummary: bug.slice(13, 28).map((l, i) => ({ n: 14 + i, l })),
      markPaidBug: bug.slice(37, 46).map((l, i) => ({ n: 38 + i, l })),
      markPaidFixed: fixed.slice(37, 47).map((l, i) => ({ n: 38 + i, l })),
      fixLine: FIX_LINE.replace(/\n$/, ''),
    },
    install: 'npx @lightpath-dev/cli init --agent claude-code',
    repoUrl: 'github.com/Unknown-333/Lightpath',
    lockup: {
      viewBox: /viewBox="([^"]+)"/.exec(lockup)[1],
      paths: [...lockup.matchAll(/<path fill="(#[0-9a-f]{6})" d="([^"]+)"\/>/g)].map((m) => ({
        fill: m[1],
        d: m[2],
      })),
    },
  };
  const readme = read(join(repo, 'README.md'));
  if (!readme.includes(story.install)) throw new Error('README.md no longer has the install command');
  if (story.lockup.paths.length !== 2) throw new Error('the lockup SVG changed shape');
  writeFileSync(join(here, 'src/story.json'), `${JSON.stringify(story, null, 2)}\n`);
  return story;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await prepare();
  console.log(
    JSON.stringify(
      { request: s.request, getSummary: s.getSummary, after: s.after, before: s.before },
      null,
      2,
    ),
  );
}
