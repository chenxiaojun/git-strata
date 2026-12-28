import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { cli, jsonReport } from '../fixtures/cli.js'
import { withRepo } from '../fixtures/repository.js'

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
