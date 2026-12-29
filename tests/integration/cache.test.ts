import { readFile, readdir, writeFile } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { expect, test } from 'vitest'
import { cache } from '../../src/core/cache.js'
import { jsonReport } from '../fixtures/cli.js'
import { withRepo } from '../fixtures/repository.js'

test('跨进程忽略损坏缓存，禁用时保留原文件，重算后恢复有效缓存', async () => {
  await withRepo([{ files: { a: 'one' } }, { files: { a: 'two' } }], async path => {
    const report = await jsonReport(path)
    const store = cache(path, report.repository.headSha!, 36, '')
    expect(basename(store.file)).toMatch(/^report-v2-[0-9a-f]{64}\.json$/)
    const raw = await readFile(store.file, 'utf8')
    const data = JSON.parse(raw)
    data.report.summary.totalLines = 999
    for (const broken of [raw.slice(0, 50), JSON.stringify(data)]) {
      await writeFile(store.file, broken)
      expect(await jsonReport(path, '--no-cache')).toEqual(report)
      expect(await readFile(store.file, 'utf8')).toBe(broken)
      expect(await jsonReport(path)).toEqual(report)
      expect(await store.read()).toEqual(report)
      expect(await readdir(dirname(store.file))).toEqual([basename(store.file)])
    }
  })
})
