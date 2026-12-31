import { expect, test } from 'vitest'
import { blame } from '../../src/core/git/blame.js'
import { Git } from '../../src/core/git/runner.js'
import { withRepo } from '../fixtures/repository.js'

test('按作者 UTC 年份归属，同一提交分散行块、空行、注释和无末尾换行', async () => {
  await withRepo([
    { year: 2017, files: { file: '// comment\n\nmid\nlast' } },
    { year: 2018, files: { file: '// comment\n\n mid\nlast' } }
  ], async path => {
    const state = await blame(new Git(path), 'HEAD', 'file')
    expect(state.total).toBe(4)
    expect(state.lines).toEqual({ 2017: 3, 2018: 1 })
    expect(state.origins.size).toBe(2)
  })
})

test('长旁支合入的非前片 boundary，少量多段 -L 补查与超过半数全量回退', async () => {
  const { BlameEngine } = await import('../../src/core/git/blame.js')
  const { history } = await import('../../src/core/git/history.js')
  for (const size of [4, 20]) {
    const base = Array.from({ length: size }, (_, i) => `line ${i}`)
    const side = [...base]; side[1] = 'side change'
    if (size === 4) side[3] = 'second side change'
    await withRepo([
      { year: 2014, files: { file: base.join('\n') } },
      { branch: 'side', from: 1, year: 2015, files: { file: side.join('\n') } },
      { year: 2016, files: { other: 'main change' } },
      { merge: 2, year: 2017, files: { file: side.join('\n') } }
    ], async path => {
      const git = new Git(path)
      const { commits } = await history(git, 'HEAD')
      const prev = await git.text('rev-parse', 'HEAD^1')
      const engine = new BlameEngine(git, commits)
      const before = await engine.scan(prev, 'file', [])
      const after = await engine.scan('HEAD', 'file', [], prev, new Map([['file', before.rows]]))
      const full = await blame(git, 'HEAD', 'file')
      expect(after.file.lines).toEqual(full.lines)
      expect(after.file.origins).toEqual(full.origins)
      expect(engine.stats.fallbackLines).toBeGreaterThan(0)
      expect(engine.stats.fallbackCalls).toBe(1)
      expect(engine.stats.fullFallbacks).toBe(size === 20 ? 1 : 0)
      expect(git.active).toBe(0)
    })
  }
})

test('Buffer 批次切行保留跨 chunk UTF-8、空行和末尾残片', async () => {
  const git = new Git('.')
  git.stream = async function* () {
    const bytes = Buffer.from('header\n目录\n\nlast')
    for (let i = 0; i < bytes.length; i++) yield bytes.subarray(i, i+1)
  }
  const lines: string[] = []
  await git.lines([], line => lines.push(line))
  expect(lines).toEqual(['header', '目录', '', 'last'])
})
