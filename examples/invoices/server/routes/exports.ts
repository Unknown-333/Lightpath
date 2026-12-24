import type { Request, Response } from 'express';

// A background export job and its progress poll, only with VITE_EXAMPLE_JOBS=1 (D-164,
// docs/follow-requests.md). The job writes its first progress record a moment after it starts, so
// a poll that comes first gets a 404, and a later one gets "done".

type Progress = { state: 'running' | 'done'; percent: number };

const jobs = new Map<string, Progress | undefined>();
let next = 1;

export function startExport(_req: Request, res: Response) {
  const id = `exp-${next++}`;
  jobs.set(id, undefined);
  setTimeout(() => jobs.set(id, { state: 'running', percent: 40 }), 900);
  setTimeout(() => jobs.set(id, { state: 'done', percent: 100 }), 1800);
  res.status(202).json({ id });
}

export function exportProgress(req: Request<{ id: string }>, res: Response) {
  const progress = jobs.get(req.params.id);
  if (!progress) {
    res.status(404).json({ error: 'no progress yet' });
    return;
  }
  res.json(progress);
}
