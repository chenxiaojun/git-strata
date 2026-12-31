import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import { injectReport } from '../../src/shared/html.js'
import { normal } from '../fixtures/report.js'

test('标题元信息按分支、范围排序，兼容双语、洁净分享与 375px 换行', async ({ page, context }, info) => {
  const report = { ...normal, sanitized: true,
    repository: { ...normal.repository, name: 'redis', branch: 'unstable' },
    analysis: { ...normal.analysis, include: ['src'] } }
  const file = info.outputPath('header.html')
  await writeFile(file, injectReport(await readFile('dist/web/template.html','utf8'),report))
  await context.setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await expect(page.locator('.sanitized')).toBeVisible()
  for (const width of [1280,375]) {
    await page.setViewportSize({ width, height: 812 })
    for (const language of ['en','zh']) {
      await expect(page.locator('.repository').locator('h1, .branch, .scope'))
        .toHaveText(['redis','unstable', language === 'en' ? '· Scope: src' : '· 范围: src'])
      const layout = await page.locator('.repository').evaluate(el => {
        const style = getComputedStyle(el)
        const meta = el.querySelector('.repository-meta')!
        return { gap: parseFloat(style.columnGap), align: style.alignItems,
          metaAlign: getComputedStyle(meta).alignItems,
          border: getComputedStyle(el.querySelector('.scope')!).borderWidth,
          overflow: document.documentElement.scrollWidth > innerWidth }
      })
      expect(layout.gap).toBeGreaterThanOrEqual(16)
      expect(layout).toMatchObject({ align: 'baseline', metaAlign: 'baseline', border: '0px', overflow: false })
      await page.locator('.language').click()
    }
  }
})
