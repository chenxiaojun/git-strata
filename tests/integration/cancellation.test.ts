import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { access, readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { join } from 'node:path'
import { Git } from '../../src/core/git/runner.js'
import { cacheDirectory } from '../../src/core/cache.js'
import { withRepo } from '../fixtures/repository.js'

test('进度出现后发送 SIGINT，退出 130 且没有报告或残留缓存', async () => {
  const files = Object.fromEntries(Array.from({ length: 200 }, (_, i) => ['file' + i, 'line']))
  await withRepo([{ files }], async path => {
    const git = new Git(path)
    const state = () => Promise.all([git.text('show-ref','--head'), readFile(join(path,'.git','index')).catch(error => {
      if (error.code !== 'ENOENT') throw error
      return null
    })])
    const before = await state()
    const child = spawn(process.execPath, [
      '--import', 'data:text/javascript,process.stderr.isTTY=true', 'dist/cli/index.js', path, '--json'
    ], { timeout: 10000 })
    let stderr = '', stdout = '', sent = false
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk })
    child.stderr.setEncoding('utf8').on('data', chunk => {
      stderr += chunk
      if (!sent && /文件 [1-9]/.test(stderr)) sent = child.kill('SIGINT')
    })
    expect(await once(child, 'close')).toEqual([130, null])
    expect(sent).toBe(true)
    expect(await state()).toEqual(before)
    expect(stderr).toContain('分析已取消')
    expect(stdout).toBe('')
    await expect(access(cacheDirectory(path))).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
