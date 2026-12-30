import { expect, test } from 'vitest'
import { analyze } from '../../src/core/analyzer.js'
import { noiseHistory, options, withRepo } from '../fixtures/repository.js'

test('默认缓存 73K + 16K × 3：11 天刷新、内容重复与等字节对照、末片删除', async () => {
  await withRepo(noiseHistory(), async path => {
    const { report: r } = await analyze(options(path))
    expect(r.excluded.map(s => s.cache.lines)).toEqual([0,121000,121000,0])
    expect(r.snapshots.map(s => s.totalLines)).toEqual([100,100,100,100])
    expect(r.summary.totalLines).toBe(100)
    expect(r.noise.some(n => n.reason === 'same_content' && n.copies === 2)).toBe(true)
    expect(r.noise.some(n => n.reason === 'same_size' && n.copies === 3)).toBe(true)
    expect(r.noise.some(n => n.reason === 'large_cache' && n.lines === 73000)).toBe(true)
    // 同行数刷新与删除均不是缓存增长；只有首次引入触发缓存归因。
    expect(r.attribution.filter(a => a.scope === 'cache').map(a => a.interval)).toEqual([0])
    expect(r.attribution.every(a => a.status === 'complete')).toBe(true)
    expect(JSON.stringify(r)).not.toContain('.helm/repo/cache')
    expect(r.faults).toEqual([])
  })
})
