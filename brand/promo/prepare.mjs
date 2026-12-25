// Gathers everything the film shows from files already in the repo, and stops if one is missing
// or has changed: the real runs on examples/invoices
// (brand/promo/real, made by capture.mjs), examples/invoices' own code, and the brand's logo and
// fonts. Writes src/story.json and copies the images and fonts into public/. Nothing that looks
// like tool output is typed into the scenes; it all comes through here.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const pub = join(here, 'public');

/** The one line of `arr` that matches `re`; stops the build if there is none. */
export function line(arr, re, where) {
  const hit = arr.find((l) => re.test(l));
  if (hit === undefined) throw new Error(`${where} has no line matching ${re}`);
  return hit;
}

function invoices() {
  const real = (f) => join(here, 'real', f);
  const read = (f) => readFileSync(real(f), 'utf8').replace(/\r/g, '').split('\n');
  const meta = JSON.parse(readFileSync(real('capture.json'), 'utf8'));
  if (!meta.ok || !meta.ledgerRestored)
    throw new Error('brand/promo/real/capture.json: the capture did not finish');
  const m1 = read('1-run_action.txt');
  const b1 = m1.slice(m1.findIndex((l) => /^POST \/api\/invoices\/INV-2041\/pay /.test(l)));
  const one = {
    header: line(m1, /^Trace t_[a-z0-9]{12}: button: Mark as paid$/, '1-run_action.txt'),
    request: b1[0],
    file: line(b1, /^ {2}server\/services\/ledger\.ts$/, '1-run_action.txt'),
    getSummary: line(b1, /^ {4}getSummary 14-28 ×1 not run: 16-27$/, '1-run_action.txt'),
    markPaid: line(b1, /^ {4}markPaid \d+-\d+ ×1$/, '1-run_action.txt'),
  };
  const m2 = read('2-compare.txt');
  const diff = m2.slice(
    m2.findLastIndex((l) => /^Trace t_[a-z0-9]{12} \(button: Mark as paid\) → t_/.test(l)),
  );
  const two = {
    nowRuns: line(diff, /^ {2}server\/services\/ledger\.ts getSummary: now runs 16-27$/, '2-compare.txt'),
  };
  const m3 = read('3-lightpath.txt');
  const b3 = m3.slice(m3.findIndex((l) => /^POST \/api\/invoices\/INV-2043\/pay /.test(l)));
  const three = {
    header: line(m3, /^Trace t_[a-z0-9]{12}: button: Mark as paid$/, '3-lightpath.txt'),
    request: b3[0],
    file: line(b3, /^ {2}server\/services\/ledger\.ts$/, '3-lightpath.txt'),
    getSummary: line(b3, /^ {4}getSummary 14-28 ×1$/, '3-lightpath.txt'),
    markPaid: line(b3, /^ {4}markPaid \d+-\d+ ×1$/, '3-lightpath.txt'),
  };
  // the montage: follow (D-164), lightpath login (D-163), lightpath open (D-165)
  const m4 = read('4-follow.txt');
  const follow = {
    line: line(m4, /^follow: \d+ requests to paths containing "\/api\/exports\/" joined/, '4-follow.txt'),
    polls: m4
      .filter((l) => /^request: GET \/api\/exports\/[\w-]+\/progress .*follow-up\)$/.test(l))
      .slice(0, 3),
    start: line(m4, /^request: POST \/api\/exports /, '4-follow.txt'),
  };
  if (follow.polls.length < 2) throw new Error('4-follow.txt: fewer than 2 follow-up polls');
  const help = read('5-help.txt');
  const login = line(help, /^\s+login \[url\]\s+Open the browser/, '5-help.txt')
    .trim()
    .replace(/\s{2,}/, '  ');
  if (!meta.openPage) throw new Error('capture.json: no lightpath open page');
  copyFileSync(real(meta.openPage.file), join(pub, `real/${meta.openPage.file}`));
  const pw = read('3-playwright-click.txt');
  line(pw, /getByRole\('row', \{ name: 'Mira Health/, '3-playwright-click.txt');

  // getSummary as the first trace ran it: examples/invoices with the demo bug planted.
  const FIX_LINE = '  summaryCache = null; // the totals changed\n';
  const ledger = readFileSync(join(repo, 'examples/invoices/server/services/ledger.ts'), 'utf8').replace(
    /\r/g,
    '',
  );
  if (!ledger.includes(FIX_LINE)) throw new Error('ledger.ts: the fix line moved');
  const code = ledger.replace(FIX_LINE, '').split('\n');
  if (!code[13].startsWith('export function getSummary') || code[27] !== '}')
    throw new Error('ledger.ts: getSummary is no longer lines 14-28');
  // markPaid as it is in the repo (the fixed file): the trace after the fix says 38-47
  const fixed = ledger.split('\n');
  const mp = fixed.findIndex((l) => l.startsWith('export function markPaid'));
  const mpEnd = fixed.findIndex((l, i) => i > mp && l === '}');
  if (mp + 1 !== 38 || mpEnd + 1 !== 47) throw new Error('ledger.ts: markPaid is no longer lines 38-47');
  const markPaid = fixed
    .slice(mp, mpEnd + 1)
    .map((l, i) => ({ n: mp + 1 + i, l, fix: `${l}\n` === FIX_LINE }));
  const shots = meta.screenshots;
  if (shots['0-start'].text !== shots['1-bug'].text)
    throw new Error('capture: Outstanding moved with the bug');
  if (shots['2-fixed'].text === shots['1-bug'].text)
    throw new Error('capture: Outstanding did not move after the fix');
  mkdirSync(join(pub, 'real'), { recursive: true });
  const KEYS = ['0-start', '1-bug', '2-fixed', '3-before', '3-playwright'];
  for (const k of KEYS) copyFileSync(real(shots[k].file), join(pub, `real/${shots[k].file}`));
  return {
    one,
    two,
    three,
    call1: ['run_action', '  target: button "Mark as paid"', '  within: "Kestrel Labs"'],
    call2: [
      'run_action',
      '  target: button "Mark as paid"',
      '  within: "Oakline Coffee"',
      '  compareTo: "last"',
    ],
    pwCall: ['browser_click', '  element: "Mark as paid button', '    in the Mira Health row"'],
    code: code.slice(13, 28).map((l, i) => ({ n: i + 14, l })),
    markPaidCode: markPaid,
    follow,
    login,
    openPage: `real/${meta.openPage.file}`,
    // the source files the first trace names, in its order: what an agent would open one by one
    files: [...new Set(m1.filter((l) => /^ {2}(src|server)\/\S+$/.test(l)).map((l) => l.trim()))],
    kestrel: { button: shots['0-start'].at.kestrelButton, row: shots['0-start'].at.kestrelRow },
    fixLine: FIX_LINE.trim(),
    outstanding: {
      bug: shots['1-bug'].text,
      fixed: shots['2-fixed'].text,
      box: shots['1-bug'].at.outstanding,
    },
    mira: shots['3-before'].at.miraButton,
    shots: Object.fromEntries(KEYS.map((k) => [k, `real/${shots[k].file}`])),
  };
}

export function lockup() {
  const svg = (f) => readFileSync(join(repo, 'brand/logo/svg', f), 'utf8');
  const inner = (s) =>
    s
      .replace(/^[\s\S]*?<svg[^>]*>/, '')
      .replace(/<\/svg>\s*$/, '')
      .replace(/<title>[\s\S]*?<\/title>/, '');
  const dark = svg('lightpath-lockup-horizontal-reversed.svg');
  const vb = /viewBox="([^"]+)"/.exec(dark)[1].split(/\s+/).map(Number);
  return {
    w: vb[2],
    h: vb[3],
    dark: inner(dark),
    light: inner(svg('lightpath-lockup-horizontal-colour.svg')),
  };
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
  const story = { invoices: invoices(), lockup: lockup() };
  writeFileSync(join(here, 'src/story.json'), `${JSON.stringify(story, null, 2)}\n`);
  return story;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = prepare();
  console.log(`story.json: ${s.invoices.files.length} files, ${s.invoices.code.length} ledger lines`);
}
