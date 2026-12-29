import { expect, test } from 'vitest'
import { options, withRepo } from '../fixtures/repository.js'
import { analyze } from '../../src/core/analyzer.js'

test('等行换年份、同年换来源、空文件、删除、未触及路径的事件编码', async () => {
  await withRepo([
    { year:2019, files:{ file:'a', stable:'s', empty:'' } },
    { year:2020, files:{ file:'b', empty:null } },
    { year:2020, files:{ file:'c' } }
  ], async path => {
    const { report:r } = await analyze(options(path))
    const events = (path:string) => r.events[r.paths.indexOf(path)]
    expect(events('stable')).toHaveLength(1)
    expect(events('empty')[1]).toEqual([1,null])
    expect(r.states[events('empty')[0][1]!]).toEqual({lines:{},origins:[]})
    expect(events('file').map(([,id])=>r.states[id!])).toEqual([
      {lines:{2019:1},origins:[0]}, {lines:{2020:1},origins:[1]}, {lines:{2020:1},origins:[2]}
    ])
  })
})
