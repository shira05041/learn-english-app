import { defineConfig } from '@playwright/test';

const PORT = 4179;
const OUT = 'node_modules/.e2e-build';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The installed Chrome is used, so no browser download is needed.
    channel: 'chrome',
    viewport: { width: 1180, height: 820 },
    screenshot: 'only-on-failure',
  },
  webServer: {
    // The production build, in a folder of its own: it does not clash with a running "npm run dev".
    command: `npx vite build --outDir ${OUT} --emptyOutDir && npx vite preview --outDir ${OUT} --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
