import { test, expect } from './report.js'
import type { Revision } from '../fixtures/repository.js'

const cases: [string, Revision[], string, string][] = [
  ['空仓库', [], 'No commits in this repository.', '仓库中暂无提交。'],
  ['全部过滤', [{ files: { 'vendor/lib.js': 'lib', 'test.map': 'map' } }],
    'No surviving lines in the sampled history.', '采样历史中没有存活代码行。']
]
for (const [name, history, english, chinese] of cases) {
  test.describe(name, () => {
    test.use({ sample: { history, layers: 0 } })
    test('离线显示双语空状态，保留 HTML 导出，禁用 PNG', async ({ offlineUrl, page }) => {
      expect(page.url()).toBe(offlineUrl)
      await expect(page.locator('.empty')).toHaveText(english)
      await expect(page.locator('.layer,.fault')).toHaveCount(0)
      await expect(page.locator('.png')).toBeDisabled()
      await expect(page.locator('.html')).toBeEnabled()
      await page.locator('.language').click()
      await expect(page.locator('.empty')).toHaveText(chinese)
      await expect(page.locator('body')).not.toContainText(/NaN|Infinity/)
    })
  })
}
