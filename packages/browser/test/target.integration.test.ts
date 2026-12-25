import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launchBrowser } from '../src/launch.js';
import { resolveTarget } from '../src/target.js';

// `within` and the ambiguous answer's row text on a real browser (D-185). Only when asked:
// LIGHTPATH_BROWSER_TESTS=1 pnpm --filter @lightpath-dev/browser test
const enabled = process.env.LIGHTPATH_BROWSER_TESTS === '1';

/** Rows built like examples/invoices' InvoiceTable: an avatar, the name and contact, and an actions cell. */
function invoices(rows: { client: string; contact: string; id: string; open: boolean }[]): string {
  const tr = (r: (typeof rows)[number]) =>
    `<tr><td><div class="client"><span class="avatar" aria-hidden="true">${r.client
      .split(' ')
      .map((w) => w[0])
      .join(
        '',
      )}</span><span><span class="name">${r.client}</span><span class="contact">${r.contact}</span></span></div></td>` +
    `<td>${r.id}</td><td>Nov 5</td><td>$3,860.50</td><td><span class="pill">${r.open ? 'Open' : 'Paid'}</span></td>` +
    `<td>${r.open ? '<button type="button">Mark as paid</button>' : '<span>Paid Dec 25</span>'}</td></tr>`;
  return (
    '<!doctype html><style>.client { display: flex; gap: 8px } .client > span:last-child { display: flex; flex-direction: column }</style>' +
    `<h1>Invoices</h1><table><thead><tr><th>Client</th><th>Invoice</th><th>Due</th><th>Amount</th><th>Status</th><th aria-label="Actions"></th></tr></thead><tbody>${rows
      .map(tr)
      .join('')}</tbody></table>`
  );
}

const kestrel = { client: 'Kestrel Labs', contact: 'ap@kestrel.io', id: 'INV-2041' };
const oakline = { client: 'Oakline Coffee', contact: 'billing@oakline.co', id: 'INV-2042' };
const mira = { client: 'Mira Health', contact: 'finance@mirahealth.io', id: 'INV-2043' };

let browser: Browser;
let page: Page;

beforeAll(async () => {
  if (!enabled) return;
  browser = await launchBrowser({ headless: true });
  page = await browser.newPage();
}, 60_000);

// As long as the launch may take: under a full parallel run, closing Chrome took over 10 s once.
afterAll(async () => {
  await browser?.close();
}, 60_000);

/** The client name of the row a resolved target is in. */
async function rowOf(target: string, within?: string): Promise<string | undefined> {
  const found = await resolveTarget(page, target, within);
  if (!found.ok) return undefined;
  return found.locator.evaluate((el) => el.closest('tr')?.querySelector('.name')?.textContent ?? '');
}

describe.runIf(enabled)('within (D-185)', () => {
  it('says the row has no such button when within names a row without one, and counts nothing outside it', async () => {
    await page.setContent(
      invoices([
        { ...kestrel, open: false },
        { ...oakline, open: true },
        { ...mira, open: true },
      ]),
    );
    const found = await resolveTarget(page, 'button "Mark as paid"', 'Kestrel Labs');
    expect(found).toMatchObject({ ok: false, error: { code: 'not_found', count: 0 } });
    if (found.ok) return;
    expect(found.error.message).toBe(
      'No element matches button "Mark as paid" within "Kestrel Labs": the row that holds "Kestrel Labs" has none (2 elsewhere on the page are outside it); nothing was clicked. The targets listed are in that row.',
    );
    // The closest targets inside that row, not the other rows' buttons.
    expect(found.error.candidates).toContain('cell "Paid Dec 25"');
    expect(found.error.candidates?.some((c) => c.startsWith('button'))).toBe(false);
    expect(found.error.candidates?.some((c) => c.includes('Oakline'))).toBe(false);
  });

  it('never clicks the one button of another row', async () => {
    await page.setContent(
      invoices([
        { ...kestrel, open: false },
        { ...oakline, open: true },
      ]),
    );
    const found = await resolveTarget(page, 'button "Mark as paid"', 'Kestrel Labs');
    expect(found).toMatchObject({ ok: false, error: { code: 'not_found', count: 0 } });
    if (!found.ok) expect(found.error.message).toContain('(1 elsewhere on the page is outside it)');
  });

  it('says so when no element has the within text', async () => {
    await page.setContent(
      invoices([
        { ...kestrel, open: true },
        { ...oakline, open: true },
      ]),
    );
    const found = await resolveTarget(page, 'button "Mark as paid"', 'Northwind');
    expect(found).toMatchObject({ ok: false, error: { code: 'not_found', count: 0 } });
    if (!found.ok)
      expect(found.error.message).toBe(
        'No element matches button "Mark as paid" within "Northwind": no element on the page has the text "Northwind".',
      );
  });

  it('still picks the row given by within, from a cell of that row', async () => {
    await page.setContent(
      invoices([
        { ...kestrel, open: false },
        { ...oakline, open: true },
        { ...mira, open: true },
      ]),
    );
    expect(await rowOf('button "Mark as paid"', 'Oakline Coffee')).toBe('Oakline Coffee');
    expect(await rowOf('button "Mark as paid"', 'mira health')).toBe('Mira Health');
    expect(await rowOf('button "Mark as paid"', 'INV-2043')).toBe('Mira Health');
  });

  it('treats rows made of plain divs the same when several of them match', async () => {
    await page.setContent(
      '<!doctype html><div><div><b>Kestrel Labs</b> <span>Paid</span></div>' +
        '<div><b>Oakline Coffee</b> <button>Mark as paid</button></div>' +
        '<div><b>Mira Health</b> <button>Mark as paid</button></div></div>',
    );
    const found = await resolveTarget(page, 'button "Mark as paid"', 'Kestrel Labs');
    expect(found).toMatchObject({ ok: false, error: { code: 'not_found', count: 0 } });
    // A section that holds its heading and its buttons is still one place: both match.
    await page.setContent(
      '<!doctype html><section><h2>Cart</h2><button>Remove</button><button>Remove</button></section>',
    );
    expect(await resolveTarget(page, 'button "Remove"', 'Cart')).toMatchObject({
      ok: false,
      error: { code: 'ambiguous', count: 2 },
    });
  });
});

describe.runIf(enabled)('ambiguous matches (D-185)', () => {
  it('shows row text with spaces between its parts, cut at a word', async () => {
    const long = { ...mira, contact: 'accounts-payable@mirahealth.example.io' };
    await page.setContent(
      invoices([
        { ...oakline, open: true },
        { ...long, open: true },
      ]),
    );
    const found = await resolveTarget(page, 'button "Mark as paid"');
    expect(found).toMatchObject({ ok: false, error: { code: 'ambiguous', count: 2 } });
    if (found.ok) return;
    expect(found.error.candidates).toEqual([
      'button "Mark as paid" in "OC Oakline Coffee billing@oakline.co INV-2042 Nov 5 $3,860.50 Open"',
      'button "Mark as paid" in "MH Mira Health accounts-payable@mirahealth.example.io INV-2043 Nov 5 $3,860.50…"',
    ]);
  });
});
