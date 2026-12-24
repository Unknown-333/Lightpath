import type { ActionError } from '@lightpath-dev/protocol';
import type { Locator, Page } from 'playwright-core';

/** ARIA roles a `<role> "<name>"` target may name (WAI-ARIA 1.2 widget, structure and landmark roles). */
export const ARIA_ROLES = new Set([
  'alert',
  'alertdialog',
  'application',
  'article',
  'banner',
  'blockquote',
  'button',
  'caption',
  'cell',
  'checkbox',
  'code',
  'columnheader',
  'combobox',
  'complementary',
  'contentinfo',
  'definition',
  'deletion',
  'dialog',
  'directory',
  'document',
  'emphasis',
  'feed',
  'figure',
  'form',
  'generic',
  'grid',
  'gridcell',
  'group',
  'heading',
  'img',
  'insertion',
  'link',
  'list',
  'listbox',
  'listitem',
  'log',
  'main',
  'marquee',
  'math',
  'menu',
  'menubar',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'meter',
  'navigation',
  'none',
  'note',
  'option',
  'paragraph',
  'presentation',
  'progressbar',
  'radio',
  'radiogroup',
  'region',
  'row',
  'rowgroup',
  'rowheader',
  'scrollbar',
  'search',
  'searchbox',
  'separator',
  'slider',
  'spinbutton',
  'status',
  'strong',
  'subscript',
  'superscript',
  'switch',
  'tab',
  'table',
  'tablist',
  'tabpanel',
  'term',
  'textbox',
  'time',
  'timer',
  'toolbar',
  'tooltip',
  'tree',
  'treegrid',
  'treeitem',
]);

export type ParsedTarget =
  | { kind: 'css'; selector: string }
  | { kind: 'role'; role: string; name: string }
  | { kind: 'text'; text: string };

/**
 * Reads a target in the forms of design section 4.1, tried in this order: `css=<selector>`,
 * `<role> "<name>"` with an ARIA role, and anything else as visible text.
 */
export function parseTarget(target: string): ParsedTarget {
  const trimmed = target.trim();
  if (trimmed.startsWith('css=')) return { kind: 'css', selector: trimmed.slice('css='.length).trim() };
  const m = /^([a-z]+)\s+"(.+)"$/s.exec(trimmed);
  if (m?.[1] && m[2] !== undefined && ARIA_ROLES.has(m[1])) return { kind: 'role', role: m[1], name: m[2] };
  return { kind: 'text', text: trimmed };
}

/** `button "Checkout"` within "Coffee mug", for messages. */
export function describeTarget(target: string, within?: string): string {
  return within ? `${target} within "${within}"` : target;
}

/** Turns a Playwright actionability failure into the reason the agent sees, or undefined. */
export function actionabilityProblem(message: string): string | undefined {
  if (/intercepts pointer events/i.test(message)) return 'covered by another element';
  if (/not visible|hidden/i.test(message)) return 'hidden';
  if (/not enabled|disabled/i.test(message)) return 'disabled';
  if (/not editable|readonly/i.test(message)) return 'not editable';
  if (/not stable/i.test(message)) return 'still moving';
  if (/outside of the viewport/i.test(message)) return 'outside the page';
  return undefined;
}

const MAX_CANDIDATES = 10;

export type Resolved = { ok: true; locator: Locator } | { ok: false; error: ActionError };

function locate(page: Page, parsed: ParsedTarget, exact = false): Locator {
  switch (parsed.kind) {
    case 'css':
      return page.locator(parsed.selector);
    case 'role':
      return page.getByRole(parsed.role as Parameters<Page['getByRole']>[0], {
        name: parsed.name,
        ...(exact ? { exact: true } : {}),
      });
    case 'text':
      return page.getByText(parsed.text, exact ? { exact: true } : {});
  }
}

/** Input types that take no typing: a sign-in form's fields and a `fill` field skip them. */
const NOT_TYPED = [
  'hidden',
  'checkbox',
  'radio',
  'submit',
  'button',
  'image',
  'file',
  'reset',
  'range',
  'color',
];
/** What `fill` can fill (D-169). `getByLabel` also finds aria-labelled buttons, so it is kept to these. */
const FILLABLE = [
  `input${NOT_TYPED.map((t) => `:not([type="${t}"])`).join('')}`,
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
].join(', ');

/** A `fill` field named in plain text, by its label or placeholder, visible fields only (D-169). */
function fieldLocator(page: Page, text: string, exact = false): Locator {
  // The exact form ignores case: agents write `password` for a field labelled "Password".
  const name = exact ? new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i') : text;
  return page
    .getByLabel(name)
    .or(page.getByPlaceholder(name))
    .and(page.locator(FILLABLE))
    .filter({ visible: true });
}

/** Counts a locator's matches, then keeps those in `within`; an invalid selector throws. */
async function matchIndexes(base: Locator, within?: string): Promise<number[]> {
  const count = await base.count();
  if (within !== undefined && count > 0) return keepWithin(base, within);
  return [...Array(count).keys()];
}

/**
 * Finds exactly one element for a target, or says why not (design section 4.1). Never picks the
 * first of several: `ambiguous` lists them so the caller can add `within` or a fuller name. A
 * `fill` target in plain text looks for a field by its label or placeholder first (D-169).
 */
export async function resolveTarget(
  page: Page,
  target: string,
  within?: string,
  use: 'click' | 'fill' = 'click',
): Promise<Resolved> {
  const parsed = parseTarget(target);
  let base = locate(page, parsed);
  let exact: Locator | undefined = parsed.kind === 'role' ? locate(page, parsed, true) : undefined;
  let indexes: number[];
  try {
    indexes = [];
    if (use === 'fill' && parsed.kind === 'text') {
      const field = fieldLocator(page, parsed.text);
      indexes = await matchIndexes(field, within);
      if (indexes.length > 0) {
        base = field;
        exact = fieldLocator(page, parsed.text, true);
      }
    }
    if (indexes.length === 0) indexes = await matchIndexes(base, within);
  } catch (err) {
    return {
      ok: false,
      error: { code: 'not_found', message: `${target} is not a valid target: ${firstLine(err)}` },
    };
  }
  if (indexes.length > 1 && exact) {
    // One exact name match wins over several partial ones ('Checkout' over 'Checkout as guest').
    const exactOnes: number[] = [];
    for (const i of indexes) if ((await base.nth(i).and(exact).count()) > 0) exactOnes.push(i);
    if (exactOnes.length === 1) indexes = exactOnes;
  }
  const [only] = indexes;
  if (indexes.length === 1 && only !== undefined) return { ok: true, locator: base.nth(only) };
  // D-139: a miss on a sign-in page says so; D-169: an ambiguous one too.
  const form = await signInForm(page).catch(() => undefined);
  const hint = form ? `\n${signInHint(form, page.url())}` : '';
  if (indexes.length === 0) {
    const css = parsed.kind === 'text' ? await cssHint(page, parsed.text) : '';
    return {
      ok: false,
      error: {
        code: 'not_found',
        message: `No element matches ${describeTarget(target, within)}.${css}${hint}`,
        count: 0,
        candidates: await closestCandidates(page, parsed),
      },
    };
  }
  const candidates: string[] = [];
  for (const i of indexes.slice(0, MAX_CANDIDATES)) candidates.push(await describeMatch(base.nth(i)));
  return {
    ok: false,
    error: {
      code: 'ambiguous',
      message: `${indexes.length} elements match ${describeTarget(target, within)}; nothing was clicked. Add "within" (text of the row or section) or a fuller name.${hint}`,
      count: indexes.length,
      candidates,
    },
  };
}

/**
 * ` Did you mean css=input[type=email]?` when a text target that matched nothing reads as a CSS
 * selector matching exactly one element (D-169). Never used by itself: the agent sends it again.
 */
async function cssHint(page: Page, text: string): Promise<string> {
  if (!/[[#.:>=]/.test(text)) return '';
  const n = await page
    .locator(`css=${text}`)
    .count()
    .catch(() => 0);
  return n === 1 ? ` Did you mean css=${text}?` : '';
}

/**
 * Keeps the matches inside the smallest elements whose text contains `within` (case-insensitive,
 * spaces collapsed). A match's scope is its nearest element, itself included, whose text holds
 * `within`; a scope that contains another match's scope is too big, so its matches drop out.
 */
async function keepWithin(base: Locator, within: string): Promise<number[]> {
  return base.evaluateAll((els, w) => {
    const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    const want = norm(w);
    const scopes = els.map((el) => {
      let a: Element | null = el;
      while (a && !norm(a.textContent).includes(want)) a = a.parentElement;
      return a;
    });
    return els
      .map((_, i) => i)
      .filter((i) => {
        const s = scopes[i];
        return !!s && !scopes.some((o) => o && o !== s && s.contains(o));
      });
  }, within);
}

/** `button "Add to cart" in "Desk lamp · $39.00"`: the role and name, and the nearest other text. */
async function describeMatch(locator: Locator): Promise<string> {
  const [snapshot, context] = await Promise.all([
    locator.ariaSnapshot({ timeout: 1000 }).catch(() => ''),
    locator
      .evaluate((el) => {
        const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
        const own = norm(el.textContent);
        let a = el.parentElement;
        while (a && norm(a.textContent) === own) a = a.parentElement;
        return a ? norm(a.textContent).replace(own, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
      })
      .catch(() => ''),
  ]);
  const role = /^-\s+([a-z]+)(?:\s+"((?:[^"\\]|\\.)*)")?/.exec(snapshot.trim());
  const head = role ? (role[2] !== undefined ? `${role[1]} "${role[2]}"` : `${role[1]}`) : 'element';
  return context ? `${head} in "${context}"` : head;
}

/** A sign-in form on the page (D-139): its text fields and submit button, as run_action targets. */
export interface SignInForm {
  /** In page order. `label` names the placeholder value: the field's name, or its input type. */
  fields: { target: string; label: string }[];
  /** The submit button's target; without one, the call presses Enter in the last field. */
  submit?: string | undefined;
}

/** The first `<role> "<name>"` of an aria snapshot. Never what follows the name: that can be a value. */
function roleAndName(snapshot: string): { role: string; name: string } | undefined {
  const m = /^-\s+([a-z]+)\s+"((?:[^"\\]|\\.)*)"/.exec(snapshot.trim());
  return m?.[1] && m[2] ? { role: m[1], name: m[2] } : undefined;
}

const MAX_SIGN_IN_FIELDS = 4;

/**
 * The visible sign-in form, when the page has a visible password field (D-139): the form that
 * holds it, else the whole page. Reads only roles, names and attributes, never a field's value.
 */
export async function signInForm(page: Page): Promise<SignInForm | undefined> {
  if ((await page.locator('input[type="password"]:visible').count()) === 0) return undefined;
  const forms = page.locator('form:has(input[type="password"]:visible)');
  const inForm = (await forms.count()) > 0;
  const scope = inForm ? forms.first() : page.locator('body');
  const inputs = scope.locator(`input:visible${NOT_TYPED.map((t) => `:not([type="${t}"])`).join('')}`);
  const fields: SignInForm['fields'] = [];
  const count = Math.min(await inputs.count(), MAX_SIGN_IN_FIELDS);
  for (let i = 0; i < count; i++) {
    const input = inputs.nth(i);
    const [snapshot, attrs] = await Promise.all([
      input.ariaSnapshot({ timeout: 1000 }).catch(() => ''),
      input.evaluate((el) => {
        const e = el as HTMLInputElement;
        return {
          type: e.type || 'text',
          id: e.id ? CSS.escape(e.id) : '',
          name: e.getAttribute('name') ?? '',
        };
      }),
    ]);
    const named = roleAndName(snapshot);
    const css = attrs.id
      ? `css=#${attrs.id}`
      : attrs.name
        ? `css=input[name="${attrs.name.replace(/"/g, '\\"')}"]`
        : `css=input[type="${attrs.type}"]`;
    fields.push({
      target: named ? `${named.role} "${named.name}"` : css,
      label: (named?.name ?? attrs.type).toLowerCase(),
    });
  }
  // A button with no type inside a form submits it too.
  const submit = scope
    .locator(
      inForm
        ? 'button[type="submit"]:visible, button:not([type]):visible, input[type="submit"]:visible'
        : 'button[type="submit"]:visible, input[type="submit"]:visible',
    )
    .first();
  let submitTarget: string | undefined;
  if ((await submit.count()) > 0) {
    const named = roleAndName(await submit.ariaSnapshot({ timeout: 1000 }).catch(() => ''));
    if (named) submitTarget = `${named.role} "${named.name}"`;
  }
  return { fields, submit: submitTarget };
}

/**
 * What a miss on a sign-in page says after "No element matches …" (D-139): what the page is, and a
 * run_action call built from its own fields. Values are `<placeholders>`, never typed or stored ones.
 */
export function signInHint(form: SignInForm, pageUrl?: string): string {
  const fill = form.fields.map((f) => ({ target: f.target, value: `<${f.label}>` }));
  const last = form.fields.at(-1);
  const head = 'This page is a sign-in form (it has a password field), so the app is not signed in here.';
  const call = form.submit
    ? { target: form.submit, ...(fill.length ? { fill } : {}) }
    : last
      ? // run_action's MCP field (D-140); `action` isn't in its schema, so the SDK would drop it.
        { target: last.target, press: 'Enter', fill }
      : undefined;
  // D-163: the way past it without the values. Origin and path only: a query can hold a token.
  const page = pageUrl ? pagePath(pageUrl) : undefined;
  const login = `\nOr ask the user to sign in once with a test account: lightpath login${page ? ` ${page}` : ''} (it needs "profile": true; lightpath init --profile sets it), then do your step again.`;
  if (!call) return `${head} Sign in first, then do your step again.${login}`;
  return (
    `${head} Sign in first with its own fields, putting the real values in place of the <...> ones, then do your step again:\n` +
    `  run_action ${JSON.stringify(call)}${login}`
  );
}

/** `http://localhost:5173/login` from a page URL: no query, no fragment. Undefined when not http(s). */
function pagePath(url: string): string | undefined {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? `${u.origin}${u.pathname}` : undefined;
  } catch {
    return undefined;
  }
}

/** Up to 10 role-and-name pairs on the page, closest to the target first. */
async function closestCandidates(page: Page, parsed: ParsedTarget): Promise<string[]> {
  const snapshot = await page
    .locator('body')
    .ariaSnapshot({ timeout: 2000 })
    .catch(() => '');
  const seen = new Set<string>();
  const entries: { role: string; name: string }[] = [];
  for (const m of snapshot.matchAll(/-\s+([a-z]+)\s+"((?:[^"\\]|\\.)*)"/g)) {
    const [, role, name] = m;
    if (!role || name === undefined || seen.has(`${role} ${name}`)) continue;
    seen.add(`${role} ${name}`);
    entries.push({ role, name });
  }
  const query = parsed.kind === 'role' ? parsed.name : parsed.kind === 'text' ? parsed.text : '';
  const wantRole = parsed.kind === 'role' ? parsed.role : undefined;
  return entries
    .map((e, i) => ({ e, i, score: similarity(query, e.name) + (e.role === wantRole ? 0.25 : 0) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, MAX_CANDIDATES)
    .map(({ e }) => `${e.role} "${e.name}"`);
}

/** 1 when one text holds the other, else the Dice coefficient of their letter pairs (0 to 1). */
export function similarity(a: string, b: string): number {
  const x = a.toLowerCase().replace(/\s+/g, ' ').trim();
  const y = b.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!x || !y) return 0;
  if (x.includes(y) || y.includes(x)) return 1;
  const pairs = (s: string) => {
    const out = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) out.set(s.slice(i, i + 2), (out.get(s.slice(i, i + 2)) ?? 0) + 1);
    return out;
  };
  const px = pairs(x);
  const py = pairs(y);
  let shared = 0;
  for (const [p, n] of px) shared += Math.min(n, py.get(p) ?? 0);
  const total = x.length - 1 + (y.length - 1);
  return total > 0 ? (2 * shared) / total : 0;
}

function firstLine(err: unknown): string {
  return String((err as Error)?.message ?? err).split('\n')[0] ?? '';
}
