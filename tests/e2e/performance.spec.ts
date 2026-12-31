import { readFile, writeFile } from 'node:fs/promises'
import { cpus, totalmem, platform, release } from 'node:os'
import { pathToFileURL } from 'node:url'
import { test, expect } from '@playwright/test'
import { performanceReport } from '../fixtures/report.js'
import { injectReport } from '../../src/shared/html.js'

for (const dimension of ['year', 'directory', 'language']) test(dimension + ' 10K 路径 × 36 片：离线解析、排除、恢复、二次导出性能', async ({ page, context, browser }, info) => {
  test.setTimeout(180000)
  const report = performanceReport()
  const target = info.outputPath('10k.html')
  await writeFile(target, injectReport(await readFile('dist/web/template.html', 'utf8'), report))
  await context.setOffline(true)
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => { if (!r.isNavigationRequest() && !/^(data:|blob:)/.test(r.url())) requests.push(r.url()) })
  await page.addInitScript(() => {
    const parse = JSON.parse
    JSON.parse = function(text, reviver) {
      const start = performance.now()
      const result = parse(text, reviver)
      if (result?.repository?.name === 'synthetic-10k') (window as unknown as { reportParseMs: number }).reportParseMs = performance.now()-start
      return result
    }
  })
  const start = performance.now()
  await page.goto(pathToFileURL(target).href)
  await expect(page.locator('.sheet')).toBeVisible()
  const firstReadyMs = performance.now()-start
  await page.getByRole('button', { name: 'By ' + dimension, exact: true }).click()
  await expect(page.locator('.legend strong')).toHaveText(dimension === 'year' ? 'Year written' : dimension === 'directory' ? 'Directory' : 'Language')
  const parseMs = await page.evaluate(() => (window as unknown as { reportParseMs: number }).reportParseMs)
  const samples: Record<string, number[]> = { file: [], directory: [], restore: [], export: [] }
  // 在浏览器内测量真实 DOM 点击到下一帧，避免把 Playwright 的动作等待计入投影时间。
  const clickTimed = (selector: string, index = 0) => page.evaluate(async ({ selector, index }) => {
    const element = document.querySelectorAll<HTMLElement>(selector)[index]
    const start = performance.now()
    element.click()
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    return performance.now()-start
  }, { selector, index })
  for (let i = 0; i < 33; i++) {
    for (const [name, group] of [['file',1],['directory',0]] as const) {
      await page.locator('.current-lines').click()
      await expect(page.getByRole('dialog')).toBeVisible()
      const ms = await clickTimed(`.drawer section:nth-of-type(${group+1}) .exclude-action`, name === 'directory' ? 1 : 0)
      await expect(page.locator('.exclusions')).toBeVisible()
      await expect(page.locator('.info dd').nth(2)).toHaveText(name === 'file' ? '449,955' : '445,500')
      if (i >= 3) samples[name].push(ms)
      await page.keyboard.press('Escape')
      const restore = await clickTimed('.exclusions button')
      await expect(page.locator('.exclusions')).toHaveCount(0)
      await expect(page.locator('.info dd').nth(2)).toHaveText('450,000')
      if (i >= 3) samples.restore.push(restore)
    }
    const download = page.waitForEvent('download')
    await page.locator('.html').click()
    const ms = await clickTimed('.download')
    const file = await download
    if (i >= 3) samples.export.push(ms)
    if (i === 32) {
      const exported = info.outputPath('10k-export.html')
      await file.saveAs(exported)
      const html = await readFile(exported,'utf8')
      expect(await page.evaluate(html => new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script#strata-data[type="application/json"]').length, html)).toBe(1)
      await page.goto(pathToFileURL(exported).href)
      await expect(page.locator('.info dd').nth(1)).toHaveText('10,000')
    }
  }
  expect(errors).toEqual([])
  expect(requests).toEqual([])
  const statistics = Object.fromEntries(Object.entries(samples).map(([key, values]) => {
    values.sort((a,b) => a-b)
    return [key, { count: values.length, p50: values[Math.ceil(values.length*.5)-1], p95: values[Math.ceil(values.length*.95)-1], max: values.at(-1) }]
  }))
  await page.locator('.current-lines').click()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.start')
  await clickTimed('.drawer section:nth-of-type(2) .exclude-action')
  const { profile } = await cdp.send('Profiler.stop')
  await info.attach('file-exclusion-cpu-profile', { body: JSON.stringify(profile), contentType: 'application/json' })
  const hits = new Map<number, number>()
  for (const id of profile.samples ?? []) hits.set(id, (hits.get(id) ?? 0)+1)
  const hotFunctions = profile.nodes.map(n => ({ name: n.callFrame.functionName, line: n.callFrame.lineNumber, column: n.callFrame.columnNumber, samples: hits.get(n.id) ?? 0 })).sort((a,b) => b.samples-a.samples).slice(0,10)
  const result = { dimension, hotFunctions, device: { cpu: cpus()[0]?.model, logicalCpus: cpus().length, memoryGiB: totalmem()/1024**3, os: platform()+' '+release(), chromium: browser.version() }, paths: report.paths.length, slices: report.snapshots.length, firstReadyMs, parseMs, statistics, p95TargetMs: 200 }
  console.log('PERFORMANCE '+JSON.stringify(result))
  for (const key of ['file', 'directory', 'restore']) expect(statistics[key].p95, key).toBeLessThan(200)
  await info.attach('performance', { body: JSON.stringify(result,null,2), contentType: 'application/json' })
})
