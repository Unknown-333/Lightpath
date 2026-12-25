// The invoices page: a server component in the (shop) route group, so its URL is /.
import { Suspense } from 'react';
import { Board } from '../../components/Board';
import { invoices } from '../../lib/data';
import { getSummary } from '../../lib/ledger';
import { RecentActivity } from './RecentActivity';

export const dynamic = 'force-dynamic';

export default function InvoicesPage() {
  const summary = getSummary();
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Invoices</h1>
          <p className="sub">November 2026</p>
        </div>
      </header>
      <Board initialInvoices={invoices.map((inv) => ({ ...inv }))} initialSummary={{ ...summary }} />
      <Suspense fallback={<p className="muted activity">Loading activity…</p>}>
        <RecentActivity />
      </Suspense>
    </>
  );
}
