import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { withRepo } from '../fixtures/repository.js'
import { serve } from '../../src/server/index.js'

test('构建模板只含内联脚本、样式和单个报告节点', async () => {
  const html = await readFile('dist/web/template.html', 'utf8')
  expect(html).not.toMatch(/<(?:script|img|link)\b[^>]+(?:src|href)=/i)
  expect(html).toContain('<style')
  expect(html.match(/<script id="strata-data" type="application\/json">null<\/script>/g)).toHaveLength(1)
})

test('--out 不占端口、拒绝意外覆盖、支持 --force 和 -f，恶意标题无法闭合节点', async () => {
  const subject = '</script><img src=x onerror=alert(1)>'
  await withRepo([{ files: { a: 'line' }, subject }], async path => {
    const { server, url } = await serve('occupied')
    try {
      const target = join(path, 'offline.html')
      const run = (...args: string[]) => promisify(execFile)(process.execPath, [
        'dist/cli/index.js', path, '--out', target, '--port', new URL(url).port, '--no-cache', ...args
      ], { timeout: 5000 })
      const read = () => readFile(target, 'utf8')
      await run()
      const html = await read()
      expect(html).not.toContain(subject)
      const json = html.match(/<script id="strata-data" type="application\/json">(.+?)<\/script>/)![1]
      expect(JSON.parse(json).commits[0].subject).toBe(subject)
      for (const flag of ['--force', '-f']) {
        await writeFile(target, 'preserve')
        await expect(run()).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('--force') })
        expect(await read()).toBe('preserve')
        await run(flag)
        expect(await read()).toBe(html)
      }
    } finally { server.close() }
  })
})
