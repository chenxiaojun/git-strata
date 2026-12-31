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
    await expect(page.locator('.legend button')).toHaveText(label)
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
    ['xyz','in','rb','py','rs','ts','go','c','cpp','js','lua','vue'].map((ext,i) => ['dir'+i+'/x.'+ext, 'line\n'.repeat(i+10)])
  ) }] } })
  test('其他目录和语言展示组内贡献与文件，排除后可原位恢复', async ({ page, offlineUrl }) => {
    expect(page.url()).toBe(offlineUrl)
    await page.locator('.language').click()
    for (const mode of ['按目录','按语言']) {
      await page.getByRole('button',{name: mode}).click()
      await expect(page.locator('.layer')).toHaveCount(9)
      await page.locator('[data-group="其他"]').click()
      await expect(page.locator('.breakdown')).toContainText(mode === '按目录' ? 'dir3/' : 'Python')
      await expect(page.locator('.breakdown div span')).toHaveText(mode === '按目录'
        ? ['dir3/', 'dir2/', 'dir1/'] : ['Python', 'Ruby', 'Build'])
      await expect(page.locator('.breakdown')).toContainText('28.3%')
      await expect(page.locator('.rank')).toHaveCount(4)
      await page.locator('.rank button').first().click()
      await expect(page.locator('.rank.excluded')).toHaveCount(1)
      await page.locator('.rank.excluded button').click()
      await expect(page.locator('.rank.excluded')).toHaveCount(0)
      await page.keyboard.press('Escape')
    }
  })
})

for (const width of [1280, 1440]) {
  test(`桌面 ${width}px 中英文切换维度和纵轴时两组按钮坐标固定`, async ({ page, offlineUrl }) => {
    expect(page.url()).toBe(offlineUrl)
    await page.setViewportSize({ width, height: 900 })
    const title = page.locator('.section-title')
    const groups = title.getByRole('group')
    await expect(groups).toHaveCount(2)
    for (const chinese of [false, true]) {
      if (chinese) await page.locator('.language').click()
      const boxes = () => Promise.all([0,1].map(i => groups.nth(i).boundingBox()))
      const initial = await boxes()
      const height = await title.evaluate(el => el.clientHeight)
      expect(Math.abs(initial[0]!.y - initial[1]!.y)).toBeLessThanOrEqual(1)
      for (const dimension of chinese ? ['按年份','按目录','按语言'] : ['By year','By directory','By language']) {
        for (const name of [dimension, ...(chinese ? ['行数','占比'] : ['Lines','Share'])]) {
          const button = title.getByRole('button', { name, exact: true })
          await button.click()
          await expect(button).toHaveAttribute('aria-pressed','true')
          const current = await boxes()
          for (const i of [0,1]) for (const axis of ['x','y'] as const) {
            expect(Math.abs(current[i]![axis] - initial[i]![axis]), [dimension,name,i,axis].join(' ')).toBeLessThanOrEqual(1)
          }
          expect(await title.evaluate(el => el.clientHeight)).toBe(height)
          const centers = await title.locator('small, button').evaluateAll(nodes =>
            nodes.map(node => { const b = node.getBoundingClientRect(); return b.y + b.height / 2 }))
          expect(centers).toHaveLength(6)
          expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1)
          const row = await page.locator('.chart-guidance').evaluate(el =>
            [...el.children].map(node => { const b = node.getBoundingClientRect(); return b.y + b.height / 2 }))
          expect(Math.abs(row[0] - row[1])).toBeLessThanOrEqual(1)
        }
      }
    }
  })
}

test.describe('薄层图例', () => {
  test.use({ sample: { layers: 2, history: [
    { year: 2019, files: { 'thin/x.py': 'tiny\n' } },
    { year: 2020, files: { 'large/b.ts': 'big\n'.repeat(4000) } },
    { year: 2020, files: { 'thin/x.py': null } }
  ] } })
  test('三维图例悬停与键盘聚焦高亮，点击或回车打开最后有数据的切片', async ({page, offlineUrl}) => {
    expect(page.url()).toBe(offlineUrl)
    for (const [dimension,label] of [['By year','2019'],['By directory','thin/'],['By language','Python']]) {
      await page.getByRole('button',{name:dimension}).click()
      const key = page.locator('.legend').getByRole('button',{name:label,exact:true})
      const layer = page.locator('.highlighted .layer')
      await key.hover()
      await expect(layer).toHaveAttribute(dimension === 'By year' ? 'data-year' : 'data-group',label)
      await expect(page.locator('.plot .muted')).toHaveCSS('opacity','0.18')
      await page.mouse.move(1,1)
      await expect(page.locator('.plot .muted')).toHaveCount(0)
      await key.focus()
      await expect(layer).toHaveCount(1)
      await expect(page.locator('.plot .muted')).toHaveCount(1)
      if (dimension === 'By directory') await key.press('Enter')
      else await key.click()
      await expect(page.locator('#drill-title')).toContainText(label)
      await expect(page.locator('.rank')).toContainText(['thin/x.py'])
      await page.keyboard.press('Escape')
      await expect(key).toBeFocused()
      await page.mouse.move(1,1)
      await key.blur()
      await expect(layer).toHaveCount(0)
    }
  })
})
