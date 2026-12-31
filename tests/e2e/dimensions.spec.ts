import { expect, test } from './report.js'

test('375px 三维切换、时间窗、占比、钻探排除恢复与 PNG', async ({ page, offlineUrl }) => {
  expect(page.url()).toBe(offlineUrl)
  await page.setViewportSize({ width: 375, height: 812 })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const metrics = await page.locator('.metrics').innerText()
  const faults = await page.locator('.fault').count()
  await button('Share').click()
  for (const [mode, label, title] of [['By directory','lib/','Directory'],['By language','TypeScript','Language']]) {
    await button(mode).click()
    await expect(page.locator('.metrics')).toHaveText(metrics, { useInnerText: true })
    await expect(page.locator('.fault')).toHaveCount(faults)
    await expect(page.locator('.legend strong')).toHaveText(title)
    await expect(page.locator('.legend span')).toHaveText(label)
    await expect(page.locator('.axes')).toContainText('100%')
    await expect(page.locator('.section-title small')).toContainText('share')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('slider').first().press('ArrowRight')
    await page.locator('.layer').hover()
    await expect(page.locator('.crosshair')).toContainText(label)
    await page.locator('.layer').click()
    await expect(page.locator('#drill-title')).toHaveText(label + ' ' + title.toLowerCase() + ' code details')
    await expect(page.locator('.readings')).toContainText('100.0%')
    await expect(page.locator('.rank')).toContainText('lib/rock.ts')
    await button('Exclude').click()
    await expect(page.locator('.readings')).toContainText('0.0%')
    await expect(page.locator('.exclusions')).toBeVisible()
    await button('Restore').click()
    await expect(page.locator('.readings')).toContainText('100.0%')
    await page.keyboard.press('Escape')
    await expect(page.locator('.exclusions')).toHaveCount(0)
    await page.getByRole('slider').first().press('ArrowLeft')
    await button('Lines').click()
    await expect(page.locator('.section-title small')).toContainText('Each layer')
    await button('Share').click()
  }
  await page.locator('.language').click()
  await expect(page.locator('.legend strong')).toHaveText('语言')
  await page.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.fillText
    const texts: string[] = []
    Object.assign(window, { texts })
    CanvasRenderingContext2D.prototype.fillText = function(...args: Parameters<typeof original>) {
      texts.push(args[0])
      return original.apply(this,args)
    }
  })
  const download = page.waitForEvent('download')
  await button('分享报告').click()
  await button('导出 PNG').click()
  expect((await download).suggestedFilename()).toBe('git-strata.png')
  expect(await page.evaluate(() => Reflect.get(window,'texts'))).toEqual(expect.arrayContaining(['语言','TypeScript',expect.stringContaining('占比')]))
  await button('按年份').click()
  await expect(page.locator('.legend')).toContainText('写入年份')
})

test.describe('尾部分组', () => {
  test.use({ sample: { layers: 1, history: [{ year: 2020, files: Object.fromEntries(
    Array.from({length:10}, (_,i) => ['dir'+i+'/x.ext'+i, 'line\n'.repeat(i+10)])
  ) }] } })
  test('其他目录和语言展示组内贡献与文件，排除后可原位恢复', async ({ page, offlineUrl }) => {
    expect(page.url()).toBe(offlineUrl)
    await page.locator('.language').click()
    for (const mode of ['按目录','按语言']) {
      await page.getByRole('button',{name: mode}).click()
      await expect(page.locator('.layer')).toHaveCount(9)
      await page.locator('[data-group="其他"]').click()
      await expect(page.locator('.breakdown')).toContainText(mode === '按目录' ? 'dir1/' : '.ext1')
      await expect(page.locator('.breakdown')).toContainText('52.4%')
      await expect(page.locator('.rank')).toHaveCount(2)
      await page.locator('.rank button').first().click()
      await expect(page.locator('.rank.excluded')).toHaveCount(1)
      await page.locator('.rank.excluded button').click()
      await expect(page.locator('.rank.excluded')).toHaveCount(0)
      await page.keyboard.press('Escape')
    }
  })
})
