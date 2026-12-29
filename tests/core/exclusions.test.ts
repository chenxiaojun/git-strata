import { expect, test } from 'vitest'
import { exclusions, pathPattern } from '../../src/shared/exclusions.js'
import { args } from '../../src/cli/args.js'

test('重复参数、点目录、零级目录和路径段边界', () => {
  const opts = args(['--exclude', '**/.sample/**', '--exclude=lib/**', '--exclude', '*.json', '--respect-ignore-revs'])
  const match = exclusions(opts.exclude)
  expect(opts.respectIgnoreRevs).toBe(true)
  for (const name of ['.sample/a', 'a/.sample/dir/b', 'lib/file', 'test.json']) expect(match(name)).toBe(true)
  for (const name of ['lib', 'a/.sample', 'Lib/file', 'library/file', 'libx/file', 'a/test.json']) expect(match(name)).toBe(false)
  expect(exclusions(['a/?/b'])('a/岩/b')).toBe(true)
  expect(exclusions([pathPattern('.', true)])('src/file')).toBe(false)
})

test('字面选择可往返，拒绝越界和未支持语法', () => {
  const path = "lib/[a]?*'\\$ \n\t(hello)!{file}"
  const match = exclusions([pathPattern(path)])
  expect(match(path)).toBe(true)
  expect(match(path.replace('?', 'a'))).toBe(false)
  for (const rule of ['', '/abs', 'a/../b', 'C:/x', '!a', '{a,b}', 'a/**x', '@(foo)', 'a/[x]', 'a//b'])
    expect(() => exclusions([rule])).toThrow('--exclude')
})
