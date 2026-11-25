import { defineConfig, devices } from "@playwright/test";

const PORT = 4319;

/**
 * Browser tests against the production build, served by `vite preview`, so
 * they see the same CSP, service worker and bundling as the deployed site.
 *
 * Files are named `*.e2e.ts` so Vitest's default `*.test.ts` / `*.spec.ts`
 * globs never pick them up.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // The app's own service worker would cache between tests.
    serviceWorkers: "block",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
