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
