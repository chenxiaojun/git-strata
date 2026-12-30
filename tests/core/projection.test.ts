import { expect, test } from 'vitest'
import { analyze } from '../../src/core/analyzer.js'
import { createProjection, project } from '../../src/shared/projection.js'
import { performanceReport } from '../fixtures/report.js'
import { options, withRepo } from '../fixtures/repository.js'

test('排除大文件后精确补位、递归目录、来源去重，恢复不修改基线', async () => {
  const files = Object.fromEntries(Array.from({length:11},(_,i)=>['lib/nested/file'+i,'x\n'.repeat(i+1)]))
  await withRepo([{files},{files:{'lib/noise/a':'x\n'.repeat(20000)}}],async path=>{
    const {report:r} = await analyze(options(path))
    const original = JSON.stringify(r)
    const v = project(r,['lib/noise/**','lib/noise/a','lib/nested/file10'])
    const last = v.snapshots.at(-1)!
    expect(last.totalLines).toBe(55)
    expect(last.drilldown[2021].files.at(-1)).toEqual({path:'lib/nested/file0',lines:1})
    expect(last.drilldown[2021].directories).toEqual([{path:'lib',lines:55},{path:'lib/nested',lines:55}])
    expect(last.drilldown[2021].commits).toEqual([0])
    expect(v.attribution[0]).toMatchObject({status:'invalidated',top:[]})
    expect(v.faults).toEqual([])
    expect(project(r,['lib/**']).snapshots[1].drilldown).toEqual({})
    expect(project(r)).toEqual(r)
    expect(JSON.stringify(r)).toBe(original)
  })
})

test('过滤后浮现断层仍有原始区间，热点保留 CLI 基线',async()=>{
  await withRepo(Array.from({length:7},(_,i)=>({files:{
    x:'x\n'.repeat(i===6?4000:2000),y:'y\n'.repeat(i===6?1000:3000),z:String(i)
  }})),async path=>{
    const {report:r}=await analyze(options(path))
    expect(r.faults).toHaveLength(0)
    expect(project(r,['y']).faults[0]).toMatchObject({interval:5,commits:[r.commits.length-1],delta:2000})
    expect(project(r,['y']).hotspots).toEqual(r.hotspots)
    expect(project(r,['z']).hotspots).toHaveLength(0)
  })
})

test('增量加减与全量报告逐字段相同，覆盖重叠、删除重建、共享来源、噪声与断层', async () => {
  const generated = 'x\n'.repeat(20000)
  await withRepo([
    { year: 2018, files: { 'src/a': 'old\n', 'src/b': 'b', empty: '', 'generated/a': generated, 'copy/a': generated } },
    { year: 2019, files: { 'src/a': null, 'src/b': 'b\nnew', 'generated/a': null } },
    { year: 2020, files: { 'src/a': 'new\n'.repeat(3000), 'generated/a': generated } }
  ], async path => {
    const { report } = await analyze(options(path))
    const update = createProjection(report)
    const steps = [['src/a'], ['src/a','src/**'], ['src/**'], ['generated/**'], ['**'], ['empty'], [], ['copy/a'], []]
    const results = steps.map(update)
    steps.forEach((patterns,i) => expect(results[i]).toEqual(project(report, patterns)))
  })
})

test('10K × 36 增量排除文件、叠加目录和分步恢复均与全量一致', () => {
  const report = performanceReport()
  const update = createProjection(report)
  const file = report.paths[0], directory = 'src/group-0/**'
  for (const patterns of [[file], [file, directory], [directory], []])
    expect(update(patterns)).toEqual(project(report, patterns))
})
