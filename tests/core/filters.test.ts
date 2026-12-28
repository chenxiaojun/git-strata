import { expect, test } from 'vitest'
import { included } from '../../src/core/git/filters.js'
import { classify, tree } from '../../src/core/git/tree.js'
import { Git } from '../../src/core/git/runner.js'
import { withRepo } from '../fixtures/repository.js'

test.each(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'Cargo.lock', 'go.sum',
  'app.min.js', 'app.js.map', 'node_modules/a', 'vendor/a', 'dist/a', 'build/a'])('排除 %s', name => {
  expect(included(name, '100644')).toBe(false)
  expect(included('a/' + name, '100755')).toBe(false)
})

test('不误过滤普通文本，跳过符号链接和子模块', () => {
  expect(included('rebuild/readme.md', '100644')).toBe(true)
  expect(included('a', '120000')).toBe(false)
  expect(included('a', '160000')).toBe(false)
})

test('多块二进制流、空文件、重复对象和 8000 字节探测边界', async () => {
  await withRepo([{ files: { a: 'x'.repeat(7999) + '\0' + 'y'.repeat(200000),
    b: 'x'.repeat(8000) + '\0', c: '', d: '' } }], async path => {
    const git = new Git(path)
    const files = await tree(git, 'HEAD')
    const binary = new Map<string, boolean>()
    await classify(git, files.values(), binary)
    await classify(git, files.values(), binary)
    expect(git.calls).toBe(2)
    expect(binary.size).toBe(3)
    expect([...files.values()].map(blob => binary.get(blob))).toEqual([true, false, false, false])
  })
})
