import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  workers: 1,                       // WebGL is software-rendered here; parallel pages starve each other
  use: {
    baseURL: 'http://localhost:4180/room/',
    channel: 'msedge',
    viewport: {width: 1440, height: 900},
    launchOptions: {args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']},
  },
  webServer: [
    {command: 'npm run dev', url: 'http://localhost:4180/room/', reuseExistingServer: !process.env.CI},
    // the shipped bundle, for tests/e2e/build.spec.js
    {command: 'npx vite build && npx vite preview --port 4181 --strictPort', url: 'http://localhost:4181/room/', reuseExistingServer: false, timeout: 120_000},
  ],
});
