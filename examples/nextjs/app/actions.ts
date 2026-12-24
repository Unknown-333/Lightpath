'use server';
// Server actions: the browser calls these with a POST to the page URL (a Next-Action header).
import type { Invoice } from '../lib/data';
import { getSummary, LedgerError, markPaid, type Summary } from '../lib/ledger';

export type PayResult = { ok: true; invoice: Invoice; summary: Summary } | { ok: false; error: string };

export async function payInvoice(id: string): Promise<PayResult> {
  try {
    const invoice = markPaid(id);
    return { ok: true, invoice: { ...invoice }, summary: { ...getSummary() } };
  } catch (err) {
    if (err instanceof LedgerError) return { ok: false, error: err.message };
    throw err;
  }
}
