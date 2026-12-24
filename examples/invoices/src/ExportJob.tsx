import { useState } from 'react';

// Shown only with VITE_EXAMPLE_JOBS=1 (D-164): starts an export, then polls its progress every
// 500 ms until it is done. The first poll can come before the job wrote anything (404).

type Progress = { state: 'running' | 'done'; percent: number };

export function ExportJob() {
  const [status, setStatus] = useState('');

  async function poll(id: string, left: number) {
    const res = await fetch(`/api/exports/${encodeURIComponent(id)}/progress`);
    if (res.status === 404) setStatus('Export queued');
    else {
      const progress = (await res.json()) as Progress;
      setStatus(progress.state === 'done' ? 'Export finished' : `Export ${progress.percent}%`);
      if (progress.state === 'done') return;
    }
    if (left > 0) setTimeout(() => void poll(id, left - 1), 500);
  }

  async function start() {
    const res = await fetch('/api/exports', { method: 'POST' });
    const { id } = (await res.json()) as { id: string };
    setStatus('Export started');
    setTimeout(() => void poll(id, 10), 500);
  }

  return (
    <div className="export-job">
      <button type="button" onClick={() => void start()}>
        Export CSV
      </button>
      <span role="status">{status}</span>
    </div>
  );
}
