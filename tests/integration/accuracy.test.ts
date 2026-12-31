import { expect, test } from 'vitest'
import { recentCode } from '../../src/web/chart/diagnosis.js'
import { project } from '../../src/shared/projection.js'
import { analyze } from '../../src/core/analyzer.js'
import { Git } from '../../src/core/git/runner.js'
import { classify, tree, type BlobInfo } from '../../src/core/git/tree.js'
import { options, withRepo, type Revision } from '../fixtures/repository.js'
import type { Counts } from '../../src/shared/schema.js'

// 全量基准不读变更列表，每个切片都重新枚举、分类并 blame 所有文本文件。
async function compare(path: string, slices: number) {
  const git = new Git(path)
  const result = await analyze(options(path, slices))
  const full = await analyze({ ...options(path, slices), incremental: false, jobs: 1 })
  expect(result.report).toEqual(full.report)
  for (const [slice, snapshot] of result.report.snapshots.entries()) {
    const files = await tree(git, snapshot.sha)
    const binary = new Map<string, BlobInfo>()
    await classify(git, files.values(), binary)
    const expected: Counts = {}
    let recent = 0
    for (const [name, blob] of files) {
      if (binary.get(blob)?.binary) continue
      const perPath: Counts = {}
      // 独立按行统计，避免与生产行块解析器共享归属或计数错误。
      const args = ['blame', '--no-ext-diff', '--no-textconv', '--line-porcelain', snapshot.sha, '--', name]
      for await (const line of git.records(args, '\n')) {
        const match = /^author-time (\d+)$/.exec(line)
        if (!match) continue
        const age = snapshot.timestamp - Number(match[1])
        if (age >= 0 && age <= 365 * 86400) recent++
        const year = new Date(Number(match[1]) * 1000).getUTCFullYear()
        expected[year] = (expected[year] ?? 0) + 1
        perPath[year] = (perPath[year] ?? 0) + 1
      }
      const id = result.report.paths.indexOf(name)
      const key = result.report.events[id].filter(([at]) => at <= slice).at(-1)![1]
      expect(key).not.toBeNull()
      expect(result.report.states[key!].lines, name).toEqual(perPath)
    }
    expect(recentCode(result.report, slice, [])?.lines ?? 0).toBe(recent)
    expect(snapshot.cohortLines, snapshot.sha).toEqual(expected)
    expect(snapshot.totalLines).toBe(Object.values(expected).reduce((a,b) => a+b, 0))
  }
  return result
}

test('同一年同一文件跨越 365 天边界，增量和逐行 blame 精确到秒', async () => {
  const time = Date.UTC(2024, 6, 1) / 1000
  await withRepo([
    { time: time-1, files: { 'a.ts': 'old\nold2\n' } },
    { time, files: { 'a.ts': 'old\nold2\nkept\n' } },
    { time: time+365*86400, files: { 'a.ts': 'old\nold2\nkept\nnew\n' } }
  ], async path => {
    const { report } = await compare(path, 3)
    expect(recentCode(report, report.snapshots.length-1, [])?.lines).toBe(2)
  })
})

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
    expect(report.snapshots[2].drilldown[2015].commits).toEqual([report.commits.indexOf(side)])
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

test('手工枚举路径独立逐行核实，重叠排除与 CLI 分析逐片逐年等价', async () => {
  const exclude = ['omit/**', 'omit/b', 'skip']
  await withRepo([
    { year: 2017, files: { 'src/a':'old\n', 'omit/b':'b', '.cache/x':'noise', empty:'', skip:'data' } },
    { year: 2018, files: { 'src/a':null, 'omit/a':'old\n', 'omit/b':null, 'src/b':'b' } },
    { year: 2019, files: { 'src/a':'new\n'.repeat(700), 'src/b':null, 'omit/a':null, 'keep.json':'{}' } }
  ], async path => {
    const params = options(path)
    const git = new Git(path)
    const { report:original } = await analyze(params)
    const { report:rerun } = await analyze({ ...params, exclude })
    const projected = project(original, exclude)
    expect(projected.snapshots).toEqual(rerun.snapshots)
    expect(projected.summary).toEqual(rerun.summary)
    expect(projected.faults).toEqual(rerun.faults)
    expect(projected.faultGroups).toEqual(rerun.faultGroups)
    expect(projected.faults).toHaveLength(1)
    const names = [['src/a','empty'], ['src/b','empty'], ['src/a','empty','keep.json']]
    for (const [i,snap] of projected.snapshots.entries()) {
      const counts: Counts = {}
      for (const name of names[i]) {
        for await (const line of git.records(['blame','--no-ext-diff','--no-textconv',
          '--line-porcelain',snap.sha,'--',name], '\n')) {
          if (!line.startsWith('author-time ')) continue
          const y = new Date(+line.slice(12) * 1000).getUTCFullYear()
          counts[y] = (counts[y] ?? 0) + 1
        }
      }
      expect(snap.fileCount).toBe(names[i].length)
      expect(snap.cohortLines).toEqual(counts)
    }
  })
})

test.each([[2000,600],[3000,843],[5000,1218],[9999,1500],[10000,1500]])(
  '小仓基数 %i 的 30 天合成边界 %i 行', async (base, delta) => {
    for (const change of [delta, delta + 1]) {
      await withRepo([
        { time:1609459200, files:{ file:'base\n'.repeat(base) } },
        { time:1609459200 + 30 * 86400, files:{ file:'base\n'.repeat(base) + 'new\n'.repeat(change) } }
      ], async path => {
        const {report} = await analyze(options(path))
        expect(report.snapshots.map(s => s.totalLines)).toEqual([base,base+change])
        expect(report.faults).toHaveLength(change === delta ? 0 : 1)
      })
    }
  })

test('区间 blame 按原始行号继承，处理插入、删除和 C 转义改名来源', async () => {
  const old = '目录/a\tb\n c'
  const renamed = '目录/renamed\t\n file'
  const text = 'first\nsecond\nthird\nfourth\nfifth\nsixth\n'
  await withRepo([
    { year: 2014, files: { [old]: text, empty: '' } },
    { year: 2015, files: { [old]: null, [renamed]: 'inserted\n' + text } },
    { year: 2016, files: { [renamed]: 'inserted\nfirst\nthird\nfourth\nfifth\nsixth\n' } },
    { year: 2017, files: { [renamed]: 'inserted\nfirst\nthird\nchanged\nfifth\nsixth\n' } }
  ], async path => {
    const { metrics } = await compare(path, 36)
    expect(metrics.rangeCalls).toBe(3)
    expect(metrics.inheritedLines).toBeGreaterThan(10)
    expect(metrics.fallbackCalls).toBe(0)
    await compare(path, 2)
  })
})
