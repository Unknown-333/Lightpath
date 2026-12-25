// An async server component, streamed in behind the page's Suspense boundary.
import { invoices } from '../../lib/data';
import { shortDate } from '../../lib/format';

export async function RecentActivity() {
  await new Promise((done) => setTimeout(done, 50));
  const paid = invoices
    .filter((inv) => inv.paidAt)
    .sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''));
  return (
    <section className="activity" aria-label="Recent payments">
      <h2>Recent payments</h2>
      <ul>
        {paid.slice(0, 3).map((inv) => (
          <li key={inv.id}>
            {inv.client} paid {inv.id} on {shortDate(inv.paidAt ?? inv.due)}
          </li>
        ))}
      </ul>
    </section>
  );
}
