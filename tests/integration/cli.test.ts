import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { serve } from '../../src/server/index.js'
import { cli } from '../fixtures/cli.js'
import { withRepo } from '../fixtures/repository.js'

function fails(args: string[], message: string, nodeArgs?: string[]) {
  return expect(cli([...args, '--no-open', '--no-cache'], nodeArgs)).rejects.toMatchObject({
    code: 1, stdout: '', stderr: expect.stringContaining(message)
  })
}

test('目录和分支错误明确指出原因并退出 1', async () => {
  await fails([tmpdir()], '不是 Git')
  await withRepo([], async path => {
    await fails([join(path, '不存在')], '路径不存在')
    await fails([path, '--branch', 'missing'], '分支不存在：missing')
    await fails([path, '--branch', 'main~1'], '分支名无效')
  })
})

test('拒绝非正整数和超出安全范围的切片数', async () => {
  for (const value of ['0', '-2', '1.5', 'abc', '9007199254740992'])
    await fails(['--slices=' + value], '--slices 需要正整数')
})

test('指定端口冲突时不改用随机端口', async () => {
  await withRepo([], async path => {
    const { server, url } = await serve('occupied')
    const port = new URL(url).port
    try {
      await fails([path, '--port', port], `端口 ${port} 已被占用`)
    } finally { server.close() }
  })
})

test('区分输出目录不存在和无法写入，即使测试以 root 运行', async () => {
  await withRepo([], async path => {
    await fails([path, '--out', join(path, 'missing', 'a.html')], '无法访问输出目录')
    // Node 子进程可读且可调用 Git，但没有文件写权限。
    await fails([path, '--out', join(path, '报告.html')], '输出目录写入权限',
      ['--experimental-permission', '--allow-fs-read=*', '--allow-child-process'])
  })
})
