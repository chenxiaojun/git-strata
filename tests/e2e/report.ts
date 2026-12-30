import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { test as base, expect } from '@playwright/test'
import { withRepo, type Revision } from '../fixtures/repository.js'

export const subject = '</script><script>window.injected=true</script>'
const revisions = Array.from({ length: 7 }, (_, i) => ({
  files: { 'lib/rock.ts': 'base\n'.repeat(1000) + (i === 0 ? '' : (i + '\n').repeat(1000)) },
  subject: i === 1 ? subject : 'change ' + i,
  year: 2020
}))

export const test = base.extend<{ offlineUrl: string; sample: { history: Revision[]; layers: number } }>({
  sample: [{ history: revisions, layers: 1 }, { option: true }],
  offlineUrl: async ({ page, context, sample }, use, info) => {
    const target = info.outputPath('fixture.html')
    await withRepo(sample.history, async path => {
      await promisify(execFile)(process.execPath, ['dist/cli/index.js', path, '--no-cache', '--out', target])
    })
    await context.setOffline(true)
    const requests: string[] = []
    const errors: string[] = []
    page.on('request', req => {
      if (!req.isNavigationRequest() && !/^(data:|blob:)/.test(req.url())) requests.push(req.url())
    })
    page.on('pageerror', err => errors.push(err.message))
    const url = pathToFileURL(target).href
    await page.goto(url)
    await expect(page.locator('.sheet')).toBeVisible()
    await expect(page.locator('.layer')).toHaveCount(sample.layers)
    await use(url)
    expect(errors).toEqual([])
    expect(requests).toEqual([])
  }
})

export { expect }
