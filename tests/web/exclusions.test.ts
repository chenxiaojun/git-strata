import { expect, test } from 'vitest'
import type { StrataReport } from '../../src/shared/schema'
import { project } from '../../src/shared/projection'
import { geometry } from '../../src/web/chart/geometry'
import { normal } from '../fixtures/report'
test('85000 → 12000 → 85000；重投影降低上限并放大业务层', () => {
  const snapshots = normal.snapshots.slice(0,2)
  const report: StrataReport = { ...normal, snapshots, cohorts: [2020,2021], commits: [], intervals: [[]],
    paths: ['src/main.ts','build/output.txt'],
    states: [{ lines: { 2020: 10000 }, origins: [] }, { lines: { 2020: 12000 }, origins: [] }, { lines: { 2021: 73000 }, origins: [] }],
    events: [[[0,0],[1,1]],[[1,2]]] as [number, number | null][][] }
  const before = project(report), after = project(report, ['build/**'])
  expect(before.snapshots.at(-1)!.totalLines).toBe(85000)
  expect(after.snapshots.at(-1)!.totalLines).toBe(12000)
  expect(project(report).snapshots.at(-1)!.totalLines).toBe(85000)
  const a = geometry(before.snapshots,report.cohorts,800,400)
  const b = geometry(after.snapshots,report.cohorts,800,400)
  expect(b.y(12000)).toBeLessThan(a.y(12000))
})

test('父目录恢复保留独立子文件；第十一名补位；全排空仍可恢复', () => {
  const report: StrataReport = { ...normal, snapshots: normal.snapshots.slice(0,1), cohorts: [2020],
    paths: Array.from({ length: 11 }, (_,i) => 'src/sub/file'+i+'.ts'),
    states: Array.from({ length: 11 }, (_,i) => ({ lines: { 2020: 100-i }, origins: [] })),
    events: Array.from({ length: 11 }, (_,i) => [[0,i]]), intervals: [] }
  expect(project(report).snapshots[0].drilldown[2020].files).toHaveLength(10)
  const selected = ['src/**', 'src/sub/file0.ts']
  expect(project(report, selected).snapshots[0].totalLines).toBe(0)
  const restoredParent = project(report, selected.slice(1))
  expect(restoredParent.snapshots[0].drilldown[2020].files.at(-1)?.path).toBe('src/sub/file10.ts')
  expect(restoredParent.snapshots[0].drilldown[2020].files.some(f => f.path.endsWith('file0.ts'))).toBe(false)
  expect(project(report).snapshots[0].totalLines).toBe(1045)
})
