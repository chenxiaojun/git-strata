import { writeFile, readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { analyze } from '../../src/core/analyzer.js'
import { tmpdir } from 'node:os'
import { expect, test } from 'vitest'
import { Git, fixtureGit } from '../../src/core/git/runner.js'
import { branches, repository } from '../../src/core/git/repository.js'
import { args } from '../../src/cli/args.js'
import { withRepo } from '../fixtures/repository.js'

test('非 Git 工作目录给出错误', async () => {
  await expect(repository(new Git(tmpdir()), 'HEAD')).rejects.toThrow('不是 Git')
})

test('分支解析固定 SHA，拒绝不存在的分支、选项和修订表达式', async () => {
  await withRepo([{ files: { a: '1' } }, { branch: 'other', from: 1, files: { a: '2' } }], async path => {
    const git = new Git(path)
    const repo = await repository(git, 'other')
    expect(repo.info.headSha).toBe(await git.text('rev-parse', 'other'))
    expect(await git.text('symbolic-ref', '--short', 'HEAD')).toBe('main')
    for (const name of ['missing', 'main~1', '--help'])
      await expect(repository(git, name)).rejects.toThrow()
  })
})

test('参数默认值、显式覆盖和非法取值', () => {
  expect(args([])).toMatchObject({ branch: 'HEAD', slices: 36, cache: true, force: false })
  for (const flag of ['--force', '-f'])
    expect(args(['--out', 'test.html', flag, '--no-cache'])).toMatchObject({ force: true, cache: false })
  for (const argv of [['--slices', '0'], ['--slices', '1.5'], ['--port', '65536'], ['-f']])
    expect(() => args(argv)).toThrow()
})

test('浅历史边界触发提示，分析不修改临时仓库中的对象与工作区', async () => {
  await withRepo([{ files: { a: 'old' } }, { files: { a: 'new' } }], async path => {
    const head = await new Git(path).text('rev-parse', 'HEAD')
    await writeFile(join(path, '.git', 'shallow'), head + '\n')
    await writeFile(join(path, 'a'), 'uncommitted\nmore')
    const state = async () => {
      const names = await readdir(path, { recursive: true })
      return Promise.all(names.sort().map(async name => [name, (await stat(join(path, name))).mtimeMs]))
    }
    const before = await state()
    const { report } = await analyze({ path, branch: 'HEAD', slices: 36, cache: false })
    expect(report.repository.shallow).toBe(true)
    expect(report.warnings[0]).toContain('浅克隆')
    expect(report.summary).toMatchObject({ commitCount: 1, totalLines: 1 })
    expect(await readFile(join(path, 'a'), 'utf8')).toBe('uncommitted\nmore')
    expect(await state()).toEqual(before)
  })
})

test('当前分支排首位，远端别名略过，同名本地与远端分支分别可解析', async () => {
  await withRepo([{ files: { a: 'a' } }, { branch: 'alpha', from: 1, files: { a: 'b' } }], async path => {
    const git = new Git(path)
    await fixtureGit(path, ['update-ref', 'refs/remotes/origin/main', 'main'])
    await fixtureGit(path, ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'])
    await fixtureGit(path, ['update-ref', 'refs/heads/origin/main', 'alpha'])
    await fixtureGit(path, ['update-ref', 'refs/remotes/origin/side', 'alpha'])
    expect(await branches(git)).toEqual(['main', 'alpha', 'origin/main', 'refs/remotes/origin/main', 'origin/side'])
    const sha = async (branch: string) => (await repository(git, branch)).info.headSha
    expect(await sha('origin/main')).toBe(await sha('alpha'))
    expect(await sha('refs/remotes/origin/main')).toBe(await sha('main'))
    expect(await sha('origin/side')).toBe(await sha('alpha'))
    expect(await git.text('symbolic-ref', 'HEAD')).toBe('refs/heads/main')
  })
})
