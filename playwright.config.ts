import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  workers: 1,
  use: { browserName: 'firefox', baseURL: 'http://127.0.0.1:4397', reducedMotion: 'reduce' },
  webServer: { command: 'pnpm build && python3 -m http.server 4397 --bind 127.0.0.1 -d dist', port: 4397 },
  reporter: 'list',
})
