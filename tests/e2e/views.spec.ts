import { test, expect } from './report.js'
test('离线切换纵轴与时间窗', async ({ page, offlineUrl }) => {
  expect(offlineUrl).toMatch(/^file:/)
  await page.getByRole('button', { name: '100%', exact: true }).click()
  await expect(page.locator('.axes')).toContainText('100%')
  await page.locator('.view-tools select').selectOption('1')
  await expect(page.locator('.plot')).toBeVisible()
})

test('375px 断层热区、键盘入口与长路径不横向溢出', async ({ page, offlineUrl }) => {
  expect(offlineUrl).toMatch(/^file:/)
  await page.setViewportSize({ width: 375, height: 812 })
  const hit = page.locator('.fault').first()
  expect(await hit.locator('path').first().evaluate(el => {
    const width = Number(el.getAttribute('stroke-width'))
    return width * (el as SVGGraphicsElement).getScreenCTM()!.a
  })).toBeGreaterThanOrEqual(24)
  await hit.focus(); await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  const path = page.locator('.path-label').first()
  await path.click()
  await expect(path.locator('.full')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await page.locator('.fault-events summary').click()
  await page.locator('.fault-events button').first().focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
})

test.describe('抽屉操作列', () => {
  test.use({ sample: { history: [{ files: { 'src/a.ts': 'a\n'.repeat(100), 'lib/deep/long-file-name.ts': 'b\n'.repeat(200) }, year: 2020 }], layers: 1 } })
  test('375px 操作与数字成列，中文标签和目录提示正确', async ({ page, offlineUrl }) => {
    expect(offlineUrl).toMatch(/^file:/)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.locator('.language').click()
    await page.locator('.layer').click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toContainText('嵌套目录互有包含，不可直接相加。')
    await expect(drawer.locator('.rank-heading').first()).toHaveText('行数')
    const columns = await drawer.locator('.rank').evaluateAll(rows => rows.map(row => ({
      action: row.querySelector('.exclude-action')!.getBoundingClientRect().left,
      number: row.querySelector(':scope > b')!.getBoundingClientRect().right
    })))
    expect(columns.length).toBeGreaterThan(1)
    for (const column of columns) {
      expect(Math.abs(column.action - columns[0].action)).toBeLessThan(1)
      expect(Math.abs(column.number - columns[0].number)).toBeLessThan(1)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
})

test('准星离开绘图区后不残留；非悬停态虚线来自完整断层标记', async ({ page, offlineUrl }) => {
  expect(offlineUrl).toMatch(/^file:/)
  await page.locator('.layer').hover()
  await expect(page.locator('.crosshair')).toBeVisible()
  await page.locator('.wordmark').hover()
  await expect(page.locator('.crosshair')).toHaveCount(0)
  await expect(page.locator('.playhead')).toHaveCount(0)
  const paths = await page.locator('.plot path[stroke-dasharray]').evaluateAll(nodes => nodes.map(n => ({ owner: n.parentElement!.getAttribute('class'), d: n.getAttribute('d') })))
  expect(paths.length).toBeGreaterThan(0)
  for (const path of paths) {
    expect(path.owner).toBe('fault')
    expect(path.d).toMatch(/^M0 0V\d/)
  }
})
