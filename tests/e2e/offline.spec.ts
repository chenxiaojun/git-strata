import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { withRepo } from '../fixtures/repository.js'
import { pathToFileURL } from 'node:url'
import { test, expect } from './report.js'

test('离线切换主题和语言，连续两次下载并重开干净的 HTML', async ({ offlineUrl, page }, info) => {
  expect(page.url()).toBe(offlineUrl)
  await page.locator('.theme').click()
  await page.locator('.language').click()
  for (const i of [1, 2]) {
    await page.locator('.layer').hover()
    await expect(page.locator('.crosshair')).toBeVisible()
    await page.locator('.layer').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    const file = info.outputPath('report-' + i + '.html')
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: '导出 HTML' }).click()
    await page.locator('.download').click()
    await (await download).saveAs(file)
    await page.goto(pathToFileURL(file).href)
    await expect(page.locator('.sheet[data-theme="dark"]')).toHaveCount(1)
    await expect(page.locator('h2').first()).toContainText('代码演变')
    await expect(page.locator('.drawer, .crosshair, .sample')).toHaveCount(0)
    await expect(page.locator('#strata-data')).toHaveCount(1)
    await expect(page.locator('.layer')).toHaveCount(1)
    expect(await page.evaluate(() => 'injected' in window)).toBe(false)
  }
})

test('本地 HTTP 报告导出后关服，断网重开仍可钻探', async ({ page, context }, info) => {
  const file = info.outputPath('from-server.html')
  const external: string[] = []
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    if (route.request().url().startsWith('http://127.0.0.1:')) return route.continue()
    external.push(route.request().url())
    return route.abort()
  })
  await withRepo([{ files: { 'src/entry.ts': 'a\nb\n' }, subject: 'first version' }], async repo => {
    const child = spawn(process.execPath, ['dist/cli/index.js', repo, '--no-open', '--no-cache'])
    const exit = once(child, 'exit')
    try {
      const [data] = await Promise.race([once(child.stdout, 'data'), exit])
      const url = String(data).trim()
      expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/)
      await page.goto(url)
      await expect(page.locator('h1')).toContainText('git-strata-test-')
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Export HTML' }).click()
      await page.locator('.download').click()
      await (await download).saveAs(file)
      expect(external).toEqual([])
      expect(errors).toEqual([])
    } finally {
      child.kill('SIGINT')
      await exit
    }
  })
  await page.unroute('**/*')
  await context.setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await page.locator('.layer').click()
  await expect(page.getByRole('dialog')).toContainText('first version')
  await expect(page.getByRole('dialog')).toContainText('src/entry.ts')
  expect(errors).toEqual([])
})
