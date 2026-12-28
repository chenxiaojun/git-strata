import { existsSync } from 'node:fs'
import { defineConfig, chromium } from '@playwright/test'

const system = '/usr/bin/chromium-browser'
const executablePath = !existsSync(chromium.executablePath()) && existsSync(system) ? system : undefined
export default defineConfig({
  testDir: './tests/e2e',
  outputDir: '.cache/playwright',
  workers: 1,
  use: { browserName: 'chromium', launchOptions: { executablePath } }
})
