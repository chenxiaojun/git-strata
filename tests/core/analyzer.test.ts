import { expect, test } from 'vitest'
import { analyze } from '../../src/core/analyzer.js'
import { options, withRepo } from '../fixtures/repository.js'

test('空仓库、单提交与零有效行', async () => {
  await withRepo([], async path => {
    const { report } = await analyze(options(path))
    expect(report.snapshots).toEqual([])
    expect(report.repository.headSha).toBeNull()
  })
  await withRepo([{ files: { 'dist/a': 'content' } }], async path => {
    const { report } = await analyze(options(path))
    expect(report.snapshots).toHaveLength(1)
    expect(report.snapshots[0].totalLines).toBe(0)
  })
})

test('首次创建不计，纯重命名继承历史，小改动保留原始区间且不误报断层', async () => {
  await withRepo([
    ...Array.from({ length: 5 }, (_, i) => ({ files: { a: String(i) } })),
    { files: { a: null, b: '4' } },
    { files: { b: '5\n6\n' } }
  ], async path => {
    const { report } = await analyze(options(path))
    expect(report.hotspots).toHaveLength(1)
    expect(report.hotspots[0]).toMatchObject({ path: 'b', count: 5, minimum: 5, cutoff: 5 })
    expect(report.faults).toEqual([])
    expect(report.intervals.at(-1)!.map(id => report.commits[id].sha)).toEqual([report.repository.headSha])
    expect(report.snapshots.slice(-2).map(s => s.totalLines)).toEqual([1,2])
    expect(report.snapshots.at(-1)!.drilldown[2021].files).toEqual([{ path: 'b', lines: 2 }])
  })
})

test('只取末次切片时仍扫描全部主线，忽略工作区', async () => {
  await withRepo([{ files: { a: '1' } }, { files: {} }, { files: { b: '2' } }], async path => {
    const { report } = await analyze(options(path, 1))
    expect(report.snapshots).toHaveLength(1)
    expect(report.summary).toMatchObject({ commitCount: 3, totalLines: 2 })
    expect(report.snapshots[0].sha).toBe(report.repository.headSha)
  })
})
