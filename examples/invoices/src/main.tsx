import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';

// Lightpath's own brand look, for the promo film (brand/promo): off unless ?theme=hero or
// VITE_THEME=hero, so the default page is unchanged.
if (import.meta.env.VITE_THEME === 'hero' || new URLSearchParams(location.search).get('theme') === 'hero') {
  document.documentElement.dataset.theme = 'hero';
  await import('./theme-hero.css');
}

const root = document.getElementById('root');
if (!root) throw new Error('missing #root');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The export job for docs/follow-requests.md (D-164): off unless VITE_EXAMPLE_JOBS=1, so the
// default page is unchanged.
if (import.meta.env.VITE_EXAMPLE_JOBS === '1') {
  const { ExportJob } = await import('./ExportJob.tsx');
  const slot = document.body.appendChild(document.createElement('div'));
  createRoot(slot).render(<ExportJob />);
}
