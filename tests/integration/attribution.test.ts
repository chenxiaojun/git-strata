import { expect, test } from 'vitest'
import { options, withRepo } from '../fixtures/repository.js'
import { analyze } from '../../src/core/analyzer.js'

test.each(['.helm/repo/cache/file.yaml','generated/file.yaml'])('旧文件覆盖，主线 Merge 与更早的旁支来源分栏 %s',async file=>{
  const big = 'big\n'.repeat(70001)
  await withRepo([
    {files:{[file]:'small\n',base:'one'}},
    {branch:'side',from:1,files:{[file]:big},subject:'refresh'},
    {files:{base:'two'}},
    {merge:2,files:{[file]:big},subject:'sync'}
  ],async path=>{
    const {report:r}=await analyze(options(path))
    const origin = r.commits.find(c=>c.subject==='refresh')!
    expect(origin.committedAt).toBeLessThan(r.snapshots[1].timestamp)
    expect(origin.merge).toBe(false)
    expect(r.commits.at(-1)!.merge).toBe(true)
    const cache = file.startsWith('.helm')
    expect(r.attribution).toMatchObject([{
      scope:cache?'cache':'window',interval:1,status:'complete',eligible:1,
      trigger:{sha:r.repository.headSha,net:70000},otherParents:[{sha:origin.sha,net:0}],
      top:[{sha:origin.sha,added:70001,deleted:1,net:70000}]
    }])
    expect(r.summary.totalLines).toBe(cache?1:70002)
    expect(r.faults).toHaveLength(cache?0:1)
    if (cache) {
      expect(JSON.stringify(r)).not.toContain(file)
      expect(r.noise).toContainEqual({reason:'cache_growth',slice:2,lines:70000,paths:[],excluded:true})
    }
  })
})

test('Merge 独有覆盖、同名同步标题与非 Merge 候选分开，不伪造来源',async()=>{
  await withRepo([
    {files:{a:'old\n'}},
    {branch:'side',from:1,files:{}},
    {files:{note:'note'}},
    {merge:2,files:{a:'new\n'.repeat(3000)},subject:'Merge branch main'}
  ],async path=>{
    const {report:r}=await analyze(options(path))
    expect(r.attribution[0]).toMatchObject({top:[],eligible:0,trigger:{sha:r.repository.headSha,net:2999},
      otherParents:[{net:2999}]})
  })
})

test('窗口按增删总量排 Top 5，排除用户路径、纯改名和二进制，保留特殊路径',async()=>{
  const file = '@file\tpart\npart'
  await withRepo([
    {files:{old:'same\n'}},
    {files:{old:null,renamed:'same\n',bin:'\0',skip:'skip\n'.repeat(40000)}},
    ...Array.from({length:6},(_,i)=>({files:{[file]:'a\n'.repeat((i+1)*4000)}})),
    {files:{[file]:'b\n'.repeat(24000)}}
  ],async path=>{
    const {report:r}=await analyze({...options(path,2),exclude:['skip']})
    expect(r.attribution[0]).toMatchObject({scope:'window',eligible:7})
    expect(r.attribution[0].top).toHaveLength(5)
    expect(r.attribution[0].top[0]).toEqual({sha:r.repository.headSha,added:24000,deleted:24000,net:0})
    expect(r.attribution[0].trigger!.net).toBe(4000)
  })
})

test('多级合并保留原始来源，后续无关修改不重复调查常驻生成文件',async()=>{
  const file = 'generated/data'
  const text = 'line\n'.repeat(22000)
  await withRepo([
    { files:{[file]:'line\n'} },
    { from:1,branch:'topic',files:{[file]:text} },
    { from:1,branch:'feature',files:{other:'other'} },
    { branch:'feature',merge:2,files:{[file]:text} },
    { files:{note:'updated'} },
    { merge:4,files:{[file]:text,other:'other'} },
    { files:{note:'updated twice\nmore'} }
  ],async path=>{
    const {report:r} = await analyze(options(path))
    const source = r.commits.find(c=>c.subject==='revision 2')!
    expect(r.attribution).toHaveLength(1)
    expect(r.attribution[0].top[0]).toMatchObject({sha:source.sha,net:21999})
    expect(r.attribution[0].trigger?.sha).toBe(r.snapshots[2].sha)
  })
})

test('自定义排除使普通区间来源失效，默认缓存调查仍保留完整状态', async () => {
  const { project } = await import('../../src/shared/projection.js')
  await withRepo([
    { files: { 'src/base': 'one\n' } },
    { files: { 'src/data': 'data\n'.repeat(22000), '.cache/data': 'cache\n'.repeat(23000) } }
  ], async path => {
    const { report } = await analyze(options(path))
    expect(report.attribution.map(a => a.scope).sort()).toEqual(['cache','window'])
    const filtered = project(report, ['src/data'])
    expect(filtered.attribution.find(a => a.scope !== 'cache')).toMatchObject({ status: 'invalidated', top: [], trigger: undefined })
    expect(filtered.attribution.find(a => a.scope === 'cache')).toEqual(report.attribution.find(a => a.scope === 'cache'))
    expect(project(report).snapshots.map(s => s.totalLines)).toEqual(report.snapshots.map(s => s.totalLines))
  })
})
