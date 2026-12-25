import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './styles.css';

export const metadata: Metadata = { title: 'Harbor Billing' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="layout">
          <aside className="sidebar">
            <div className="brand">
              <span className="logo" aria-hidden>
                H
              </span>
              Harbor
            </div>
            <nav>
              <span className="nav-item">Overview</span>
              <span className="nav-item active">Invoices</span>
              <span className="nav-item">Clients</span>
              <span className="nav-item">Reports</span>
            </nav>
            <div className="workspace">
              <span className="avatar small">JL</span>
              <span>
                <span className="client-name">Jo Lindqvist</span>
                <span className="client-contact">Studio North</span>
              </span>
            </div>
          </aside>
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
