import { test, expect } from './report.js'
test('抽屉排除与撤销保留恢复入口', async ({ page, offlineUrl }) => {
  expect(offlineUrl).toMatch(/^file:/)
  await page.locator('.fault').click()
  const drawer = page.getByRole('dialog')
  await drawer.getByRole('button', { name: 'Exclude', exact: true }).first().click()
  await expect(drawer.getByRole('button', { name: /^Undo / }).first()).toBeVisible()
  await drawer.getByRole('button', { name: /^Undo / }).first().click()
  await expect(drawer.getByRole('button', { name: /^Undo / })).toHaveCount(0)
})

test('复制参数运行构建后的 CLI 与网页逐片投影一致', async () => {
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const { withRepo } = await import('../fixtures/repository.js')
  const { project } = await import('../../src/shared/projection.js')
  const { command } = await import('../../src/web/chart/view.js')
  const { pathPattern } = await import('../../src/shared/exclusions.js')
  const run = promisify(execFile)
  await withRepo([
    { files: { 'src/main.ts': 'line\n'.repeat(10000) } },
    { files: { 'src/main.ts': 'line\n'.repeat(12000), 'assets/output[1].txt': 'generated\n'.repeat(73000) } }
  ], async path => {
    const raw = JSON.parse((await run(process.execPath, ['dist/cli/index.js', path, '--json', '--no-cache', '--slices=36'])).stdout)
    const pattern = pathPattern('assets/output[1].txt')
    const projected = project(raw, [pattern])
    expect(raw.snapshots.at(-1).totalLines).toBe(85000)
    expect(projected.snapshots.at(-1)!.totalLines).toBe(12000)
    const result = JSON.parse((await run(process.execPath, ['dist/cli/index.js', path, '--json', '--no-cache', ...command(raw, [pattern]).args])).stdout)
    expect(result.snapshots.map((s: { totalLines: number; cohortLines: unknown }) => [s.totalLines,s.cohortLines]))
      .toEqual(projected.snapshots.map(s => [s.totalLines,s.cohortLines]))
  })
})

test('全排空导出重开仍可恢复且唯一 JSON 节点', async ({ page, offlineUrl }, info) => {
  const { pathToFileURL } = await import('node:url')
  expect(offlineUrl).toMatch(/^file:/)
  await page.locator('.fault').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Exclude', exact: true }).first().click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.empty')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export PNG' })).toBeDisabled()
  for (let n = 0; n < 2; n++) {
    const event = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export HTML' }).click()
    const target = info.outputPath('excluded-' + n + '.html')
    await (await event).saveAs(target)
    await page.goto(pathToFileURL(target).href)
    await expect(page.locator('#strata-data')).toHaveCount(1)
    await expect(page.locator('.empty')).toBeVisible()
    await expect(page.locator('.exclusions')).toContainText('lib/**')
  }
  await page.getByRole('button', { name: 'Restore all', exact: true }).click()
  await expect(page.locator('.layer')).toBeVisible()
})
