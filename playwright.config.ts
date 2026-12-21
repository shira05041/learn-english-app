import { defineConfig } from '@playwright/test';

const PORT = 4179;
const OUT = 'node_modules/.e2e-build';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // The CI servers draw the 3D scene on the processor, so tests running side by side starve each other.
  workers: process.env.CI ? 1 : 3,
  timeout: process.env.CI ? 60_000 : 30_000,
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
