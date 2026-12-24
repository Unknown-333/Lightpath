import { defineConfig } from '@playwright/test';

// Start the app first, in examples/invoices: `npm run dev` for a plain run, or
// `npx lightpath dev --headless` with "cdpPort" in lightpath.config.json for a traced one. Then
// `npx playwright test --workers=1` here: under Lightpath, each test's report shows the code it ran.
export default defineConfig({
  testDir: '.',
  use: { baseURL: 'http://localhost:5174', channel: 'chrome' },
  reporter: [['list'], ['html', { open: 'never' }]],
});
