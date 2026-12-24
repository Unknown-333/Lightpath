// Gathers everything the film shows from files already in the repo, and stops if one is missing
// or has changed: the real tududi run (docs/media/tududi-run, D-138), the real invoices runs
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
function line(arr, re, where) {
  const hit = arr.find((l) => re.test(l));
  if (hit === undefined) throw new Error(`${where} has no line matching ${re}`);
  return hit;
}

function tududi() {
  const dir = join(repo, 'docs/media/tududi-run');
  const run = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
  if (run.app?.name !== 'tududi' || run.app.license !== 'MIT')
    throw new Error('tududi-run: not the MIT tududi run');
  // The run_action answer that holds the trace (the agent's second run_action call).
  let trace;
  let call;
  for (const l of readFileSync(join(dir, 'transcript.jsonl'), 'utf8').split('\n')) {
    if (!l.trim()) continue;
    const u = JSON.parse(l).data?.update;
    if (u?.rawInput?.arguments?.target && !call && /link "Plan your day"/.test(u.rawInput.arguments.target)) {
      call = u.rawInput.arguments;
    }
    const content = Array.isArray(u?.content) ? u.content : [];
    const text = content.map((c) => c?.content?.text ?? c?.text ?? '').join('\n');
    if (!trace && /orderCandidates 98-113/.test(text)) trace = text.replace(/\r/g, '').split('\n');
  }
  if (!trace || !call)
    throw new Error('tududi-run/transcript.jsonl: no run_action trace for link "Plan your day"');
  const W = 'tududi-run trace';
  const block = trace.slice(trace.findIndex((l) => /^GET \/api\/daily-plan\/candidates .*\[node/.test(l)));
  const t = {
    call: ['run_action', `  target: ${call.target}`],
    header: line(trace, /^Trace t_[a-z0-9]{12}: /, W),
    request: line(trace, /^request: GET \/api\/daily-plan\/candidates → 200/, W),
    server: block[0],
    file: line(block, /^ {2}backend\/modules\/daily-plan\/ranking\.js$/, W),
    priorityRank: line(block, /^ {4}priorityRank \d+-\d+ ×\d+/, W),
    timeOf: line(block, /^ {4}timeOf \d+-\d+ ×\d+/, W),
    orderCandidates: line(block, /^ {4}orderCandidates 98-113 ×1$/, W),
  };
  // The source files the trace names: what an agent would otherwise open one by one.
  const files = [
    ...new Set(trace.filter((l) => /^ {2}(backend|frontend)\/\S+$/.test(l)).map((l) => l.trim())),
  ];
  // Mixed server / browser, short names (the last two parts of the path).
  const server = files.filter((f) => f.startsWith('backend/'));
  const browser = files.filter((f) => f.startsWith('frontend/'));
  const mixed = [];
  for (let i = 0; i < Math.max(server.length, browser.length); i++) {
    if (browser[i]) mixed.push(browser[i]);
    if (server[i]) mixed.push(server[i]);
  }
  const short = mixed.map((f) => f.split('/').slice(-2).join('/'));

  // The agent's edit: the one removed and the one added line of agent-fix.diff.
  const diff = readFileSync(join(dir, 'agent-fix.diff'), 'utf8').replace(/\r/g, '').split('\n');
  const minus = diff.filter((l) => /^-(?!--)/.test(l)).map((l) => l.slice(1).trim());
  const plus = diff.filter((l) => /^\+(?!\+\+)/.test(l)).map((l) => l.slice(1).trim());
  if (minus.length !== 1 || plus.length !== 1 || !/priorityRank/.test(plus[0]))
    throw new Error('tududi-run/agent-fix.diff: not the one-line priority fix');

  // The list on the page: with the bug (as the screenshot frames/f0014.jpg shows it, top to
  // bottom) and after the fix (after.json, read from the page by record-tududi.mjs --after).
  // Priorities are the ones the run added (run.json tasks: 0 low, 1 medium, 2 high).
  const pri = Object.fromEntries(run.tasks.map(([name, p]) => [name, p]));
  const ROW_Y = [200, 250, 300, 351, 401]; // row title baselines in the 1280x800 screenshots
  const bugOrder = [
    'Water the office plants',
    'Call the dentist',
    'Book flights for the offsite',
    'Review pull requests',
    'Send Q4 report to finance',
  ];
  const after = JSON.parse(readFileSync(join(dir, 'after.json'), 'utf8'));
  const afterOrder = after.links ?? JSON.parse(readFileSync(join(dir, 'gif-text.json'), 'utf8')).after.links;
  for (const n of [...bugOrder, ...afterOrder])
    if (!(n in pri)) throw new Error(`tududi: task ${n} not in run.json`);
  if (pri[bugOrder.at(-1)] !== 2 || pri[afterOrder[0]] !== 2)
    throw new Error('tududi: the high-priority task moved');

  mkdirSync(join(pub, 'real'), { recursive: true });
  copyFileSync(join(dir, 'frames/f0000.jpg'), join(pub, 'real/tududi-today.jpg'));
  copyFileSync(join(dir, 'frames/f0014.jpg'), join(pub, 'real/tududi-plan.jpg'));
  copyFileSync(join(dir, 'after.jpg'), join(pub, 'real/tududi-after.jpg'));
  return {
    app: run.app,
    files: short,
    ...t,
    fix: { minus: minus[0], plus: plus[0] },
    // "Plan your day" in frames/f0000.jpg (1280x800), measured on the frame
    button: { x: 536, y: 512, w: 142, h: 44 },
    rows: {
      plan: bugOrder.map((name, i) => ({ name, y: ROW_Y[i], priority: pri[name] })),
      after: afterOrder.map((name, i) => ({ name, y: ROW_Y[i], priority: pri[name] })),
    },
    shots: { today: 'real/tududi-today.jpg', plan: 'real/tududi-plan.jpg', after: 'real/tududi-after.jpg' },
  };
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

function lockup() {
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
  const story = { tududi: tududi(), invoices: invoices(), lockup: lockup() };
  writeFileSync(join(here, 'src/story.json'), `${JSON.stringify(story, null, 2)}\n`);
  return story;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = prepare();
  console.log(`story.json: ${s.tududi.files.length} tududi files, ${s.invoices.code.length} ledger lines`);
}
