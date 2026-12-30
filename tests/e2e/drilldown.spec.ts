import { test, expect, subject } from './report.js'

test('断网钻探岩层、断层及热点，Esc 关闭，恶意标题只能作为文本', async ({ offlineUrl, page }) => {
  expect(offlineUrl).toMatch(/^file:/)
  await expect(page.locator('.sample')).toHaveCount(0)
  const drawer = page.getByRole('dialog')
  await page.locator('.layer').click()
  await expect(drawer).toContainText('2020')
  await expect(drawer).toContainText('lib/rock.ts')
  await expect(drawer).toContainText('Directories · Top 10')
  await expect(drawer.locator('.commit code').first()).toHaveText(/^[0-9a-f]{8}$/)
  await expect(drawer.locator('time').first()).toContainText('2021')
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await page.locator('.fault').click()
  await expect(drawer).toContainText('100.0%')
  await expect(drawer).toContainText('> 30.0%')
  await expect(drawer.locator('.commit p')).toHaveText(subject)
  await drawer.getByRole('button', { name: 'Close' }).click()
  await page.locator('.hotspots button').click()
  await expect(drawer).toContainText('Top 5%')
  await expect(drawer).toContainText('≥ 6')
  await expect(drawer).toContainText('≥ 5')
  await expect(drawer.locator('.commit')).toHaveCount(6)
  expect(await page.evaluate(() => 'injected' in window)).toBe(false)
})

test.describe('抽屉裁剪与路径省略', () => {
  const directory = 'src/views/very/long/feature/module/components'
  const file = directory + '/create-step-dialog.vue'
  const short = 'src/libs/dateUtil.js'
  const rootFile = 'long-filename-'.repeat(6) + '.vue'
  const files = { [file]: 'a\n'.repeat(100), [short]: 'b\n', [rootFile]: 'c\n' }
  Object.assign(files, Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`src/libs/extra-${i}.js`, 'extra\n'])))
  test.use({ sample: { history: [{ files, year: 2020 }], layers: 1 } })

  for (const width of [375, 1280]) for (const zh of [false, true]) {
    test(`${width}px ${zh ? 'ZH' : 'EN'} 亮暗主题`, async ({ page, offlineUrl }) => {
      expect(offlineUrl).toMatch(/^file:/)
      await page.setViewportSize({ width, height: 540 })
      if (zh) await page.locator('.language').click()
      for (const theme of ['light', 'dark']) {
        if (theme === 'dark') await page.locator('.theme').click()
        await expect(page.locator('.sheet')).toHaveAttribute('data-theme', theme)
        await page.locator('.layer').click()
        const drawer = page.getByRole('dialog')
        await expect(drawer.locator('section h3')).toHaveText(zh
          ? ['目录 · Top 10', '文件 · Top 10'] : ['Directories · Top 10', 'Files · Top 10'])
        await expect(drawer).not.toContainText('文件数 · Top 10')
        const fits = () => drawer.evaluate(el => [document.documentElement, el, el.querySelector('.drawer-body')!]
          .every(node => node.scrollWidth <= node.clientWidth))
        expect(await fits()).toBe(true)
        for (const path of [directory, file, rootFile, short]) {
          const label = drawer.locator(`.path-label[title="${path}"]`)
          const row = label.locator('../..')
          const cell = row.locator('.rank-path')
          const height = (await row.boundingBox())!.height
          const labelHeight = (await label.boundingBox())!.height
          const metrics = await label.evaluate(el => ({
            oneLine: el.getBoundingClientRect().height <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)),
            clipped: Array.from(el.children).some(child => child.scrollWidth > child.clientWidth)
          }))
          expect(metrics, path).toEqual({ oneLine: true, clipped: path !== short })
          await label.hover()
          await expect(cell).toHaveText(path)
          expect((await row.boundingBox())!.height).toBe(height)
          if (path === short) {
            await expect(label).not.toHaveAttribute('role', 'button')
            await label.click()
            await expect(label).toHaveClass(/short/)
          } else {
            await expect(label).toHaveAttribute('role', 'button')
            await label.click()
            await expect(label).toHaveClass(/full/)
            await expect(cell).toHaveText(path)
            expect((await label.boundingBox())!.height).toBeGreaterThan(labelHeight)
            expect(await fits()).toBe(true)
            await label.press('Enter')
            await expect(label).toHaveClass(/short/)
          }
          await expect(cell).toHaveText(path)
          expect((await row.boundingBox())!.height).toBe(height)
        }
        const body = drawer.locator('.drawer-body')
        await expect(body).toHaveCSS('overflow-y', 'auto')
        expect(await body.evaluate(el => {
          const head = el.previousElementSibling!
          const hint = el.querySelector('.nested-hint')!
          const top = el.getBoundingClientRect().top
          el.scrollTop += hint.getBoundingClientRect().bottom - top + 2
          const boundary = head.getBoundingClientRect().bottom
          return el.scrollTop > 0 && top >= boundary && head.getBoundingClientRect().top === 0
            && hint.getBoundingClientRect().bottom <= boundary
            && head.contains(document.elementFromPoint(hint.getBoundingClientRect().left + 5, boundary - 6))
        })).toBe(true)
        await page.keyboard.press('Escape')
      }
    })
  }
})
