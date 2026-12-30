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
    expect(report.hotspots[0].commits).toEqual([1,2,3,4,6])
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

test('限定范围后仅保留相关主线提交和实际来源，钻探、热点与区间使用同一组索引', async () => {
  await withRepo([
    { files: { 'outside/a': 'base\n' } },
    { files: { 'outside/a': null, 'src/a': 'base\n' } },
    { files: { 'src/skip': 'ignore' } },
    { files: { outside: 'unrelated' } },
    ...Array.from({ length: 5 }, (_, i) => ({ files: { 'src/a': 'base\n' + (i+'\n').repeat(3000) } })),
    { files: { 'src/a': null } }
  ], async path => {
    const { report } = await analyze({ ...options(path), include: ['src/'], exclude: ['src/skip'] })
    expect(report.summary.commitCount).toBe(7)
    expect(report.commits.map(c => c.subject)).toEqual([1,2,5,6,7,8,9,10].map(i => 'revision '+i))
    expect(report.snapshots[1].drilldown[2021].commits).toEqual([0])
    expect(report.intervals).toEqual([[1],[],[],[2],[3],[4],[5],[6],[7]])
    expect(report.hotspots[0].commits).toEqual([2,3,4,5,6])
    expect(report.faults[0].commits).toEqual([2])
    const empty = await analyze({ ...options(path), include: ['missing/'] })
    expect(empty.report.summary.commitCount).toBe(0)
    expect(empty.report.commits).toEqual([])
  })
})
