import { expect, test } from 'vitest'
import { command, windowReport } from '../../src/web/chart/view'
import { normal } from '../fixtures/report'
test('索引范围包含两端，保留归因编号，按末端更新文件和行数', () => {
  const r = windowReport(normal, [5,15])
  expect(r.snapshots).toEqual(normal.snapshots.slice(5,16))
  expect(r.summary.totalLines).toBe(normal.snapshots[15].totalLines)
  expect(r.summary.fileCount).toBe(normal.snapshots[15].fileCount)
  expect(r.faults.map(f => f.interval)).toEqual(normal.faults.filter(f => f.interval >= 5 && f.interval < 15).map(f => f.interval))
  expect(windowReport(normal, [0, normal.snapshots.length-1])).toBe(normal)
})
test('命令保留请求参数并引用 shell 元字符', () => {
  const r = { ...normal, analysis: { ...normal.analysis, include: ['src/'] }, repository: { ...normal.repository, branch: "a'b" } }
  const c = command(r, ['build/**'])
  expect(c.args).toContain('--include=src/')
  expect(c.args).toContain('--slices=36')
  expect(c.text).toContain("'\\''")
})
