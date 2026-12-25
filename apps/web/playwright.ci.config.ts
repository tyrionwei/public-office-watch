import { defineConfig } from '@playwright/test';

const port = 4173;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests',
  projects: [
    { name: 'archive-integration', testMatch: ['archive-integration.spec.ts','archive-justice.spec.ts'] },
    { name: 'support', testMatch: 'oenSupport.spec.ts' },
    { name: 'sharing', testMatch: 'sharingCi.pw.ts' },
    { name: 'release-data', testMatch: 'releaseDataCi.pw.ts' },
    { name: 'mobile', testMatch: ['browser-smoke.spec.ts', 'aboutCredits.spec.ts', 'homeAssets.spec.ts'], grep: /@mobile-ci/ },
    { name: 'legislative-person', testMatch: ['legislative-work-panel.spec.ts', 'person-profile-reading.spec.ts'] },
    { name: 'election-rollover', testMatch: 'election-rollover.spec.ts' },
    { name: 'public-pages-polish', testMatch: ['public-pages-polish.spec.ts', 'mobile-people-list.spec.ts'] },
    { name: 'polling-place-notices', testMatch: ['releaseBallotPolling.spec.ts', 'releaseYunlinCultureFallback.spec.ts'] },
  ],
  timeout: 30_000,
  expect: {
    timeout: 5_000,
  },
  workers: 1,
  use: {
    baseURL,
    headless: true,
    locale: 'zh-TW',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: (process.env.POW_CI_PREBUILT_MOCK === '1' ? '' : 'npm run build -- --mode browser-ci && ')
      + `npm run preview -- --mode browser-ci --host 127.0.0.1 --port ${port} --strictPort`,
    env: {
      VITE_PUBLIC_DATA_PROVIDER: 'mock',
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_ANON_KEY: '',
    },
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
