import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { fixtureGit, Git } from '../../src/core/git/runner.js'
import { jsonReport } from '../fixtures/cli.js'
import { withRepo } from '../fixtures/repository.js'

test('分析另一分支并命中缓存后，HEAD、暂存区、未暂存和未跟踪内容保持原样', async () => {
  await withRepo([{ files: { a: 'main' } }, { branch: 'other', from: 1, files: { a: 'a\nb' } }], async path => {
    await writeFile(join(path, 'a'), 'staged')
    await fixtureGit(path, ['add', '--', 'a'])
    await writeFile(join(path, 'a'), 'unstaged')
    await writeFile(join(path, '草稿'), 'untracked')
    const git = new Git(path)
    const snapshot = () => Promise.all([
      git.text('status', '--porcelain=v1', '-b'), git.text('show-ref', '--head'),
      ...['.git/index', 'a', '草稿'].map(file => readFile(join(path, file)))
    ])
    await fixtureGit(path, ['config','--local','blame.ignoreRevsFile','missing'])
    const before = await snapshot()
    await expect(jsonReport(path, '--respect-ignore-revs')).rejects.toMatchObject({code:1})
    expect(await snapshot()).toEqual(before)
    for (let i = 0; i < 2; i++) {
      const report = await jsonReport(path, '--branch', 'other')
      expect(report.summary.totalLines).toBe(2)
      expect(await snapshot()).toEqual(before)
    }
  })
})
