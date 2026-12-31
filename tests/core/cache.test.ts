import { access, readFile, readdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { analyze } from '../../src/core/analyzer.js'
import { cache } from '../../src/core/cache.js'
import { Git } from '../../src/core/git/runner.js'
import { withRepo, options } from '../fixtures/repository.js'

test('冷启动、命中、禁用、脱敏与损坏后重算', async () => {
  await withRepo([{ files: { a: 'private-source-text' } }], async path => {
    const params = { ...options(path), cache: true }
    const sha = await new Git(path).text('rev-parse', 'HEAD')
    const store = cache(path, sha, 36, '')
    await analyze(options(path))
    await expect(access(store.file)).rejects.toMatchObject({ code: 'ENOENT' })
    const cold = await analyze(params)
    const hot = await analyze(params)
    expect(cold.metrics.cacheHit).toBe(false)
    expect(hot.metrics).toMatchObject({ cacheHit: true, blameCalls: 0 })
    expect(hot.report).toEqual(cold.report)
    expect((await analyze(options(path))).metrics.cacheHit).toBe(false)
    const raw = await readFile(store.file, 'utf8')
    for (const value of ['private-source-text', 'a@example.test', path, store.file])
      expect(raw).not.toContain(value)
    expect(await cache(path, sha, 36, 'new boundary').read()).toBeUndefined()
    expect(await cache(path, sha, 1, '').read()).toBeUndefined()
    for (const key of ['algorithmVersion', 'schemaVersion', 'filterVersion', 'optionsDigest', 'checksum']) {
      await writeFile(store.file, JSON.stringify({ ...JSON.parse(raw), [key]: -1 }))
      expect(await store.read()).toBeUndefined()
    }
    await writeFile(store.file, '{')
    expect((await analyze(params)).report).toEqual(cold.report)
    expect(await readdir(dirname(store.file))).toEqual([basename(store.file)])
  })
})

test('中途取消停止分析，不产生有效缓存', async () => {
  await withRepo([{ files: { file: 'line' } }], async path => {
    const signal = new AbortController()
    const sha = await new Git(path).text('rev-parse', 'HEAD')
    await expect(analyze({
      ...options(path), cache: true, signal: signal.signal,
      progress: () => signal.abort()
    })).rejects.toMatchObject({ name: 'AbortError' })
    await expect(access(cache(path, sha, 36, '').file)).rejects.toMatchObject({ code: 'ENOENT' })
  })
})

test('v3 文件名及指纹隔离，排除顺序与重复项不影响命中，旧缓存原样保留', async () => {
  await withRepo([{files:{a:'a',b:'b',c:'c'}}],async path=>{
    const params = {...options(path),cache:true}
    const cold = await analyze({...params,exclude:['a','b']})
    const store = cache(path,cold.report.repository.headSha!,36,'',['a','b'])
    expect(basename(store.file)).toMatch(/^report-v3-[0-9a-f]{64}\.json$/)
    const old = join(dirname(store.file),'report-v1.json')
    await writeFile(old,'legacy')
    expect((await analyze({...params,exclude:['b','a','a']})).metrics.cacheHit).toBe(true)
    const different = await analyze({...params,exclude:['a']})
    expect(different.metrics.cacheHit).toBe(false)
    expect(different.report.paths).toEqual(['b','c'])
    const scoped = await analyze({...params,include:['c','a'],exclude:['a']})
    expect(scoped.metrics).toMatchObject({cacheHit:false,blameCalls:1})
    expect(scoped.report.paths).toEqual(['c'])
    expect((await analyze({...params,include:['a','c','c'],exclude:['a']})).metrics.cacheHit).toBe(true)
    expect(await readFile(old,'utf8')).toBe('legacy')
  })
})
