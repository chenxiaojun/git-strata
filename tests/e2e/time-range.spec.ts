import { pathToFileURL } from 'node:url'
import { test, expect } from './report.js'

test('双柄可拖动、键盘限制两切片、离线重开保留范围并能重置', async ({ page, offlineUrl }, info) => {
  expect(page.url()).toBe(offlineUrl)
  const start = page.getByRole('slider').first()
  const end = page.getByRole('slider').last()
  await expect(page.getByRole('slider')).toHaveCount(2)
  await start.scrollIntoViewIfNeeded()
  const box = (await start.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 10, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, y, { steps: 6 })
  await page.mouse.up()
  expect(Number(await start.inputValue())).toBeGreaterThan(0)
  await expect(page.locator('.fault')).toHaveCount(0)
  await end.press('Home')
  const first = Number(await start.inputValue())
  await expect(end).toHaveValue(String(first + 1))
  await start.press('End')
  await expect(start).toHaveValue(String(first))
  const download = page.waitForEvent('download')
  await page.locator('.html').click()
  await page.locator('.download').click()
  const file = info.outputPath('range.html')
  await (await download).saveAs(file)
  await page.goto(pathToFileURL(file).href)
  await expect(start).toHaveValue(String(first))
  await expect(end).toHaveValue(String(first + 1))
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(start).toHaveValue('0')
  await expect(end).toHaveValue('6')
  await expect(page.locator('.fault')).toHaveCount(1)
})

test.describe('小样本', () => {
  test.use({ sample: { history: [{ files: { a: 'a' } }, { files: { b: 'b' } }], layers: 1 } })
  test('只有两个切片时隐藏时间范围', async ({ page, offlineUrl }) => {
    expect(page.url()).toBe(offlineUrl)
    await expect(page.getByRole('slider')).toHaveCount(0)
  })
})

test.describe('跨年历史', () => {
  test.use({ sample: { history: [2018,2019,2020,2021].map(year => ({
    time: Date.UTC(year, 0) / 1000, year, files: { [year+'.ts']: 'a\n'.repeat(100) }
  })), layers: 4 } })
  test('375px 年份无重叠，亮暗与两种纵轴按选区刷新', async ({ page, offlineUrl }) => {
    expect(page.url()).toBe(offlineUrl)
    await page.setViewportSize({ width: 375, height: 812 })
    await expect(page.locator('.time-range time')).toHaveText(['2018-01','2021-01'])
    for (const theme of ['light','dark']) {
      if (theme === 'dark') await page.locator('.theme').click()
      for (const name of ['Lines','Share']) {
        await page.getByRole('button', { name, exact: true }).click()
        await expect(page.locator('.year-label')).toHaveText(['2018','2019','2020','2021'])
        const labels = await page.locator('.year-label').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect()))
        labels.forEach((box,i) => {
          expect(box.right).toBeLessThan(375)
          if (i) expect(box.bottom).toBeLessThanOrEqual(labels[i-1].top)
        })
      }
    }
    await page.getByRole('slider').last().press('ArrowLeft')
    await expect(page.locator('.year-label')).toHaveText(['2018','2019','2020'])
    await expect(page.locator('.current-lines')).toHaveText('300')
    await expect(page.locator('.time-range time').last()).toHaveText('2020-01')
    // 末片在 2020-01-01，只有 2019-06 写入的 100 行在过去 365 天内，2020-06 尚未到来。
    await expect(page.locator('.metrics b').first()).toHaveText('33.3%')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
})

test('裁剪时间窗后热点抽屉顶部标明全历史范围', async ({ page, offlineUrl }) => {
  expect(page.url()).toBe(offlineUrl)
  const hotspot = page.locator('.hot-file').first()
  await expect(page.locator('.hotspots .axis-toggle button').first()).toHaveAttribute('aria-pressed','true')
  await expect(hotspot.locator('time')).toHaveText('Last modified 2021-01-07')
  await page.getByRole('slider').last().press('ArrowLeft')
  await expect(hotspot.locator('time')).toHaveText('Last modified 2021-01-06')
  await expect(hotspot).toContainText('Changes · 5')
  await hotspot.click()
  await expect(page.locator('.commit')).toHaveCount(5)
  await page.keyboard.press('Escape')
  await page.getByRole('slider').last().press('End')
  await page.locator('.hotspots .axis-toggle button').last().click()
  const badge = page.locator('.drawer-head .history-badge')
  await hotspot.click()
  await expect(page.locator('.drawer-head')).toBeVisible()
  await expect(badge).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('slider').first().press('ArrowRight')
  for (const label of ['Full history', '全历史']) {
    await hotspot.click()
    await expect(badge).toBeVisible()
    await expect(badge).toHaveText(label)
    await page.keyboard.press('Escape')
    await page.locator('.language').click()
  }
})
