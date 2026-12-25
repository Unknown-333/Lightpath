Real Kestrel Labs runs for the v6 films (both concepts read these files)
=======================================================================

Recorded 2026-12-25 04:26 UTC by brand/promo/v6-b/capture-kestrel.mjs (branch feat/promo-v6-b,
commit 3103c66), on examples/invoices with `lightpath dev --headless`, Node v24.13.0.
Both runs click "Mark as paid" in the Kestrel Labs row (INV-2041), in one session.

Run 1, demo bug planted (ledger.ts without line 45)   -> 1-run_action-kestrel.txt (trace t_t5z4qn0e3myv)
  request: POST /api/invoices/INV-2041/pay → 200
  getSummary 14-28 ×1 not run: 16-27
  markPaid 38-46 ×1
  Page after the click: Outstanding $42,485.50 (unchanged), Overdue $12,400.00,
  Paid $25,930.75, "4 open invoices", Kestrel row "Paid Dec 25".

Run 2, fix back in (line 45: `summaryCache = null; // the totals changed`), server restarted,
page reloaded, same row, compareTo "last"              -> 2-compare-kestrel.txt (trace t_fca0h73jk0hd)
  getSummary 14-28 ×1
  markPaid 38-47 ×1
  diff: server/services/ledger.ts getSummary: now runs 16-27
  Page after the click: Outstanding $30,085.50, Overdue $0.00, Paid $38,330.75,
  "3 open invoices", Kestrel row "Paid Dec 25".

Before either click: Outstanding $42,485.50, Overdue $12,400.00, Paid $25,930.75, "4 open invoices".
All numbers are in capture-kestrel.json (start, bug, reloaded, after). ledger.ts was restored.
