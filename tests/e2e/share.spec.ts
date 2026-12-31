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
  expect(await row.textContent()).toMatch(/^[a-f0-9]{8} /)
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
  await expect(page.locator('.sanitized')).toHaveText('Sanitized share')
  await page.locator('.language').click()
  await expect(page.locator('.sanitized')).toHaveText('已裁剪分享版')
  await expect(page.locator('.exclusions')).toHaveCount(0)
  await page.locator('.current-lines').click()
  await expect(page.locator('.commit')).toHaveCount(2)
  await expect(page.locator('.commit a, .commit p')).toHaveCount(0)
})
