import { expect, test } from 'vitest'
import { analyze } from '../../src/core/analyzer.js'
import { options, withRepo } from '../fixtures/repository.js'
import { project } from '../../src/shared/projection.js'
import { countExcluded, tree, type BlobInfo } from '../../src/core/git/tree.js'
import { Git } from '../../src/core/git/runner.js'

test('同一切片的同内容与仅同大小分组，删除或投影后撤销过期提示', async () => {
  const a = 'a\n'.repeat(10000)
  await withRepo([
    { files: { 'generated/a':a, 'b/x':a, 'c/x':a.replaceAll('a','c') } },
    { files: { 'b/x':null } }, { files: { 'c/x':null } }
  ], async path => {
    const {report, metrics} = await analyze(options(path))
    expect(metrics.blameCalls).toBe(3)
    expect(report.noise.filter(n => n.reason === 'same_content')).toMatchObject([{slice:0,copies:2,lines:20000}])
    expect(report.noise.filter(n => n.reason === 'same_size').map(n => n.slice)).toEqual([0,1])
    expect(report.attribution.some(a => a.interval === 1)).toBe(false)
    expect(project(report,['generated/**']).noise).toEqual([])
  })
})

test('排除峰值、空文件、无末尾 LF、跨块、二进制和旧规则分开统计', async () => {
  const file = 'nested/.helm/cache/index.yaml'
  await withRepo([
    { files: { [file]:'x'.repeat(70000)+'\ny', 'vendor/x':'x', '.cache/empty':'', '.cache/bin':'\0', 'a.json':'a' } },
    { files: { [file]:null, 'a.json':null, 'plain.yaml':'x\ny' } }
  ], async path => {
    const {report, metrics} = await analyze({...options(path),exclude:['**/cache/**','a.json','a.json']})
    expect(metrics.blameCalls).toBe(1)
    expect(report.excluded[0]).toEqual({ baseline:1, cache:{files:3,lines:2,binary:1,unknown:0},
      custom:{files:1,lines:1,binary:0,unknown:0} })
    expect(report.excluded[1]).toMatchObject({cache:{lines:0},custom:{files:0}})
    expect(report.paths).toEqual(['plain.yaml'])
    const git = new Git(path)
    const known = new Map<string,BlobInfo>()
    const ids = new Set((await tree(git,'HEAD')).values())
    await countExcluded(git,ids,known,1)
    expect(known.size).toBe(0)
    expect(await countExcluded(git,ids,known,10,0)).toBe(true)
    expect(git.active).toBe(0)
  })
})

test('可见和默认过滤预警同时存在时，撤销排除恢复完整报告和预警顺序',async()=>{
  const text = 'x\n'.repeat(20000)
  await withRepo([{files:{'generated/a':text,'.cache/x':text}}],async path=>{
    const {report}=await analyze(options(path))
    expect(project(report,['generated/**']).noise.map(n=>n.reason)).toEqual(['large_cache'])
    expect(project(report)).toEqual(report)
  })
})
