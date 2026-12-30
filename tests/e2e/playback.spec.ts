import { test, expect } from './report.js'
test('手动回放可暂停并结束', async ({ page, offlineUrl }) => {
  expect(offlineUrl).toMatch(/^file:/)
  await page.clock.install()
  await page.getByRole('button', { name: '▶ Play evolution' }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await page.clock.runFor(600)
  await page.getByRole('button', { name: 'End', exact: true }).click()
  await expect(page.locator('.frame-date')).toHaveCount(0)
  await expect(page.locator('.view-tools time')).toHaveCount(0)
})

test('减少动态效果延长逐帧停留，暂停后日期不推进', async ({ page, offlineUrl }) => {
  expect(offlineUrl).toMatch(/^file:/)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.install()
  await page.getByRole('button', { name: '▶ Play evolution' }).click()
  await expect(page.locator('.frame-date')).toHaveCount(1)
  await expect(page.locator('.frame-date')).toHaveText(/\d{4}-\d{2}-\d{2}/)
  await expect(page.locator('.view-tools time')).toHaveCount(0)
  const first = await page.locator('.frame-date').textContent()
  await page.clock.runFor(600)
  await expect(page.locator('.frame-date')).toHaveText(first!)
  await page.clock.runFor(600)
  await expect(page.locator('.frame-date')).not.toHaveText(first!)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const paused = await page.locator('.frame-date').textContent()
  await page.clock.runFor(2400)
  await expect(page.locator('.frame-date')).toHaveText(paused!)
})


test('回放及暂停时右侧空白区不显示未来快照，结束后恢复悬停', async ({ page, offlineUrl }) => {
  expect(offlineUrl).toMatch(/^file:/)
  await page.clock.install()
  const future = await page.locator('.ruler rect').evaluate(el => {
    const rect = el.getBoundingClientRect()
    return { x: rect.right - 2, y: rect.top + rect.height / 2 }
  })
  await page.mouse.move(future.x, future.y)
  await expect(page.locator('.crosshair')).toBeVisible()
  await page.getByRole('button', { name: '▶ Play evolution' }).click()
  await expect(page.locator('.crosshair')).toHaveCount(0)
  await page.clock.runFor(600)
  for (const paused of [false, true]) {
    if (paused) await page.getByRole('button', { name: 'Pause', exact: true }).click()
    const played = await page.locator('.playhead').evaluate(el => {
      const rect = el.getBoundingClientRect()
      return { x: rect.left - 1, y: rect.top + rect.height / 2 }
    })
    await page.mouse.move(played.x, played.y)
    await expect(page.locator('.crosshair')).toBeVisible()
    const texts = await page.locator('.crosshair text').allTextContents()
    expect(new Date(texts[1]).getTime()).toBeLessThanOrEqual(new Date((await page.locator('.frame-date').textContent())!).getTime())
    await page.mouse.move(future.x, future.y)
    await expect(page.locator('.crosshair')).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'End', exact: true }).click()
  await page.mouse.move(future.x - 1, future.y)
  await expect(page.locator('.crosshair')).toBeVisible()
})
