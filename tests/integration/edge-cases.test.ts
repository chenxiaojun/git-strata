import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { analyze } from '../../src/core/analyzer.js'
import { fixtureGit } from '../../src/core/git/runner.js'
import { cli, jsonReport } from '../fixtures/cli.js'
import { options, withRepo } from '../fixtures/repository.js'

test.each(['存在', '不存在'])('blame.ignoreRevsFile 指向%s的文件时各切片年份归属不变', async state => {
  await withRepo([
    { year: 2018, files: { 'a.ts': 'const a = 1\n' } },
    { year: 2020, files: { 'a.ts': 'const a = 2\n' } }
  ], async path => {
    const { report: baseline } = await analyze(options(path))
    const expected = baseline.snapshots.map(s => s.cohortLines)
    expect(expected).toEqual([{ 2018: 1 }, { 2020: 1 }])
    const file = join(path, 'ignore-revs')
    if (state === '存在') await writeFile(file, baseline.repository.headSha + '\n')
    await fixtureGit(path, ['config', '--local', 'blame.ignoreRevsFile', file])
    const { report } = await analyze(options(path))
    expect(report.snapshots.map(s => s.cohortLines)).toEqual(expected)
  })
})

test('空仓库与全过滤快照可区分', async () => {
  await withRepo([], async path => {
    expect(await jsonReport(path)).toMatchObject({
      summary: { commitCount: 0, totalLines: 0, dateRange: [] }, snapshots: [], faults: []
    })
  })
  await withRepo([{ files: { 'dist/a': '1', 'a.bin': 'a\0b', 'yarn.lock': '1' } }], async path => {
    expect(await jsonReport(path)).toMatchObject({
      summary: { commitCount: 1, fileCount: 0, totalLines: 0 },
      snapshots: [{ totalLines: 0, cohortLines: {} }], faults: [], cohorts: []
    })
  })
})

test('从中文子目录分析单提交，保留路径、注释、空行和作者年份', async () => {
  await withRepo([{ year: 2018, files: { '目录/示 例.ts': '// 示例\n\n' } }], async path => {
    const sub = join(path, '中文 目录')
    await mkdir(sub)
    const report = await jsonReport(sub, '--slices', '1')
    expect(report.snapshots).toMatchObject([{ cohortLines: { 2018: 2 },
      drilldown: { 2018: { files: [{ path: '目录/示 例.ts', lines: 2 }] } } }])
    expect(report.faults).toEqual([])
  })
})

test('浅历史仍能生成报告，并在终端给出提示', async () => {
  await withRepo([{ files: { a: '1' } }, { files: { a: '2' } }], async path => {
    const full = await jsonReport(path)
    await writeFile(join(path, '.git', 'shallow'), full.repository.headSha + '\n')
    const { stdout, stderr } = await cli([path, '--json'])
    expect(stderr).toContain('历史可能不完整')
    expect(JSON.parse(stdout)).toMatchObject({ repository: { shallow: true }, summary: { commitCount: 1 } })
  })
})

test('浅边界之后的大规模移除保留差异，不能将边界当作完整根历史', async () => {
  await withRepo([
    { files:{file:'first'} },
    { files:{file:'x\n'.repeat(40000)} },
    { files:{file:'x\n'.repeat(20000)} }
  ],async path=>{
    const full = await jsonReport(path)
    await writeFile(join(path,'.git','shallow'),full.snapshots[1].sha+'\n')
    const shallow = await jsonReport(path)
    expect(shallow.snapshots.map(s=>s.totalLines)).toEqual([40000,20000])
    expect(shallow.faults[0].kind).toBe('bulk_removal')
    expect(shallow.attribution[0]).toMatchObject({status:'partial', limits:['shallow'],
      trigger:{net:-20000}, top:[{net:-20000}]})
  })
})
