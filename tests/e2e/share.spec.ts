import { readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { test, expect } from '@playwright/test'
import { withRepo } from '../fixtures/repository.js'

test('断网复制命令和摘要，裁剪分享后重开并继续钻探', async ({page,context},info) => {
  const file = info.outputPath('source.html')
  await withRepo([
    {files: {'hidden/secret.py':'1\n2\n'}, subject:'private-only-title'},
    {files: {'src/app.ts':'a\n'}, subject:'private-shared-title'},
    {files: {'src/app.ts':'a\nb\n'}, subject:'private-last-title'}
  ], async path => {
    await promisify(execFile)(process.execPath,['dist/cli/index.js',path,'--remote-url','http://gitlab.intra:81/o/r','--out',file])
  })
  await context.setOffline(true)
  await page.addInitScript(() => Object.defineProperty(navigator,'clipboard',{ value: {
    writeText: async (text:string) => { document.body.dataset.copied = text }
  }}))
  await page.goto(pathToFileURL(file).href)
  await page.locator('.current-lines').click()
  const row = page.locator('.commit').first()
  const sha = await row.locator('code').getAttribute('title')
  await expect(row.locator('a')).toHaveAttribute('href','http://gitlab.intra:81/o/r/-/commit/'+sha)
  await expect(row.locator('a')).toHaveAttribute('target','_blank')
  await expect(row.locator('a')).toHaveAttribute('rel','noopener noreferrer')
  await expect(row.locator('a')).toHaveText(/^[a-f0-9]{8} ↗$/)
  await expect(row.locator('a')).toHaveAccessibleName(/Open remote commit in a new tab/)
  await row.getByRole('button',{name:'Copy git show'}).click()
  await expect(row.getByRole('button')).toHaveText('Copied')
  await expect(page.locator('body')).toHaveAttribute('data-copied','git show '+sha)
  await page.locator('.rank').filter({hasText:'hidden/secret.py'}).getByRole('button').click()
  await page.keyboard.press('Escape')
  await page.getByText('Copy summary',{exact:true}).click()
  await expect(page.locator('.exports')).toContainText('Copied')
  await expect(page.locator('body')).toHaveAttribute('data-copied',/Current lines 2[\s\S]*TypeScript[\s\S]*src\/app.ts/)
  await page.locator('.html').click()
  const checks = page.getByRole('dialog').getByRole('checkbox')
  await expect(checks).toHaveCount(3)
  await expect(checks.first()).toBeChecked()
  for (const i of [1,2]) {
    await expect(checks.nth(i)).not.toBeChecked()
    await checks.nth(i).check()
  }
  const event = page.waitForEvent('download')
  await page.locator('.download').click()
  const output = info.outputPath('shared.html')
  await (await event).saveAs(output)
  expect(await readFile(output,'utf8')).not.toMatch(/hidden\/secret|private-(only|shared|last)-title|gitlab\.intra/)
  await page.goto(pathToFileURL(output).href)
  await expect(page.locator('.sanitized')).toHaveText('Excluded paths removed · Commit titles hidden · Remote URL hidden')
  await page.locator('.language').click()
  await expect(page.locator('.sanitized')).toHaveText('已移除排除路径 · 已隐藏提交标题 · 已隐藏远端地址')
  await expect(page.locator('.exclusions')).toHaveCount(0)
  await page.locator('.current-lines').click()
  await expect(page.locator('.commit')).toHaveCount(2)
  await expect(page.locator('.commit a, .commit p')).toHaveCount(0)
})

for (const skip of [false, true]) test('范围、排除与时间窗在四端一致，独占排除路径的提交 ' + skip, async ({page, context}, info) => {
  const source = info.outputPath('scope.html')
  const revisions = Array.from({ length: 8 }, (_, i) => {
    const step = skip && i >= 5 ? i - 1 : i
    return { year: i === 0 ? 2023 : undefined, time: Date.UTC(2025,0,1+i)/1000, files: {
      'src/api/a.ts': 'a\n'.repeat(100 + 10*step + (i >= 3 ? 900 : 0)),
      'src/ui/b.py': 'b\n'.repeat(200 + step),
      'src/private/secret.rb': 's\n'.repeat(50 + i),
      'outside.go': 'x\n'.repeat(400)
    } }
  })
  await withRepo(revisions, async path => {
    await promisify(execFile)(process.execPath, ['dist/cli/index.js',path,'--include','src','--slices','8',
      '--remote-url','https://github.com/example/demo','--out',source])
  })
  await context.setOffline(true)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async (text: string) => { document.body.dataset.copied = text }
    } })
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function(...args: Parameters<typeof fill>) {
      document.body.dataset.poster = (document.body.dataset.poster ?? '') + args[0] + '\n'
      return fill.apply(this,args)
    }
  })
  await page.goto(pathToFileURL(source).href)
  await page.locator('.current-lines').click()
  await page.locator('.rank').filter({ hasText: 'src/private/secret.rb' }).getByRole('button').click()
  await page.keyboard.press('Escape')
  await page.getByRole('slider').first().press('ArrowRight')
  await page.getByRole('slider').last().press('ArrowLeft')
  await page.getByRole('button',{ name:'By directory' }).click()
  const count = skip ? '5' : '6'
  const lines = skip ? '1,255' : '1,266'
  const dirs = 'src/api/ 83.7% · src/ui/ 16.3%'
  const files = ['1. src/api/a.ts', '2. src/ui/b.py'].map(name => name+' · Changes '+count+' · Last modified 2025-01-07')
  const recent = skip ? '76.1%' : '76.3%'
  for (const reopened of [false, true]) {
    const card = page.locator('.metrics button').first()
    await expect(card.locator('b')).toHaveText(recent)
    await expect(card).toContainText('Range under 1 year')
    await card.click()
    await expect(page.locator('.readings')).toContainText(recent)
    await expect(page.locator('.readings')).toContainText(skip ? '955' : '966')
    await expect(page.locator('.commit')).toHaveCount(Number(count))
    await page.keyboard.press('Escape')
    await expect(page.locator('.hot-file code')).toHaveText(['src/api/a.ts','src/ui/b.py'])
    await expect(page.locator('.hot-file time')).toHaveText(Array(2).fill('Last modified 2025-01-07'))
    await expect(page.locator('.info dd')).toHaveText([count,'2',lines])
    await expect(page.locator('.leaders summary span')).toHaveText('Top directories · '+dirs)
    await page.locator('.leaders summary').click()
    await expect(page.locator('.leaders p')).toHaveText(files)
    await expect(page.locator('.time-range time')).toHaveText(['2025-01-02','2025-01-07'])
    await expect(page.getByRole('slider').first()).toHaveAttribute('aria-valuetext','2025-01-02')
    await page.getByText('Copy summary',{exact:true}).click()
    await expect(page.locator('body')).toHaveAttribute('data-copied',/Top directories/)
    const md = (await page.locator('body').getAttribute('data-copied'))!.replaceAll('`','')
    expect(md).not.toMatch(/secret\.rb|src\/private/)
    if (!reopened) expect(md).toContain('Exclusion rules 1')
    const png = page.waitForEvent('download')
    await page.locator('.png').click()
    await png
    const poster = (await page.locator('body').getAttribute('data-poster'))!
    for (const output of [md,poster]) {
      for (const item of ['Code from last 12m '+recent+' · Range under 1 year','Commits '+count,'Current lines '+lines,dirs,...files,'Scope src','2025-01-02 → 2025-01-07 UTC'])
        expect(output).toContain(item)
      expect(output).not.toContain('3. src/')
    }
    if (reopened) break
    await page.locator('.html').click()
    await page.getByRole('checkbox').first().uncheck()
    await expect(page.locator('.share [aria-live]')).toContainText('excluded paths · commit titles · remote URL')
    await expect(page.locator('.share [aria-live]')).toContainText('The time range only filters the view')
    await page.locator('.preset').click()
    await expect(page.locator('.share input:checked')).toHaveCount(3)
    await expect(page.locator('.share [aria-live]')).not.toContainText('Still included')
    const event = page.waitForEvent('download')
    await page.locator('.download').click()
    const output = info.outputPath('clean.html')
    await (await event).saveAs(output)
    expect(await readFile(output,'utf8')).not.toMatch(/secret\.rb|outside\.go|github\.com\/example|revision [1-8]/)
    await page.goto(pathToFileURL(output).href)
    await expect(page.locator('.exclusions')).toHaveCount(0)
  }
  await page.setViewportSize({ width:375, height:812 })
  for (const lang of ['en','zh']) {
    await expect(page.locator('.sanitized')).toContainText(lang === 'en' ? 'Commit titles hidden' : '已隐藏提交标题')
    const toggle = page.getByRole('button',{ name: lang === 'en' ? 'Share report' : '分享报告' })
    await expect(page.locator('.exports')).toBeHidden()
    const centers = await page.locator('.wordmark, .share-toggle, .language, .theme').evaluateAll(nodes =>
      nodes.map(node => { const box = node.getBoundingClientRect(); return box.y + box.height / 2 }))
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1)
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded','true')
    await expect(page.locator('.exports')).toBeVisible()
    const boxes = await page.locator('.exports button').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect()))
    expect(new Set(boxes.map(b => b.y)).size).toBe(1)
    expect(boxes.every(b => b.x >= 0 && b.right <= 375 && b.height <= 40)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.locator('.png').press('Escape')
    await expect(toggle).toBeFocused()
    await expect(page.locator('.exports')).toBeHidden()
    await page.locator('.language').click()
  }
})
