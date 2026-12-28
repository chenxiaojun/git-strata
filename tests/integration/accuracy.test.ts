import { expect, test } from 'vitest'
import { analyze } from '../../src/core/analyzer.js'
import { Git } from '../../src/core/git/runner.js'
import { classify, tree } from '../../src/core/git/tree.js'
import { options, withRepo, type Revision } from '../fixtures/repository.js'
import type { Counts } from '../../src/shared/schema.js'

// 全量基准不读变更列表，每个切片都重新枚举、分类并 blame 所有文本文件。
async function compare(path: string, slices: number) {
  const git = new Git(path)
  const result = await analyze(options(path, slices))
  for (const snapshot of result.report.snapshots) {
    const files = await tree(git, snapshot.sha)
    const binary = new Map<string, boolean>()
    await classify(git, files.values(), binary)
    const expected: Counts = {}
    for (const [name, blob] of files) {
      if (binary.get(blob)) continue
      // 独立按行统计，避免与生产行块解析器共享归属或计数错误。
      const args = ['blame', '--no-ext-diff', '--no-textconv', '--line-porcelain', snapshot.sha, '--', name]
      for await (const line of git.records(args, '\n')) {
        const match = /^author-time (\d+)$/.exec(line)
        if (!match) continue
        const year = new Date(Number(match[1]) * 1000).getUTCFullYear()
        expected[year] = (expected[year] ?? 0) + 1
      }
    }
    expect(snapshot.cohortLines, snapshot.sha).toEqual(expected)
    expect(snapshot.totalLines).toBe(Object.values(expected).reduce((a,b) => a+b, 0))
  }
  return result
}

test('删除后同内容重建、路径改名、跨切片改回原文均重算，未触及文件复用', async () => {
  const revisions: Revision[] = [
    { year: 2016, files: { a: 'same\n', b: 'old\n', c: 'constant\n', d: 'line\n' } },
    { year: 2017, files: { a: null, b: 'new\n' } },
    { year: 2018, files: { a: 'same\n', b: 'old\n', d: null, renamed: 'line\n' } }
  ]
  await withRepo(revisions, async path => {
    const { report, metrics } = await compare(path, 2)
    expect(report.snapshots.map(s => s.cohortLines)).toEqual([{ 2016: 4 }, { 2016: 2, 2018: 2 }])
    expect(metrics.reusedFiles).toBe(1)
    expect(metrics.blameCalls).toBe(7)
    expect(report.snapshots[1].drilldown[2016].files.map(f => f.path)).toContain('renamed')
    await compare(path, 36)
  })
})

test('合并只采样第一父链，blame 保留旁支原始年份和 Commit', async () => {
  await withRepo([
    { year: 2014, files: { base: 'base\n', a: 'one\n' } },
    { branch: 'side', from: 1, year: 2015, files: { a: 'one\ntwo\n', new: 'side\n' } },
    { year: 2016, files: { main: 'three\n' } },
    { merge: 2, year: 2017, files: { a: 'one\ntwo\n', new: 'side\n' } }
  ], async path => {
    const { report } = await compare(path, 36)
    expect(report.summary.commitCount).toBe(3)
    expect(report.snapshots).toHaveLength(3)
    expect(report.snapshots[2].cohortLines).toEqual({ 2014: 2, 2015: 2, 2016: 1 })
    const side = report.commits.find(c => c.authorYear === 2015)!
    expect(report.snapshots[2].drilldown[2015].commits).toEqual([side.sha])
    await compare(path, 2)
  })
})

test('跨过滤边界、二进制互转、特殊路径与空文件', async () => {
  await withRepo([
    { files: { '目录/a\tb\n c': 'ok', 'dist/test': 'ignore', b: 'a\0b', empty: '' } },
    { files: { '目录/a\tb\n c': null, 'dist/test': null, test: 'ignore', b: 'line\n' } },
    { files: { test: null, 'vendor/test': 'ignore', b: 'a\0b' } }
  ], async path => {
    const { report } = await compare(path, 36)
    expect(report.snapshots.map(s => s.totalLines)).toEqual([1, 2, 0])
    expect(report.snapshots.map(s => s.fileCount)).toEqual([2, 3, 1])
  })
})

test('36 个切片逐年对照独立逐行基准，覆盖跨年修改与不连续采样', async () => {
  const revisions: Revision[] = [{ year: 2016, files: { a: 'stable\n', b: 'one\n', c: 'two\n' } }]
  for (let i = 1; i <= 70; i++) {
    const path = i % 3 ? 'b' : 'c'
    revisions.push({ year: 2017 + Math.floor(i / 20), files: { [path]: `line\n\n${i}\nend` } })
  }
  await withRepo(revisions, async path => {
    const { report, metrics } = await compare(path, 36)
    expect(report.snapshots).toHaveLength(36)
    expect(report.cohorts).toEqual([2016, 2017, 2018, 2019, 2020])
    expect(metrics.reusedFiles).toBeGreaterThanOrEqual(35)
  })
})
