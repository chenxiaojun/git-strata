import { expect, test } from 'vitest'
import { cutoff, command, windowReport } from '../../src/web/chart/view'
import { normal } from '../fixtures/report'
test('UTC 日历年回退夹住闰日并包含边界', () => {
  expect(cutoff(Date.UTC(2024,1,29)/1000,1)).toBe(Date.UTC(2023,1,28)/1000)
  const r = windowReport(normal, '1')
  expect(r.snapshots.every(s => s.effectiveTime >= cutoff(normal.snapshots.at(-1)!.effectiveTime,1))).toBe(true)
})
test('命令保留请求参数并引用 shell 元字符', () => {
  const r = { ...normal, repository: { ...normal.repository, branch: "a'b" } }
  const c = command(r, ['build/**'])
  expect(c.args).toContain('--slices=36')
  expect(c.text).toContain("'\\''")
})
