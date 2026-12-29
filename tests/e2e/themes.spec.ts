import { test, expect } from './report.js'

test('默认英文浅色，主题与语言可独立切换并恢复', async ({ offlineUrl, page }) => {
  expect(page.url()).toBe(offlineUrl)
  const sheet = page.locator('.sheet')
  await expect(sheet).toHaveCSS('background-color', 'rgb(246, 243, 236)')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(sheet).toHaveCSS('background-color', 'rgb(13, 15, 16)')
  await page.getByRole('button', { name: 'Switch to Chinese' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await page.locator('.fault').click()
  await expect(page.getByRole('dialog')).toContainText('净变动率')
  await expect(page.getByRole('dialog')).toContainText('显著净变化')
  await expect(page.getByRole('dialog')).toContainText('100.0%')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '切换至浅色主题' }).click()
  await expect(sheet).toHaveCSS('background-color', 'rgb(246, 243, 236)')
  await page.getByRole('button', { name: '切换至英文' }).click()
  await expect(page.locator('.section-title')).toContainText('Stratigraphic section')
})

test.describe('窄屏单提交报告', () => {
  const path = '中文目录/' + 'nested/'.repeat(40) + 'x'.repeat(180) + '.ts'
  const title = '提交标题' + 'a'.repeat(1200)
  test.use({
    viewport: { width: 375, height: 812 },
    sample: { history: [{ files: { [path]: 'line' }, subject: title }], layers: 1 }
  })
  test('超长路径和提交标题保留完整内容，不产生横向滚动', async ({ offlineUrl, page }) => {
    expect(page.url()).toBe(offlineUrl)
    await page.locator('.layer').click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toContainText(path)
    await expect(drawer.locator('.commit p')).toHaveText(title)
    for (const el of [page.locator('html'), drawer, drawer.locator('.commit p')])
      expect(await el.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    await expect(page.locator('.plot')).not.toHaveAttribute('viewBox', /NaN|Infinity/)
  })
})
