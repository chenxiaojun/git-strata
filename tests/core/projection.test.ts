import { expect, test } from 'vitest'
import { analyze } from '../../src/core/analyzer.js'
import { project } from '../../src/shared/projection.js'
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
    expect(last.drilldown[2021].commits).toEqual([r.commits[0].sha])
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
    expect(project(r,['y']).faults[0]).toMatchObject({interval:5,commits:[r.commits.at(-1)!.sha],delta:2000})
    expect(project(r,['y']).hotspots).toEqual(r.hotspots)
    expect(project(r,['z']).hotspots).toHaveLength(0)
  })
})
