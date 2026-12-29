import { expect, test } from 'vitest'
import { attribute, limits } from '../../src/core/git/attribution.js'
import { Git } from '../../src/core/git/runner.js'
import { options, withRepo } from '../fixtures/repository.js'
import { analyze } from '../../src/core/analyzer.js'

const target = { interval:0, paths:['a'], delta:1, cache:false }

test('达到预算时明确标识，局部超时回收进程，全局取消向上传递',async()=>{
  await withRepo([{files:{a:'one'}},{files:{a:'two'}}],async path=>{
    const {report} = await analyze(options(path))
    const git = new Git(path)
    for (const [cap, status] of [
      [{windowBytes:1},'partial'], [{windowMs:1},'timeout'], [{totalMs:0},'skipped']
    ] as const) {
      await attribute(git,report,new Map(),[target],{...limits,...cap})
      expect(report.attribution.at(-1)).toMatchObject({status,top:[]})
      expect(git.active).toBe(0)
    }
    const abort = new AbortController()
    const cancelled = new Git(path,abort.signal)
    const pending = attribute(cancelled,report,new Map(),[target])
    abort.abort()
    await expect(pending).rejects.toMatchObject({name:'AbortError'})
    expect(cancelled.active).toBe(0)
  })
})

test('2000 个候选与多出一条的截断哨兵，按范围区分枚举、处理和入榜',async()=>{
  await withRepo(Array.from({length:2002},(_,i)=>({files:{a:String(i)}})),async path=>{
    const {report} = await analyze(options(path,2))
    const git = new Git(path)
    for (const count of [2000,2001]) {
      report.snapshots[1].sha = report.commits[count].sha
      await attribute(git,report,new Map(),[target])
      const result = report.attribution.at(-1)!
      expect(result.enumerated).toBe(count)
      expect(result.processed).toBe(2000)
      expect(result.eligible).toBe(2000)
      expect(result.top).toHaveLength(5)
      expect(result.scope).toBe(count === 2000 ? 'window' : 'paths')
      expect(result.limits.includes('candidates')).toBe(count === 2001)
      expect(result.limits).toContain('triggers')
    }
  })
})
