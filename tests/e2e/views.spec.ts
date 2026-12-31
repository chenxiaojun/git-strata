import { test, expect } from './report.js'
test('离线切换纵轴与时间窗', async ({ page, offlineUrl }) => {
  expect(offlineUrl).toMatch(/^file:/)
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  await page.locator('.layer').hover()
  const label = page.getByText('Written in 2020', { exact: true })
  await expect(label).toBeVisible()
  expect(await label.evaluate(el => el.nextElementSibling!.getBoundingClientRect().left - el.getBoundingClientRect().right)).toBeGreaterThan(12)
  const markers = await page.locator('.fault').count()
  expect(markers).toBeGreaterThan(0)
  for (const chinese of [false, true]) {
    if (chinese) await page.locator('.language').click()
    await expect(page.locator('.axes > text[text-anchor=end]')).toHaveText(['0%', '25%', '50%', '75%', '100%'])
    await expect(page.locator('.section-title small')).toContainText(chinese ? '各年份代码占总量的比例变化' : 'share of total lines')
    await expect(page.locator('.axes')).not.toContainText('KLOC')
    await expect(page.locator('.fault-key')).toContainText(`${chinese ? '大幅变动' : 'Major shifts'} (${markers})`)
    const lines = page.locator('.fault path[stroke-dasharray="6 4"]')
    await expect(lines).toHaveCount(markers)
    for (const line of await lines.all()) {
      // SVG 竖线自身的几何包围盒宽度为 0；用带三角标的父组及实际点击验证可见交互。
      await expect(line.locator('..')).toBeVisible()
      await expect(line).toHaveCSS('visibility', 'visible')
      await expect(line).toHaveCSS('stroke-width', '2px')
      expect(await line.getAttribute('d')).toMatch(/^M0 0V[1-9]/)
      await expect(line).toHaveAttribute('stroke', 'currentColor')
    }
  }
  await page.locator('.fault').first().click()
  await expect(page.getByRole('dialog')).toContainText('变动类型')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '行数', exact: true }).click()
  await expect(page.locator('.axes > text[text-anchor=end]')).toHaveText(['0','500','1k','1.5k','2k'])
  await expect(page.locator('.section-title small')).toHaveText('每一层 = 当年写下、至今仍在的代码')
  await page.getByRole('slider').first().press('ArrowRight')
  await expect(page.locator('.plot')).toBeVisible()
})

test('375px 断层热区、键盘入口与短目录不横向溢出', async ({ page, offlineUrl }) => {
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
  await expect(path).toHaveText('lib')
  await expect(path).not.toHaveAttribute('role', 'button')
  await expect(path).toHaveClass(/short/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await page.locator('.fault-events summary').click()
  await page.locator('.fault-events button').first().focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
})

test.describe('抽屉操作列', () => {
  test.use({ sample: { history: [{ files: { 'src/a.ts': 'a\n'.repeat(100), 'lib/deep/long-file-name.ts': 'b\n'.repeat(200) }, year: 2020 }], layers: 1 } })
  for (const width of [375, 1280]) test(`EN ${width}px Exclude 单行且操作与数字成列`, async ({ page, offlineUrl }) => {
    expect(offlineUrl).toMatch(/^file:/)
    await page.setViewportSize({ width, height: 900 })
    await page.locator('.layer').click()
    const drawer = page.getByRole('dialog')
    const rows = await drawer.locator('.rank').evaluateAll(nodes => nodes.map(row => {
      const button = row.querySelector('.exclude-action')!
      const range = document.createRange()
      range.selectNodeContents(button)
      const action = button.getBoundingClientRect()
      const number = row.querySelector(':scope > b')!.getBoundingClientRect()
      return { lines: range.getClientRects().length, action: action.left, number: number.right, center: Math.abs((action.top + action.bottom - number.top - number.bottom) / 2), overflow: button.scrollWidth > button.clientWidth }
    }))
    expect(rows.length).toBeGreaterThan(1)
    for (const row of rows) {
      expect(row.lines).toBe(1)
      expect(row.overflow).toBe(false)
      expect(row.center).toBeLessThan(1)
      expect(Math.abs(row.action - rows[0].action)).toBeLessThan(1)
      expect(Math.abs(row.number - rows[0].number)).toBeLessThan(1)
    }
    if (width === 1280) {
      expect((await drawer.boundingBox())!.width).toBe(560)
      const filenameLines = await drawer.locator('.short b').evaluateAll(nodes => nodes.map(node => {
        const range = document.createRange(); range.selectNodeContents(node)
        return range.getClientRects().length
      }))
      expect(filenameLines.every(lines => lines === 1)).toBe(true)
    }
    expect(await drawer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
  test('375px 操作与数字成列，中文标签和目录提示正确', async ({ page, offlineUrl }) => {
    expect(offlineUrl).toMatch(/^file:/)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.locator('.language').click()
    await page.locator('.layer').click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toContainText('子目录已计入上级目录，请勿直接求和')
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
  const paths = await page.locator('.plot path[stroke-dasharray]').evaluateAll(nodes => nodes.map(n => ({ owner: n.parentElement!.getAttribute('class'), d: n.getAttribute('d') })))
  expect(paths.length).toBeGreaterThan(0)
  for (const path of paths) {
    expect(path.owner).toBe('fault')
    expect(path.d).toMatch(/^M0 0V\d/)
  }
})

test('首页三项统计与三张洞察卡，最大变动和虚线打开同一区间', async ({ page, offlineUrl }) => {
  expect(page.url()).toBe(offlineUrl)
  await expect(page.locator('.info dt')).toHaveText(['Commits', 'Files', 'Current lines'])
  await expect(page.locator('.metrics button')).toHaveCount(3)
  await expect(page.locator('.diagnosis')).not.toContainText(/Total lines|History spans|Ignore revisions/)
  await page.locator('.fault').first().click()
  await expect(page.locator('#drill-title')).toHaveText('2021-01 major shift (+1,000 lines)')
  await page.keyboard.press('Escape')
  await page.locator('.language').click()
  await page.locator('.layer').click()
  await expect(page.locator('#drill-title')).toHaveText('2020 年留存代码详情')
  await page.keyboard.press('Escape')
  await expect(page.locator('.info dt')).toHaveText(['提交数', '文件数', '当前代码行数'])
  await expect(page.locator('.fault-key')).toContainText('点击虚线检查变动')
  const jump = page.getByRole('button', { name: /最大单次变动/ })
  await expect(jump).toContainText('+1,000 行')
  await jump.hover()
  await jump.click()
  const drawer = page.getByRole('dialog')
  await expect(drawer).toContainText('变动类型')
  await expect(drawer.locator('h2')).toHaveText('2021-01 大幅变动（+1,000 行）')
  const range = await drawer.locator('h2').innerText()
  await page.keyboard.press('Escape')
  await expect(jump).toBeFocused()
  await page.locator('.fault').click()
  await expect(drawer.locator('h2')).toHaveText(range)
})

test.describe('触屏短历史', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } })
  test('提示点按，短选区标明不足一年并可钻探', async ({ page, offlineUrl }) => {
    expect(page.url()).toBe(offlineUrl)
    await expect(page.locator('.chart-hint')).toContainText('Tap a layer')
    await page.locator('.language').tap()
    await expect(page.locator('.chart-hint')).toContainText('点按色层')
    await expect(page.locator('.fault-key')).toContainText('点按虚线检查变动')
    const recent = page.locator('.metrics button').first()
    await expect(recent.locator('span')).toContainText('近 1 年代码占比')
    await expect(recent.locator('small')).toHaveText('· 选区跨度不足 1 年')
    await recent.tap()
    await expect(page.locator('#drill-title')).toHaveText('近 1 年代码占比')
    await expect(page.locator('.readings')).toContainText('2,000')
  })
})
