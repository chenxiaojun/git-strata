import { readFile } from 'node:fs/promises'
import { test, expect } from './report.js'

test('PNG 真实像素尺寸为两倍，背景不透明且保留主题岩层', async ({ offlineUrl, page }, info) => {
  expect(page.url()).toBe(offlineUrl)
  const [width, height] = await page.locator('.plot').evaluate((svg: SVGSVGElement) =>
    [svg.viewBox.baseVal.width, svg.viewBox.baseVal.height].map(n => Math.round(n) * 2))
  for (const dark of [false, true]) {
    if (dark) await page.locator('.theme').click()
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export PNG' }).click()
    const file = info.outputPath(dark ? 'dark.png' : 'light.png')
    await (await download).saveAs(file)
    const bytes = await readFile(file)
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([width, height])
    const pixels = await page.evaluate(async data => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
      return [pixel(0, 0), pixel(img.width * .7, img.height * .6)]
    }, bytes.toString('base64'))
    expect(pixels[0]).toEqual(dark ? [13,15,16,255] : [246,243,236,255])
    expect(pixels[1]).not.toEqual(pixels[0])
  }
})

test('PNG 标题元信息采用当前帧行数、百分比和 ignore 口径，导出自动暂停', async ({ page, offlineUrl }) => {
  expect(offlineUrl).toMatch(/^file:/)
  await page.evaluate(() => {
    const texts: string[] = []
    Object.assign(window, { posterTexts: texts })
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function(...args: Parameters<typeof fill>) {
      texts.push(args[0]); return fill.apply(this,args)
    }
  })
  await page.getByRole('button', { name: '100%', exact: true }).click()
  await page.clock.install()
  await page.getByRole('button', { name: '▶ Play evolution' }).click()
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export PNG' }).click()
  await event
  const texts = await page.evaluate(() => (window as unknown as { posterTexts: string[] }).posterTexts)
  expect(texts.join(' ')).toContain('Live lines 1,000')
  expect(texts.join(' ')).toContain('100%')
  expect(texts.join(' ')).toContain('Ignore revisions: default 0')
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveCount(0)
})
