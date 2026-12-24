'use client';
// The invoices board: a client component. Its body runs on render, its handlers on clicks.
import { useState } from 'react';
import { payInvoice } from '../app/actions';
import type { Invoice, Status } from '../lib/data';
import type { Summary } from '../lib/ledger';
import { InvoiceTable } from './InvoiceTable';
import { SummaryCards } from './SummaryCards';

const FILTERS: { label: string; status: Status | null }[] = [
  { label: 'All', status: null },
  { label: 'Open', status: 'open' },
  { label: 'Overdue', status: 'overdue' },
  { label: 'Paid', status: 'paid' },
  { label: 'Draft', status: 'draft' },
];

type Props = { initialInvoices: Invoice[]; initialSummary: Summary };

export function Board({ initialInvoices, initialSummary }: Props) {
  const [invoices, setInvoices] = useState(initialInvoices);
  const [summary, setSummary] = useState(initialSummary);
  const [filter, setFilter] = useState<Status | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);

  async function pay(id: string) {
    setBusyId(id);
    try {
      const result = await payInvoice(id);
      if (!result.ok) {
        setToast({ text: result.error, error: true });
        return;
      }
      const { invoice } = result;
      setInvoices((list) => list.map((inv) => (inv.id === invoice.id ? invoice : inv)));
      setSummary(result.summary);
      setToast({ text: `${invoice.id} marked as paid` });
    } finally {
      setBusyId(null);
    }
  }

  async function refresh() {
    const res = await fetch('/api/summary');
    const body: { summary: Summary } = await res.json();
    setSummary(body.summary);
    setToast({ text: 'Totals refreshed' });
  }

  async function exportCsv() {
    const res = await fetch('/api/export');
    const body: { rows: number } = await res.json();
    setToast({ text: `Exported ${body.rows} invoices` });
  }

  const shown = filter ? invoices.filter((inv) => inv.status === filter) : invoices;

  return (
    <>
      <SummaryCards summary={summary} />
      <section className="panel">
        <div className="tabs" role="tablist" aria-label="Filter invoices">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              role="tab"
              aria-selected={filter === f.status}
              className={filter === f.status ? 'tab active' : 'tab'}
              onClick={() => setFilter(f.status)}
            >
              {f.label}
            </button>
          ))}
          <span className="tab-actions">
            <button type="button" className="tab" onClick={refresh}>
              Refresh totals
            </button>
            <button type="button" className="tab" onClick={exportCsv}>
              Export CSV
            </button>
          </span>
        </div>
        <InvoiceTable invoices={shown} busyId={busyId} onPay={pay} />
      </section>
      {toast && (
        <div className={toast.error ? 'toast error' : 'toast'} role="status">
          {toast.text}
        </div>
      )}
    </>
  );
}
